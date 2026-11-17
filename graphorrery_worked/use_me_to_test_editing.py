"""use_me_to_test_editing — a small made-up module to try GraphOrrery's code panel on: edit it, save it, break it.

Version: 1.0 · Updated: 2026-11-16 · Author: GraphOrrery

Purpose: nothing in GraphOrrery uses this file. It is part of the example graph (graphorrery_worked/graph.json), so
pick one of its nodes in the graph, open it in the code panel, click Edit, change something and Save — the file on
disk changes like any edit. Restore it with `git checkout -- graphorrery_worked/use_me_to_test_editing.py`.

Usage: python use_me_to_test_editing.py
Arguments: none
Dependencies: the Python standard library only
History:
  1.0  a pantry of items, their total value and a restock list
"""
from __future__ import annotations

from dataclasses import dataclass


@dataclass
class Item:
    """One thing on a shelf: its name, how many there are, and the price of one."""
    name: str
    count: int
    price: float


def item_value(item: Item) -> float:
    """What all of one item is worth."""
    return item.count * item.price


def total_value(pantry: list[Item]) -> float:
    """What everything in the pantry is worth."""
    return sum(item_value(item) for item in pantry)


def needs_restock(item: Item, minimum: int = 2) -> bool:
    """Whether an item is running low."""
    return item.count < minimum


def restock_list(pantry: list[Item]) -> list[str]:
    """The names of the items running low."""
    return [item.name for item in pantry if needs_restock(item)]


def report(pantry: list[Item]) -> str:
    """A one-line summary of the pantry."""
    low = restock_list(pantry)
    return f"{len(pantry)} items worth {total_value(pantry):.2f}; restock: {', '.join(low) or 'nothing'}"


if __name__ == "__main__":
    print(report([Item("rice", 3, 2.5), Item("beans", 1, 1.25), Item("oil", 0, 6.0)]))
