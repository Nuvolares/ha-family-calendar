"""
Meal plan ⇄ Cookidoo week planner (optional, Settings → Meals).

When it is switched on and the Cookidoo integration is set up:

- A recipe planned in Family Calendar goes into Cookidoo's planner on that day,
  and its ingredients onto Cookidoo's shopping list (List Sync then brings them
  to the Home Assistant shopping list, with how much is for which recipe).
- A recipe planned in the Cookidoo app shows up in the meal plan that day, as
  one more meal that day (or, when planning by meal, in the chosen slot: Dinner
  by default, the next free slot when that one is taken), with its ingredients
  added the same way.
- A meal removed on either side is removed on the other, and its ingredients
  leave the shopping list unless the recipe is still planned on another day.

Typed meals stay in Family Calendar only. Without Cookidoo, or with the switch
off, nothing here runs. A Cookidoo outage only delays: changes are retried.
"""

from __future__ import annotations

import asyncio
import logging
from datetime import date, timedelta
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

WINDOW_DAYS = 28  # today and the next four weeks
TIMEOUT_S = 25
DEFAULT_SLOTS = ["breakfast", "lunch", "dinner", "snack"]


# ------------------------------------------------------------------ pure helpers


def window(today: date) -> list[str]:
    return [(today + timedelta(days=i)).isoformat() for i in range(WINDOW_DAYS)]


def pick_slot(meals_today: dict[str, str], preferred: str, slots: list[str]) -> str:
    """The preferred slot when it is free, else the next free one after it, else the preferred one."""
    order = [s.lower() for s in (slots or DEFAULT_SLOTS)]
    preferred = (preferred or "dinner").lower()
    if preferred not in order:
        order.append(preferred)
    start = order.index(preferred)
    for s in order[start:] + order[:start]:
        if not meals_today.get(s):
            return s
    return preferred


def new_key(meals_today: dict[str, str]) -> str:
    """By-day meal plan: the next free key (m1, m2, …) for one more meal that day."""
    for i in range(1, 50):
        if not meals_today.get(f"m{i}"):
            return f"m{i}"
    return f"m{len(meals_today) + 1}"


def diff(
    fc_recipes: dict[str, dict[str, dict[str, Any]]],
    seen: dict[str, list[str]],
    now: dict[str, list[dict[str, Any]]],
    days: list[str],
) -> dict[str, list[Any]]:
    """
    Compare the meal plan, Cookidoo's planner now, and Cookidoo's planner last time.

    Returns what to do:
      to_fc:     [(day, recipe)]      planned in the Cookidoo app → add to the meal plan
      from_fc:   [(day, slot, id)]    removed in the Cookidoo app → remove from the meal plan
      to_ck:     [(day, recipe)]      in the meal plan but never sent → add to Cookidoo
      from_ck:   [(day, id)]          removed from the meal plan while the sync was not
                                      running (restart, Cookidoo down) → remove in Cookidoo
    """
    to_fc, from_fc, to_ck, from_ck = [], [], [], []
    for day in days:
        ck = now.get(day, [])
        ck_ids = [r["id"] for r in ck]
        before = set(seen.get(day, []))
        fc_day = fc_recipes.get(day, {})
        fc_ids = {v["id"] for v in fc_day.values()}
        for r in ck:
            if r["id"] not in before and r["id"] not in fc_ids:
                to_fc.append((day, r))
        for slot, rec in fc_day.items():
            if rec["id"] in before and rec["id"] not in ck_ids:
                from_fc.append((day, slot, rec["id"]))
            elif rec["id"] not in before and rec["id"] not in ck_ids:
                to_ck.append((day, rec))
        for rid in dict.fromkeys(ck_ids):
            if rid in before and rid not in fc_ids:
                from_ck.append((day, rid))
    return {"to_fc": to_fc, "from_fc": from_fc, "to_ck": to_ck, "from_ck": from_ck}


def still_planned(recipe_id: str, fc_recipes: dict[str, dict[str, dict[str, Any]]], from_day: str) -> bool:
    """Is the recipe planned on any day from `from_day` on?"""
    return any(
        rec.get("id") == recipe_id
        for day, slots in fc_recipes.items()
        if day >= from_day
        for rec in slots.values()
    )


# ------------------------------------------------------------------ the sync


