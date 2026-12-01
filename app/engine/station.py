"""Station geometry: 4x4 modules laid on an unbounded grid, generated procedurally.

Coordinates
-----------
* A module sits at module coords ``(mx, my)``; ``y`` grows downward.
* A cell's global coords are ``(mx * 4 + c, my * 4 + r)``.
* Every module has four fixed door slots so neighbouring modules always line up:
  a north door at column 1 meets the south door (also column 1) of the module above.
"""
from __future__ import annotations

import random
from dataclasses import dataclass, field

SIZE = 4
DIRS: dict[str, tuple[int, int]] = {"N": (0, -1), "E": (1, 0), "S": (0, 1), "W": (-1, 0)}
OPP = {"N": "S", "S": "N", "E": "W", "W": "E"}
# side -> (col, row) of the door cell inside a module
DOOR_SLOTS: dict[str, tuple[int, int]] = {"N": (1, 0), "S": (1, 3), "E": (3, 2), "W": (0, 2)}
START_CELLS = [(1, 1), (2, 1), (1, 2), (2, 2)]
COLORS = ["cyan", "magenta", "lime", "amber"]


@dataclass
class Cell:
    open: set[str] = field(default_factory=set)
    feature: str | None = None  # start | core | gate | pylon | conduit | exit
    color: str | None = None
    link: tuple[int, int] | None = None  # conduit partner, local (col, row)
    used: bool = False  # pylon spent / core taken

    def to_dict(self) -> dict:
        d: dict = {"o": "".join(s for s in "NESW" if s in self.open)}
        if self.feature:
            d["f"] = self.feature
        if self.color:
            d["c"] = self.color
        if self.link:
            d["l"] = list(self.link)
        if self.used:
            d["u"] = 1
        return d


@dataclass
class Module:
    mx: int
    my: int
    index: int
    doors: set[str]
    cells: list[list[Cell]]  # [row][col]
    kind: str = "room"  # start | room | bay
    # each door is keyed to one drone colour: only that drone can scan through it
    door_colors: dict[str, str] = field(default_factory=dict)

    def cell(self, c: int, r: int) -> Cell:
        return self.cells[r][c]

    def add_door(self, side: str, color: str) -> None:
        self.doors.add(side)
        self.door_colors[side] = color
        c, r = DOOR_SLOTS[side]
        self.cells[r][c].open.add(side)

    def to_dict(self) -> dict:
        return {
            "mx": self.mx,
            "my": self.my,
            "i": self.index,
            "kind": self.kind,
            "doors": "".join(s for s in "NESW" if s in self.doors),
            "dc": dict(self.door_colors),
            "cells": [[cell.to_dict() for cell in row] for row in self.cells],
        }


def _inside(c: int, r: int) -> bool:
    return 0 <= c < SIZE and 0 <= r < SIZE


def _neighbors(c: int, r: int):
    for side, (dx, dy) in DIRS.items():
        nc, nr = c + dx, r + dy
        if _inside(nc, nr):
            yield side, nc, nr


def _open_between(cells, c: int, r: int, side: str) -> None:
    dx, dy = DIRS[side]
    cells[r][c].open.add(side)
    cells[r + dy][c + dx].open.add(OPP[side])


def _split_regions(rng: random.Random) -> dict[tuple[int, int], int]:
    """Partition the 4x4 grid into two contiguous regions grown from opposite corners."""
    seeds = rng.choice([[(0, 0), (3, 3)], [(3, 0), (0, 3)]])
    region = {seeds[0]: 0, seeds[1]: 1}
    while len(region) < SIZE * SIZE:
        sizes = [sum(1 for v in region.values() if v == k) for k in (0, 1)]
        grow = 0 if sizes[0] < sizes[1] else 1 if sizes[1] < sizes[0] else rng.randint(0, 1)
        options = [
            (nc, nr)
            for (c, r), k in region.items()
            if k == grow
            for _, nc, nr in _neighbors(c, r)
            if (nc, nr) not in region
        ]
        if not options:
            grow = 1 - grow
            options = [
                (nc, nr)
                for (c, r), k in region.items()
                if k == grow
                for _, nc, nr in _neighbors(c, r)
                if (nc, nr) not in region
            ]
        region[rng.choice(options)] = grow
    return region


