import pytest

from app.engine.game import ActionError
from app.engine.rooms import LEAVE_GRACE_S, OFFLINE_GRACE_S, RoomManager


class Clock:
    def __init__(self):
        self.t = 0.0

    def __call__(self):
        return self.t


@pytest.fixture
def setup():
    clock = Clock()
    mgr = RoomManager(clock=clock)
    room = mgr.create()
    return clock, mgr, room


def test_codes_are_case_insensitive(setup):
    _, mgr, room = setup
    assert mgr.get(room.code.lower()) is room
    assert mgr.get("nope") is None


def test_first_player_is_host_and_refresh_keeps_seat(setup):
    clock, _, room = setup
    room.join("a", "Ada", "s1")
    room.join("b", "Bo", "s2")
    assert room.host == "a"
    room.disconnect("a", "s1")
    clock.t += 1
    room.join("a", "Ada", "s3")  # page refresh
    clock.t += LEAVE_GRACE_S + 1
    room.tick()
    assert room.host == "a" and "a" in room.players


def test_host_moves_on_when_host_leaves(setup):
    clock, _, room = setup
    room.join("a", "Ada", "s1")
    room.join("b", "Bo", "s2")
    room.disconnect("a", "s1")
    clock.t += LEAVE_GRACE_S + 1
    assert room.tick()
    assert room.host == "b" and "a" not in room.players


def test_only_host_starts_and_late_joiners_spectate(setup):
    _, _, room = setup
    room.join("a", "Ada", "s1")
    room.join("b", "Bo", "s2")
    with pytest.raises(ActionError):
        room.start("b")
    room.set_mission("a", "hush")
    room.start("a", seed=3)
    room.join("c", "Cy", "s3")
    assert "c" in room.spectators
    with pytest.raises(ActionError, match="Spectators"):
        room.act("c", "N", "cyan")
    room.back_to_lobby("a")
    assert "c" in room.players and room.game is None


def test_chat_is_jammed_in_silent_missions(setup):
    _, _, room = setup
    room.join("a", "Ada", "s1")
    room.say("a", "hello")  # lobby chat is always open
    room.set_mission("a", "hush")
    room.start("a", seed=1)
    with pytest.raises(ActionError, match="jammed"):
        room.say("a", "go north")


def test_dropped_player_controls_become_shared(setup):
    clock, _, room = setup
    room.join("a", "Ada", "s1")
    room.join("b", "Bo", "s2")
    room.start("a", seed=2)
    room.disconnect("b", "s2")
    clock.t += OFFLINE_GRACE_S + 0.5
    assert room.tick()
    assert "b" in room.game.offline
    room.join("b", "Bo", "s4")
    assert "b" not in room.game.offline


def test_shift_change_needs_two(setup):
    _, _, room = setup
    room.join("a", "Ada", "s1")
    room.set_mission("a", "shift")
    with pytest.raises(ActionError, match="at least 2"):
        room.start("a")
