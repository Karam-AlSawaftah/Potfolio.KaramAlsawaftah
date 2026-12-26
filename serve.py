"""Local preview: python3 serve.py, then open http://localhost:5500

Like `python3 -m http.server`, but it copes with a browser asking for many files
at once (the plain one drops some of them) and never lets it keep old copies.
"""
import os
import sys
from http.server import SimpleHTTPRequestHandler, ThreadingHTTPServer


class Handler(SimpleHTTPRequestHandler):
    def end_headers(self):
        self.send_header("Cache-Control", "no-store")
        super().end_headers()


class Server(ThreadingHTTPServer):
    request_queue_size = 128


os.chdir(os.path.dirname(os.path.abspath(__file__)))
port = int(sys.argv[1]) if len(sys.argv) > 1 else 5500
print(f"http://localhost:{port}")
Server(("localhost", port), Handler).serve_forever()
