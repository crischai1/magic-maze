import random

import pytest

from app.engine.roles import ACTIONS, MOVES, deal_roles, rotate_roles


@pytest.mark.parametrize("n", range(1, 9))
@pytest.mark.parametrize("seed", range(25))
def test_every_action_is_covered_and_everyone_gets_something(n, seed):
    pids = [f"p{i}" for i in range(n)]
    roles = deal_roles(pids, random.Random(seed))
    assert set(roles) == set(pids)
    assert all(roles[p] for p in pids)
    assert set().union(*roles.values()) == set(ACTIONS)
    if n <= 4:
        assert all(any(a in MOVES for a in roles[p]) for p in pids)


def test_rotate_passes_to_next_player():
    roles = {"a": ["N"], "b": ["E"], "c": ["S"]}
    assert rotate_roles(["a", "b", "c"], roles) == {"a": ["S"], "b": ["N"], "c": ["E"]}