def _carve(rng: random.Random, region: dict[tuple[int, int], int], openness: float) -> list[list[Cell]]:
    """Random spanning tree per region, then knock out extra walls so rooms feel roomy."""
    cells = [[Cell() for _ in range(SIZE)] for _ in range(SIZE)]
    for k in set(region.values()):
        members = [p for p, v in region.items() if v == k]
        start = rng.choice(members)
        seen = {start}
        stack = [start]
        while stack:
            c, r = stack[-1]
            options = [
                (side, nc, nr)
                for side, nc, nr in _neighbors(c, r)
                if region[(nc, nr)] == k and (nc, nr) not in seen
            ]
            if not options:
                stack.pop()
                continue
            side, nc, nr = rng.choice(options)
            _open_between(cells, c, r, side)
            seen.add((nc, nr))
            stack.append((nc, nr))
    for r in range(SIZE):
        for c in range(SIZE):
            for side in ("E", "S"):
                dx, dy = DIRS[side]
                nc, nr = c + dx, r + dy
                if not _inside(nc, nr) or region[(c, r)] != region[(nc, nr)]:
                    continue
                if side not in cells[r][c].open and rng.random() < openness:
                    _open_between(cells, c, r, side)
    return cells


def generate_module(
    rng: random.Random,
    mx: int,
    my: int,
    index: int,
    doors: set[str],
    payload: list[tuple[str, str | None]],
    *,
    split: bool = False,
    openness: float = 0.45,
) -> Module:
    """Build a module with the given doors and features.

    ``payload`` is a list of ``(feature, color)`` pairs. When ``split`` is set the
    module is cut into two halves joined only by a conduit pair.
    """
    region = _split_regions(rng) if split else {(c, r): 0 for r in range(SIZE) for c in range(SIZE)}
    cells = _carve(rng, region, openness)
    module = Module(mx, my, index, set(), cells, kind="bay" if any(f == "exit" for f, _ in payload) else "room")
    # distinct colours per module so one drone can't hog every exit
    for side, color in zip(sorted(doors), rng.sample(COLORS, len(doors))):
        module.add_door(side, color)

    reserved = set(DOOR_SLOTS.values())
    if split:
        ends = []
        for k in (0, 1):
            options = [p for p, v in region.items() if v == k and p not in reserved]
            ends.append(rng.choice(options))
        (c0, r0), (c1, r1) = ends
        cells[r0][c0].feature, cells[r0][c0].link = "conduit", (c1, r1)
        cells[r1][c1].feature, cells[r1][c1].link = "conduit", (c0, r0)

    for feature, color in payload:
        free = [
            (c, r)
            for r in range(SIZE)
            for c in range(SIZE)
            if (c, r) not in reserved and cells[r][c].feature is None
        ]
        if not free:
            break
        if feature == "core":
            # cores like to hide in nooks
            weights = [(5 - len(cells[r][c].open)) ** 2 for c, r in free]
            c, r = rng.choices(free, weights=weights)[0]
        else:
            c, r = rng.choice(free)
        cells[r][c].feature = feature
        cells[r][c].color = color
    return module


def generate_start_module(rng: random.Random, colors: list[str]) -> Module:
    cells = _carve(rng, {(c, r): 0 for r in range(SIZE) for c in range(SIZE)}, 0.7)
    # make the 2x2 launch pad fully open so drones can shuffle around
    _open_between(cells, 1, 1, "E")
    _open_between(cells, 1, 2, "E")
    _open_between(cells, 1, 1, "S")
    _open_between(cells, 2, 1, "S")
    module = Module(0, 0, 0, set(), cells, kind="start")
    for side, color in zip("NESW", rng.sample(COLORS, 4)):
        module.add_door(side, color)
    for (c, r), color in zip(START_CELLS, colors):
        cells[r][c].feature = "start"
        cells[r][c].color = color
    return module
