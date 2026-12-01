"""The rules engine. Pure Python, no Flask, deterministic given a seed and a clock.

Flow
----
1. **Salvage** - four drones start on the launch pad. Each must reach the data
   core of its own colour; stepping on it picks it up.
2. **Escape** - once all four cores are aboard, the alarm goes off: warp gates
   shut down and every drone must reach the shuttle airlock, where it boards.
3. The crew wins when all four drones have boarded, and loses if power hits zero.

Nobody controls a drone. Each player controls *actions* (move north, scan, ...)
and may apply them to any drone.
"""
from __future__ import annotations

import random
import time
from dataclasses import dataclass
from typing import Callable

from app.engine.missions import Mission
from app.engine.roles import ACTIONS, MOVES, deal_roles, rotate_roles
from app.engine.station import (
    COLORS,
    DIRS,
    DOOR_SLOTS,
    OPP,
    SIZE,
    START_CELLS,
    Module,
    generate_module,
    generate_start_module,
)

DRONE_NAMES = {"cyan": "Vega", "magenta": "Rho", "lime": "Kite", "amber": "Ember"}


class ActionError(Exception):
    """Raised when a player tries something the rules don't allow."""


@dataclass
class Drone:
    color: str
    x: int
    y: int
    core: bool = False
    boarded: bool = False

    def to_dict(self) -> dict:
        return {"color": self.color, "name": DRONE_NAMES[self.color], "x": self.x, "y": self.y,
                "core": self.core, "boarded": self.boarded}


@dataclass
class DeckEntry:
    payload: list[tuple[str, str | None]]
    split: bool


