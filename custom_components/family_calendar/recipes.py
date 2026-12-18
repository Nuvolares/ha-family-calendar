"""
Recipes for the meal plan, and their ingredients for a shopping list.

Everything here is optional. Recipes come from the Cookidoo integration when it
is set up and logged in (read only, through its own login): search, your
collections, and a recipe's ingredients. Without it the meal plan works as
before, typed by hand, and "Recent" still offers the meals you planned lately.

Nothing is ever written to Cookidoo.
"""

from __future__ import annotations

import asyncio
import logging
import re
import time
from datetime import date, timedelta
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:
    from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

TIMEOUT_S = 25
COLLECTIONS_TTL_S = 600
MAX_PAGES = 5
# Ingredients nobody buys.
SKIP = {"water", "ice", "ice cubes", "tap water"}
FAVOURITE = re.compile(r"favou?rite|favorit|lieblings|bookmark|saved", re.IGNORECASE)


class RecipesUnavailable(Exception):
    """Cookidoo is not set up, not logged in or not reachable."""


def norm(text: str) -> str:
    return re.sub(r"\s+", " ", (text or "").strip().rstrip(".")).casefold()


# ------------------------------------------------------------------ pure helpers


def recent_meals(
    meals: dict[str, dict[str, str]],
    recipes: dict[str, dict[str, dict[str, Any]]],
    today: str,
    limit: int = 24,
    days: int = 120,
) -> list[dict[str, Any]]:
    """Meals planned lately, newest first, each once: {'text', 'recipe' (or None), 'day'}."""
    end = date.fromisoformat(today) + timedelta(days=14)  # planned ahead counts too
    start = end - timedelta(days=days)
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for day in sorted((d for d in meals if start.isoformat() <= d <= end.isoformat()), reverse=True):
        for slot, text in meals[day].items():
            recipe = (recipes.get(day) or {}).get(slot)
            key = f"r:{recipe['id']}" if recipe else f"t:{norm(text)}"
            if not text or key in seen:
                continue
            seen.add(key)
            out.append({"text": text, "recipe": recipe, "day": day})
            if len(out) >= limit:
                return out
    return out


def ingredient_note(amount: str, recipe_name: str, url: str | None) -> str:
    """'1/4 gal for [Soup](link)' — the same wording List Sync uses."""
    link = f"[{recipe_name}]({url})" if url else recipe_name
    return f"{amount} for {link}" if amount else f"for {link}"


def plan_ingredients(
    ingredients: list[tuple[str, str]],
    recipe_name: str,
    url: str | None,
    existing: list[dict[str, Any]],
) -> list[dict[str, Any]]:
    """
    What to write to the shopping list for one recipe.

    `ingredients` are (name, amount); `existing` the list's items. An open item
    of the same name gets the recipe added to its note; anything else is added.
    A recipe already in an item's note is not added twice.
    """
    open_items = {norm(i["summary"]): i for i in existing if i.get("status") != "completed"}
    ops: list[dict[str, Any]] = []
    done: set[str] = set()
    merged: dict[str, list[str]] = {}
    names: dict[str, str] = {}
    for name, amount in ingredients:
        key = norm(name)
        if not key or key in SKIP:
            continue
        names.setdefault(key, name)
        merged.setdefault(key, []).append(amount)
    for key, amounts in merged.items():
        if key in done:
            continue
        done.add(key)
        amount = " + ".join(a for a in amounts if a)
        note = ingredient_note(amount, recipe_name, url)
        item = open_items.get(key)
        if item is None:
            ops.append({"op": "add", "item": names[key], "description": note})
            continue
        desc = item.get("description") or ""
        if f"[{recipe_name}]" in desc or (not url and f"for {recipe_name}" in desc):
            continue
        ops.append({"op": "update", "uid": item["uid"], "item": item["summary"], "description": f"{desc} + {note}" if desc else note})
    return ops


def strip_note(description: str, note: str) -> str:
    """Take one recipe's part out of an item's note ('2 for [Pie](…) + 1 for [Soup](…)')."""
    desc = description or ""
    for piece in (f" + {note}", f"{note} + ", note):
        if note and piece in desc:
            return desc.replace(piece, "", 1).strip()
    return desc


