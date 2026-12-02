#!/usr/bin/env python3
# -*- coding: utf-8 -*-
"""Local helper server for the LidaGid visual editor.

Run from the repository root:
    python tools/editor_server.py

Open:
    http://localhost:8099/?edit=1

The server serves the site and accepts design drafts from the editor.
Drafts are written to tools/.tmp/ (ignored by git).
"""

from __future__ import annotations

import argparse
import html
import json
import os
import sys
from datetime import datetime
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer
from pathlib import Path
from urllib.parse import urlparse

try:
    sys.stdout.reconfigure(encoding="utf-8")
    sys.stderr.reconfigure(encoding="utf-8")
except Exception:
    pass

ROOT = Path(__file__).resolve().parent.parent
OUT = ROOT / "tools" / ".tmp"
MAX_BODY = 40 * 1024 * 1024


def now_iso() -> str:
    return datetime.now().astimezone().isoformat(timespec="seconds")


def stamp() -> str:
    return datetime.now().strftime("%Y%m%d-%H%M%S")


def build_preview_html(data: dict) -> str:
    lang = html.escape(str(data.get("lang") or "be"), quote=True)
    title = html.escape(str(data.get("title") or "LidaGid — draft"), quote=True)
    body_class = html.escape(str(data.get("bodyClass") or ""), quote=True)
    content = str(data.get("html") or "")
    saved = html.escape(str(data.get("savedAt") or now_iso()), quote=True)
    route = html.escape(str(data.get("route") or "#/"), quote=True)
    return f"""<!doctype html>
<html lang="{lang}">
<head>
  <meta charset="UTF-8" />
  <meta name="viewport" content="width=device-width, initial-scale=1.0, viewport-fit=cover" />
  <base href="/" />
  <title>{title} — draft</title>
  <link rel="stylesheet" href="/css/normalize.css" />
  <link rel="stylesheet" href="/css/style.css" />
  <link rel="stylesheet" href="https://unpkg.com/leaflet@1.9.4/dist/leaflet.css" />
  <link rel="preconnect" href="https://fonts.googleapis.com" />
  <link rel="preconnect" href="https://fonts.gstatic.com" crossorigin />
  <link href="https://fonts.googleapis.com/css2?family=Lora:wght@500;700&family=Roboto:ital,wght@0,300;0,400;0,500;0,700;0,900;1,400&display=swap" rel="stylesheet" />
  <style>
    .draft-stamp {{
      position: fixed; right: 12px; bottom: 12px; z-index: 99999;
      padding: 5px 9px; border-radius: 999px;
      background: #1b1512; color: #e0a45e; border: 1px solid rgba(224,164,94,.45);
      font: 600 11px/1.2 system-ui, sans-serif; letter-spacing: .04em;
      pointer-events: none; opacity: .9;
    }}
  </style>
</head>
<body class="{body_class}">
{content}
<div class="draft-stamp">DRAFT · {route} · {saved}</div>
</body>
</html>
"""


def short(value, limit: int = 180) -> str:
    text = "" if value is None else str(value).replace("\n", " ").strip()
    return text if len(text) <= limit else text[: limit - 1] + "…"


def build_markdown(data: dict, json_name: str, html_name: str) -> str:
    ops = data.get("operations") or []
    lines = [
        "# LidaGid — чарнавік дызайну",
        "",
        f"- URL: {data.get('url', '')}",
        f"- Маршрут: {data.get('route', '')}",
        f"- Мова: {data.get('lang', '')}",
        f"- Экран: {data.get('viewport', {}).get('width')}×{data.get('viewport', {}).get('height')}",
        f"- Захавана: {data.get('savedAt', '')}",
        f"- JSON: `tools/.tmp/{json_name}`",
        f"- HTML: `tools/.tmp/{html_name}`",
    ]
    note = (data.get("note") or "").strip()
    if note:
        lines += ["", "## Каментар аўтара", "", note]
    lines += ["", "## Аперацыі", ""]
    if not ops:
        lines.append("_Змен няма — захаваны толькі здымак старонкі._")
    for index, op in enumerate(ops, 1):
        kind = op.get("op", "?")
        path = op.get("path", "")
        label = op.get("label", "")
        if kind == "style":
            change = f"`{op.get('prop', '')}`: `{op.get('before', '') or 'auto'}` → `{op.get('after', '') or 'auto'}`"
        elif kind == "style-all":
            change = f"усе інлайн-стылі: `{short(op.get('before', ''), 80) or '—'}` → `{short(op.get('after', ''), 80) or '—'}`"
        elif kind == "text":
            change = f"тэкст: «{short(op.get('before', ''), 90)}» → «{short(op.get('after', ''), 90)}»"
        elif kind == "move":
            change = f"перанос: {op.get('from', '?')} → {op.get('to', '?')} ({op.get('before', '')})"
        elif kind == "delete":
            change = f"выдалена: `{short(op.get('html', ''), 120)}`"
        elif kind == "duplicate":
            change = "створана копія элемента"
        elif kind == "hide":
            change = "элемент схаваны"
        elif kind == "show":
            change = "элемент вернуты"
        else:
            change = short(json.dumps(op, ensure_ascii=False), 200)
        lines.append(f"{index}. **{kind}** `{short(path, 140)}` — {change}")
        if label and label not in path:
            lines.append(f"   - {short(label, 140)}")
    lines += [
        "",
        "## Як выкарыстоўваць",
        "",
        "Пакажыце гэты файл AI разам з запытам: «перанясі праўкі з design-draft.json у код».",
        f"HTML-здымак: `tools/.tmp/{html_name}` (адкрыйце праз лакальны сервер).",
        "",
    ]
    return "\n".join(lines)