def build_deck(mission: Mission, rng: random.Random) -> list[DeckEntry]:
    n = max(mission.modules, 5)
    payloads: list[list[tuple[str, str | None]]] = [[] for _ in range(n)]
    bay = rng.randrange(n // 2, n)  # the shuttle bay turns up in the back half
    others = [i for i in range(n) if i != bay]
    for slot, color in zip(rng.sample(others, 4), COLORS):
        payloads[slot].append(("core", color))
    payloads[bay].append(("exit", None))
    for color in COLORS:
        options = [i for i in others if len(payloads[i]) < 2] or others
        payloads[rng.choice(options)].append(("gate", color))
    for _ in range(mission.pylons):
        options = [i for i in range(n) if len(payloads[i]) < 3] or list(range(n))
        payloads[rng.choice(options)].append(("pylon", None))
    return [
        DeckEntry(p, split=(i != bay and rng.random() < mission.split_chance))
        for i, p in enumerate(payloads)
    ]


class Game:
    def __init__(
        self,
        mission: Mission,
        player_ids: list[str],
        *,
        seed: int | None = None,
        clock: Callable[[], float] = time.monotonic,
    ):
        self.mission = mission
        self.clock = clock
        self.id = f"{seed if seed is not None else random.getrandbits(32)}-{int(clock() * 1000)}"
        self.rng = random.Random(seed)
        self.order = list(player_ids)
        self.roles = deal_roles(self.order, self.rng)
        self.offline: set[str] = set()

        start = generate_start_module(self.rng, COLORS)
        self.modules: dict[tuple[int, int], Module] = {(0, 0): start}
        self.deck = build_deck(mission, self.rng)
        self.drones: dict[str, Drone] = {
            color: Drone(color, c, r) for (c, r), color in zip(START_CELLS, COLORS)
        }

        now = clock()
        self.started_at = now
        self.ended_at: float | None = None
        self.power_end = now + mission.power_s
        self.comms_until = 0.0
        self.status = "running"  # running | won | lost
        self.phase = "salvage"  # salvage | escape
        self.version = 0
        self.events: list[dict] = []
        self._event_id = 0
        self.stats = {"moves": 0, "scans": 0, "pylons": 0, "warps": 0, "conduits": 0}
        self.log("start", f"Mission start: {mission.name}. Recover the four cores.")

    # ------------------------------------------------------------------ helpers
    def log(self, kind: str, text: str, color: str | None = None) -> None:
        self._event_id += 1
        self.events.append({"id": self._event_id, "kind": kind, "text": text, "color": color})
        del self.events[:-30]

    def cell_at(self, x: int, y: int):
        module = self.modules.get((x // SIZE, y // SIZE))
        if module is None:
            return None, None
        return module, module.cell(x % SIZE, y % SIZE)

    def drone_at(self, x: int, y: int) -> Drone | None:
        for d in self.drones.values():
            if not d.boarded and d.x == x and d.y == y:
                return d
        return None

    def can_step(self, x: int, y: int, side: str) -> bool:
        _, cell = self.cell_at(x, y)
        if cell is None or side not in cell.open:
            return False
        dx, dy = DIRS[side]
        _, target = self.cell_at(x + dx, y + dy)
        return target is not None and OPP[side] in target.open

    def hatch_side(self, x: int, y: int) -> str | None:
        """If (x, y) is an unexplored door, return the side it opens onto."""
        module, cell = self.cell_at(x, y)
        if module is None:
            return None
        for side in module.doors:
            if DOOR_SLOTS[side] == (x % SIZE, y % SIZE):
                dx, dy = DIRS[side]
                if (module.mx + dx, module.my + dy) not in self.modules:
                    return side
        return None

    def hatches(self) -> list[tuple[int, int, str]]:
        out = []
        for module in self.modules.values():
            for side in module.doors:
                dx, dy = DIRS[side]
                if (module.mx + dx, module.my + dy) not in self.modules:
                    c, r = DOOR_SLOTS[side]
                    out.append((module.mx * SIZE + c, module.my * SIZE + r, side))
        return out

    def find_feature(self, feature: str, color: str | None = None) -> tuple[int, int] | None:
        for module in self.modules.values():
            for r in range(SIZE):
                for c in range(SIZE):
                    cell = module.cell(c, r)
                    if cell.feature == feature and (color is None or cell.color == color):
                        return module.mx * SIZE + c, module.my * SIZE + r
        return None

    def allowed_actions(self, pid: str) -> set[str]:
        allowed = set(self.roles.get(pid, []))
        for other in self.offline:
            allowed.update(self.roles.get(other, []))
        return allowed

    def shared_actions(self) -> list[str]:
        shared = set()
        for other in self.offline:
            shared.update(self.roles.get(other, []))
        return [a for a in ACTIONS if a in shared]

    def comms_open(self, now: float | None = None) -> bool:
        if self.status != "running" or self.mission.comms == "open":
            return True
        return (now if now is not None else self.clock()) < self.comms_until

    def power_left(self, now: float | None = None) -> float:
        if self.status != "running":
            return max(0.0, self.power_end - (self.ended_at or self.power_end))
        return max(0.0, self.power_end - (now if now is not None else self.clock()))

    # ------------------------------------------------------------------ actions
    def act(self, pid: str, action: str, color: str) -> None:
        """Apply ``action`` to the drone of ``color`` on behalf of ``pid``."""
        now = self.clock()
        self.tick(now)
        if self.status != "running":
            raise ActionError("The mission is over.")
        if action not in ACTIONS:
            raise ActionError("Unknown action.")
        if action not in self.allowed_actions(pid):
            raise ActionError("That control belongs to someone else.")
        drone = self.drones.get(color)
        if drone is None:
            raise ActionError("Unknown drone.")
        if drone.boarded:
            raise ActionError(f"{DRONE_NAMES[color]} is already aboard the shuttle.")

        if action in MOVES:
            self._move(drone, action, now)
        elif action == "scan":
            self._scan(drone)
        elif action == "conduit":
            self._conduit(drone, now)
        elif action == "warp":
            self._warp(drone, now)
        self.version += 1

    def _move(self, drone: Drone, side: str, now: float) -> None:
        if not self.can_step(drone.x, drone.y, side):
            raise ActionError("Blocked.")
        dx, dy = DIRS[side]
        if self.drone_at(drone.x + dx, drone.y + dy):
            raise ActionError("Another drone is in the way.")
        drone.x += dx
        drone.y += dy
        self.stats["moves"] += 1
        self._arrive(drone, now)

    def _conduit(self, drone: Drone, now: float) -> None:
        module, cell = self.cell_at(drone.x, drone.y)
        if cell is None or cell.feature != "conduit":
            raise ActionError("Not standing on a conduit.")
        c, r = cell.link
        tx, ty = module.mx * SIZE + c, module.my * SIZE + r
        if self.drone_at(tx, ty):
            raise ActionError("The other end of the conduit is occupied.")
        drone.x, drone.y = tx, ty
        self.stats["conduits"] += 1
        self._arrive(drone, now)

    def _warp(self, drone: Drone, now: float) -> None:
        if self.phase != "salvage":
            raise ActionError("Warp gates went offline when the alarm tripped.")
        target = self.find_feature("gate", drone.color)
        if target is None:
            raise ActionError(f"{DRONE_NAMES[drone.color]}'s warp gate hasn't been found yet.")
        if (drone.x, drone.y) == target:
            raise ActionError("Already on the gate.")
        if self.drone_at(*target):
            raise ActionError("Something is parked on that gate.")
        drone.x, drone.y = target
        self.stats["warps"] += 1
        self._arrive(drone, now)

    def _scan(self, drone: Drone) -> None:
        side = self.hatch_side(drone.x, drone.y)
        if side is None:
            raise ActionError("Scan from an unexplored hatch at the edge of a module.")
        if not self.deck:
            raise ActionError("Nothing left to find out there.")
        module, _ = self.cell_at(drone.x, drone.y)
        key_color = module.door_colors[side]
        if key_color != drone.color:
            raise ActionError(f"This hatch is keyed to {DRONE_NAMES[key_color]}. Only that drone can scan it.")
        dx, dy = DIRS[side]
        self._place(module.mx + dx, module.my + dy, OPP[side])
        self.stats["scans"] += 1

    def _place(self, mx: int, my: int, entry: str) -> Module:
        entry_data = self.deck.pop(0)
        doors = {entry}
        open_sides = []
        for side, (dx, dy) in DIRS.items():
            if side == entry:
                continue
            neighbor = self.modules.get((mx + dx, my + dy))
            if neighbor is not None:
                if OPP[side] in neighbor.doors:
                    doors.add(side)
            else:
                open_sides.append(side)
                if self.rng.random() < self.mission.door_chance:
                    doors.add(side)
        module = generate_module(
            self.rng, mx, my, len(self.modules), doors, entry_data.payload, split=entry_data.split
        )
        self.modules[(mx, my)] = module
        # never let the station seal itself off while modules remain in the deck
        if self.deck and not self.hatches():
            candidates = [s for s in open_sides]
            if candidates:
                module.add_door(self.rng.choice(candidates), self.rng.choice(COLORS))
            else:
                self._force_hatch()
        found = [f for f, _ in entry_data.payload if f in ("core", "exit")]
        text = "New module scanned."
        if "exit" in found:
            text = "Shuttle bay located!"
        elif "core" in found:
            text = "Data core detected in the new module."
        self.log("scan", text)
        return module

    def _force_hatch(self) -> None:
        options = []
        for module in self.modules.values():
            for side, (dx, dy) in DIRS.items():
                if side not in module.doors and (module.mx + dx, module.my + dy) not in self.modules:
                    options.append((module, side))
        module, side = self.rng.choice(options)
        module.add_door(side, self.rng.choice(COLORS))
        self.log("scan", "A sealed hatch hissed open somewhere on the station.")

    def _arrive(self, drone: Drone, now: float) -> None:
        module, cell = self.cell_at(drone.x, drone.y)
        name = DRONE_NAMES[drone.color]
        if cell.feature == "core" and cell.color == drone.color and not cell.used:
            cell.used = True
            drone.core = True
            self.log("core", f"{name} secured its data core.", drone.color)
            if all(d.core for d in self.drones.values()):
                self.phase = "escape"
                self.log("alarm", "ALARM! All cores secured. Warp gates are down. Get to the shuttle!")
        elif cell.feature == "pylon" and not cell.used:
            cell.used = True
            self.power_end += self.mission.pylon_bonus_s
            self.stats["pylons"] += 1
            text = f"{name} tapped a pylon: +{self.mission.pylon_bonus_s}s power."
            if self.mission.comms == "pylon":
                self.comms_until = now + self.mission.comms_window_s
                text += " Comms open!"
            self.log("pylon", text, drone.color)
            if self.mission.rotate_roles and len(self.order) > 1:
                self.roles = rotate_roles(self.order, self.roles)
                self.log("rotate", "Shift change! Controls passed to the next crew member.")
        elif cell.feature == "exit" and self.phase == "escape":
            drone.boarded = True
            self.log("board", f"{name} boarded the shuttle.", drone.color)
            if all(d.boarded for d in self.drones.values()):
                self.status = "won"
                self.ended_at = now
                self.log("won", "All drones aboard. Mission accomplished!")

    # ------------------------------------------------------------------ time
    def tick(self, now: float | None = None) -> bool:
        """Advance time-based state. Returns True if anything visible changed."""
        if self.status != "running":
            return False
        now = now if now is not None else self.clock()
        if now >= self.power_end:
            self.status = "lost"
            self.ended_at = self.power_end
            self.log("lost", "Power failure. The station goes dark...")
            self.version += 1
            return True
        return False

    def set_offline(self, pid: str, offline: bool) -> None:
        if offline:
            self.offline.add(pid)
        else:
            self.offline.discard(pid)
        self.version += 1

    # ------------------------------------------------------------------ output
    def to_dict(self) -> dict:
        now = self.clock()
        end = self.ended_at if self.ended_at is not None else now
        return {
            "id": self.id,
            "version": self.version,
            "mission": self.mission.to_dict(),
            "status": self.status,
            "phase": self.phase,
            "power_ms": int(self.power_left(now) * 1000),
            "comms_ms": int(max(0.0, self.comms_until - now) * 1000) if self.status == "running" else 0,
            "comms_open": self.comms_open(now),
            "elapsed_ms": int((end - self.started_at) * 1000),
            "deck_left": len(self.deck),
            "modules": [m.to_dict() for m in sorted(self.modules.values(), key=lambda m: m.index)],
            "drones": [d.to_dict() for d in self.drones.values()],
            "roles": self.roles,
            "order": self.order,
            "shared": self.shared_actions(),
            "stats": self.stats,
            "events": self.events,
        }
