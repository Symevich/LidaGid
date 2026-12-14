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
import collections
import copy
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
DASHBOARD_DIR = HERE / "dashboard"
MAX_BATCH_BODY = 512 * 1024
MAX_AUDIO_DURATION = 3600.0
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


def _bounded_number(value, default=0.0, low=0.0, high=MAX_AUDIO_DURATION) -> float:
    """Coerce an untrusted JSON number into a sane range (dashboard input safety)."""
    try:
        number = float(value)
    except (TypeError, ValueError, OverflowError):
        return default
    if number != number or number < low or number > high:
        return default
    return number


def _clean_job_meta(meta) -> dict | None:
    """Keep only small, printable fields sent by the laptop as job context."""
    if not isinstance(meta, dict):
        return None
    out = {}
    for key in ("batch_id", "job_id", "title"):
        value = meta.get(key)
        if isinstance(value, (str, int, float)) and not isinstance(value, bool):
            out[key] = str(value)[:180]
    for key in ("lang",):
        value = meta.get(key)
        if isinstance(value, str):
            out[key] = value[:8]
    for key in ("job_index", "job_total", "chunk_index", "chunks_total", "chunks_done"):
        value = meta.get(key)
        if isinstance(value, int) and not isinstance(value, bool) and 0 <= value <= 100000:
            out[key] = value
    return out or None


class WorkerTelemetry:
    """Thread-safe counters for the dashboard: live chunk, totals, history and batch state."""

    def __init__(self) -> None:
        self._lock = threading.Lock()
        self.started_at = time.time()
        self.total_requests = 0
        self.successful_requests = 0
        self.failed_requests = 0
        self.total_chars = 0
        self.total_audio_s = 0.0
        self.total_synth_s = 0.0
        self.current: dict | None = None
        self.last: dict | None = None
        self.history: collections.deque = collections.deque(maxlen=40)
        self.next_id = 1
        self.batch: dict | None = None
        self.batch_received_at: float | None = None

    def begin(self, lang: str, text: str, speed: float, meta: dict | None) -> float:
        now = time.time()
        with self._lock:
            self.current = {
                "id": self.next_id,
                "active": True,
                "lang": lang,
                "chars": len(text),
                "started_at": now,
                "speed": speed,
                "preview": text[:140],
                "job": _clean_job_meta(meta),
            }
        return now

    def finish(self, lang: str, text: str, speed: float, started: float, audio_s: float,
               synth_s: float, meta: dict | None) -> None:
        now = time.time()
        entry = {
            "id": self.next_id,
            "at": now,
            "ok": True,
            "lang": lang,
            "chars": len(text),
            "speed": speed,
            "audio_s": round(audio_s, 2),
            "synth_s": round(synth_s, 2),
            "rtf": round(synth_s / audio_s, 2) if audio_s > 0 else None,
            "started_at": started,
            "preview": text[:140],
            "job": _clean_job_meta(meta),
        }
        with self._lock:
            self.next_id += 1
            self.total_requests += 1
            self.successful_requests += 1
            self.total_chars += len(text)
            self.total_audio_s += audio_s
            self.total_synth_s += synth_s
            self.current = None
            self.last = entry
            self.history.append(entry)

    def fail(self, lang: str, text: str, speed: float, started: float, synth_s: float,
             meta: dict | None, error: str) -> None:
        now = time.time()
        entry = {
            "id": self.next_id,
            "at": now,
            "ok": False,
            "lang": lang,
            "chars": len(text),
            "speed": speed,
            "audio_s": 0.0,
            "synth_s": round(synth_s, 2),
            "rtf": None,
            "started_at": started,
            "preview": text[:140],
            "job": _clean_job_meta(meta),
            "error": error[:300],
        }
        with self._lock:
            self.next_id += 1
            self.total_requests += 1
            self.failed_requests += 1
            self.current = None
            self.last = entry
            self.history.append(entry)

    def set_batch(self, state: dict) -> None:
        """Remember the latest progress snapshot posted by the laptop client."""
        with self._lock:
            self.batch = state
            self.batch_received_at = time.time()

    def snapshot(self) -> dict:
        with self._lock:
            current = copy.deepcopy(self.current) if self.current else None
            last = copy.deepcopy(self.last) if self.last else None
            history = [copy.deepcopy(x) for x in reversed(self.history)]
            batch = copy.deepcopy(self.batch) if self.batch is not None else None
            batch_at = self.batch_received_at
            avg_rtf = round(self.total_synth_s / self.total_audio_s, 2) if self.total_audio_s > 0 else None
            return {
                "started_at": self.started_at,
                "total_requests": self.total_requests,
                "successful_requests": self.successful_requests,
                "failed_requests": self.failed_requests,
                "total_chars": self.total_chars,
                "total_audio_s": round(self.total_audio_s, 2),
                "total_synth_s": round(self.total_synth_s, 2),
                "avg_rtf": avg_rtf,
                "current": current,
                "last": last,
                "history": history,
                "batch": batch,
                "batch_received_at": batch_at,
            }


