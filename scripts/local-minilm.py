"""Serve a preinstalled all-MiniLM-L6-v2 snapshot over loopback."""
import argparse
import json
import os
from http.server import BaseHTTPRequestHandler, HTTPServer
from pathlib import Path

MODEL = "minilm-l6-v2-offline-v1"
SNAPSHOT_REVISION = "1110a243fdf4706b3f48f1d95db1a4f5529b4d41"
MAX_BODY = 512 * 1024


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("snapshot", type=Path)
    parser.add_argument("--port", type=int, default=8123)
    args = parser.parse_args()
    snapshot = args.snapshot.resolve(strict=True)
    if snapshot.name != SNAPSHOT_REVISION:
        parser.error("Use the pinned all-MiniLM-L6-v2 snapshot revision " + SNAPSHOT_REVISION)
    os.environ["HF_HUB_OFFLINE"] = "1"
    from sentence_transformers import SentenceTransformer

    encoder = SentenceTransformer(str(snapshot), device="cpu", local_files_only=True, trust_remote_code=False)
    if encoder.get_sentence_embedding_dimension() != 384:
        parser.error("The configured snapshot must produce 384-dimensional MiniLM embeddings")

    class Handler(BaseHTTPRequestHandler):
        def log_message(self, *_):
            pass

        def do_POST(self):
            if self.path != "/embed":
                return self.send_error(404)
            try:
                size = int(self.headers.get("Content-Length", "0"))
                if not 0 < size <= MAX_BODY:
                    raise ValueError()
                request = json.loads(self.rfile.read(size))
                inputs = request["inputs"]
                if request["model"] != MODEL or not isinstance(inputs, list) or not 1 <= len(inputs) <= 32:
                    raise ValueError()
                if any(not isinstance(item, str) or not item.strip() or len(item) > 12000 for item in inputs):
                    raise ValueError()
            except (ValueError, KeyError, TypeError):
                return self.send_error(400, "Invalid embedding input")
            try:
                vectors = encoder.encode(inputs, normalize_embeddings=True, show_progress_bar=False)
                body = json.dumps({"model": MODEL, "vectors": vectors.tolist()}, allow_nan=False).encode()
            except Exception:
                return self.send_error(503, "Embedding unavailable")
            self.send_response(200)
            self.send_header("Content-Type", "application/json")
            self.send_header("Content-Length", str(len(body)))
            self.end_headers()
            self.wfile.write(body)

    with HTTPServer(("127.0.0.1", args.port), Handler) as server:
        server.serve_forever()


if __name__ == "__main__":
    main()
