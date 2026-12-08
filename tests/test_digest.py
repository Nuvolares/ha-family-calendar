"""Tests for digest.py: the kids' chore summary for the parents."""

import importlib.util
from pathlib import Path

_spec = importlib.util.spec_from_file_location(
    "digest", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "digest.py"
)
dg = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(dg)


def _entry(chore, member, title, stars=1, day="2026-12-08"):
    return {"chore": chore, "day": day, "member": member, "title": title, "emoji": "", "stars": stars}


def test_due():
    assert dg.due(14, 0, 60) and not dg.due(14, 30, 60)
    assert dg.due(14, 30, 30) and dg.due(15, 0, 30)
    assert dg.due(14, 0, 120) and not dg.due(15, 0, 120)
    assert dg.clean_every("30") == 30 and dg.clean_every(45) == 60 and dg.clean_every(None) == 60


def test_queue_collects_once_and_forgets_unticked():
    q = dg.queue_add([], _entry("c1", "kid", "Bed"))
    q = dg.queue_add(q, _entry("c2", "kid", "Dog"))
    q = dg.queue_add(q, _entry("c1", "kid", "Bed"))  # ticked twice: once in the summary
    assert [e["chore"] for e in q] == ["c2", "c1"]
    q = dg.queue_remove(q, "c2", "2026-12-08")
    assert [e["chore"] for e in q] == ["c1"]


def test_message_groups_by_kid():
    entries = [_entry("c1", "a", "Make bed", 2), _entry("c2", "b", "Feed the dog"), _entry("c3", "a", "Homework", 3)]
    title, text = dg.message(entries, {"a": "Alex", "b": "Mia"})
    assert title == "✅ 3 chores done"
    assert text.split("\n") == ["Alex (⭐ 5): ✔️ Make bed, ✔️ Homework", "Mia (⭐ 1): ✔️ Feed the dog"]
    assert dg.message(entries[:1], {"a": "Alex"})[0] == "✅ 1 chore done"
    data = dg.payload(title, text, "/dash?tab=chores")["data"]
    assert data["url"] == data["clickAction"] == "/dash?tab=chores"
