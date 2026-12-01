"""Splitting the seven drone controls between the crew."""
from __future__ import annotations

import random

MOVES = ["N", "E", "S", "W"]
SPECIALS = ["scan", "conduit", "warp"]
ACTIONS = MOVES + SPECIALS


def deal_roles(player_ids: list[str], rng: random.Random) -> dict[str, list[str]]:
    """Give every action to at least one player and every player at least one action.

    With up to four players each person gets at least one movement direction, so
    nobody sits around with only rarely-used specials.
    """
    n = len(player_ids)
    if n == 0:
        return {}
    hands: list[list[str]] = [[] for _ in range(n)]
    if n == 1:
        hands[0] = list(ACTIONS)
    elif n <= 4:
        moves = MOVES[:]
        rng.shuffle(moves)
        for i, move in enumerate(moves):
            hands[i % n].append(move)
        specials = SPECIALS[:]
        rng.shuffle(specials)
        for special in specials:
            fewest = min(len(h) for h in hands)
            choices = [h for h in hands if len(h) == fewest]
            rng.choice(choices).append(special)
    else:
        deck = ACTIONS[:]
        rng.shuffle(deck)
        for i, action in enumerate(deck):
            hands[i % n].append(action)
        for i in range(len(deck), n):  # 8 players: someone doubles up on a direction
            hands[i].append(rng.choice(MOVES))
    order = {a: i for i, a in enumerate(ACTIONS)}
    for hand in hands:
        hand.sort(key=order.__getitem__)
    players = player_ids[:]
    rng.shuffle(players)
    return {pid: hand for pid, hand in zip(players, hands)}


def rotate_roles(order: list[str], roles: dict[str, list[str]]) -> dict[str, list[str]]:
    """Each player receives the hand of the player before them in ``order``."""
    return {pid: roles[order[i - 1]] for i, pid in enumerate(order)}