class EditorHandler(SimpleHTTPRequestHandler):
    def __init__(self, *args, **kwargs):
        super().__init__(*args, directory=str(ROOT), **kwargs)

    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        self.send_header("Pragma", "no-cache")
        super().end_headers()

    def _send_json(self, status: int, payload: dict):
        body = json.dumps(payload, ensure_ascii=False, indent=1).encode("utf-8")
        self.send_response(status)
        self.send_header("Content-Type", "application/json; charset=utf-8")
        self.send_header("Content-Length", str(len(body)))
        self.end_headers()
        self.wfile.write(body)

    def do_GET(self):
        path = urlparse(self.path).path
        if path == "/__editor/ping":
            self._send_json(200, {"ok": True, "root": str(ROOT), "draftDir": str(OUT)})
            return
        if path == "/__editor/last":
            latest = OUT / "design-draft.json"
            if latest.exists():
                self.send_response(200)
                body = latest.read_bytes()
                self.send_header("Content-Type", "application/json; charset=utf-8")
                self.send_header("Content-Length", str(len(body)))
                self.end_headers()
                self.wfile.write(body)
            else:
                self._send_json(404, {"ok": False, "error": "no drafts yet"})
            return
        super().do_GET()

    def do_POST(self):
        path = urlparse(self.path).path
        if path != "/__editor/save":
            self._send_json(404, {"ok": False, "error": "unknown endpoint"})
            return
        try:
            length = int(self.headers.get("Content-Length") or "0")
            if length <= 0 or length > MAX_BODY:
                raise ValueError("invalid body size")
            raw = self.rfile.read(length)
            data = json.loads(raw.decode("utf-8"))
            if not isinstance(data, dict):
                raise ValueError("body must be an object")
        except Exception as exc:
            self._send_json(400, {"ok": False, "error": str(exc)})
            return

        OUT.mkdir(parents=True, exist_ok=True)
        stamp_value = stamp()
        json_name = "design-draft.json"
        html_name = "design-draft.html"
        md_name = "design-draft.md"
        history_dir = OUT / "history"
        history_dir.mkdir(exist_ok=True)

        payload = dict(data)
        payload["savedAt"] = payload.get("savedAt") or now_iso()
        json_text = json.dumps(payload, ensure_ascii=False, indent=1)
        (OUT / json_name).write_text(json_text, encoding="utf-8")
        (history_dir / f"design-draft-{stamp_value}.json").write_text(json_text, encoding="utf-8")

        preview = build_preview_html(payload)
        (OUT / html_name).write_text(preview, encoding="utf-8")
        (history_dir / f"design-draft-{stamp_value}.html").write_text(preview, encoding="utf-8")

        markdown = build_markdown(payload, json_name, html_name)
        (OUT / md_name).write_text(markdown, encoding="utf-8")
        (history_dir / f"design-draft-{stamp_value}.md").write_text(markdown, encoding="utf-8")

        self._send_json(200, {
            "ok": True,
            "savedAt": payload["savedAt"],
            "jsonPath": f"tools/.tmp/{json_name}",
            "htmlPath": f"tools/.tmp/{html_name}",
            "mdPath": f"tools/.tmp/{md_name}",
            "historyDir": "tools/.tmp/history",
            "operations": len(payload.get("operations") or []),
        })


def main() -> None:
    parser = argparse.ArgumentParser(description="LidaGid visual editor server")
    parser.add_argument("--host", default="127.0.0.1", help="bind host (default: 127.0.0.1)")
    parser.add_argument("--port", type=int, default=8099, help="start port (default: 8099)")
    args = parser.parse_args()

    server = None
    port = args.port
    for candidate in range(args.port, args.port + 10):
        try:
            server = ThreadingHTTPServer((args.host, candidate), EditorHandler)
            port = candidate
            break
        except OSError:
            continue
    if server is None:
        raise SystemExit(f"Cannot bind ports {args.port}-{args.port + 9}")

    print(f"LidaGid editor:  http://localhost:{port}/?edit=1")
    print(f"Draft directory: {OUT}")
    print("Stop:            Ctrl+C")
    try:
        server.serve_forever()
    except KeyboardInterrupt:
        print("\nStopped.")
    finally:
        server.server_close()


if __name__ == "__main__":
    main()
