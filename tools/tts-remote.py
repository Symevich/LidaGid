#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Generate Lida ru/en narration with the remote XTTS-v2 worker.

The script runs on the laptop, sends the rewritten texts from tools/tts-texts
to the worker on the strong PC (tools/remote-tts/), concatenates the returned
WAV chunks, normalises loudness and writes the shipped MP3 files into
assets/audio/<lang>/<id>.<lang>.mp3.
"""
from __future__ import annotations

import argparse
import io
import json
import os
import re
import shutil
import subprocess
import sys
import tempfile
import time
import urllib.error
import urllib.request
import wave
from pathlib import Path

import numpy as np

ROOT = Path(__file__).resolve().parent.parent
DATA = ROOT / "data"
TEXTS = ROOT / "tools" / "tts-texts"
AUDIO = ROOT / "assets" / "audio"
SOURCES = ("sights", "enterprises", "people")


def log(*args) -> None:
    print(time.strftime("[%H:%M:%S]"), *args, flush=True)


def split_text(text: str, limit: int) -> list[str]:
    """Split a rewritten narration into sentence-like chunks <= limit chars."""
    paragraphs = [re.sub(r"\s+", " ", p).strip() for p in re.split(r"\n+", text) if p.strip()]
    chunks: list[str] = []

    def add_long(sentence: str) -> None:
        pieces = re.split(r"(?<=[,;:—])\s+", sentence)
        cur = ""
        for piece in pieces:
            if len(piece) > limit:
                if cur:
                    chunks.append(cur)
                    cur = ""
                words = piece.split()
                buf = ""
                for word in words:
                    if len(buf) + len(word) + 1 > limit and buf:
                        chunks.append(buf)
                        buf = word
                    else:
                        buf = (buf + " " + word).strip()
                if buf:
                    chunks.append(buf)
                continue
            if len(cur) + len(piece) + 1 > limit and cur:
                chunks.append(cur)
                cur = piece
            else:
                cur = (cur + " " + piece).strip()
        if cur:
            chunks.append(cur)

    for para in paragraphs:
        cur = ""
        for sent in re.split(r"(?<=[.!?…])\s+", para):
            sent = sent.strip()
            if not sent:
                continue
            if len(sent) > limit:
                if cur:
                    chunks.append(cur)
                    cur = ""
                add_long(sent)
                continue
            if len(cur) + len(sent) + 1 > limit and cur:
                chunks.append(cur)
                cur = sent
            else:
                cur = (cur + " " + sent).strip()
        if cur:
            chunks.append(cur)
    return [c for c in chunks if c.strip()]


def decode_wav(data: bytes) -> tuple[int, np.ndarray]:
    with wave.open(io.BytesIO(data), "rb") as w:
        sr = w.getframerate()
        channels = w.getnchannels()
        width = w.getsampwidth()
        frames = w.readframes(w.getnframes())
    if width != 2:
        raise RuntimeError(f"unexpected WAV sample width: {width * 8} bit")
    pcm = np.frombuffer(frames, dtype="<i2").astype(np.int32)
    if channels > 1:
        pcm = pcm.reshape(-1, channels).mean(axis=1).astype(np.int32)
    return sr, np.clip(pcm, -32768, 32767).astype("<i2")


def write_wav(path: Path, sr: int, pcm: np.ndarray) -> None:
    with wave.open(str(path), "wb") as w:
        w.setnchannels(1)
        w.setsampwidth(2)
        w.setframerate(sr)
        w.writeframes(pcm.astype("<i2").tobytes())


def request_chunk(server: str, text: str, lang: str, speed: float, timeout: int) -> bytes:
    payload = json.dumps({"text": text, "language": lang, "speed": speed}, ensure_ascii=False).encode("utf-8")
    last_error: Exception | None = None
    for attempt in range(4):
        req = urllib.request.Request(
            server.rstrip("/") + "/synthesize",
            data=payload,
            headers={"Content-Type": "application/json; charset=utf-8"},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as res:
                return res.read()
        except urllib.error.HTTPError as exc:
            body = exc.read().decode("utf-8", "replace")[:400]
            raise RuntimeError(f"worker HTTP {exc.code}: {body}") from exc
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            wait = 2 * (attempt + 1)
            log(f"  request failed ({exc!r}), retry in {wait}s")
            time.sleep(wait)
    raise RuntimeError(f"worker is unreachable: {last_error}")


def healthy(server: str) -> dict:
    url = server.rstrip("/") + "/health"
    with urllib.request.urlopen(url, timeout=15) as res:
        return json.loads(res.read().decode("utf-8"))


def encode_mp3(wav_path: Path, out_path: Path, ffmpeg: str) -> None:
    out_path.parent.mkdir(parents=True, exist_ok=True)
    tmp_out = out_path.with_suffix(".tmp.mp3")
    proc = subprocess.run(
        [
            ffmpeg, "-hide_banner", "-loglevel", "error", "-y",
            "-i", str(wav_path),
            "-af", "loudnorm=I=-16:TP=-1.5:LRA=11",
            "-ac", "1", "-ar", "24000", "-c:a", "libmp3lame", "-b:a", "48k",
            str(tmp_out),
        ],
        capture_output=True,
    )
    if proc.returncode != 0:
        raise RuntimeError("ffmpeg failed: " + proc.stderr.decode("utf-8", "replace")[:400])
    os.replace(tmp_out, out_path)


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--server", default=os.environ.get("LIDAGID_TTS_URL", "http://127.0.0.1:8765"),
                        help="worker URL printed on the strong PC, e.g. http://192.168.1.50:8765")
    parser.add_argument("--langs", default="ru,en", help="comma-separated: ru,en")
    parser.add_argument("--only", default="", help="comma-separated object ids (optional)")
    parser.add_argument("--force", action="store_true", help="regenerate even if the MP3 is newer than its text")
    parser.add_argument("--chunk-chars", type=int, default=280)
    parser.add_argument("--speed", type=float, default=1.0)
    parser.add_argument("--timeout", type=int, default=600)
    parser.add_argument("--dry-run", action="store_true")
    args = parser.parse_args()

    try:
        info = healthy(args.server)
    except Exception as exc:  # noqa: BLE001
        log(f"cannot connect to worker at {args.server}: {exc!r}")
        return 2
    log(f"worker: {info.get('model')} on {info.get('device')} ({info.get('sample_rate')} Hz), langs={info.get('languages')}")
    if info.get("status") != "ok":
        log("worker is not ready")
        return 2

    ffmpeg = shutil.which("ffmpeg") or r"C:\Users\Symon\AppData\Local\ffmpeg\bin\ffmpeg.exe"
    if not Path(ffmpeg).exists() and not shutil.which("ffmpeg"):
        log("ffmpeg not found in PATH")
        return 2

    langs = [x.strip() for x in args.langs.split(",") if x.strip() in ("ru", "en")]
    only = {x.strip() for x in args.only.split(",") if x.strip()}
    jobs = []
    for lang in langs:
        for source in SOURCES:
            for obj in json.loads((DATA / f"{source}.{lang}.json").read_text(encoding="utf-8")):
                if only and obj["id"] not in only:
                    continue
                text_path = TEXTS / lang / f"{obj['id']}.txt"
                out_path = AUDIO / lang / f"{obj['id']}.{lang}.mp3"
                if not text_path.exists():
                    log(f"missing normalized text: {text_path}")
                    return 2
                text = text_path.read_text(encoding="utf-8")
                chunks = split_text(text, args.chunk_chars)
                jobs.append({"lang": lang, "source": source, "id": obj["id"], "text": text, "text_path": text_path,
                             "out": out_path, "chunks": chunks})

    pending = jobs
    if not args.force:
        pending = [j for j in jobs if not (j["out"].exists() and j["out"].stat().st_mtime >= j["text_path"].stat().st_mtime)]
    log(f"jobs: {len(jobs)} total, {len(pending)} to generate, {len(jobs) - len(pending)} already fresh")
    if args.dry_run:
        for j in pending:
            log(f"  {j['lang']}/{j['id']}: {len(j['chunks'])} chunks, {len(j['text'])} chars")
        return 0

    total_dur = 0.0
    ok = 0
    for index, job in enumerate(pending, 1):
        lang, obj_id = job["lang"], job["id"]
        t0 = time.time()
        pcm_parts: list[np.ndarray] = [np.zeros(int(24000 * 0.20), dtype="<i2")]
        sr_expected = None
        try:
            for chunk_index, chunk in enumerate(job["chunks"], 1):
                wav_bytes = request_chunk(args.server, chunk, lang, args.speed, args.timeout)
                sr, pcm = decode_wav(wav_bytes)
                if sr_expected is None:
                    sr_expected = sr
                elif sr != sr_expected:
                    raise RuntimeError(f"sample rate changed: {sr_expected} -> {sr}")
                pcm_parts.append(pcm)
                pcm_parts.append(np.zeros(int(sr * 0.22), dtype="<i2"))
            if sr_expected is None:
                raise RuntimeError("no audio chunks returned")
            full = np.concatenate(pcm_parts).astype("<i2")
            with tempfile.TemporaryDirectory(prefix="lidagid-tts-") as td:
                tmp_wav = Path(td) / "full.wav"
                write_wav(tmp_wav, sr_expected, full)
                encode_mp3(tmp_wav, job["out"], ffmpeg)
            dur = len(full) / sr_expected
            total_dur += dur
            ok += 1
            log(f"[{index}/{len(pending)}] {lang}/{obj_id}: {len(job['chunks'])} chunks, {dur:.1f}s, "
                f"{time.time() - t0:.1f}s wall, {job['out'].stat().st_size // 1024} KB")
        except Exception as exc:  # noqa: BLE001
            log(f"[{index}/{len(pending)}] FAILED {lang}/{obj_id}: {exc!r}")
            return 1

    log(f"done: {ok}/{len(pending)} files, {total_dur / 60:.1f} min of audio")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
