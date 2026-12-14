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
import secrets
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


def request_chunk(server: str, text: str, lang: str, speed: float, timeout: int,
                  job: dict | None = None) -> bytes:
    body = {"text": text, "language": lang, "speed": speed}
    if job:
        body["job"] = job  # ignored by older workers, used by the telemetry dashboard
    payload = json.dumps(body, ensure_ascii=False).encode("utf-8")
    last_error: Exception | None = None
    # Generous exponential backoff: the service may restart itself after an auto-update.
    for attempt in range(8):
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
            body_text = exc.read().decode("utf-8", "replace")[:400]
            if exc.code in (502, 503, 504):
                last_error = RuntimeError(f"worker HTTP {exc.code}: {body_text}")
            else:
                raise RuntimeError(f"worker HTTP {exc.code}: {body_text}") from exc
            wait = min(2 ** attempt, 20)
            log(f"  worker temporarily unavailable ({exc.code}), retry in {wait}s")
            time.sleep(wait)
        except Exception as exc:  # noqa: BLE001
            last_error = exc
            wait = min(2 ** attempt, 20)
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


def default_state_path() -> Path:
    """Shared progress file read by tools/tts-dashboard.py."""
    override = os.environ.get("LIDAGID_TTS_STATE")
    if override:
        return Path(override)
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("XDG_STATE_HOME")
    if base:
        return Path(base) / "LidaGidTTS" / "progress.json"
    return Path.home() / ".local" / "state" / "LidaGidTTS" / "progress.json"


def probe_duration(path: Path, ffmpeg: str) -> float | None:
    """Read duration of an already generated MP3/audio file (for resumed batches)."""
    candidate = Path(ffmpeg).with_name("ffprobe.exe" if os.name == "nt" else "ffprobe")
    ffprobe = str(candidate) if candidate.exists() else shutil.which("ffprobe")
    if not ffprobe or not path.exists():
        return None
    try:
        proc = subprocess.run(
            [ffprobe, "-v", "error", "-show_entries", "format=duration", "-of", "default=nw=1:nk=1", str(path)],
            capture_output=True, text=True, timeout=15,
        )
        if proc.returncode == 0:
            return round(float(proc.stdout.strip()), 3)
    except (OSError, ValueError, subprocess.SubprocessError):
        pass
    return None


