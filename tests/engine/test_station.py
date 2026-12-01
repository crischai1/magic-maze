import random
from collections import deque

import pytest

from app.engine.station import (
    DIRS,
    DOOR_SLOTS,
    OPP,
    SIZE,
    generate_module,
    generate_start_module,
)


def reachable(module, start):
    """Cells reachable inside a module by walking or riding its conduit."""
    seen = {start}
    q = deque([start])
    while q:
        c, r = q.popleft()
        cell = module.cell(c, r)
        nxt = []
        for side in cell.open:
            dx, dy = DIRS[side]
            if 0 <= c + dx < SIZE and 0 <= r + dy < SIZE:
                nxt.append((c + dx, r + dy))
        if cell.link:
            nxt.append(cell.link)
        for p in nxt:
            if p not in seen:
                seen.add(p)
                q.append(p)
    return seen


@pytest.mark.parametrize("seed", range(200))
@pytest.mark.parametrize("split", [False, True])
def test_modules_are_fully_connected_and_symmetric(seed, split):
    rng = random.Random(seed)
    payload = [("core", "cyan"), ("gate", "lime"), ("pylon", None)]
    module = generate_module(rng, 1, 0, 1, {"W", "N", "E"}, payload, split=split)
    assert reachable(module, (0, 0)) == {(c, r) for r in range(SIZE) for c in range(SIZE)}
    for r in range(SIZE):
        for c in range(SIZE):
            for side in module.cell(c, r).open:
                dx, dy = DIRS[side]
                if 0 <= c + dx < SIZE and 0 <= r + dy < SIZE:
                    assert OPP[side] in module.cell(c + dx, r + dy).open
                else:
                    # only door slots may open onto the module boundary
                    assert DOOR_SLOTS[side] == (c, r) and side in module.doors
    features = sorted(
        (cell.feature, cell.color) for row in module.cells for cell in row if cell.feature and cell.feature != "conduit"
    )
    assert features == sorted(payload)
    for side in module.doors:
        c, r = DOOR_SLOTS[side]
        assert module.cell(c, r).feature in (None, "conduit")
    assert set(module.door_colors) == module.doors
    assert len(set(module.door_colors.values())) == len(module.doors)
    conduits = [cell for row in module.cells for cell in row if cell.feature == "conduit"]
    assert len(conduits) == (2 if split else 0)


def test_door_slots_line_up_between_neighbours():
    for side, (dx, dy) in DIRS.items():
        c, r = DOOR_SLOTS[side]
        oc, orow = DOOR_SLOTS[OPP[side]]
        # stepping out of this door lands exactly on the neighbour's matching door
        assert ((c + dx) % SIZE, (r + dy) % SIZE) == (oc, orow)


def test_start_module_has_four_doors_and_pads():
    m = generate_start_module(random.Random(1), ["cyan", "magenta", "lime", "amber"])
    assert m.doors == {"N", "E", "S", "W"}
    starts = [cell.color for row in m.cells for cell in row if cell.feature == "start"]
    assert sorted(starts) == ["amber", "cyan", "lime", "magenta"]
