"""Socket.IO handlers. Every handler returns an ack dict: {"ok": True} or {"ok": False, "error": ...}.

Identity: the browser keeps a random player id in sessionStorage (one per tab, so a
refresh keeps your seat and two tabs are two players) and sends it with ``join``.
"""
from __future__ import annotations

import time
from functools import wraps

from flask import request
from flask_socketio import join_room

from app.engine.game import COLORS, ActionError
from app.engine.rooms import Room
from app.extensions import rooms, socketio

TICK_S = 0.25
FX_COOLDOWN_S = 0.4

_sessions: dict[str, tuple[str, str]] = {}  # sid -> (room code, pid)
_last_fx: dict[str, float] = {}
_loop_started = False


def broadcast(room: Room) -> None:
    socketio.emit("state", room.to_dict(), to=room.code)


def _ensure_loop() -> None:
    global _loop_started
    if not _loop_started:
        _loop_started = True
        socketio.start_background_task(_loop)


def _loop() -> None:
    sweep_at = time.monotonic()
    while True:
        socketio.sleep(TICK_S)
        for room in list(rooms.rooms.values()):
            try:
                if room.tick():
                    broadcast(room)
            except Exception:  # keep the loop alive no matter what one room does
                import logging

                logging.exception("room tick failed: %s", room.code)
        if time.monotonic() - sweep_at > 60:
            sweep_at = time.monotonic()
            rooms.sweep()


def handler(event: str, *, needs_room: bool = True):
    """Register a Socket.IO event, turning ActionErrors into error acks."""

    def wrap(fn):
        @socketio.on(event)
        @wraps(fn)
        def inner(data=None):
            data = data if isinstance(data, dict) else {}
            try:
                if not needs_room:
                    return fn(data) or {"ok": True}
                ctx = _sessions.get(request.sid)
                room = rooms.get(ctx[0]) if ctx else None
                if room is None:
                    raise ActionError("Not in a room. Try reloading.")
                return fn(room, ctx[1], data) or {"ok": True}
            except ActionError as exc:
                return {"ok": False, "error": str(exc)}

        return inner

    return wrap


@socketio.on("connect")
def on_connect(auth=None):
    _ensure_loop()


@socketio.on("disconnect")
def on_disconnect(*_args):
    ctx = _sessions.pop(request.sid, None)
    if not ctx:
        return
    room = rooms.get(ctx[0])
    if room:
        room.disconnect(ctx[1], request.sid)
        broadcast(room)


@handler("join", needs_room=False)
def on_join(data):
    room = rooms.get(data.get("code"))
    if room is None:
        raise ActionError("That room doesn't exist anymore.")
    pid = str(data.get("pid") or "")[:64]
    if len(pid) < 8:
        raise ActionError("Bad player id.")
    old = _sessions.get(request.sid)
    if old and old != (room.code, pid):
        other = rooms.get(old[0])
        if other:
            other.disconnect(old[1], request.sid)
    _sessions[request.sid] = (room.code, pid)
    room.join(pid, data.get("name") or "", request.sid)
    join_room(room.code)
    broadcast(room)
    return {"ok": True, "pid": pid, "state": room.to_dict()}


@handler("rename")
def on_rename(room, pid, data):
    room.rename(pid, data.get("name"))
    broadcast(room)


@handler("mission")
def on_mission(room, pid, data):
    room.set_mission(pid, str(data.get("id")))
    broadcast(room)


@handler("start")
def on_start(room, pid, data):
    room.start(pid)
    broadcast(room)


@handler("lobby")
def on_lobby(room, pid, data):
    room.back_to_lobby(pid)
    broadcast(room)


@handler("act")
def on_act(room, pid, data):
    room.act(pid, str(data.get("action")), str(data.get("drone")))
    broadcast(room)


@handler("chat")
def on_chat(room, pid, data):
    room.say(pid, data.get("text"))
    broadcast(room)


def _cooldown(pid: str) -> None:
    now = time.monotonic()
    if now - _last_fx.get(pid, 0) < FX_COOLDOWN_S:
        raise ActionError("Easy there.")
    _last_fx[pid] = now


@handler("ping")
def on_ping(room, pid, data):
    """Point at a spot on the map. Allowed even while comms are jammed."""
    _cooldown(pid)
    try:
        x, y = int(data.get("x")), int(data.get("y"))
    except (TypeError, ValueError):
        raise ActionError("Bad ping.")
    drone = data.get("drone") if data.get("drone") in COLORS else None
    socketio.emit("fx", {"kind": "ping", "x": x, "y": y, "drone": drone, "from": pid}, to=room.code)


@handler("nudge")
def on_nudge(room, pid, data):
    """Silently tell another crew member 'you should be doing something'."""
    _cooldown(pid)
    target = str(data.get("pid"))
    if target not in room.players or target == pid:
        raise ActionError("Can't nudge that.")
    socketio.emit("fx", {"kind": "nudge", "to": target, "from": pid}, to=room.code)
