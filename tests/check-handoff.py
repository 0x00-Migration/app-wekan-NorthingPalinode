"""Exercise the real installed Meteor API via two private routes; never use a user's profile."""
import http.client
import json
import secrets
import socket
import sys
from pathlib import Path

mode, socket_name, state_name = sys.argv[1:]
state_path = Path(state_name)
state = json.loads(state_path.read_text()) if state_path.exists() else {}

def api(method, path, body=None, auth=True):
    connection = http.client.HTTPConnection("acde.local", timeout=12)
    sock = socket.socket(socket.AF_UNIX, socket.SOCK_STREAM)
    sock.settimeout(12)
    try:
        sock.connect(socket_name)
        connection.sock = sock
        headers = {"Content-Type": "application/json"}
        if auth:
            headers["Authorization"] = "Bearer " + state["token"]
        connection.request(method, path, json.dumps(body) if body is not None else None, headers)
        response = connection.getresponse()
        data = response.read()
        if response.status not in (200, 201):
            raise RuntimeError(f"{method} {path} returned {response.status}")
        return json.loads(data)
    finally:
        connection.close()
        sock.close()

if mode == "seed":
    username = "check" + secrets.token_hex(5)
    creds = {"username": username, "password": secrets.token_urlsafe(25)}
    api("POST", "/users/register", dict(creds, email=username + "@example.invalid"), auth=False)
    state["token"] = api("POST", "/users/login", creds, auth=False)["token"]
    b = api("POST", "/api/boards", {"title": "Handoff proof", "permission": "private"})
    state["board"], state["lane"] = b["_id"], b["defaultSwimlaneId"]
    state["list"] = api("POST", "/api/boards/" + state["board"] + "/lists",
                        {"title": "Test list", "swimlaneId": state["lane"]})["_id"]
base = "/api/boards/{board}/lists/{list}/cards".format_map(state)
def cards():
    return {row["_id"]: row["title"] for row in api("GET", base)}
def add(title):
    return api("POST", base, {"title": title, "swimlaneId": state["lane"]})["_id"]

if mode == "seed":
    state["before"] = add("Before handoff")
elif mode == "peer":
    assert cards()[state["before"]] == "Before handoff"
elif mode == "takeover":
    assert cards()[state["before"]] == "Before handoff"
    state["after"] = add("After handoff")
    assert cards()[state["after"]] == "After handoff"
elif mode == "restart":
    rows = cards()
    assert rows[state["before"]] == "Before handoff" and rows[state["after"]] == "After handoff"
else:
    raise ValueError(mode)
if mode in ("seed", "takeover"):
    state_path.write_text(json.dumps(state))
    state_path.chmod(0o600)
print("PASS real packaged board API:", mode)
