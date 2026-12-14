#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Local dashboard for the LidaGid XTTS-v2 narration pipeline.

Serves the dashboard UI from tools/remote-tts/dashboard/ on http://127.0.0.1:8766
and exposes GET /api/dashboard with a merged view of:
  * live batch progress written by tools/tts-remote.py (state JSON);
  * health / telemetry of the GPU worker (new workers expose /api/dashboard,
    older ones are queried through /health and still shown as online).

Only the Python standard library is required. Run from the repository root:
    python tools/tts-dashboard.py --server http://192.168.100.14:8765
"""
from __future__ import annotations

import argparse
import json
import os
import threading
import time
import urllib.error
import urllib.request
import webbrowser
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path

TOOLS_DIR = Path(__file__).resolve().parent
DASHBOARD_DIR = TOOLS_DIR / "remote-tts" / "dashboard"


def default_state_path() -> Path:
    override = os.environ.get("LIDAGID_TTS_STATE")
    if override:
        return Path(override)
    base = os.environ.get("LOCALAPPDATA") or os.environ.get("XDG_STATE_HOME")
    if base:
        return Path(base) / "LidaGidTTS" / "progress.json"
    return Path.home() / ".local" / "state" / "LidaGidTTS" / "progress.json"


def read_state(path: Path) -> dict | None:
    try:
        if path.stat().st_size > 4 * 1024 * 1024:
            return None
        data = json.loads(path.read_text(encoding="utf-8"))
        return data if isinstance(data, dict) else None
    except (OSError, ValueError):
        return None


def get_json(url: str, timeout: float) -> dict:
    req = urllib.request.Request(url, headers={"Accept": "application/json", "User-Agent": "LidaGidTTS-dashboard/1.0"})
    with urllib.request.urlopen(req, timeout=timeout) as res:
        data = json.loads(res.read().decode("utf-8"))
    if not isinstance(data, dict):
        raise ValueError("worker returned a non-object JSON response")
    return data


def fetch_worker(server: str) -> tuple[dict | None, str]:
    """Return (payload, api_mode). Never raises: an offline worker returns (None, 'offline')."""
    base = server.rstrip("/")
    try:
        data = get_json(base + "/api/dashboard", timeout=1.6)
        if isinstance(data.get("service"), dict):
            return data, "telemetry"
    except Exception:  # noqa: BLE001 - 404 on older workers falls through to /health
        pass
    try:
        health = get_json(base + "/health", timeout=1.4)
        if health.get("status") != "ok":
            return None, "offline"
        service = {
            "status": "ok", "engine": health.get("engine", "xtts_v2"), "model": health.get("model", ""),
            "device": health.get("device", ""), "sample_rate": health.get("sample_rate"),
            "languages": health.get("languages", []), "version": "", "started_at": None,
            "uptime_s": None, "auto_update": False,
        }
        return {
            "service": service,
            "update": {"enabled": None, "state": "unavailable"},
            "gpu": None, "telemetry": None, "batch": None,
            "server_time": time.time(), "api_mode": "basic",
        }, "basic"
    except Exception:  # noqa: BLE001
        return None, "offline"


def offline_payload(state: dict | None) -> dict:
    worker = (state or {}).get("worker") if isinstance((state or {}).get("worker"), dict) else {}
    return {
        "service": {
            "status": "offline", "engine": worker.get("engine", "xtts_v2"), "model": worker.get("model", "XTTS-v2"),
            "device": worker.get("device", ""), "sample_rate": worker.get("sample_rate"),
            "languages": worker.get("languages", []), "version": "", "started_at": None,
            "uptime_s": None, "auto_update": False,
        },
        "update": {"enabled": None, "state": "unavailable"},
        "gpu": None, "telemetry": None, "batch": None, "server_time": time.time(), "api_mode": "offline",
    }


class DashboardHandler(BaseHTTPRequestHandler):
    server_version = "LidaGidDashboard/1.0"
    protocol_version = "HTTP/1.1"
    state_path: Path = Path()
    worker_url: str = "http://127.0.0.1:8765"
    assets = {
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
        body = json.dumps(obj, ensure_ascii=False).encode("utf-8")
        self._send(status, body, "application/json; charset=utf-8", {"Cache-Control": "no-store"})

    def do_GET(self) -> None:  # noqa: N802
        path = self.path.split("?", 1)[0]
        if path == "/api/healthz":
            self._json(200, {"status": "ok", "time": time.time()})
            return
        if path == "/api/dashboard":
            state = read_state(self.state_path)
            remote, mode = fetch_worker(self.worker_url)
            now = time.time()
            payload = remote if remote is not None else offline_payload(state)
            payload.setdefault("update", {"enabled": None, "state": "unavailable"})
            payload.setdefault("gpu", None)
            payload.setdefault("telemetry", None)
            payload["server_time"] = now
            local_at = float(state.get("updated_at") or 0) if state else 0.0
            remote_batch = payload.get("batch")
            remote_at = float(remote_batch.get("received_at") or 0) if isinstance(remote_batch, dict) else 0.0
            if state is not None and local_at >= remote_at:
                payload["batch"] = {"source": "local", "received_at": local_at, "state": state}
            payload["dashboard"] = {
                "mode": "local-proxy", "worker_api": mode, "worker_url": self.worker_url,
                "state_file": str(self.state_path), "state_age_s": round(now - local_at, 1) if state else None,
            }
            self._json(200, payload)
            return
        if path in self.assets:
            filename, ctype = self.assets[path]
            try:
                body = (DASHBOARD_DIR / filename).read_bytes()
            except OSError:
                self._json(404, {"error": "dashboard asset not found", "expected": str(DASHBOARD_DIR / filename)})
                return
            self._send(200, body, ctype, {"Cache-Control": "no-store"})
            return
        self._json(404, {"error": "not found"})


def main() -> int:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--host", default="127.0.0.1", help="bind address (default: localhost only)")
    parser.add_argument("--port", type=int, default=8766)
    parser.add_argument("--server", default=None, help="XTTS worker URL (default: --state file's server, env LIDAGID_TTS_URL, or http://127.0.0.1:8765)")
    parser.add_argument("--state-file", default=str(default_state_path()), help="progress JSON written by tools/tts-remote.py")
    parser.add_argument("--open", action="store_true", help="open the dashboard in the default browser")
    args = parser.parse_args()

    state_path = Path(args.state_file)
    state = read_state(state_path)
    worker_url = args.server or os.environ.get("LIDAGID_TTS_URL") or (state or {}).get("server") or "http://127.0.0.1:8765"
    DashboardHandler.state_path = state_path
    DashboardHandler.worker_url = worker_url.rstrip("/")
    try:
        server = ThreadingHTTPServer((args.host, args.port), DashboardHandler)
    except OSError as exc:
        print(f"cannot start dashboard on {args.host}:{args.port}: {exc}", flush=True)
        return 2
    url = f"http://{args.host}:{args.port}/"
    print("=" * 64, flush=True)
    print("LidaGid TTS dashboard is running:", flush=True)
    print(f"   {url}", flush=True)
    print(f"   worker: {DashboardHandler.worker_url}", flush=True)
    print(f"   state:  {state_path}", flush=True)
    print("=" * 64, flush=True)
    if args.open:
        threading.Timer(0.6, lambda: webbrowser.open(url)).start()
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nstopping", flush=True)
    finally:
        server.server_close()
    return 0


if __name__ == "__main__":
    raise SystemExit(main())
