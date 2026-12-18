"""Websocket API used by the card.

  family_calendar/fetch      {start, end}        -> everything for that date range
  family_calendar/subscribe  {}                  -> {rev, kind} whenever data changes
  family_calendar/action     {action, data}      -> changes (see ACTIONS)

Any signed-in user may use it (kids included), like the shopping list.
"""

from __future__ import annotations

from typing import Any

import voluptuous as vol

from homeassistant.components import websocket_api
from homeassistant.components.todo import TodoListEntityFeature
from homeassistant.core import HomeAssistant, callback
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_connect
from homeassistant.util import dt as dt_util

from . import recipes
from .const import DOMAIN, SIGNAL_UPDATED, VERSION
from .devices import hass_phones_by_user
from .doodles import DoodleError
from .kids import may
from .store import FamilyData, FamilyError, PinRequired

# Which parent-lock feature protects which action.
ACTION_LOCK = {
    "member/save": "settings",
    "member/delete": "settings",
    "member/reorder": "settings",
    "member/calendars": "settings",
    "source/save": "settings",
    "source/delete": "settings",
    "settings/save": "settings",
    "todo/save": "settings",
    "todo/delete": "settings",
    "todo/remind": "settings",
    "chores/test": "settings",
    "chore/save": "chores",
    "chore/delete": "chores",
    "break/save": "chores",
    "break/delete": "chores",
    "reward/save": "rewards",
    "reward/delete": "rewards",
    "reward/undo": "rewards",
    "reward/redeem": "redeem",
    "event/create": "events",
    "event/update": "events",
    "event/delete": "events",
    "meal/set": "meals",
    "meal/ingredients": "meals",
    "doodle/delete": "doodles",
}


@callback
def async_register_websocket(hass: HomeAssistant) -> None:
    websocket_api.async_register_command(hass, ws_fetch)
    websocket_api.async_register_command(hass, ws_subscribe)
    websocket_api.async_register_command(hass, ws_action)
    websocket_api.async_register_command(hass, ws_pending_open)


