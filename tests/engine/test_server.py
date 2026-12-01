"""End-to-end through Flask + Socket.IO test clients."""
import pytest

from app import create_app
from app.extensions import rooms


_APP = create_app()  # the Socket.IO server is a module-level singleton: build it once


@pytest.fixture
def app():
    rooms.rooms.clear()
    return _APP



def test_pages_and_api(app):
    flask_app, _ = app
    http = flask_app.test_client()
    assert http.get("/").status_code == 200
    code = http.post("/api/rooms").get_json()["code"]
    assert http.get(f"/api/rooms/{code}").get_json()["exists"]
    assert http.get(f"/r/{code}").status_code == 200
    assert http.get(f"/r/{code.lower()}").status_code == 302
    assert http.get("/r/ZZZZ").status_code == 404
    assert http.get("/healthz").get_json() == {"ok": True, "rooms": 0}  # nobody connected yet


def test_full_flow_over_sockets(app):
    flask_app, socketio = app
    code = flask_app.test_client().post("/api/rooms").get_json()["code"]
    a = socketio.test_client(flask_app)
    b = socketio.test_client(flask_app)

    ack = a.emit("join", {"code": code, "pid": "player-a-123", "name": "Ada"}, callback=True)
    assert ack["ok"] and ack["state"]["host"] == "player-a-123"
    ack = b.emit("join", {"code": code, "pid": "player-b-456", "name": "Bo"}, callback=True)
    assert ack["ok"] and len(ack["state"]["players"]) == 2

    assert not b.emit("start", {}, callback=True)["ok"]  # not host
    assert a.emit("mission", {"id": "shakedown"}, callback=True)["ok"]
    assert a.emit("start", {}, callback=True)["ok"]

    game = rooms.get(code).game
    roles_a = game.roles["player-a-123"]
    roles_b = game.roles["player-b-456"]
    foreign = next(x for x in roles_b if x not in roles_a)
    ack = a.emit("act", {"action": foreign, "drone": "cyan"}, callback=True)
    assert not ack["ok"] and "someone else" in ack["error"]

    # shakedown has open comms
    assert a.emit("chat", {"text": "hi crew"}, callback=True)["ok"]
    assert b.emit("ping", {"x": 1, "y": 1}, callback=True)["ok"]
    assert a.emit("nudge", {"pid": "player-b-456"}, callback=True)["ok"]

    received = b.get_received()
    assert any(m["name"] == "state" for m in received)
    assert any(m["name"] == "fx" for m in received)

    assert a.emit("lobby", {}, callback=True)["ok"]
    assert rooms.get(code).game is None


def test_join_unknown_room(app):
    flask_app, socketio = app
    c = socketio.test_client(flask_app)
    ack = c.emit("join", {"code": "NOPE", "pid": "abcdefgh", "name": "x"}, callback=True)
    assert not ack["ok"]


def test_healthz_counts_only_rooms_with_someone_connected(app):
    flask_app, socketio = app
    http = flask_app.test_client()
    live = rooms.create()
    gone = rooms.create()
    rooms.create()  # nobody ever joined
    c = socketio.test_client(flask_app)
    assert c.emit("join", {"code": live.code, "pid": "player-live", "name": "A"}, callback=True)["ok"]
    gone.join("player-gone", "B", "sid-x")
    gone.disconnect("player-gone", "sid-x")
    assert http.get("/healthz").get_json() == {"ok": True, "rooms": 1}
    c.disconnect()
    assert http.get("/healthz").get_json() == {"ok": True, "rooms": 0}
