# Local test server for the AvRack site: like "python -m http.server", but tells browsers
# never to cache, so phones/tablets testing on the LAN always get the latest files.
import http.server, functools, sys

class NoCache(http.server.SimpleHTTPRequestHandler):
    extensions_map = {**http.server.SimpleHTTPRequestHandler.extensions_map,
                      ".webmanifest": "application/manifest+json", ".svg": "image/svg+xml"}
    def end_headers(self):
        self.send_header("Cache-Control", "no-store, max-age=0")
        super().end_headers()

root = sys.argv[1]
port = int(sys.argv[2]) if len(sys.argv) > 2 else 8080
http.server.ThreadingHTTPServer(("0.0.0.0", port), functools.partial(NoCache, directory=root)).serve_forever()
