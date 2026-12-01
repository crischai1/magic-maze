"""A simple greedy bot that plays a Game to completion. Used to prove stations are winnable."""
from __future__ import annotations

import random
from collections import deque

from app.engine.game import Game
from app.engine.station import DIRS, SIZE


def neighbors(game: Game, x: int, y: int):
    for side, (dx, dy) in DIRS.items():
        if game.can_step(x, y, side):
            yield ("move", side), (x + dx, y + dy)
    module, cell = game.cell_at(x, y)
    if cell is not None and cell.feature == "conduit":
        c, r = cell.link
        yield ("conduit", None), (module.mx * SIZE + c, module.my * SIZE + r)


def first_step(game: Game, color: str, goals: set[tuple[int, int]], avoid_drones: bool = True):
    drone = game.drones[color]
    start = (drone.x, drone.y)
    if start in goals:
        return "here"
    blocked = {(d.x, d.y) for d in game.drones.values() if not d.boarded and d is not drone}
    prev: dict = {start: None}
    q = deque([start])
    while q:
        pos = q.popleft()
        for step, nxt in neighbors(game, *pos):
            if nxt in prev or (avoid_drones and nxt in blocked):
                continue
            prev[nxt] = (pos, step)
            if nxt in goals:
                while prev[nxt][0] != start:
                    nxt = prev[nxt][0]
                return prev[nxt][1]
            q.append(nxt)
    return None


def do(game: Game, pid: str, color: str, step) -> None:
    kind, side = step
    game.act(pid, side if kind == "move" else kind, color)


def play(game: Game, pid: str, max_turns: int = 5000) -> int:
    turns = 0
    rng = random.Random(0)
    while game.status == "running" and turns < max_turns:
        turns += 1
        progressed = False
        for color, drone in game.drones.items():
            if drone.boarded:
                continue
            target = None
            if game.phase == "salvage" and not drone.core:
                target = game.find_feature("core", color)
            elif game.phase == "escape":
                target = game.find_feature("exit")
            if target is not None:
                step = first_step(game, color, {target})
                if step not in (None, "here"):
                    do(game, pid, color, step)
                    progressed = True
                    break
        if progressed:
            continue
        # explore: each drone heads for the nearest hatch keyed to its own colour
        if game.deck:
            for color, drone in game.drones.items():
                if drone.boarded:
                    continue
                hatches = {
                    (x, y) for x, y, side in game.hatches()
                    if game.cell_at(x, y)[0].door_colors[side] == color
                }
                if not hatches:
                    continue
                step = first_step(game, color, hatches)
                if step == "here":
                    game.act(pid, "scan", color)
                    progressed = True
                    break
                if step is not None:
                    do(game, pid, color, step)
                    progressed = True
                    break
        if progressed:
            continue
        # stuck behind each other: nudge a random drone one random legal step
        options = [
            (color, step)
            for color, drone in game.drones.items()
            if not drone.boarded
            for step, nxt in neighbors(game, drone.x, drone.y)
            if game.drone_at(*nxt) is None
        ]
        if options:
            color, step = rng.choice(options)
            do(game, pid, color, step)
            progressed = True
        if not progressed:
            raise AssertionError("bot is completely stuck")
    return turns
