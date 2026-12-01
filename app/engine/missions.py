"""Mission catalogue. Each mission tweaks the same core rules."""
from __future__ import annotations

from dataclasses import asdict, dataclass


@dataclass(frozen=True)
class Mission:
    id: str
    name: str
    tagline: str
    briefing: str
    difficulty: int  # 1..4, for display
    modules: int = 9  # modules in the deck (excludes the start module)
    power_s: int = 180
    pylons: int = 3
    pylon_bonus_s: int = 45
    comms: str = "pylon"  # "open" = chat always allowed, "pylon" = only during comms windows
    comms_window_s: int = 20
    rotate_roles: bool = False  # roles pass to the next crew member at every pylon
    fog: bool = False  # only modules next to a drone are visible
    door_chance: float = 0.55
    split_chance: float = 0.3
    min_players: int = 1

    def to_dict(self) -> dict:
        return asdict(self)


MISSIONS: list[Mission] = [
    Mission(
        id="shakedown",
        name="Shakedown",
        tagline="Learn the ropes. Talking allowed.",
        briefing=(
            "A practice run on a small wreck. Comms stay open the whole time, so "
            "talk it through and learn who controls what."
        ),
        difficulty=1,
        modules=7,
        power_s=240,
        pylons=2,
        comms="open",
        split_chance=0.2,
    ),
    Mission(
        id="hush",
        name="Hush Protocol",
        tagline="The real thing. Silence on the line.",
        briefing=(
            "Comms are jammed. Chat unlocks for a few seconds only when a drone "
            "taps a power pylon. Everything else is pings and good instincts."
        ),
        difficulty=2,
    ),
    Mission(
        id="shift",
        name="Shift Change",
        tagline="Your controls move around the table.",
        briefing=(
            "Every time a pylon is tapped, each crew member hands their controls to "
            "the next person in the roster. Stay alert."
        ),
        difficulty=3,
        rotate_roles=True,
        min_players=2,
    ),
    Mission(
        id="blackout",
        name="Blackout",
        tagline="Sensors are down. You only see near your drones.",
        briefing=(
            "The station is dark. Only modules a drone is in, or right next to, "
            "show up on the map. Remember where the cores were."
        ),
        difficulty=3,
        modules=10,
        fog=True,
    ),
    Mission(
        id="meltdown",
        name="Meltdown",
        tagline="Bigger wreck, less power.",
        briefing="A sprawling station and a failing reactor. Few pylons, tight clock. Good luck.",
        difficulty=4,
        modules=12,
        power_s=150,
        pylons=3,
        pylon_bonus_s=40,
        comms_window_s=15,
        split_chance=0.4,
    ),
]

MISSIONS_BY_ID = {m.id: m for m in MISSIONS}
