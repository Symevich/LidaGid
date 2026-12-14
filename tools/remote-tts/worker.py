#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Local XTTS-v2 HTTP worker for LidaGid narration.

Run this on the powerful PC (NVIDIA GPU recommended). The laptop then calls
POST /synthesize with JSON {"text": "...", "language": "ru"|"en"} and gets
back a WAV file (24 kHz mono PCM). The worker never talks to the internet
except the one-time Hugging Face download of the XTTS-v2 model on first run.
"""
from __future__ import annotations

import argparse
import io
import json
import os
import socket
import sys
import threading
import time
import traceback
import urllib.parse
import urllib.request
import wave
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

HERE = Path(__file__).resolve().parent
VOICES = HERE / "voices"
MODEL_NAME = "tts_models/multilingual/multi-dataset/xtts_v2"
LANGUAGES = ("ru", "en")
GITHUB_REPO = "Symevich/LidaGid"
GITHUB_BRANCH = "main"
RAW_BASE = f"https://raw.githubusercontent.com/{GITHUB_REPO}/{GITHUB_BRANCH}/tools/remote-tts/"
TREE_API = f"https://api.github.com/repos/{GITHUB_REPO}/git/trees/{GITHUB_BRANCH}?recursive=1"
REMOTE_PREFIX = "tools/remote-tts/"

if hasattr(sys.stdout, "reconfigure"):
    sys.stdout.reconfigure(encoding="utf-8", errors="replace")
os.environ.setdefault("COQUI_TOS_AGREED", "1")

# Bundled FFmpeg shared DLLs (needed by torchcodec to decode reference WAVs on a clean PC).
_BUNDLED_FFMPEG = HERE.parent / "ffmpeg" / "bin"
if _BUNDLED_FFMPEG.is_dir():
    os.environ["PATH"] = str(_BUNDLED_FFMPEG) + os.pathsep + os.environ.get("PATH", "")
    try:
        os.add_dll_directory(str(_BUNDLED_FFMPEG))
    except (AttributeError, OSError):
        pass


def log(*args) -> None:
    print(time.strftime("[%H:%M:%S]"), *args, flush=True)


def http_get(url: str, timeout: int = 30) -> bytes:
    req = urllib.request.Request(url, headers={"User-Agent": "LidaGidTTS-worker/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        return res.read()


class AutoUpdater(threading.Thread):
    """Pull updates of tools/remote-tts from GitHub in the background."""

    def __init__(self, app_dir: Path, interval: int, lock: threading.Lock, on_restart) -> None:
        super().__init__(daemon=True, name="lidagid-auto-update")
        self.app_dir = app_dir
        self.interval = max(30, int(interval))
        self.lock = lock
        self.on_restart = on_restart
        self.stop_event = threading.Event()

    def run(self) -> None:
        # Give the model and HTTP server time to settle, then check periodically.
        if self.stop_event.wait(15):
            return
        while not self.stop_event.is_set():
            self.check_once()
            if self.stop_event.wait(self.interval):
                return

    def check_once(self) -> None:
        version_file = self.app_dir / "version.txt"
        local_version = version_file.read_text(encoding="utf-8").strip() if version_file.exists() else ""
        try:
            stamp = str(int(time.time()))
            remote_version = http_get(f"{RAW_BASE}version.txt?t={stamp}", timeout=20).decode("utf-8").strip()
            if not remote_version or remote_version == local_version:
                return
            log(f"auto-update: found {remote_version} (local {local_version or 'none'})")
            tree = json.loads(http_get(TREE_API, timeout=30).decode("utf-8"))
            downloads: list[tuple[Path, bytes]] = []
            for entry in tree.get("tree", []):
                if entry.get("type") != "blob":
                    continue
                path = entry.get("path", "")
                if not path.startswith(REMOTE_PREFIX):
                    continue
                rel = Path(path[len(REMOTE_PREFIX):])
                if not rel.parts or "__pycache__" in rel.parts or rel.suffix == ".pyc":
                    continue
                url = RAW_BASE + urllib.parse.quote(rel.as_posix()) + f"?t={stamp}"
                data = http_get(url, timeout=120)
                target = self.app_dir / rel
                if not target.exists() or target.read_bytes() != data:
                    downloads.append((rel, data))
            if not downloads:
                version_file.write_text(remote_version + "\n", encoding="utf-8")
                return
            restart_needed = any(rel.name == "worker.py" or (rel.parts and rel.parts[0] == "voices")
                                 for rel, _ in downloads)
            with self.lock:
                for rel, data in downloads:
                    target = self.app_dir / rel
                    target.parent.mkdir(parents=True, exist_ok=True)
                    tmp = target.with_name(target.name + ".upd")
                    tmp.write_bytes(data)
                    os.replace(tmp, target)
                version_file.write_text(remote_version + "\n", encoding="utf-8")
            log("auto-update: applied " + ", ".join(str(rel) for rel, _ in downloads))
            if restart_needed:
                log("auto-update: restarting worker to load the updated code/voices")
                self.on_restart()
        except Exception as exc:  # noqa: BLE001
            log(f"auto-update check failed: {exc!r}")


def lan_ips() -> list[str]:
    ips: list[str] = []
    try:
        for info in socket.getaddrinfo(socket.gethostname(), None, socket.AF_INET):
            ip = info[4][0]
            if ip and not ip.startswith("127.") and ip not in ips:
                ips.append(ip)
    except OSError:
        pass
    # best-effort primary route
    try:
        s = socket.socket(socket.AF_INET, socket.SOCK_DGRAM)
        s.connect(("8.8.8.8", 80))
        ip = s.getsockname()[0]
        if ip and not ip.startswith("127.") and ip not in ips:
            ips.insert(0, ip)
        s.close()
    except OSError:
        pass
    return ips or ["127.0.0.1"]


class XttsEngine:
    def __init__(self, device: str | None = None) -> None:
        import numpy as np
        import torch
        from TTS.api import TTS

        self.np = np
        self.torch = torch
        if device in (None, "", "auto"):
            device = "cuda" if torch.cuda.is_available() else "cpu"
        log(f"loading {MODEL_NAME} on {device} ...")
        t0 = time.time()
        try:
            self.tts = TTS(MODEL_NAME).to(device)
        except Exception as exc:  # noqa: BLE001
            if device == "cpu":
                raise
            log(f"GPU initialisation failed ({exc!r}); falling back to CPU")
            device = "cpu"
            self.tts = TTS(MODEL_NAME).to("cpu")
        self.device = device
        self.sample_rate = int(getattr(self.tts.synthesizer, "output_sample_rate", 24000) or 24000)
        self.lock = threading.Lock()
        self.voices = {}
        for lang in LANGUAGES:
            p = VOICES / f"{lang}_ref.wav"
            if not p.exists():
                raise RuntimeError(f"missing reference voice: {p}")
            self.voices[lang] = str(p)
        log(f"model loaded in {time.time() - t0:.1f}s; sample rate {self.sample_rate} Hz")
        # Warm up one short phrase per language so the first real request is fast.
        for lang in LANGUAGES:
            t0 = time.time()
            try:
                self._tts_raw("Проверка связи." if lang == "ru" else "Testing one two three.", lang, 1.0)
                log(f"warmup {lang}: {time.time() - t0:.1f}s")
            except Exception as exc:  # noqa: BLE001
                log(f"warmup {lang} failed (continuing): {exc!r}")

    def _tts_raw(self, text: str, lang: str, speed: float):
        kwargs = dict(text=text, speaker_wav=self.voices[lang], language=lang)
        try:
            return self.tts.tts(**kwargs, speed=float(speed), split_sentences=True)
        except TypeError:
            try:
                return self.tts.tts(**kwargs, speed=float(speed))
            except TypeError:
                return self.tts.tts(**kwargs)

    def synthesize(self, text: str, lang: str, speed: float = 1.0) -> tuple[bytes, float]:
        if lang not in self.voices:
            raise ValueError(f"unsupported language: {lang!r} (use ru or en)")
        text = (text or "").strip()
        if not text:
            raise ValueError("empty text")
        if len(text) > 1500:
            raise ValueError("text chunk is too long (max 1500 characters); split it on the client")
        t0 = time.time()
        with self.lock:
            wav = self._tts_raw(text, lang, speed)
        arr = self.np.asarray(wav, dtype=self.np.float32)
        if arr.ndim > 1:
            arr = arr.reshape(-1)
        arr = self.np.clip(arr, -1.0, 1.0)
        pcm = (arr * 32767.0).astype("<i2")
        buf = io.BytesIO()
        with wave.open(buf, "wb") as w:
            w.setnchannels(1)
            w.setsampwidth(2)
            w.setframerate(self.sample_rate)
            w.writeframes(pcm.tobytes())
        dur = len(arr) / self.sample_rate
        log(f"synth {lang} {len(text)} chars -> {dur:.1f}s in {time.time() - t0:.1f}s")
        return buf.getvalue(), dur


class Handler(BaseHTTPRequestHandler):
    server_version = "LidaGidTTS/1.0"
    protocol_version = "HTTP/1.1"
    engine: XttsEngine = None  # type: ignore[assignment]

    def log_message(self, fmt: str, *args) -> None:
        return

    def _send(self, status: int, body: bytes, content_type: str, extra: dict | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        for k, v in (extra or {}).items():
            self.send_header(k, str(v))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, obj: dict) -> None:
        self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8")

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path == "/health":
            self._json(200, {
                "status": "ok",
                "engine": "xtts_v2",
                "model": MODEL_NAME,
                "device": self.engine.device,
                "sample_rate": self.engine.sample_rate,
                "languages": list(self.engine.voices.keys()),
            })
            return
        if path in ("/", "/index.html"):
            text = (
                "LidaGid TTS worker is running.\n"
                "GET /health — status\n"
                "POST /synthesize — JSON {text, language: 'ru'|'en', speed?: 1.0} -> audio/wav\n"
            )
            self._send(200, text.encode("utf-8"), "text/plain; charset=utf-8")
            return
        self._json(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path != "/synthesize":
            self._json(404, {"error": "not found"})
            return
        try:
            length = int(self.headers.get("Content-Length", "0"))
            raw = self.rfile.read(length) if length > 0 else b"{}"
            data = json.loads(raw.decode("utf-8"))
            text = str(data.get("text", ""))
            lang = str(data.get("language", "")).lower()
            speed = float(data.get("speed", 1.0) or 1.0)
            wav, dur = self.engine.synthesize(text, lang, speed)
            self._send(200, wav, "audio/wav", {"X-Audio-Duration": f"{dur:.3f}"})
        except Exception as exc:  # noqa: BLE001
            log("ERROR", repr(exc))
            traceback.print_exc()
            self._json(500, {"error": str(exc)})


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--host", default="0.0.0.0")
    parser.add_argument("--port", type=int, default=8765)
    parser.add_argument("--device", default="auto", help="auto, cuda, cuda:0 or cpu")
    parser.add_argument("--auto-update", action="store_true", help="check GitHub for worker updates in the background")
    parser.add_argument("--update-interval", type=int,
                        default=int(os.environ.get("LIDAGID_UPDATE_INTERVAL", "300") or "300"),
                        help="seconds between update checks (default 300)")
    args = parser.parse_args()

    engine = XttsEngine(args.device)
    Handler.engine = engine
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    if args.auto_update:
        def _restart() -> None:
            time.sleep(1.5)
            os._exit(1)

        AutoUpdater(HERE, args.update_interval, engine.lock, _restart).start()
        log(f"auto-update enabled (every {args.update_interval}s)")
    print("=" * 64, flush=True)
    print("READY — XTTS-v2 worker is listening. Send this URL to the laptop:", flush=True)
    for ip in lan_ips():
        print(f"   http://{ip}:{args.port}", flush=True)
    print("=" * 64, flush=True)
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nstopping", flush=True)
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