def plan_undo(items: list[dict[str, Any]], added: list[dict[str, Any]]) -> list[dict[str, Any]]:
    """
    Undo what "Add ingredients" did for a meal that was removed.

    `added` is what was written: [{'name', 'note', 'new'}]. An item that was added
    and still carries only that note is removed; for one that was there already
    (or got other notes since), only this recipe's part of the note goes.
    Items you renamed or rewrote are left alone.
    """
    by_name: dict[str, list[dict[str, Any]]] = {}
    for i in items:
        by_name.setdefault(norm(i["summary"]), []).append(i)
    ops: list[dict[str, Any]] = []
    for a in added:
        note = a.get("note") or ""
        for item in by_name.get(norm(a.get("name", "")), []):
            desc = item.get("description") or ""
            if not note or note not in desc:
                continue
            rest = strip_note(desc, note)
            if a.get("new") and not rest:
                ops.append({"op": "remove", "uid": item["uid"]})
            else:
                ops.append({"op": "update", "uid": item["uid"], "description": rest})
            break
    return ops


# ------------------------------------------------------------------ Cookidoo


def _client(hass: HomeAssistant) -> Any:
    """The Cookidoo integration's logged-in client, or None."""
    from homeassistant.config_entries import ConfigEntryState  # noqa: PLC0415 - keeps the helpers testable without HA

    for entry in hass.config_entries.async_entries("cookidoo"):
        if entry.state is ConfigEntryState.LOADED:
            client = getattr(getattr(entry, "runtime_data", None), "cookidoo", None)
            if client is not None:
                return client
    return None


def available(hass: HomeAssistant) -> bool:
    """Can recipes be offered right now?"""
    return _client(hass) is not None


async def _call(hass: HomeAssistant, name: str, *args: Any, **kwargs: Any) -> Any:
    client = _client(hass)
    if client is None or not hasattr(client, name):
        raise RecipesUnavailable("Cookidoo is not set up")
    try:
        async with asyncio.timeout(TIMEOUT_S):
            return await getattr(client, name)(*args, **kwargs)
    except Exception as err:  # noqa: BLE001 - any Cookidoo problem means: no recipes now
        _LOGGER.debug("Cookidoo %s failed: %s", name, err)
        raise RecipesUnavailable("Cookidoo is not reachable right now") from err


def _hit(r: Any) -> dict[str, Any]:
    return {
        "id": str(r.id),
        "name": r.name,
        "image": getattr(r, "thumbnail", None) or getattr(r, "image", None),
        "url": getattr(r, "url", None),
        "minutes": round(r.total_time / 60) if getattr(r, "total_time", None) else None,
    }


async def search(hass: HomeAssistant, query: str, page: int = 0) -> dict[str, Any]:
    """Cookidoo search: {'recipes': [...], 'total': n}."""
    query = (query or "").strip()[:80]
    if not query:
        return {"recipes": [], "total": 0}
    # only recipes in your Cookidoo language (the search otherwise mixes in other languages)
    lang = getattr(getattr(_client(hass), "localization", None), "language", "") or ""
    extra = {"languages": lang.split("-")[0]} if lang else {}
    res = await _call(hass, "search_recipes", query, page=page, page_size=24, **extra)
    return {"recipes": [_hit(r) for r in res.recipes], "total": res.total}


_collections_cache: dict[int, tuple[float, list[dict[str, Any]]]] = {}


async def collections(hass: HomeAssistant) -> list[dict[str, Any]]:
    """Your Cookidoo collections, favourites first: [{'name', 'recipes': [...]}]."""
    cached = _collections_cache.get(id(hass))
    if cached and time.monotonic() - cached[0] < COLLECTIONS_TTL_S:
        return cached[1]
    out: list[dict[str, Any]] = []
    seen: set[str] = set()
    for getter, mine in (("get_custom_collections", True), ("get_managed_collections", False)):
        for page in range(MAX_PAGES):
            try:
                batch = await _call(hass, getter, page)
            except RecipesUnavailable:
                if not out and mine:
                    raise
                break
            new = [c for c in batch or [] if str(c.id) not in seen]
            if not new:
                break  # an empty page, or Cookidoo sent the same page again
            for col in new:
                seen.add(str(col.id))
                recipes = [_hit(r) for ch in col.chapters for r in ch.recipes]
                if recipes:
                    out.append({"name": col.name, "mine": mine, "recipes": recipes})
    out.sort(key=lambda c: (not FAVOURITE.search(c["name"]), not c["mine"], c["name"].casefold()))
    _collections_cache[id(hass)] = (time.monotonic(), out)
    return out


async def details(hass: HomeAssistant, recipe_id: str) -> dict[str, Any]:
    """A recipe's name, link, picture and ingredients [(name, amount)]."""
    r = await _call(hass, "get_recipe_details", str(recipe_id))
    return {
        **_hit(r),
        "ingredients": [(i.name, (i.description or "").strip()) for i in r.ingredients],
    }
