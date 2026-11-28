#!/usr/bin/env python3
"""Local server: the static site plus its two functions, /api/genmap (a new map) and /api/draft (nova's pick order).
Run from the repo root: python3 site/scripts/dev_server.py [port]"""
import functools
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer

SITE = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sys.path.insert(0, os.path.join(SITE, "api"))
import draft  # noqa: E402
import genmap  # noqa: E402


class Handler(SimpleHTTPRequestHandler):
    def do_GET(self):
        if self.path.startswith("/api/genmap"):
            return genmap.handler.do_GET(self)
        if self.path.startswith("/api/draft"):
            return draft.handler.do_GET(self)
        return super().do_GET()

    def _send(self, code, obj, cache="no-store"):
        draft.handler._send(self, code, obj, cache)

    def end_headers(self):  # never let the browser keep a stale page, script or stylesheet while developing
        if not self.path.startswith("/api/"):
            self.send_header("Cache-Control", "no-cache")
        super().end_headers()


if __name__ == "__main__":
    port = int(sys.argv[1]) if len(sys.argv) > 1 else 8000
    print(f"http://localhost:{port}")
    ThreadingHTTPServer(("127.0.0.1", port), functools.partial(Handler, directory=SITE)).serve_forever()
