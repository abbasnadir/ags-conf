# Stands for greetd, which checks passwords and starts desktops. Writes down what it was asked.
import json, os, socket, struct, threading

PATH = "/tmp/greetd.sock"
if os.path.exists(PATH): os.unlink(PATH)
server = socket.socket(socket.AF_UNIX); server.bind(PATH); server.listen()

def answer(request, state):
    kind = request["type"]
    message = lambda how, text: {"type": "auth_message", "auth_message_type": how, "auth_message": text}
    if kind == "create_session":
        state.clear(); state["user"] = request["username"]
        return message("secret", "Password: ")
    if kind == "post_auth_message_response":
        text = request.get("response")
        if state.get("next") == "code": return {"type": "success"} if text == "123456" else {"type": "error", "error_type": "auth_error", "description": "no"}
        if state.get("next") == "note": state["next"] = "code"; return message("visible", "Code: ")
        if text == "broken": return {"type": "error", "error_type": "error", "description": "the disk is full"}
        if text == "gone": return None
        if text != "right": return {"type": "error", "error_type": "auth_error", "description": "no"}
        # The second user also needs a code.
        if state["user"] == "second": state["next"] = "note"; return message("info", "Look at your phone")
    if kind == "start_session" and "old-desktop" in request["cmd"]: return {"type": "error", "error_type": "error", "description": "old-desktop can't be started"}
    return {"type": "success"}

def serve(client):
    state = {}
    while header := client.recv(4, socket.MSG_WAITALL):
        request = json.loads(client.recv(struct.unpack("=I", header)[0], socket.MSG_WAITALL))
        with open("/tmp/calls.log", "a") as f: f.write(f"greetd {json.dumps(request)}\n")
        reply = answer(request, state)
        if reply is None: break
        data = json.dumps(reply).encode()
        client.sendall(struct.pack("=I", len(data)) + data)
    client.close()

while True: threading.Thread(target=serve, args=(server.accept()[0],), daemon=True).start()