class AutoUpdater(threading.Thread):
    """Pull updates of tools/remote-tts from GitHub in the background."""

    def __init__(self, app_dir: Path, interval: int, lock: threading.Lock, on_restart) -> None:
        super().__init__(daemon=True, name="lidagid-auto-update")
        self.app_dir = app_dir
        self.interval = max(30, int(interval))
        self.lock = lock
        self.on_restart = on_restart
        self.stop_event = threading.Event()
        self._status_lock = threading.Lock()
        self._status = {
            "enabled": True,
            "interval_s": self.interval,
            "state": "starting",
            "last_check_at": None,
            "last_success_at": None,
            "last_updated_at": None,
            "local_version": self._read_local_version(),
            "remote_version": None,
            "error": None,
            "applied": [],
        }

    def _read_local_version(self) -> str:
        version_file = self.app_dir / "version.txt"
        try:
            return version_file.read_text(encoding="utf-8").strip() if version_file.exists() else ""
        except OSError:
            return ""

    def _set_status(self, **changes) -> None:
        with self._status_lock:
            self._status.update(changes)

    def snapshot(self) -> dict:
        with self._status_lock:
            return copy.deepcopy(self._status)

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
        self._set_status(state="checking", last_check_at=time.time(), error=None, local_version=local_version)
        try:
            stamp = str(int(time.time()))
            remote_version = http_get(f"{RAW_BASE}version.txt?t={stamp}", timeout=20).decode("utf-8").strip()
            if not remote_version or remote_version == local_version:
                self._set_status(state="up_to_date", last_success_at=time.time(),
                                 remote_version=remote_version or local_version, local_version=local_version)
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
                self._set_status(state="up_to_date", last_success_at=time.time(), last_updated_at=time.time(),
                                 remote_version=remote_version, local_version=remote_version)
                return
            restart_needed = any(rel.name == "worker.py" or (rel.parts and rel.parts[0] == "voices")
                                 for rel, _ in downloads)
            self._set_status(state="applying")
            with self.lock:
                for rel, data in downloads:
                    target = self.app_dir / rel
                    target.parent.mkdir(parents=True, exist_ok=True)
                    tmp = target.with_name(target.name + ".upd")
                    tmp.write_bytes(data)
                    os.replace(tmp, target)
                version_file.write_text(remote_version + "\n", encoding="utf-8")
            applied = [str(rel) for rel, _ in downloads]
            log("auto-update: applied " + ", ".join(applied))
            self._set_status(state="updated", last_success_at=time.time(), last_updated_at=time.time(),
                             remote_version=remote_version, local_version=remote_version, applied=applied)
            if restart_needed:
                log("auto-update: restarting worker to load the updated code/voices")
                self._set_status(state="restarting")
                self.on_restart()
        except Exception as exc:  # noqa: BLE001
            log(f"auto-update check failed: {exc!r}")
            self._set_status(state="error", error=repr(exc))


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

        self.telemetry = WorkerTelemetry()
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

    def synthesize(self, text: str, lang: str, speed: float = 1.0, meta: dict | None = None) -> tuple[bytes, float]:
        if lang not in self.voices:
            raise ValueError(f"unsupported language: {lang!r} (use ru or en)")
        text = (text or "").strip()
        if not text:
            raise ValueError("empty text")
        if len(text) > 1500:
            raise ValueError("text chunk is too long (max 1500 characters); split it on the client")
        # Wait for the GPU without counting idle time against the request that is queued.
        with self.lock:
            started = self.telemetry.begin(lang, text, speed, meta)
            try:
                wav = self._tts_raw(text, lang, speed)
            except Exception as exc:
                self.telemetry.fail(lang, text, speed, started, time.time() - started, meta, repr(exc))
                raise
            synth_s = time.time() - started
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
            self.telemetry.finish(lang, text, speed, started, dur, synth_s, meta)
        log(f"synth {lang} {len(text)} chars -> {dur:.1f}s in {synth_s:.1f}s")
        return buf.getvalue(), dur


def gpu_snapshot(engine: XttsEngine) -> dict | None:
    """Return best-effort GPU memory information for the dashboard (never raises)."""
    if not str(engine.device).startswith("cuda"):
        return None
    try:
        torch = engine.torch
        if not torch.cuda.is_available():
            return None
        idx = torch.cuda.current_device()
        free_bytes, total_bytes = torch.cuda.mem_get_info(idx)
        props = torch.cuda.get_device_properties(idx)
        return {
            "name": torch.cuda.get_device_name(idx),
            "total_bytes": int(total_bytes),
            "free_bytes": int(free_bytes),
            "used_bytes": int(total_bytes - free_bytes),
            "allocated_bytes": int(torch.cuda.memory_allocated(idx)),
            "reserved_bytes": int(torch.cuda.memory_reserved(idx)),
            "compute_capability": f"{props.major}.{props.minor}",
        }
    except Exception as exc:  # noqa: BLE001
        return {"error": repr(exc)}