class ProgressReporter:
    """Write live progress for the local dashboard and mirror it to the worker telemetry."""

    def __init__(self, path: Path, state: dict, server: str, enabled: bool = True) -> None:
        self.path = Path(path)
        self.state = state
        self.server = server.rstrip("/")
        self.enabled = enabled

    def event(self, kind: str, message: str, **extra) -> None:
        ev = {"t": time.time(), "type": kind, "message": message}
        ev.update({k: v for k, v in extra.items() if v is not None})
        self.state.setdefault("events", []).append(ev)
        if len(self.state["events"]) > 80:
            self.state["events"] = self.state["events"][-80:]

    def save(self) -> None:
        if not self.enabled:
            return
        self.state["updated_at"] = time.time()
        try:
            self.path.parent.mkdir(parents=True, exist_ok=True)
            tmp = self.path.with_name(self.path.name + ".tmp")
            tmp.write_text(json.dumps(self.state, ensure_ascii=False, indent=2), encoding="utf-8")
            os.replace(tmp, self.path)
        except OSError as exc:
            log(f"warning: cannot write progress state {self.path}: {exc}")
        self._post_to_worker()

    def _post_to_worker(self) -> None:
        """Mirror the snapshot to POST /api/batch. Older workers answer 404; that is fine."""
        try:
            payload = json.dumps(self.state, ensure_ascii=False, separators=(",", ":")).encode("utf-8")
            req = urllib.request.Request(
                self.server + "/api/batch", data=payload,
                headers={"Content-Type": "application/json; charset=utf-8"}, method="POST",
            )
            with urllib.request.urlopen(req, timeout=1.5) as res:
                res.read()
        except Exception:  # noqa: BLE001 - telemetry is best-effort and must never stop synthesis
            pass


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
    parser.add_argument("--state-file", default=str(default_state_path()),
                        help="live progress JSON for tools/tts-dashboard.py (default: %%LOCALAPPDATA%%/LidaGidTTS/progress.json)")
    parser.add_argument("--no-state", action="store_true", help="do not write progress for the dashboard")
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
                jobs.append({
                    "index": len(jobs) + 1, "lang": lang, "source": source, "id": obj["id"],
                    "title": obj.get("title") or obj.get("name") or obj["id"],
                    "text": text, "text_path": text_path, "out": out_path, "chunks": chunks,
                })

    pending = jobs
    if not args.force:
        pending = [j for j in jobs if not (j["out"].exists() and j["out"].stat().st_mtime >= j["text_path"].stat().st_mtime)]
    log(f"jobs: {len(jobs)} total, {len(pending)} to generate, {len(jobs) - len(pending)} already fresh")
    if args.dry_run:
        for j in pending:
            log(f"  {j['lang']}/{j['id']}: {len(j['chunks'])} chunks, {len(j['text'])} chars")
        return 0

    # ---- Live dashboard state -------------------------------------------------
    started_at = time.time()
    run_id = time.strftime("%Y%m%d-%H%M%S") + "-" + secrets.token_hex(2)
    pending_ids = {id(j) for j in pending}
    state_jobs = []
    fresh_count = 0
    for job in jobs:
        fresh = id(job) not in pending_ids
        fresh_count += 1 if fresh else 0
        text = job["text"]
        state_jobs.append({
            "index": job["index"], "id": job["id"], "lang": job["lang"], "source": job["source"],
            "title": job["title"], "chars": len(text), "chunks_total": len(job["chunks"]),
            "chunks_done": 0, "status": "done" if fresh else "queued", "fresh": fresh,
            "text_rel": job["text_path"].relative_to(ROOT).as_posix(),
            "output": job["out"].relative_to(ROOT).as_posix(),
            "preview": re.sub(r"\s+", " ", job["chunks"][0]).strip()[:160] if job["chunks"] else "",
            "current_preview": None, "current_chunk": None, "current_chunk_started_at": None,
            "duration_s": probe_duration(job["out"], ffmpeg) if fresh else None,
            "elapsed_s": None, "size_kb": None, "started_at": None, "finished_at": None,
            "error": None, "last_chunk_rtf": None,
        })
    state = {
        "schema": 1, "run_id": run_id, "status": "running", "started_at": started_at,
        "updated_at": started_at, "finished_at": None, "server": args.server, "worker": info,
        "speed": args.speed, "total_jobs": len(jobs), "fresh_jobs": fresh_count,
        "done_this_run": 0, "failed_jobs": 0,
        "total_chars": sum(j["chars"] for j in state_jobs),
        "done_chars": sum(j["chars"] for j in state_jobs if j["fresh"]),
        "jobs": state_jobs, "events": [],
    }
    reporter = ProgressReporter(Path(args.state_file), state, args.server, enabled=not args.no_state)
    if fresh_count:
        reporter.event("run_resume", f"Працяг генерацыі: {fresh_count} файлаў ужо гатовыя, засталося {len(pending)}")
    else:
        reporter.event("run_start", f"Запуск XTTS-v2: {len(pending)} аб’ектаў, {sum(len(j['chunks']) for j in pending)} фрагментаў")
    reporter.save()

    if not pending:
        state["status"] = "completed"
        state["finished_at"] = time.time()
        state["done_chars"] = state["total_chars"]
        reporter.event("run_done", "Усе файлы ўжо гатовыя — генерацыя не патрэбная")
        reporter.save()
        log("done: 0 files to generate, all are already fresh")
        return 0

    total_dur = 0.0
    ok = 0
    try:
        for index, job in enumerate(pending, 1):
            lang, obj_id, title = job["lang"], job["id"], job["title"]
            sj = state_jobs[job["index"] - 1]
            t0 = time.time()
            sj.update({"status": "running", "started_at": t0, "finished_at": None, "error": None})
            reporter.event("job_start", f"Пачаты аб’ект: {title}", lang=lang, detail=f"{len(job['chunks'])} фрагментаў · {len(job['text'])} сімв.")
            reporter.save()
            pcm_parts: list[np.ndarray] = [np.zeros(int(24000 * 0.20), dtype="<i2")]
            sr_expected = None
            try:
                for chunk_index, chunk in enumerate(job["chunks"], 1):
                    sj["chunks_done"] = chunk_index - 1
                    sj["current_chunk"] = chunk_index
                    sj["current_chunk_started_at"] = time.time()
                    sj["current_preview"] = chunk[:160]
                    reporter.save()
                    meta = {
                        "batch_id": run_id, "job_index": job["index"], "job_total": len(jobs),
                        "job_id": f"{lang}/{obj_id}", "title": title, "lang": lang,
                        "chunk_index": chunk_index, "chunks_total": len(job["chunks"]),
                        "chunks_done": chunk_index - 1,
                    }
                    chunk_t0 = time.time()
                    wav_bytes = request_chunk(args.server, chunk, lang, args.speed, args.timeout, job=meta)
                    sr, pcm = decode_wav(wav_bytes)
                    if sr_expected is None:
                        sr_expected = sr
                    elif sr != sr_expected:
                        raise RuntimeError(f"sample rate changed: {sr_expected} -> {sr}")
                    chunk_wall = time.time() - chunk_t0
                    chunk_audio = len(pcm) / sr
                    if chunk_audio > 0:
                        sj["last_chunk_rtf"] = round(chunk_wall / chunk_audio, 2)
                    pcm_parts.append(pcm)
                    pcm_parts.append(np.zeros(int(sr * 0.22), dtype="<i2"))
                    sj["chunks_done"] = chunk_index
                    reporter.event("chunk_done", f"Фрагмент {chunk_index}/{len(job['chunks'])} · {title}",
                                   lang=lang, detail=f"{chunk_audio:.1f} с аўдыя · {chunk_wall:.0f} с")
                    reporter.save()
                if sr_expected is None:
                    raise RuntimeError("no audio chunks returned")
                full = np.concatenate(pcm_parts).astype("<i2")
                with tempfile.TemporaryDirectory(prefix="lidagid-tts-") as td:
                    tmp_wav = Path(td) / "full.wav"
                    write_wav(tmp_wav, sr_expected, full)
                    encode_mp3(tmp_wav, job["out"], ffmpeg)
                dur = len(full) / sr_expected
                wall = time.time() - t0
                total_dur += dur
                ok += 1
                sj.update({
                    "status": "done", "chunks_done": len(job["chunks"]), "current_chunk": None,
                    "current_preview": None, "duration_s": round(dur, 2), "elapsed_s": round(wall, 2),
                    "size_kb": round(job["out"].stat().st_size / 1024, 1), "finished_at": time.time(),
                })
                state["done_this_run"] = ok
                state["done_chars"] = sum(j["chars"] for j in state_jobs if j["status"] == "done")
                reporter.event("job_done", f"Гатовы: {title} — {dur:.1f} с аўдыя", lang=lang,
                               detail=f"{wall:.0f} с · {sj['size_kb']:.0f} КБ")
                reporter.save()
                log(f"[{index}/{len(pending)}] {lang}/{obj_id}: {len(job['chunks'])} chunks, {dur:.1f}s, "
                    f"{wall:.1f}s wall, {job['out'].stat().st_size // 1024} KB")
            except Exception as exc:  # noqa: BLE001
                sj.update({"status": "failed", "error": str(exc), "finished_at": time.time(),
                           "elapsed_s": round(time.time() - t0, 2), "current_chunk": None, "current_preview": None})
                state["status"] = "failed"
                state["failed_jobs"] = state.get("failed_jobs", 0) + 1
                state["finished_at"] = time.time()
                state["error"] = str(exc)
                reporter.event("error", f"Памылка на аб’екце «{title}»: {exc}", lang=lang)
                reporter.save()
                log(f"[{index}/{len(pending)}] FAILED {lang}/{obj_id}: {exc!r}")
                return 1
    except KeyboardInterrupt:
        state["status"] = "cancelled"
        state["finished_at"] = time.time()
        reporter.event("error", "Генерацыя спыненая карыстальнікам")
        reporter.save()
        log("cancelled by user")
        return 130

    state["status"] = "completed"
    state["finished_at"] = time.time()
    state["done_this_run"] = ok
    reporter.event("run_done", f"Запуск завершаны: {ok} файлаў, {total_dur / 60:.1f} хв аўдыя")
    reporter.save()
    log(f"done: {ok}/{len(pending)} files, {total_dur / 60:.1f} min of audio")
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
