import pytest

from app.engine.game import COLORS, ActionError, Game
from app.engine.missions import MISSIONS, MISSIONS_BY_ID
from app.engine.station import DIRS, SIZE
from tests.engine.bot import play


class Clock:
    def __init__(self):
        self.t = 1000.0

    def __call__(self):
        return self.t


def make(mission="hush", players=("p1",), seed=1):
    clock = Clock()
    return Game(MISSIONS_BY_ID[mission], list(players), seed=seed, clock=clock), clock


@pytest.mark.parametrize("mission", [m.id for m in MISSIONS])
@pytest.mark.parametrize("seed", range(40))
def test_bot_can_win_every_mission(mission, seed):
    game, _ = make(mission, seed=seed)
    play(game, "p1")
    assert game.status == "won", game.events[-5:]
    assert all(d.boarded and d.core for d in game.drones.values())


def test_power_runs_out():
    game, clock = make()
    clock.t += game.mission.power_s + 0.1
    assert game.tick() is True
    assert game.status == "lost"
    with pytest.raises(ActionError):
        game.act("p1", "N", "cyan")


def test_roles_are_enforced():
    game, _ = make(players=("a", "b"))
    a_actions = set(game.roles["a"])
    b_only = next(x for x in game.roles["b"] if x not in a_actions)
    with pytest.raises(ActionError, match="someone else"):
        game.act("a", b_only, "cyan")


def test_offline_players_share_controls():
    game, _ = make(players=("a", "b"))
    assert set(game.roles["b"]) - game.allowed_actions("a")
    game.set_offline("b", True)
    assert game.allowed_actions("a") == set(game.roles["a"]) | set(game.roles["b"])


def test_drones_block_each_other():
    game, _ = make()
    for color in COLORS:
        d = game.drones[color]
        for side, (dx, dy) in DIRS.items():
            other = game.drone_at(d.x + dx, d.y + dy)
            if other and game.can_step(d.x, d.y, side):
                with pytest.raises(ActionError, match="in the way"):
                    game.act("p1", side, color)
                return
    pytest.fail("launch pad should have adjacent drones")


def test_scan_requires_a_hatch_and_places_module():
    game, _ = make()
    with pytest.raises(ActionError, match="hatch"):
        game.act("p1", "scan", "cyan")
    # teleport the matching drone onto the north hatch of the start module
    x, y, side = next(h for h in game.hatches() if h[2] == "N")
    key = game.modules[(0, 0)].door_colors["N"]
    wrong = next(c for c in COLORS if c != key)
    game.drones[wrong].x, game.drones[wrong].y = x, y
    with pytest.raises(ActionError, match="keyed to"):
        game.act("p1", "scan", wrong)
    game.drones[wrong].x, game.drones[wrong].y = -50, -50
    game.drones[key].x, game.drones[key].y = x, y
    before = len(game.deck)
    game.act("p1", "scan", key)
    assert (0, -1) in game.modules
    assert len(game.deck) == before - 1
    assert game.can_step(x, y, "N")


def test_pylon_adds_power_and_opens_comms():
    game, clock = make()
    assert not game.comms_open()
    # plant a pylon next to cyan and step on it
    d = game.drones["cyan"]
    side = next(s for s in DIRS if game.can_step(d.x, d.y, s) and not game.drone_at(d.x + DIRS[s][0], d.y + DIRS[s][1]))
    dx, dy = DIRS[side]
    _, cell = game.cell_at(d.x + dx, d.y + dy)
    cell.feature, cell.color = "pylon", None
    before = game.power_left()
    game.act("p1", side, "cyan")
    assert game.power_left() == pytest.approx(before + game.mission.pylon_bonus_s)
    assert game.comms_open()
    clock.t += game.mission.comms_window_s + 0.01
    assert not game.comms_open()


def test_shift_change_rotates_roles_on_pylon():
    game, _ = make("shift", players=("a", "b", "c"))
    before = dict(game.roles)
    d = game.drones["cyan"]
    mover = next(p for p, acts in game.roles.items() for s in acts if s in DIRS and game.can_step(d.x, d.y, s)
                 and not game.drone_at(d.x + DIRS[s][0], d.y + DIRS[s][1]))
    side = next(s for s in game.roles[mover] if s in DIRS and game.can_step(d.x, d.y, s)
                and not game.drone_at(d.x + DIRS[s][0], d.y + DIRS[s][1]))
    _, cell = game.cell_at(d.x + DIRS[side][0], d.y + DIRS[side][1])
    cell.feature = "pylon"
    game.act(mover, side, "cyan")
    order = game.order
    for i, pid in enumerate(order):
        assert game.roles[pid] == before[order[i - 1]]


def test_warp_goes_offline_after_alarm():
    game, _ = make()
    game.phase = "escape"
    with pytest.raises(ActionError, match="offline"):
        game.act("p1", "warp", "cyan")


def test_every_door_has_a_colour():
    game, _ = make()
    play(game, "p1")
    for module in game.modules.values():
        assert set(module.door_colors) == module.doors
        assert set(module.door_colors.values()) <= set(COLORS)
    assert sorted(game.modules[(0, 0)].door_colors.values()) == sorted(COLORS)


def test_state_serialises():
    game, _ = make()
    state = game.to_dict()
    assert state["status"] == "running"
    assert len(state["drones"]) == 4
    assert len(state["modules"]) == 1
    assert len(state["modules"][0]["cells"]) == SIZE