class CookidooMeals:
    """Keeps the meal plan and Cookidoo's planner in step (only when switched on)."""

    def __init__(self, hass: HomeAssistant, data: Any) -> None:
        self.hass = hass
        self.data = data
        self.lock = asyncio.Lock()
        self.last_error: str | None = None

    # settings ---------------------------------------------------------------

    @property
    def conf(self) -> dict[str, Any]:
        return self.data.data["settings"].get("cookidoo_meals") or {}

    @property
    def state(self) -> dict[str, Any]:
        return self.data.data.setdefault("cookidoo_sync", {"seen": {}, "outbox": []})

    def _client(self) -> Any:
        from .recipes import _client  # noqa: PLC0415

        return _client(self.hass)

    @property
    def enabled(self) -> bool:
        return bool(self.conf.get("sync")) and self._client() is not None

    async def _ck(self, name: str, *args: Any) -> Any:
        client = self._client()
        if client is None:
            raise RuntimeError("Cookidoo is not set up")
        async with asyncio.timeout(TIMEOUT_S):
            return await getattr(client, name)(*args)

    def _refresh_cookidoo(self) -> None:
        """Ask the Cookidoo integration to reload its lists, so List Sync sees the change soon."""
        for entry in self.hass.config_entries.async_entries("cookidoo"):
            coord = getattr(entry, "runtime_data", None)
            if coord is not None and hasattr(coord, "async_request_refresh"):
                self.hass.async_create_task(coord.async_request_refresh())

    # one change from the meal plan --------------------------------------------

    async def meal_changed(self, day: str, old: dict[str, Any] | None, new: dict[str, Any] | None) -> None:
        """A meal was planned, changed or cleared in Family Calendar."""
        if not self.enabled or day < date.today().isoformat():
            return
        if old and new and old.get("id") == new.get("id"):
            return
        async with self.lock:
            if old:
                self.state["outbox"].append({"op": "remove", "day": day, "id": old["id"]})
            if new:
                self.state["outbox"].append({"op": "add", "day": day, "id": new["id"]})
            await self._flush()
            await self.data.save_quiet()

    async def _flush(self) -> None:
        """Send queued changes to Cookidoo; whatever fails stays queued for the next round."""
        outbox, self.state["outbox"] = self.state["outbox"], []
        seen = self.state["seen"]
        changed = False
        today = date.today().isoformat()
        for n, job in enumerate(outbox):
            try:
                day = date.fromisoformat(job["day"])
                if job["op"] == "add":
                    await self._ck("add_recipes_to_calendar", day, [job["id"]])
                    seen.setdefault(job["day"], [])
                    if job["id"] not in seen[job["day"]]:
                        seen[job["day"]].append(job["id"])
                    await self._ensure_ingredients(job["id"])
                else:
                    await self._ck("remove_recipe_from_calendar", day, job["id"])
                    if job["id"] in seen.get(job["day"], []):
                        seen[job["day"]].remove(job["id"])
                    if not still_planned(job["id"], self.data.data.get("meal_recipes", {}), today):
                        await self._ck("remove_ingredient_items_for_recipes", [job["id"]])
                changed = True
                self.last_error = None
            except Exception as err:  # noqa: BLE001 - Cookidoo unreachable: keep the rest for later
                _LOGGER.debug("Cookidoo meal sync: %s failed: %s", job, err)
                self.last_error = str(err) or type(err).__name__
                self.state["outbox"] = outbox[n:] + self.state["outbox"]
                break
        if changed:
            self._refresh_cookidoo()

    async def _ensure_ingredients(self, recipe_id: str) -> None:
        on_list = {str(r.id) for r in await self._ck("get_shopping_list_recipes")}
        if str(recipe_id) not in on_list:
            await self._ck("add_ingredient_items_for_recipes", [recipe_id])

    # changes made in the Cookidoo app -----------------------------------------

    async def poll(self) -> None:
        """Every few minutes: send what is queued, then take in what changed in the Cookidoo app."""
        if not self.enabled:
            return
        async with self.lock:
            await self._flush()
            if self.state["outbox"]:
                await self.data.save_quiet()
                return  # Cookidoo is not reachable; try again next round
            today = date.today()
            days = window(today)
            now: dict[str, list[dict[str, Any]]] = {}
            try:
                for week in range(0, WINDOW_DAYS, 7):
                    for cal_day in await self._ck("get_recipes_in_calendar_week", today + timedelta(days=week)):
                        key = str(cal_day.id)[:10]
                        now[key] = [
                            {
                                "id": str(r.id),
                                "name": r.name,
                                "url": getattr(r, "url", "") or "",
                                "image": getattr(r, "thumbnail", None) or getattr(r, "image", None) or "",
                            }
                            for r in cal_day.recipes
                        ]
            except Exception as err:  # noqa: BLE001
                self.last_error = str(err) or type(err).__name__
                _LOGGER.debug("Cookidoo meal sync: reading the planner failed: %s", err)
                return
            fc = self.data.data.get("meal_recipes", {})
            todo = diff(fc, self.state["seen"], now, days)
            conf = self.conf
            for day, rec in todo["to_fc"]:
                today_meals = self.data.data["meals"].get(day, {})
                by_day = (self.data.data["settings"].get("meal_mode") or "day") != "slots"
                slot = new_key(today_meals) if by_day else pick_slot(today_meals, conf.get("slot", "dinner"), conf.get("slots") or [])
                await self.data.set_meal(day, slot, rec["name"], rec, push=False)
                try:
                    await self._ensure_ingredients(rec["id"])
                except Exception as err:  # noqa: BLE001
                    self.last_error = str(err)
            for day, slot, rid in todo["from_fc"]:
                await self.data.set_meal(day, slot, "", None, push=False)
                if not still_planned(rid, self.data.data.get("meal_recipes", {}), today.isoformat()):
                    try:
                        await self._ck("remove_ingredient_items_for_recipes", [rid])
                    except Exception as err:  # noqa: BLE001
                        self.last_error = str(err)
            for day, rec in todo["to_ck"]:
                self.state["outbox"].append({"op": "add", "day": day, "id": rec["id"]})
            for day, rid in todo["from_ck"]:
                self.state["outbox"].append({"op": "remove", "day": day, "id": rid})
            self.state["seen"] = {d: [r["id"] for r in now.get(d, [])] for d in days if now.get(d)}
            await self._flush()
            if todo["to_fc"] or todo["from_fc"]:
                self._refresh_cookidoo()
            self.last_error = None if not self.state["outbox"] else self.last_error
            await self.data.save_quiet()