class Handler(BaseHTTPRequestHandler):
    server_version = "LidaGidTTS/1.1"
    protocol_version = "HTTP/1.1"
    engine: XttsEngine = None  # type: ignore[assignment]
    updater: AutoUpdater | None = None
    DASHBOARD_ASSETS = {
        "/": ("index.html", "text/html; charset=utf-8"),
        "/index.html": ("index.html", "text/html; charset=utf-8"),
        "/dashboard.css": ("dashboard.css", "text/css; charset=utf-8"),
        "/dashboard.js": ("dashboard.js", "text/javascript; charset=utf-8"),
    }

    def log_message(self, fmt: str, *args) -> None:
        return

    def _send(self, status: int, body: bytes, content_type: str, extra: dict | None = None) -> None:
        self.send_response(status)
        self.send_header("Content-Type", content_type)
        self.send_header("Content-Length", str(len(body)))
        self.send_header("Connection", "close")
        self.send_header("X-Content-Type-Options", "nosniff")
        for k, v in (extra or {}).items():
            self.send_header(k, str(v))
        self.end_headers()
        self.wfile.write(body)

    def _json(self, status: int, obj: dict) -> None:
        self._send(status, json.dumps(obj, ensure_ascii=False).encode("utf-8"), "application/json; charset=utf-8",
                   {"Cache-Control": "no-store"})

    def _health(self) -> dict:
        return {
            "status": "ok",
            "engine": "xtts_v2",
            "model": MODEL_NAME,
            "device": self.engine.device,
            "sample_rate": self.engine.sample_rate,
            "languages": list(self.engine.voices.keys()),
        }

    def _dashboard_payload(self) -> dict:
        now = time.time()
        telemetry = self.engine.telemetry.snapshot()
        version = ""
        try:
            version = (HERE / "version.txt").read_text(encoding="utf-8").strip()
        except OSError:
            pass
        service = self._health()
        service.update({
            "version": version,
            "started_at": telemetry["started_at"],
            "uptime_s": round(max(0.0, now - telemetry["started_at"]), 1),
            "auto_update": bool(self.updater is not None),
        })
        update = self.updater.snapshot() if self.updater is not None else {
            "enabled": False, "state": "disabled", "local_version": version,
        }
        return {
            "service": service,
            "update": update,
            "gpu": gpu_snapshot(self.engine),
            "telemetry": telemetry,
            "batch": {"received_at": telemetry["batch_received_at"], "state": telemetry["batch"]}
            if telemetry["batch"] is not None else None,
            "server_time": now,
        }

    def _read_json(self, max_bytes: int) -> dict:
        length = int(self.headers.get("Content-Length", "0") or "0")
        if length < 0 or length > max_bytes:
            raise ValueError("request body is too large")
        raw = self.rfile.read(length) if length > 0 else b"{}"
        data = json.loads(raw.decode("utf-8"))
        if not isinstance(data, dict):
            raise ValueError("JSON object expected")
        return data

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path == "/health":
            self._json(200, self._health())
            return
        if path == "/api/dashboard":
            self._json(200, self._dashboard_payload())
            return
        if path in self.DASHBOARD_ASSETS:
            filename, content_type = self.DASHBOARD_ASSETS[path]
            asset = DASHBOARD_DIR / filename
            try:
                body = asset.read_bytes()
            except OSError:
                if path not in ("/", "/index.html"):
                    self._json(404, {"error": "dashboard asset not found"})
                    return
                text = ("LidaGid TTS worker is running.\n"
                        "GET /health — status\n"
                        "GET /api/dashboard — full telemetry\n"
                        "POST /synthesize — JSON {text, language: 'ru'|'en', speed?: 1.0} -> audio/wav\n")
                self._send(200, text.encode("utf-8"), "text/plain; charset=utf-8")
                return
            self._send(200, body, content_type, {"Cache-Control": "no-store"})
            return
        self._json(404, {"error": "not found"})

    def do_POST(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path == "/api/batch":
            try:
                data = self._read_json(MAX_BATCH_BODY)
                self.engine.telemetry.set_batch(data)
                self._json(200, {"ok": True, "received_at": time.time()})
            except Exception as exc:  # noqa: BLE001
                self._json(400, {"error": str(exc)})
            return
        if path != "/synthesize":
            self._json(404, {"error": "not found"})
            return
        try:
            data = self._read_json(100 * 1024)
            text = str(data.get("text", ""))
            lang = str(data.get("language", "")).lower()
            speed = float(data.get("speed", 1.0) or 1.0)
            meta = data.get("job") if isinstance(data.get("job"), dict) else None
            wav, dur = self.engine.synthesize(text, lang, speed, meta)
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
    Handler.updater = None
    server = ThreadingHTTPServer((args.host, args.port), Handler)
    if args.auto_update:
        def _restart() -> None:
            time.sleep(1.5)
            os._exit(1)

        Handler.updater = AutoUpdater(HERE, args.update_interval, engine.lock, _restart)
        Handler.updater.start()
        log(f"auto-update enabled (every {args.update_interval}s)")
    print("=" * 64, flush=True)
    print("READY — XTTS-v2 worker is listening. Send this URL to the laptop:", flush=True)
    ips = lan_ips()
    for ip in ips:
        print(f"   http://{ip}:{args.port}", flush=True)
    print(f"Dashboard: http://{ips[0]}:{args.port}/", flush=True)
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
