# Stands for the internet: an AI for the chat in the ways of Ollama and OpenAI, and files for styles. Writes down what was asked.
import json, time
from http.server import BaseHTTPRequestHandler, ThreadingHTTPServer

# A website that is too wide for the chat and asks for the microphone
PAGE = """<title>Fake chatbot</title><body style="margin:0"><div style="width:900px;height:50px">Hello</div><script>
navigator.mediaDevices?.getUserMedia({ audio: true }).then(() => document.title = "allowed", () => document.title = "denied")
</script>"""

class Web(BaseHTTPRequestHandler):
    def log_message(self, *_): pass
    def send(self, text, kind="application/json", status=200):
        data = text if isinstance(text, bytes) else text.encode()
        self.send_response(status); self.send_header("Content-Type", kind); self.send_header("Content-Length", str(len(data))); self.end_headers()
        self.wfile.write(data)
    def note(self, body=""):
        with open("/tmp/web-calls.log", "a") as f: f.write(json.dumps([self.command, self.path, body]) + "\n")
    def do_GET(self):
        self.note()
        if self.path == "/api/tags": return self.send(json.dumps({"models": [{"name": "tiny:1b"}, {"name": "big:7b"}]}))
        if self.path.endswith("/models"): return self.send(json.dumps({"data": [{"id": "gpt-test"}]}))
        # What can go wrong with files
        ways = {"/round.css": "/round.css", "/there.css": "a.css", "/mail.css": "mailto:me@a.b"}
        if self.path in ways:
            self.send_response(302); self.send_header("Location", ways[self.path]); self.send_header("Content-Length", "0"); return self.end_headers()
        if self.path == "/empty.css": return self.send("")
        if self.path == "/page.css": return self.send("  <!DOCTYPE html><p>Log in", "text/html")
        if self.path == "/broken.css": return self.send("oops", status=503)
        if self.path == "/huge.css": return self.send("/* */" * 1100000)
        if self.path == "/page.png": return self.send("<html>", "text/html")
        if self.path == "/page.ttf": return self.send("<html>", "text/html")
        if self.path == "/font.ttf": return self.send(b"\0\x01\0\0 font")
        if self.path == "/moved.css":
            self.send_response(302); self.send_header("Location", "http://localhost:11434/a.css"); self.send_header("Content-Length", "0"); return self.end_headers()
        if self.path.endswith(".css"): return self.send(".clock { color: red; }", "text/css")
        if self.path.endswith(".png"): return self.send(open("/src/assets/themes/panda/pictures/leaves-2.png", "rb").read(), "image/png")
        if self.path.startswith("/page"): return self.send(PAGE, "text/html")
        if self.path == "/file.pdf":
            self.send_response(200); self.send_header("Content-Disposition", 'attachment; filename="notes.pdf"'); self.send_header("Content-Length", "4"); self.end_headers()
            return self.wfile.write(b"%PDF")
        self.send("not here", "text/plain", 404)
    def do_POST(self):
        body = self.rfile.read(int(self.headers.get("Content-Length") or 0)).decode()
        self.note(body)
        question = json.loads(body)["messages"][-1]["content"]
        if "fail please" in question: return self.send(json.dumps({"error": {"message": "the model is tired"}}), status=500)
        if "breaks off" in question:
            self.send_response(200); self.send_header("Content-Length", "5000"); self.end_headers()
            self.wfile.write(b'{"message": {"content": "The beginning"}}\n'); self.wfile.flush(); self.connection.shutdown(2); return
        if "gives up" in question: return self.send('not JSON\n\n{"message": {"content": "Half"}}\r\n{"error": "out of memory"}\n{"message": {"content": "never"}}\n')
        if "says nothing" in question: return self.send('{"message": {"content": ""}, "done": true}\n')
        if "without an end" in question: return self.send('data: {"choices": [{"delta": {"content": "all of it"}}]}')
        if "takes long" in question: time.sleep(3)
        if "slow error" in question:
            try: self.send_response(500); self.send_header("Content-Length", "9"); self.end_headers(); self.wfile.write(b"oh"); self.wfile.flush(); time.sleep(3); self.wfile.write(b"no")
            except OSError: pass
            return
        if "passed on" in question:
            self.send_response(307); self.send_header("Location", "http://localhost:11434/elsewhere"); self.send_header("Content-Length", "0"); return self.end_headers()
        if "no-thoughts" in body and '"think":true' in body: return self.send(json.dumps({"error": "this model does not support thinking"}), status=400)
        if "answer slowly" in question:
            self.send_response(200); self.end_headers()
            try:
                for n in range(100): self.wfile.write(json.dumps({"message": {"content": f"{n} "}}).encode() + b"\n"); self.wfile.flush(); time.sleep(0.1)
            except OSError: pass
            return
        thoughts = [json.dumps({"message": {"thinking": "Let me **see**"}, "done": False}) + "\n"] if '"think":true' in body else []
        words = ["Hello", " **world**", "\n\n```py\nprint(1)\n```\n"]
        if self.path == "/api/chat":
            return self.send("".join(thoughts) + "".join(json.dumps({"message": {"role": "assistant", "content": w}, "done": False}) + "\n" for w in words) + json.dumps({"message": {"content": ""}, "done": True}) + "\n", "application/x-ndjson")
        self.send("".join("data: " + json.dumps({"choices": [{"delta": {"content": w}}]}) + "\n\n" for w in words) + "data: [DONE]\n\n", "text/event-stream")

ThreadingHTTPServer(("127.0.0.1", 11434), Web).serve_forever()
