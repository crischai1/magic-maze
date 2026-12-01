"""Rooms hold a crew, a chat log, and (once started) a Game. No Flask imports."""
from __future__ import annotations

import random
import time
from dataclasses import dataclass, field
from typing import Callable

from app.engine.game import ActionError, Game
from app.engine.missions import MISSIONS, MISSIONS_BY_ID

CODE_ALPHABET = "ABCDEFGHJKLMNPQRSTUVWXYZ23456789"
MAX_PLAYERS = 8
MAX_CHAT = 100
OFFLINE_GRACE_S = 5.0  # a disconnected player's controls become shared after this long
LEAVE_GRACE_S = 8.0  # outside a running mission, offline players are dropped after this long
ROOM_TTL_S = 60 * 60  # drop rooms nobody has been in for an hour


@dataclass
class Player:
    pid: str
    name: str
    sids: set[str] = field(default_factory=set)
    left_at: float | None = None  # when the last socket dropped

    @property
    def online(self) -> bool:
        return bool(self.sids)

    def to_dict(self) -> dict:
        return {"pid": self.pid, "name": self.name, "online": self.online}


def clean_name(name: object) -> str:
    text = " ".join(str(name or "").split())[:20]
    return text or "Drifter"


class Room:
    def __init__(self, code: str, clock: Callable[[], float] = time.monotonic):
        self.code = code
        self.clock = clock
        self.players: dict[str, Player] = {}
        self.spectators: dict[str, Player] = {}
        self.host: str | None = None
        self.mission_id = MISSIONS[0].id
        self.game: Game | None = None
        self.chat: list[dict] = []
        self._chat_id = 0
        self.touched = clock()

    # -------------------------------------------------------------- membership
    def member(self, pid: str) -> Player | None:
        return self.players.get(pid) or self.spectators.get(pid)

    def join(self, pid: str, name: str, sid: str) -> Player:
        self.touched = self.clock()
        player = self.member(pid)
        if player is None:
            player = Player(pid, clean_name(name))
            in_game = self.game is not None and self.game.status == "running"
            if in_game or len(self.players) >= MAX_PLAYERS:
                self.spectators[pid] = player
            else:
                self.players[pid] = player
                self.system(f"{player.name} joined the crew.")
        else:
            player.name = clean_name(name) if name else player.name
        player.sids.add(sid)
        player.left_at = None
        if self.host is None and pid in self.players:
            self.host = pid
        if self.game and pid in self.game.offline:
            self.game.set_offline(pid, False)
        return player

    def disconnect(self, pid: str, sid: str) -> None:
        """Forget a socket. Removal from the crew happens in tick() after a grace period,
        so a page refresh doesn't cost anyone their seat or the host badge."""
        player = self.member(pid)
        if player is None:
            return
        player.sids.discard(sid)
        self.touched = self.clock()
        if not player.online:
            player.left_at = self.clock()

    def _host_online(self) -> bool:
        return self.host in self.players and self.players[self.host].online

    def _promote_host(self) -> None:
        for pid, p in self.players.items():
            if p.online:
                self.host = pid
                return
        self.host = next(iter(self.players), None)

    def rename(self, pid: str, name: str) -> None:
        player = self.member(pid)
        if player:
            player.name = clean_name(name)

    # -------------------------------------------------------------- lobby flow
    def require_host(self, pid: str) -> None:
        if pid != self.host:
            raise ActionError("Only the host can do that.")

    def set_mission(self, pid: str, mission_id: str) -> None:
        self.require_host(pid)
        if self.game is not None:
            raise ActionError("Finish the current mission first.")
        if mission_id not in MISSIONS_BY_ID:
            raise ActionError("Unknown mission.")
        self.mission_id = mission_id

    def start(self, pid: str, seed: int | None = None) -> Game:
        self.require_host(pid)
        if self.game is not None:
            raise ActionError("A mission is already underway.")
        mission = MISSIONS_BY_ID[self.mission_id]
        crew = [p for p, pl in self.players.items() if pl.online]
        if len(crew) < mission.min_players:
            raise ActionError(f"{mission.name} needs at least {mission.min_players} crew.")
        # drop anyone who wandered off before launch
        self.players = {p: self.players[p] for p in crew}
        self.game = Game(mission, crew, seed=seed if seed is not None else random.getrandbits(32), clock=self.clock)
        self.system(f"Mission launched: {mission.name}.")
        return self.game

    def back_to_lobby(self, pid: str) -> None:
        self.require_host(pid)
        self.game = None
        # spectators become crew for the next run, as space allows
        for spid, sp in list(self.spectators.items()):
            if sp.online and len(self.players) < MAX_PLAYERS:
                self.players[spid] = sp
                del self.spectators[spid]
        for opid, op in list(self.players.items()):
            if not op.online:
                del self.players[opid]
        if not self._host_online():
            self._promote_host()

    # -------------------------------------------------------------- gameplay
    def act(self, pid: str, action: str, color: str) -> None:
        if self.game is None:
            raise ActionError("No mission running.")
        if pid not in self.players:
            raise ActionError("Spectators can't drive.")
        self.game.act(pid, action, color)

    def say(self, pid: str, text: str) -> dict:
        player = self.member(pid)
        if player is None:
            raise ActionError("Join the room first.")
        text = " ".join(str(text or "").split())[:240]
        if not text:
            raise ActionError("Empty message.")
        if self.game and pid in self.players and not self.game.comms_open():
            raise ActionError("Comms are jammed. Find a pylon.")
        return self._post({"pid": pid, "name": player.name, "text": text})

    def system(self, text: str) -> dict:
        return self._post({"pid": None, "name": None, "text": text})

    def _post(self, msg: dict) -> dict:
        self._chat_id += 1
        msg["id"] = self._chat_id
        self.chat.append(msg)
        del self.chat[:-MAX_CHAT]
        return msg

    def tick(self) -> bool:
        """Housekeeping: drop departed players, hand over host, share dropped players'
        controls, and run the game clock. Returns True if clients need a refresh."""
        changed = False
        now = self.clock()

        def gone(p: Player, grace: float) -> bool:
            return not p.online and p.left_at is not None and now - p.left_at >= grace

        running = self.game is not None and self.game.status == "running"
        if running:
            for pid, p in self.players.items():
                if gone(p, OFFLINE_GRACE_S) and pid not in self.game.offline:
                    self.game.set_offline(pid, True)
                    changed = True
        elif self.game is None:
            for pid, p in list(self.players.items()):
                if gone(p, LEAVE_GRACE_S):
                    del self.players[pid]
                    self.system(f"{p.name} left.")
                    changed = True
        for pid, p in list(self.spectators.items()):
            if gone(p, LEAVE_GRACE_S):
                del self.spectators[pid]
                changed = True
        host = self.players.get(self.host) if self.host else None
        if host is None or gone(host, LEAVE_GRACE_S):
            before = self.host
            self._promote_host()
            changed = changed or before != self.host
        if self.game:
            changed = self.game.tick(now) or changed
        return changed

    def empty_for(self) -> float:
        if any(p.online for p in [*self.players.values(), *self.spectators.values()]):
            return 0.0
        return self.clock() - self.touched

    def to_dict(self) -> dict:
        return {
            "code": self.code,
            "host": self.host,
            "mission_id": self.mission_id,
            "missions": [m.to_dict() for m in MISSIONS],
            "players": [p.to_dict() for p in self.players.values()],
            "spectators": [p.to_dict() for p in self.spectators.values()],
            "chat": self.chat[-50:],
            "game": self.game.to_dict() if self.game else None,
        }


class RoomManager:
    def __init__(self, clock: Callable[[], float] = time.monotonic, rng: random.Random | None = None):
        self.clock = clock
        self.rng = rng or random.SystemRandom()
        self.rooms: dict[str, Room] = {}

    def create(self) -> Room:
        while True:
            code = "".join(self.rng.choice(CODE_ALPHABET) for _ in range(4))
            if code not in self.rooms:
                break
        room = Room(code, clock=self.clock)
        self.rooms[code] = room
        return room

    def get(self, code: str | None) -> Room | None:
        return self.rooms.get((code or "").strip().upper())

    def active_count(self) -> int:
        """Rooms with at least one connected player: what a restart would break."""
        return sum(
            1 for room in self.rooms.values()
            if any(p.online for p in [*room.players.values(), *room.spectators.values()])
        )

    def sweep(self) -> None:
        for code, room in list(self.rooms.items()):
            if room.empty_for() > ROOM_TTL_S:
                del self.rooms[code]
