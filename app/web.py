"""Plain HTTP routes: landing page, room page, and a tiny JSON API."""
from __future__ import annotations

from flask import Blueprint, jsonify, redirect, render_template, url_for

from app.engine.missions import MISSIONS
from app.extensions import rooms

bp = Blueprint("web", __name__)


@bp.get("/")
def index():
    return render_template("index.html", missions=MISSIONS, error=None)


@bp.get("/r/<code>")
def room(code: str):
    if code != code.upper():
        return redirect(url_for("web.room", code=code.upper()))
    if rooms.get(code) is None:
        return render_template("index.html", missions=MISSIONS, error=f"Room {code} doesn't exist (or has expired)."), 404
    return render_template("room.html", code=code)


@bp.post("/api/rooms")
def create_room():
    return jsonify(code=rooms.create().code)


@bp.get("/api/rooms/<code>")
def room_info(code: str):
    room = rooms.get(code)
    if room is None:
        return jsonify(exists=False), 404
    return jsonify(
        exists=True,
        code=room.code,
        players=len(room.players),
        running=room.game is not None and room.game.status == "running",
    )


@bp.get("/healthz")
def healthz():
    # The deploy script waits for rooms == 0 before restarting, since rooms live in memory.
    return jsonify(ok=True, rooms=rooms.active_count())