@websocket_api.websocket_command({vol.Required("type"): "family_calendar/pending_open"})
@callback
def ws_pending_open(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    """A list reminder this user hasn't opened yet: the app opens it even if it ignored the notification's link."""
    data = hass.data.get(DOMAIN)
    url = data.take_pending(connection.user.id) if data and connection.user else ""
    connection.send_result(msg["id"], {"url": url})


def _data(hass: HomeAssistant, connection, msg) -> FamilyData | None:
    data = hass.data.get(DOMAIN)
    if data is None:
        connection.send_error(msg["id"], "not_loaded", "Family Calendar is not set up. Add the integration first.")
    return data


@websocket_api.websocket_command(
    {vol.Required("type"): "family_calendar/fetch", vol.Required("start"): str, vol.Required("end"): str}
)
@websocket_api.async_response
async def ws_fetch(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    await data.doodles.async_refresh()  # notices doodles deleted in the media browser
    try:
        result = data.snapshot(msg["start"], msg["end"])
    except FamilyError as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    result["version"] = VERSION
    # each HA user's Companion apps: a member linked to a Person gets these as phones
    result["user_phones"] = hass_phones_by_user(hass)
    connection.send_result(msg["id"], result)


@websocket_api.websocket_command({vol.Required("type"): "family_calendar/subscribe"})
@callback
def ws_subscribe(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    @callback
    def forward(change: dict[str, Any]) -> None:
        connection.send_message(websocket_api.event_message(msg["id"], change))

    connection.subscriptions[msg["id"]] = async_dispatcher_connect(hass, SIGNAL_UPDATED, forward)
    connection.send_result(msg["id"])


async def _recipes(coro: Any) -> Any:
    try:
        return await coro
    except recipes.RecipesUnavailable as err:
        raise FamilyError(f"{err}. You can still type the meal.") from err


async def _add_ingredients(data: FamilyData, day: str, slot: str, entity: str) -> dict[str, Any]:
    """Put a planned recipe's ingredients on a to-do list, each noting how much is for that recipe."""
    rec = data.meal_recipe(day, slot)
    if not rec:
        raise FamilyError("This meal was typed in, so there are no ingredients to add")
    hass = data.hass
    state = hass.states.get(entity) if entity.startswith("todo.") else None
    if state is None:
        raise FamilyError("Pick the shopping list for the ingredients")
    info = await _recipes(recipes.details(hass, rec["id"]))
    try:
        result = await _write_ingredients(hass, entity, state, rec, info)
    except HomeAssistantError as err:
        raise FamilyError(f"Could not change the list: {err}") from err
    await data.save_quiet()  # remembers what was added, to take it off again with the meal
    return result


async def _write_ingredients(hass: HomeAssistant, entity: str, state: Any, rec: dict[str, Any], info: dict[str, Any]) -> dict[str, Any]:
    resp = await hass.services.async_call(
        "todo", "get_items", {"entity_id": entity}, blocking=True, return_response=True
    )
    items = (resp or {}).get(entity, {}).get("items", [])
    notes = bool(int(state.attributes.get("supported_features", 0)) & TodoListEntityFeature.SET_DESCRIPTION_ON_ITEM)
    added = updated = 0
    written: list[dict[str, Any]] = []
    url = info.get("url") or rec.get("url")
    for op in recipes.plan_ingredients(info["ingredients"], info["name"], url, items):
        before = next((i.get("description") or "" for i in items if i.get("uid") == op.get("uid")), "")
        note = op["description"][len(before) + 3:] if op["op"] == "update" and before else op["description"]
        written.append({"name": op["item"], "note": note if notes else "", "new": op["op"] == "add"})
        if op["op"] == "add":
            payload = {"entity_id": entity, "item": op["item"]}
            if notes:
                payload["description"] = op["description"]
            await hass.services.async_call("todo", "add_item", payload, blocking=True)
            added += 1
        elif notes:
            await hass.services.async_call(
                "todo", "update_item", {"entity_id": entity, "item": op["uid"], "description": op["description"]}, blocking=True
            )
            updated += 1
    rec["added"] = {"entity": entity, "items": written}
    return {"added": added, "updated": updated}


async def _run(data: FamilyData, action: str, p: dict[str, Any]) -> Any:
    scope = p.get("scope") if p.get("scope") in ("this", "future", "all") else "all"
    token = p.get("unlock")
    feature = ACTION_LOCK.get(action)
    if action == "chore/toggle" and p.get("done") is False:
        feature = "chore_undo"
    data.check_lock(feature, token)
    match action:
        case "pin/unlock":
            return data.unlock(p.get("pin", ""))
        case "pin/lock":
            return data.lock(token)
        case "pin/check":
            return {"unlocked": data.is_unlocked(token)}
        case "pin/set":
            return await data.set_pin(p, token)
        case "member/save":
            return await data.save_member(p.get("member") or {})
        case "member/delete":
            return await data.delete_member(p.get("id", ""))
        case "member/reorder":
            return await data.reorder_members(list(p.get("ids") or []))
        case "event/create":
            if isinstance(p.get("events"), list):
                return await data.create_events(p["events"])
            return await data.create_event(p.get("event") or {})
        case "event/update":
            return await data.update_event(p.get("id", ""), p.get("event") or {}, p.get("occurrence"), scope)
        case "event/delete":
            return await data.delete_event(p.get("id", ""), p.get("occurrence"), scope)
        case "chore/save":
            return await data.save_chore(p.get("chore") or {})
        case "chore/delete":
            return await data.delete_chore(p.get("id", ""))
        case "break/save":
            return await data.save_break(p.get("break") or {})
        case "break/delete":
            return await data.delete_break(p.get("id", ""))
        case "chore/toggle":
            return await data.toggle_chore(p.get("id", ""), p.get("date", ""), p.get("by"), p.get("done"))
        case "settings/save":
            return await data.save_settings(p.get("settings") or {})
        case "events/export":
            return data.export_events()
        case "reward/save":
            return await data.save_reward(p.get("reward") or {})
        case "reward/delete":
            return await data.delete_reward(p.get("id", ""))
        case "reward/redeem":
            return await data.redeem_reward(p.get("id", ""), p.get("member", ""))
        case "reward/undo":
            return await data.undo_redemption(p.get("id", ""))
        case "doodle/save":
            return await data.save_doodle(p.get("doodle") or {})
        case "doodle/get":
            return await data.get_doodle(p.get("id", ""))
        case "doodle/png":
            return await data.set_doodle_png(p.get("id", ""), p.get("png", ""))
        case "doodle/delete":
            return await data.delete_doodle(p.get("id", ""))
        case "todo/save":
            return await data.save_todo(p.get("list") or {})
        case "todo/assign":
            return await data.assign_todo(p.get("entity", ""), p.get("uid", ""), list(p.get("members") or []))
        case "todo/prune":
            return await data.prune_todo(p.get("entity", ""), list(p.get("uids") or []))
        case "todo/remind":
            # "Send now" in the list settings: the reminder to the list's people, as on arrival
            if data.reminders is None:
                raise FamilyError("Reminders are not running")
            # a test: to one family member's phones (as if they arrived), or to the list's people
            entity = p.get("entity", "")
            src = next((s for s in data.todo_sources if s["entity"] == entity), {})
            if p.get("member"):
                if not (member := data.member(p["member"])):
                    raise FamilyError("Unknown family member")
                if not member.get("phones"):
                    raise FamilyError(f"{member['name']} has no phone linked (Family → {member['name']} → Phones)")
                targets = [member]
            else:
                wanted = src.get("notify") or []
                targets = [m for m in data.members if m.get("phones") and (not wanted or m["id"] in wanted)]
            sent = 0
            for member in targets:
                sent += await data.reminders.async_send(entity, member, "the store (test)")
            return {"sent": sent, "empty": sent == 0}
        case "chores/test":
            # Settings → Chores → Send test: the summary to one parent's phones now
            if data.chore_digest is None:
                raise FamilyError("The chore summary is not running")
            member = data.member(p.get("member", ""))
            if not member or member.get("kid"):
                raise FamilyError("Pick a parent")
            if not member.get("phones"):
                raise FamilyError(f"{member['name']} has no phone linked (Family → {member['name']} → Phones)")
            return {"sent": await data.chore_digest.async_test(member["id"])}
        case "todo/delete":
            return await data.delete_todo(p.get("entity", ""))
        case "source/save":
            return await data.save_source(p.get("source") or {})
        case "member/calendars":
            return await data.set_member_calendars(p.get("id", ""), list(p.get("entities") or []))
        case "source/delete":
            return await data.delete_source(p.get("entity", ""))
        case "meal/set":
            return await data.set_meal(p.get("date", ""), p.get("slot", ""), p.get("text", ""), p.get("recipe"))
        # Recipes (optional, read only from Cookidoo); "recent" works without Cookidoo.
        case "recipes/status":
            sync = getattr(data, "cookidoo_meals", None)
            return {
                "available": recipes.available(data.hass),
                "sync": bool(sync and sync.enabled),
                "problem": sync.last_error if sync else None,
                "waiting": len((data.data.get("cookidoo_sync") or {}).get("outbox", [])),
            }
        case "recipes/recent":
            today = dt_util.now().date().isoformat()
            return recipes.recent_meals(data.data["meals"], data.data.get("meal_recipes", {}), today)
        case "recipes/search":
            return await _recipes(recipes.search(data.hass, str(p.get("query", "")), int(p.get("page") or 0)))
        case "recipes/collections":
            return await _recipes(recipes.collections(data.hass))
        case "meal/ingredients":
            return await _add_ingredients(data, p.get("date", ""), p.get("slot", ""), str(p.get("entity", "")))
    raise FamilyError(f"Unknown action '{action}'")


@websocket_api.websocket_command(
    {vol.Required("type"): "family_calendar/action", vol.Required("action"): str, vol.Optional("data", default={}): dict}
)
@websocket_api.async_response
async def ws_action(hass: HomeAssistant, connection: websocket_api.ActiveConnection, msg: dict[str, Any]) -> None:
    if (data := _data(hass, connection, msg)) is None:
        return
    # a kid signed in with their own account: only what their limits allow
    me = data.member_for_user(connection.user.id if connection.user else None)
    if me and me.get("kid") and not may(msg["action"], me.get("limits")):
        connection.send_error(msg["id"], "kid", "Ask a parent to do that 🙂")
        return
    try:
        result = await _run(data, msg["action"], msg["data"])
    except PinRequired as err:
        connection.send_error(msg["id"], "locked", str(err))
        return
    except (FamilyError, DoodleError, ValueError, TypeError, KeyError) as err:
        connection.send_error(msg["id"], "invalid", str(err))
        return
    connection.send_result(msg["id"], {"result": result, "rev": data.rev})
