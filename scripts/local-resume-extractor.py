"""Loopback-only PDF text extraction for synthetic staging resumes; no OCR or network."""
import base64
import io
import json
from http.server import BaseHTTPRequestHandler, HTTPServer
from pypdf import PdfReader


class Handler(BaseHTTPRequestHandler):
    def log_message(self, *_):
        pass  # Do not log document content or request bodies.

    def do_POST(self):
        try:
            length = int(self.headers.get('Content-Length', '0'))
            if self.path != '/extract' or not 0 < length <= 7 * 1024 * 1024:
                raise ValueError()
            payload = json.loads(self.rfile.read(length))
            if set(payload) != {'base64', 'mimeType'} or payload['mimeType'] != 'application/pdf':
                raise ValueError()
            content = base64.b64decode(payload['base64'], validate=True)
            if not content.startswith(b'%PDF-') or len(content) > 5 * 1024 * 1024:
                raise ValueError()
            reader = PdfReader(io.BytesIO(content), strict=True)
            if reader.is_encrypted or not 0 < len(reader.pages) <= 100:
                raise ValueError()
            parts = []
            size = 0
            for page in reader.pages:
                text = page.extract_text() or ''
                size += len(text) + 1
                if size > 76800:
                    raise ValueError()
                parts.append(text)
            text = '\n'.join(parts).strip()
            if not text:
                raise ValueError()
            body = json.dumps({'text': text}).encode('utf-8')
            self.send_response(200)
            self.send_header('Content-Type', 'application/json')
            self.send_header('Content-Length', str(len(body)))
            self.end_headers()
            self.wfile.write(body)
        except Exception:
            self.send_error(422, 'Readable PDF text unavailable')


if __name__ == '__main__':
    HTTPServer(('127.0.0.1', 8124), Handler).serve_forever()
