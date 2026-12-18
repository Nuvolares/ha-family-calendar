"""Family data: members, events, chores, meals and display settings, saved in .storage.

Lists are not stored here: the card uses Home Assistant's own to-do lists.
"""

from __future__ import annotations

from datetime import date, datetime, timedelta
import hashlib
import logging
from pathlib import Path
import re
import secrets
import time
from typing import Any
import uuid

from homeassistant.core import HomeAssistant
from homeassistant.exceptions import HomeAssistantError
from homeassistant.helpers.dispatcher import async_dispatcher_send
from homeassistant.helpers.storage import Store
from homeassistant.util import dt as dt_util

from . import recurrence as rec
from .breaks import PAUSES, clean_break, is_break_title, kinds_on, paused
from .const import DOMAIN, MEMBER_COLORS, SIGNAL_UPDATED, STORAGE_KEY, STORAGE_VERSION
from .doodles import GALLERY, DoodleFiles, notify_targets
from .devices import hass_phones_by_user
from .digest import clean_every, queue_add, queue_remove
from .kids import clean_limits
from .photos import (
    FOLDER as PHOTO_FOLDER,
    URL as PHOTO_URL,
    PhotoError,
    decode_photo,
    new_name,
    remove_photo,
    write_photo,
)
from .screen import clean_screen

_LOGGER = logging.getLogger(__name__)

COLOR_RE = re.compile(r"^#[0-9a-fA-F]{3,8}$")
MAX_TEXT = 500
DOODLE_TYPES = ("pen", "marker", "neon", "rainbow")
DOODLE_MAX_POINTS = 40000


class FamilyError(HomeAssistantError):
    """Invalid request from the card or a service."""


class PinRequired(FamilyError):
    """The action is protected by the parent PIN and the card is not unlocked."""


# Parent lock: what a PIN can protect. "settings" is always protected once a PIN exists.
LOCK_FEATURES = ("settings", "chores", "chore_undo", "rewards", "redeem", "events", "meals", "doodles")
LOCK_DEFAULT = ["settings", "chores", "chore_undo", "rewards", "redeem"]
UNLOCK_MINUTES = 5
PIN_TRIES = 5
PIN_WAIT = 30  # seconds after PIN_TRIES wrong PINs


def _hash_pin(pin: str, salt: str) -> str:
    return hashlib.pbkdf2_hmac("sha256", pin.encode(), bytes.fromhex(salt), 120_000).hex()


def _new_id() -> str:
    return uuid.uuid4().hex[:12]


def _clean_recipe(raw: Any) -> dict[str, Any] | None:
    """A picked recipe as stored with a meal: id, name, link and picture (only https)."""
    if not isinstance(raw, dict) or not raw.get("id") or not raw.get("name"):
        return None
    url = _text(raw.get("url"), 300)
    image = _text(raw.get("image"), 400)
    return {
        "id": _text(raw.get("id"), 40),
        "name": _text(raw.get("name"), 200),
        "url": url if url.startswith("https://") else "",
        "image": image if image.startswith("https://") else "",
    }


def _text(value: Any, limit: int = MAX_TEXT) -> str:
    return str(value or "").strip()[:limit]


def _color(value: Any) -> str | None:
    value = _text(value, 16)
    return value if COLOR_RE.match(value) else None


def _date(value: Any, field: str) -> str:
    value = _text(value, 10)
    if not rec.DATE_RE.match(value):
        raise FamilyError(f"{field}: expected YYYY-MM-DD")
    rec.parse_date(value)  # raises on 2026-02-31
    return value


def _when(value: Any, all_day: bool, field: str) -> str:
    value = _text(value, 25)
    try:
        return rec.fmt(rec.parse(value), all_day)
    except ValueError as err:
        raise FamilyError(f"{field}: invalid date/time '{value}'") from err


def _default() -> dict[str, Any]:
    return {
        "members": [],
        "events": {},
        "chores": {},
        "completions": {},
        # Rewards kids can buy with their stars, and what was redeemed (spent stars).
        "rewards": {},
        "redemptions": [],
        # Per-list settings for HA's to-do lists (own name, icon, hidden).
        "todo_sources": [],
        # Chores kids ticked off since the last summary to the parents (see chorenotify.py).
        "chore_queue": [],
        # School breaks and vacations (see breaks.py): {id: break}.
        "breaks": {},
        # Who a to-do item is for: {todo entity: {item uid: [member ids]}}.
        "todo_who": {},
        # family_calendar: an HA calendar (e.g. Google) that holds the family events instead of HA.
        "settings": {"family_calendar": ""},
        # "Draw a Doodle": drawings as strokes (newest first), so screens can play them back.
        "doodles": [],
        "meals": {},
        # The recipe behind a meal, when it was picked from Cookidoo: {day: {slot: {id, name, url, image}}}.
        "meal_recipes": {},
        # Per-calendar settings for the other HA calendars (Google, CalDAV, ...).
        # Every calendar shows up automatically; these only override name/color/owner/hidden.
        "sources": [],
    }


class FamilyData:
    """In-memory family data with immediate saving and change notifications."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self._store: Store[dict[str, Any]] = Store(hass, STORAGE_VERSION, STORAGE_KEY)
        self.data: dict[str, Any] = _default()
        self.rev = 0
        self.on_structure_change = None  # set by __init__: reload entities
        self.on_screen_change = None  # set by __init__: doorbell actions follow the settings
        self.reminders = None  # set by __init__: list reminders on arrival
        self.chore_digest = None  # set by __init__: the kids' chore summary for the parents
        # member id -> (dashboard link, until): opened by the app even when it ignored a notification's link
        self.pending_open: dict[str, tuple[str, float]] = {}
        self.doodles = DoodleFiles(hass)  # files in the media folder: Media → My media → doodles
        self._tokens: dict[str, float] = {}  # parent-lock unlock tokens -> expiry (monotonic)
        self._bad_pins = 0
        self._pin_wait_until = 0.0
        self._plan: tuple = ()
        # breaks found in calendars with "breaks" on (school calendars), for the next days
        self.cal_breaks: list[dict[str, Any]] = []

    async def async_load(self) -> None:
        stored = await self._store.async_load()
        if stored:
            base = _default()
            base.update(stored)
            base["settings"] = {**_default()["settings"], **(stored.get("settings") or {})}
            self.data = base
        for src in self.sources:  # 0.1.0 stored a single owner
            if "members" not in src:
                src["members"] = [src["member"]] if src.get("member") else []
            src.pop("member", None)
        self._plan = self.entity_plan()
        # up to 0.11 doodles lived in .storage: move them into the media folder
        legacy = self.data.get("doodles") or []
        if legacy:
            try:
                await self.doodles.async_migrate(legacy, {m["id"]: m["name"] for m in self.members})
            except OSError as err:
                _LOGGER.warning("Could not move the doodles to the media folder: %s", err)
            else:
                self.data["doodles"] = []
                await self._store.async_save(self.data)
        await self.doodles.async_refresh()

    def entity_plan(self) -> tuple:
        """Which entities should exist. When it changes, the entities are rebuilt.

        calendar.family_calendar only while family events live in HA, and a
        member calendar only for members without a linked calendar of their own.
        """
        return (
            not self.family_calendar,
            tuple((m["id"], m["name"], not self.linked_calendars(m["id"], include_hidden=True)) for m in self.members),
        )

    async def _commit(self, kind: str, structure: bool = False) -> None:
        self.rev += 1
        await self._store.async_save(self.data)
        async_dispatcher_send(self.hass, SIGNAL_UPDATED, {"rev": self.rev, "kind": kind})
        plan = self.entity_plan()
        if (structure or plan != self._plan) and self.on_structure_change:
            self.on_structure_change()
        self._plan = plan

    # ------------------------------------------------------------ members

    @property
    def members(self) -> list[dict[str, Any]]:
        return self.data["members"]

    def member(self, member_id: str) -> dict[str, Any] | None:
        return next((m for m in self.members if m["id"] == member_id), None)

    async def save_member(self, raw: dict[str, Any]) -> dict[str, Any]:
        name = _text(raw.get("name"), 40)
        if not name:
            raise FamilyError("A family member needs a name")
        member = self.member(raw.get("id") or "")
        is_new = member is None
        if is_new:
            member = {"id": _new_id()}
            self.members.append(member)
        renamed = member.get("name") != name
        member["name"] = name
        member["color"] = _color(raw.get("color")) or member.get("color") or MEMBER_COLORS[(len(self.members) - 1) % len(MEMBER_COLORS)]
        member["emoji"] = _text(raw.get("emoji"), 8)
        person = _text(raw.get("person"), 80)
        member["person"] = person if person.startswith("person.") else ""
        birthday = _text(raw.get("birthday"), 10)
        member["birthday"] = _date(birthday, "birthday") if birthday else ""
        if isinstance(raw.get("calendars"), list):
            self._link_member(member["id"], raw["calendars"])
        if isinstance(raw.get("phones"), list):
            # this person's phones (notify.mobile_app_*), for doodle notifications
            member["phones"] = [t for t in dict.fromkeys(raw["phones"]) if re.fullmatch(r"[a-z0-9_]{1,80}", str(t))]
        member.setdefault("phones", [])
        if "kid" in raw:
            member["kid"] = bool(raw.get("kid"))
        member.setdefault("kid", False)
        if "limits" in raw:
            # what a kid may see and do when signed in with their own account
            member["limits"] = clean_limits(raw.get("limits"))
        if "photo" in raw:
            # own photo: a JPEG data URL from the card, or "" to remove it
            await self._set_photo(member, raw.get("photo") or "")
        member.setdefault("photo", "")
        await self._commit("members", structure=is_new or renamed)
        return member

    async def async_fill_phones(self) -> None:
        """Once (0.25.2): members with a Person but no phones get that person's Companion apps."""
        if self.data.get("phones_filled"):
            return
        by_user = hass_phones_by_user(self.hass)
        for member in self.members:
            state = self.hass.states.get(member.get("person") or "")
            user = state.attributes.get("user_id") if state else None
            if user and not member.get("phones") and by_user.get(user):
                member["phones"] = list(by_user[user])
                _LOGGER.info("%s: added their phones %s", member["name"], member["phones"])
        self.data["phones_filled"] = True
        await self._commit("members")

    async def _set_photo(self, member: dict[str, Any], data: str) -> None:
        folder = Path(self.hass.config.path(PHOTO_FOLDER))
        old = member.get("photo") or ""
        if data:
            try:
                raw = decode_photo(data)
            except PhotoError as err:
                raise FamilyError(str(err)) from err
            name = new_name(member["id"])
            await self.hass.async_add_executor_job(write_photo, folder, name, raw)
            member["photo"] = f"{PHOTO_URL}/{name}"
        else:
            member["photo"] = ""
        if old:
            await self.hass.async_add_executor_job(remove_photo, folder, old)

    async def delete_member(self, member_id: str) -> None:
        if not (gone := self.member(member_id)):
            raise FamilyError("Unknown family member")
        if gone.get("photo"):
            await self.hass.async_add_executor_job(remove_photo, Path(self.hass.config.path(PHOTO_FOLDER)), gone["photo"])
        self.data["members"] = [m for m in self.members if m["id"] != member_id]
        for event in self.data["events"].values():
            event["members"] = [m for m in event.get("members", []) if m != member_id]
        for chore in self.data["chores"].values():
            if chore.get("member") == member_id:
                chore["member"] = ""
        for src in self.sources:
            src["members"] = [m for m in src.get("members", []) if m != member_id]
        await self._commit("members", structure=True)

    async def reorder_members(self, ids: list[str]) -> None:
        order = {mid: i for i, mid in enumerate(ids)}
        self.members.sort(key=lambda m: order.get(m["id"], len(order)))
        await self._commit("members")

    # ------------------------------------------------------------- events

    def events_between(self, start: datetime, end: datetime, member: str | None = None) -> list[dict[str, Any]]:
        """Occurrences between two naive local datetimes."""
        events = list(self.data["events"].values())
        if member:
            events = [e for e in events if member in (e.get("members") or [])]
        return rec.expand_all(events, start, end)

    def _clean_event(self, raw: dict[str, Any], base: dict[str, Any] | None = None) -> dict[str, Any]:
        event = dict(base or {})
        title = _text(raw.get("title", event.get("title")), 200)
        if not title:
            raise FamilyError("An event needs a title")
        all_day = bool(raw.get("all_day", event.get("all_day", False)))
        start = _when(raw.get("start", event.get("start")), all_day, "start")
        end = _when(raw.get("end") or raw.get("start", event.get("end")), all_day, "end")
        if rec.parse(end) < rec.parse(start):
            raise FamilyError("The event ends before it starts")
        if all_day and end <= start:
            end = rec.fmt(rec.parse(start) + timedelta(days=1), True)
        known = {m["id"] for m in self.members}
        members = [m for m in (raw.get("members", event.get("members")) or []) if m in known]
        rule = rec.clean_rrule(raw.get("rrule", event.get("rrule")))
        event.update(
            {
                "title": title,
                "all_day": all_day,
                "start": start,
                "end": end,
                "members": members,
                "color": _color(raw.get("color", event.get("color"))),
                "emoji": _text(raw.get("emoji", event.get("emoji")), 8),
                "location": _text(raw.get("location", event.get("location"))),
                "notes": _text(raw.get("notes", event.get("notes")), 4000),
                # links copies of one event kept in several people's calendars
                "group": re.sub(r"[^a-z0-9]", "", _text(raw.get("group", event.get("group")), 16).lower()),
                "rrule": rule,
                "exdates": list(event.get("exdates") or []) if rule else [],
                "updated": dt_util.utcnow().isoformat(),
            }
        )
        if rule and rec.build_rule(event) is None:
            raise FamilyError(f"Invalid repeat rule '{rule}'")
        return event

    def _event(self, event_id: str) -> dict[str, Any]:
        event = self.data["events"].get(event_id)
        if not event:
            raise FamilyError("Unknown event")
        return event

    async def create_event(self, raw: dict[str, Any]) -> dict[str, Any]:
        event = self._clean_event(raw)
        event["id"] = _new_id()
        event["created"] = event["updated"]
        self.data["events"][event["id"]] = event
        await self._commit("events")
        return event

    async def create_events(self, items: list[dict[str, Any]]) -> list[dict[str, Any]]:
        """Several events at once (the same event on several selected days)."""
        created = []
        for raw in items[:62]:
            event = self._clean_event(raw)
            event["id"] = _new_id()
            event["created"] = event["updated"]
            created.append(event)
        for event in created:
            self.data["events"][event["id"]] = event
        await self._commit("events")
        return created

    async def update_event(self, event_id: str, raw: dict[str, Any], occurrence: str | None = None, scope: str = "all") -> dict[str, Any]:
        """Change an event. For a repeating one: scope 'this', 'future' or 'all'."""
        series = self._event(event_id)
        if not series.get("rrule") or not occurrence:
            updated = self._clean_event(raw, series)
            self.data["events"][event_id] = updated
            await self._commit("events")
            return updated

        if scope == "this":
            single = dict(raw)
            single["rrule"] = None
            new = self._clean_event(single, {k: v for k, v in series.items() if k not in ("id", "rrule", "exdates")})
            new["id"] = _new_id()
            new["created"] = new["updated"]
            series.setdefault("exdates", []).append(occurrence)
            self.data["events"][new["id"]] = new
            await self._commit("events")
            return new

        if scope == "future" and occurrence != series["start"]:
            new = self._clean_event(raw, {k: v for k, v in series.items() if k not in ("id", "exdates")})
            new["id"] = _new_id()
            new["created"] = new["updated"]
            series["rrule"] = rec.until_before(series["rrule"], occurrence)
            self.data["events"][new["id"]] = new
            await self._commit("events")
            return new

        # 'all' (or 'future' from the first occurrence): move the series by the same offset.
        all_day = bool(raw.get("all_day", series.get("all_day")))
        shift = rec.parse(raw.get("start") or occurrence) - rec.parse(occurrence)
        length = rec.parse(raw.get("end") or raw.get("start") or occurrence) - rec.parse(raw.get("start") or occurrence)
        new_start = rec.parse(series["start"]) + shift
        changes = dict(raw)
        changes["start"] = rec.fmt(new_start, all_day)
        changes["end"] = rec.fmt(new_start + length, all_day)
        updated = self._clean_event(changes, series)
        if shift:
            updated["exdates"] = []
        self.data["events"][event_id] = updated
        await self._commit("events")
        return updated

    async def delete_event(self, event_id: str, occurrence: str | None = None, scope: str = "all") -> None:
        series = self._event(event_id)
        if series.get("rrule") and occurrence and scope == "this":
            series.setdefault("exdates", []).append(occurrence)
        elif series.get("rrule") and occurrence and scope == "future" and occurrence != series["start"]:
            series["rrule"] = rec.until_before(series["rrule"], occurrence)
        else:
            del self.data["events"][event_id]
        await self._commit("events")

    # ------------------------------------------------------------- chores

    async def save_chore(self, raw: dict[str, Any]) -> dict[str, Any]:
        title = _text(raw.get("title"), 120)
        if not title:
            raise FamilyError("A chore needs a name")
        chore = self.data["chores"].get(raw.get("id") or "")
        if chore is None:
            chore = {"id": _new_id(), "since": dt_util.now().date().isoformat()}
            self.data["chores"][chore["id"]] = chore
        repeat_raw = raw.get("repeat") or {}
        kind = repeat_raw.get("type") if repeat_raw.get("type") in ("daily", "weekdays", "weekly", "monthly", "once") else "daily"
        repeat: dict[str, Any] = {"type": kind}
        if kind == "weekly":
            repeat["days"] = sorted({int(d) for d in repeat_raw.get("days") or [] if str(d).isdigit() and 0 <= int(d) <= 6}) or [0]
        if kind == "once":
            repeat["date"] = _date(repeat_raw.get("date") or dt_util.now().date().isoformat(), "date")
        if kind == "monthly":
            try:
                repeat["day"] = max(1, min(31, int(repeat_raw.get("day") or dt_util.now().day)))
            except (TypeError, ValueError):
                repeat["day"] = 1
        member = raw.get("member") or ""
        chore.update(
            {
                "title": title,
                "emoji": _text(raw.get("emoji"), 8),
                "member": member if self.member(member) else "",
                "repeat": repeat,
                "stars": max(0, min(10, int(raw.get("stars") or 1))),
                "time": raw.get("time") if raw.get("time") in ("morning", "afternoon", "evening") else "",
                # the same chore for several people: their copies share a group
                "group": _text(raw.get("group"), 40),
                # rests on school breaks / vacations (see breaks.py)
                "pause": raw.get("pause") if raw.get("pause") in PAUSES else "",
            }
        )
        await self._commit("chores")
        return chore

    # ------------------------------------------------------------ breaks

    async def save_break(self, raw: dict[str, Any]) -> dict[str, Any]:
        try:
            clean = clean_break(raw, (m["id"] for m in self.members))
        except ValueError as err:
            raise FamilyError(str(err)) from err
        item = self.data["breaks"].get(raw.get("id") or "")
        if item is None:
            item = {"id": _new_id()}
            self.data["breaks"][item["id"]] = item
        item.update(clean)
        await self._commit("breaks")
        return item

    async def delete_break(self, break_id: str) -> None:
        if self.data["breaks"].pop(break_id, None) is None:
            raise FamilyError("Unknown break")
        await self._commit("breaks")

    def all_breaks(self) -> list[dict[str, Any]]:
        return [*self.data["breaks"].values(), *self.cal_breaks]

    def chore_active(self, chore: dict[str, Any], day: date) -> bool:
        """Due on that day and not resting for a school break or vacation."""
        if not rec.chore_due(chore, day):
            return False
        pause = chore.get("pause") or ""
        return not pause or not paused(pause, kinds_on(day.isoformat(), chore.get("member") or "", self.all_breaks()))

    async def async_refresh_cal_breaks(self) -> None:
        """Breaks in calendars with "breaks" on: all-day events like "Winter Break" or "No School"."""
        found: list[dict[str, Any]] = []
        today = dt_util.now().date()
        for src in self.sources:
            if not src.get("breaks") or not self.hass.states.get(src["entity"]):
                continue
            try:
                res = await self.hass.services.async_call(
                    "calendar", "get_events",
                    {"start_date_time": dt_util.start_of_local_day(today - timedelta(days=1)).isoformat(),
                     "end_date_time": dt_util.start_of_local_day(today + timedelta(days=3)).isoformat()},
                    target={"entity_id": src["entity"]}, blocking=True, return_response=True,
                )
            except Exception as err:  # noqa: BLE001 - a calendar that fails must not stop the rest
                _LOGGER.debug("Breaks from %s: %s", src["entity"], err)
                continue
            for ev in (res or {}).get(src["entity"], {}).get("events", []):
                start, end = str(ev.get("start") or ""), str(ev.get("end") or "")
                if "T" in start or not is_break_title(ev.get("summary") or ""):
                    continue  # only all-day events count
                last = (rec.parse_date(end) - timedelta(days=1)).isoformat() if end > start else start
                found.append({"title": ev.get("summary") or "", "kind": "school", "start": start, "end": last, "members": list(src.get("members") or [])})
        if found != self.cal_breaks:
            self.cal_breaks = found
            self.rev += 1
            async_dispatcher_send(self.hass, SIGNAL_UPDATED, {"rev": self.rev, "kind": "breaks"})

    async def delete_chore(self, chore_id: str) -> None:
        if self.data["chores"].pop(chore_id, None) is None:
            raise FamilyError("Unknown chore")
        for day in self.data["completions"].values():
            day.pop(chore_id, None)
        await self._commit("chores")

    async def toggle_chore(self, chore_id: str, day: str, by: str | None = None, done: bool | None = None) -> bool:
        chore = self.data["chores"].get(chore_id)
        if not chore:
            raise FamilyError("Unknown chore")
        day = _date(day, "date")
        completions = self.data["completions"].setdefault(day, {})
        now_done = (chore_id not in completions) if done is None else done
        if now_done:
            completions[chore_id] = chore.get("member") or (by if by and self.member(by) else "")
            who = self.member(completions[chore_id])
            if who and who.get("kid") and self.chore_notify["parents"]:
                # collected for the parents' summary
                self.data["chore_queue"] = queue_add(self.data.get("chore_queue") or [], self._chore_entry(chore, day, who["id"]))
        else:
            completions.pop(chore_id, None)
            if not completions:
                self.data["completions"].pop(day, None)
            self.data["chore_queue"] = queue_remove(self.data.get("chore_queue") or [], chore_id, day)
        await self._commit("chores")
        return now_done

    @staticmethod
    def _chore_entry(chore: dict[str, Any], day: str, member_id: str) -> dict[str, Any]:
        return {"chore": chore["id"], "day": day, "member": member_id, "title": chore["title"], "emoji": chore.get("emoji") or "", "stars": chore.get("stars") or 1}

    @property
    def chore_notify(self) -> dict[str, Any]:
        """Chore summary settings: parents (member ids) and every (minutes)."""
        conf = self.data["settings"].get("chore_notify") or {}
        return {"parents": list(conf.get("parents") or []), "every": clean_every(conf.get("every"))}

    def kid_chores_today(self, day: str) -> list[dict[str, Any]]:
        """Chores the kids have done on this day (for a test summary)."""
        out = []
        for chore_id, member_id in (self.data["completions"].get(day) or {}).items():
            chore, who = self.data["chores"].get(chore_id), self.member(member_id)
            if chore and who and who.get("kid"):
                out.append(self._chore_entry(chore, day, member_id))
        return out

    async def clear_chore_queue(self) -> None:
        self.data["chore_queue"] = []
        await self._store.async_save(self.data)

    def member_for_user(self, user_id: str | None) -> dict[str, Any] | None:
        """The family member whose Person belongs to this Home Assistant user."""
        if not user_id:
            return None
        for member in self.members:
            state = self.hass.states.get(member.get("person") or "")
            if state and state.attributes.get("user_id") == user_id:
                return member
        return None

    def set_pending(self, member_id: str, url: str, seconds: int = 600) -> None:
        self.pending_open[member_id] = (url, time.time() + seconds)

    def take_pending(self, user_id: str) -> str:
        """The link waiting for this Home Assistant user (once), or ""."""
        for member in self.members:
            state = self.hass.states.get(member.get("person") or "")
            if state and state.attributes.get("user_id") == user_id:
                url, until = self.pending_open.pop(member["id"], ("", 0))
                return url if until > time.time() else ""
        return ""

    def chores_on(self, day: date) -> list[dict[str, Any]]:
        return [c for c in self.data["chores"].values() if self.chore_active(c, day)]

    def chore_summary(self, member_id: str, day: date) -> dict[str, Any]:
        """Chores of one member (own chores only) for a day, plus their stars."""
        key = day.isoformat()
        done_today = self.data["completions"].get(key, {})
        mine = [c for c in self.chores_on(day) if c.get("member") == member_id]
        done = [c for c in mine if c["id"] in done_today]
        week_start = day - timedelta(days=day.weekday())
        earned = self.stars(member_id)
        return {
            "total": len(mine),
            "done": len(done),
            "left": [c["title"] for c in mine if c["id"] not in done_today],
            "open": [{"title": c["title"], "emoji": c.get("emoji") or ""} for c in mine if c["id"] not in done_today],
            "stars_week": self.stars(member_id, week_start, day),
            "stars_total": earned,
            "stars_balance": earned - self.stars_spent(member_id),
        }

    def stars_spent(self, member_id: str) -> int:
        return sum(int(r.get("stars") or 0) for r in self.data["redemptions"] if r.get("member") == member_id)

    # ------------------------------------------------------------ rewards

    async def save_reward(self, raw: dict[str, Any]) -> dict[str, Any]:
        title = _text(raw.get("title"), 80)
        if not title:
            raise FamilyError("A reward needs a name")
        reward = self.data["rewards"].get(raw.get("id") or "")
        if reward is None:
            reward = {"id": _new_id()}
            self.data["rewards"][reward["id"]] = reward
        try:
            stars = max(1, min(1000, int(raw.get("stars") or 10)))
        except (TypeError, ValueError):
            stars = 10
        reward.update(
            {
                "title": title,
                "emoji": _text(raw.get("emoji"), 8),
                "stars": stars,
                # empty = for everyone
                "members": [m for m in dict.fromkeys(raw.get("members") or []) if self.member(m)],
            }
        )
        await self._commit("rewards")
        return reward

    async def delete_reward(self, reward_id: str) -> None:
        if self.data["rewards"].pop(reward_id, None) is None:
            raise FamilyError("Unknown reward")
        await self._commit("rewards")

    async def redeem_reward(self, reward_id: str, member_id: str) -> dict[str, Any]:
        """Spend a member's stars on a reward."""
        reward = self.data["rewards"].get(reward_id)
        if not reward:
            raise FamilyError("Unknown reward")
        member = self.member(member_id)
        if not member:
            raise FamilyError("Unknown family member")
        if reward.get("members") and member_id not in reward["members"]:
            raise FamilyError(f"This reward is not for {member['name']}")
        balance = self.stars(member_id) - self.stars_spent(member_id)
        if balance < reward["stars"]:
            raise FamilyError(f"{member['name']} needs {reward['stars'] - balance} more stars")
        entry = {
            "id": _new_id(),
            "reward": reward_id,
            "title": reward["title"],
            "emoji": reward.get("emoji") or "",
            "member": member_id,
            "stars": reward["stars"],
            "date": dt_util.now().isoformat(timespec="seconds"),
        }
        self.data["redemptions"] = [entry, *self.data["redemptions"]][:500]
        await self._commit("rewards")
        self.hass.bus.async_fire(f"{DOMAIN}_reward", {"member": member["name"], "reward": reward["title"], "stars": reward["stars"]})
        return entry

    async def undo_redemption(self, redemption_id: str) -> None:
        before = len(self.data["redemptions"])
        self.data["redemptions"] = [r for r in self.data["redemptions"] if r["id"] != redemption_id]
        if len(self.data["redemptions"]) == before:
            raise FamilyError("Unknown redemption")
        await self._commit("rewards")

    def stars(self, member_id: str, start: date | None = None, end: date | None = None) -> int:
        total = 0
        for key, done in self.data["completions"].items():
            if start and key < start.isoformat():
                continue
            if end and key > end.isoformat():
                continue
            for chore_id, who in done.items():
                chore = self.data["chores"].get(chore_id)
                if chore and who == member_id:
                    total += int(chore.get("stars") or 1)
        return total

    # ----------------------------------------------------------- settings

    @property
    def family_calendar(self) -> str:
        return self.data["settings"].get("family_calendar") or ""

    # --------------------------------------------------------- parent lock

    @property
    def pin_set(self) -> bool:
        return bool(self.data["settings"].get("pin"))

    @property
    def locked_features(self) -> list[str]:
        if not self.pin_set:
            return []
        chosen = [f for f in self.data["settings"].get("locked", LOCK_DEFAULT) if f in LOCK_FEATURES]
        return sorted({"settings", *chosen}, key=LOCK_FEATURES.index)

    def public_settings(self) -> dict[str, Any]:
        """Settings for the card, without the PIN hash."""
        return {
            "family_calendar": self.family_calendar,
            "pin_set": self.pin_set,
            "locked": self.locked_features,
            "unlock_minutes": UNLOCK_MINUTES,
            "doodle_notify": self.data["settings"].get("doodle_notify") or {"targets": [], "url": ""},
            "screen": self.data["settings"].get("screen") or {},
            "chore_notify": self.chore_notify,
            "meal_mode": self.data["settings"].get("meal_mode") or "day",
            "cookidoo_meals": self.data["settings"].get("cookidoo_meals") or {"sync": False, "slot": "dinner", "slots": []},
        }

    def is_unlocked(self, token: str | None) -> bool:
        now = time.monotonic()
        self._tokens = {t: exp for t, exp in self._tokens.items() if exp > now}
        return bool(token) and token in self._tokens

    def check_lock(self, feature: str | None, token: str | None) -> None:
        if feature and feature in self.locked_features and not self.is_unlocked(token):
            raise PinRequired("This is protected by the parent PIN")

    def unlock(self, pin: str) -> dict[str, Any]:
        """Check the PIN and hand out a short-lived unlock token."""
        if not self.pin_set:
            raise FamilyError("No parent PIN is set")
        now = time.monotonic()
        if now < self._pin_wait_until:
            raise FamilyError(f"Too many wrong PINs. Try again in {int(self._pin_wait_until - now) + 1} s")
        stored = self.data["settings"]["pin"]
        if not secrets.compare_digest(_hash_pin(str(pin or ""), stored["salt"]), stored["hash"]):
            self._bad_pins += 1
            if self._bad_pins >= PIN_TRIES:
                self._bad_pins = 0
                self._pin_wait_until = now + PIN_WAIT
                raise FamilyError(f"Wrong PIN. Too many tries, wait {PIN_WAIT} seconds")
            raise FamilyError("Wrong PIN")
        self._bad_pins = 0
        token = secrets.token_urlsafe(24)
        self._tokens[token] = now + UNLOCK_MINUTES * 60
        return {"token": token, "seconds": UNLOCK_MINUTES * 60}

    def lock(self, token: str | None) -> None:
        self._tokens.pop(token or "", None)

    async def set_pin(self, raw: dict[str, Any], token: str | None) -> dict[str, Any]:
        """Set, change or remove the PIN and choose what it protects (needs an unlock when a PIN exists)."""
        if self.pin_set and not self.is_unlocked(token):
            raise PinRequired("Enter the current parent PIN first")
        settings = self.data["settings"]
        if "pin" in raw:
            pin = str(raw.get("pin") or "")
            if not pin:
                settings["pin"] = None
                self._tokens.clear()
            elif not pin.isdigit() or not 4 <= len(pin) <= 8:
                raise FamilyError("The PIN must be 4 to 8 digits")
            else:
                salt = secrets.token_hex(16)
                settings["pin"] = {"salt": salt, "hash": _hash_pin(pin, salt)}
        if isinstance(raw.get("locked"), list):
            settings["locked"] = [f for f in raw["locked"] if f in LOCK_FEATURES]
        await self._commit("settings")
        return self.public_settings()

    async def reset_pin(self) -> None:
        """Remove the PIN (admin service, for a forgotten PIN)."""
        self.data["settings"]["pin"] = None
        self._tokens.clear()
        await self._commit("settings")

    async def save_settings(self, raw: dict[str, Any]) -> dict[str, Any]:
        if "family_calendar" in raw:
            entity = _text(raw.get("family_calendar"), 120)
            if entity and (not entity.startswith("calendar.") or entity.startswith("calendar.family_calendar")):
                raise FamilyError("Pick another calendar entity for the family events")
            self.data["settings"]["family_calendar"] = entity
        if isinstance(raw.get("doodle_notify"), dict):
            # phones (notify.mobile_app_*) that get a notification for new doodles, and the dashboard to open
            dn = raw["doodle_notify"]
            targets = [t for t in dict.fromkeys(dn.get("targets") or []) if re.fullmatch(r"[a-z0-9_]{1,80}", str(t))]
            url = _text(dn.get("url"), 200)
            self.data["settings"]["doodle_notify"] = {"targets": targets, "url": url if url.startswith("/") else ""}
        if isinstance(raw.get("chore_notify"), dict):
            # parents (grown-ups) who get the kids' chore summary, and how often
            cn = raw["chore_notify"]
            parents = [m for m in dict.fromkeys(cn.get("parents") or []) if (x := self.member(m)) and not x.get("kid")]
            self.data["settings"]["chore_notify"] = {"parents": parents, "every": clean_every(cn.get("every"))}
            if not parents:
                self.data["chore_queue"] = []
        if raw.get("meal_mode") in ("day", "slots"):
            # meal plan by day (like Cookidoo's planner) or by Breakfast / Lunch / Dinner / Snack
            self.data["settings"]["meal_mode"] = raw["meal_mode"]
        if isinstance(raw.get("cookidoo_meals"), dict):
            # meal plan ⇄ Cookidoo planner (see meal_sync.py)
            cm = raw["cookidoo_meals"]
            slots = [_text(x, 30).lower() for x in (cm.get("slots") or []) if _text(x, 30)][:8]
            self.data["settings"]["cookidoo_meals"] = {
                "sync": bool(cm.get("sync")),
                "slot": _text(cm.get("slot"), 30).lower() or "dinner",
                "slots": slots,
            }
            sync = getattr(self, "cookidoo_meals", None)
            if sync is not None and cm.get("sync"):
                self.hass.async_create_task(sync.poll())
        if isinstance(raw.get("screen"), dict):
            self.data["settings"]["screen"] = clean_screen(raw["screen"])
            if self.on_screen_change:
                self.on_screen_change()
        await self._commit("settings")
        return self.public_settings()

    def export_events(self) -> list[dict[str, Any]]:
        """All stored family events (series, not occurrences), for moving them elsewhere."""
        return list(self.data["events"].values())

    # ------------------------------------------------------------ doodles

    async def save_doodle(self, raw: dict[str, Any]) -> dict[str, Any]:
        """Store a doodle: strokes of normalized points (0..1), played back by the card."""
        strokes_in = raw.get("strokes")
        if not isinstance(strokes_in, list) or not strokes_in:
            raise FamilyError("The doodle is empty")
        strokes, total = [], 0
        for st in strokes_in[:2000]:
            if not isinstance(st, dict):
                continue
            pts = []
            for pt in (st.get("p") or [])[:5000]:
                try:
                    x, y = float(pt[0]), float(pt[1])
                except (TypeError, ValueError, IndexError):
                    continue
                pts.append([round(min(1.0, max(0.0, x)), 4), round(min(1.0, max(0.0, y)), 4)])
            if not pts:
                continue
            total += len(pts)
            if total > DOODLE_MAX_POINTS:
                raise FamilyError("This doodle is too big to save")
            kind = st.get("t") if st.get("t") in DOODLE_TYPES else "pen"
            try:
                width = min(0.08, max(0.001, float(st.get("w") or 0.008)))
            except (TypeError, ValueError):
                width = 0.008
            strokes.append({"t": kind, "c": _color(st.get("c")) or "#222222", "w": round(width, 4), "p": pts})
        if not strokes:
            raise FamilyError("The doodle is empty")
        try:
            aspect = min(4.0, max(0.25, float(raw.get("aspect") or 1.333)))
        except (TypeError, ValueError):
            aspect = 1.333
        by = raw.get("by") or ""
        sender = self.member(by)
        doodle = {
            "id": _new_id(),
            "created": dt_util.now().isoformat(timespec="seconds"),
            "by": by if sender else "",
            "bg": _color(raw.get("bg")) or "#ffffff",
            "aspect": round(aspect, 4),
            # who it's for: a family member's id, or "" for everyone
            "to": raw.get("to") if self.member(raw.get("to") or "") else "",
            "strokes": strokes,
        }
        # picture (PNG drawn by the card) + strokes, in Media → My media → doodles
        result = await self.doodles.async_save(doodle, raw.get("png"), sender["name"] if sender else "family")
        await self._commit("doodles")
        self.hass.bus.async_fire(f"{DOMAIN}_doodle", {"id": doodle["id"], "by": doodle["by"], "file": result["file"]})
        # which phones get it: shown right away in the card, sent in the background
        conf = self.data["settings"].get("doodle_notify") or {}
        wanted = notify_targets(self.members, sender, self.member(doodle["to"]), conf.get("targets"))
        targets = [t for t in wanted if self.hass.services.has_service("notify", t)]
        result["notified"] = targets
        result["missing"] = [t for t in wanted if t not in targets]  # phones that no longer exist in HA
        if targets:
            self.hass.async_create_task(self._notify_doodle(doodle["id"], result["file"], sender, self.member(doodle["to"]), targets))
        else:
            _LOGGER.info("Doodle %s saved; no phones to notify (missing: %s)", doodle["id"], result["missing"])
        return result

    async def _notify_doodle(self, doodle_id: str, file: str, sender: dict | None, to: dict | None, targets: list[str]) -> None:
        """Push a notification (with the picture) to the family's phones; tapping it plays the doodle.

        For one person: only their phones. For everyone: every family member's phones.
        The sender's own phones never get it.
        """
        conf = self.data["settings"].get("doodle_notify") or {}
        name = sender["name"] if sender else ""
        url = conf.get("url") or "/lovelace"
        url = f"{url}{'&' if '?' in url else '?'}doodle={doodle_id}"
        if to:
            title = f"{name or 'Someone'} sent you a doodle 💌"
        else:
            title = f"New doodle from {name} 💌" if name else "New family doodle 💌"
        payload = {
            "title": title,
            "message": "Tap to watch it being drawn ✏️",
            "data": {
                "image": self.doodles.media_url(f"{file}.png"),
                "url": url,  # iOS
                "clickAction": url,  # Android
                "tag": f"doodle-{doodle_id}",
                "push": {"sound": "default"},
                "channel": "Family doodles",
            },
        }
        for target in targets:
            try:
                # blocking: so a failure is written to the Home Assistant log
                await self.hass.services.async_call("notify", target, payload, blocking=True)
                _LOGGER.info("Doodle %s: notification sent to notify.%s", doodle_id, target)
            except Exception as err:  # noqa: BLE001 - log every failure of a phone, keep going
                _LOGGER.warning("Doodle %s: notification to notify.%s failed: %s", doodle_id, target, err)

    async def get_doodle(self, doodle_id: str) -> dict[str, Any]:
        return await self.doodles.async_get(doodle_id)

    async def delete_doodle(self, doodle_id: str) -> None:
        await self.doodles.async_delete(doodle_id)
        await self._commit("doodles")

    async def set_doodle_png(self, doodle_id: str, png: str) -> None:
        """Add the picture to a doodle that was moved over from an older version."""
        await self.doodles.async_set_png(doodle_id, png)
        await self._commit("doodles")

    # -------------------------------------------------------------- lists

    @property
    def todo_sources(self) -> list[dict[str, Any]]:
        return self.data["todo_sources"]

    async def save_todo(self, raw: dict[str, Any]) -> dict[str, Any]:
        """Family settings for a Home Assistant to-do list: own name, icon, hidden."""
        entity = _text(raw.get("entity"), 120)
        if not entity.startswith("todo."):
            raise FamilyError("Pick a to-do list entity")
        src = next((s for s in self.todo_sources if s["entity"] == entity), None)
        if src is None:
            src = {"entity": entity}
            self.todo_sources.append(src)
        src.update(
            {
                "name": _text(raw.get("name"), 60),
                "icon": _text(raw.get("icon"), 60),
                "hidden": bool(raw.get("hidden")),
                # items can belong to family members (None = automatic: not for shopping lists)
                "people": raw.get("people") if isinstance(raw.get("people"), bool) else None,
                # arrival reminder: send the list to these members (none = everyone with a phone) in these zones
                "zones": [z for z in dict.fromkeys(raw.get("zones") or []) if isinstance(z, str) and re.fullmatch(r"zone\.[a-z0-9_]{1,120}", z)][:20],
                "notify": [m for m in dict.fromkeys(raw.get("notify") or []) if self.member(m)],
            }
        )
        await self._commit("lists")
        return src

    async def assign_todo(self, entity: str, uid: str, members: list[Any]) -> dict[str, list[str]]:
        """Link a to-do item to family members (empty list = nobody)."""
        entity, uid = _text(entity, 120), _text(uid, 200)
        if not entity.startswith("todo.") or not uid:
            raise FamilyError("Pick a to-do item")
        known = {m["id"] for m in self.members}
        ids = [m for m in dict.fromkeys(members) if m in known]
        items = self.data["todo_who"].setdefault(entity, {})
        items.pop(uid, None)
        if ids:
            items[uid] = ids
            while len(items) > 500:  # forget the oldest links of long-gone items
                items.pop(next(iter(items)))
        if not items:
            self.data["todo_who"].pop(entity, None)
        await self._commit("lists")
        return items

    async def prune_todo(self, entity: str, uids: list[Any]) -> None:
        """Forget links of items that no longer exist in the list."""
        items = self.data["todo_who"].get(entity)
        if not items:
            return
        keep = {str(u) for u in uids}
        gone = [u for u in items if u not in keep]
        if not gone:
            return
        for u in gone:
            items.pop(u)
        if not items:
            self.data["todo_who"].pop(entity, None)
        await self._commit("lists")

    async def delete_todo(self, entity: str) -> None:
        self.data["todo_sources"] = [s for s in self.todo_sources if s["entity"] != entity]
        await self._commit("lists")

    # ------------------------------------------------------------ sources

    @property
    def sources(self) -> list[dict[str, Any]]:
        return self.data["sources"]

    async def save_source(self, raw: dict[str, Any]) -> dict[str, Any]:
        """Family settings for another HA calendar: own name, color, owner, hidden."""
        entity = _text(raw.get("entity"), 120)
        if not entity.startswith("calendar.") or entity.startswith("calendar.family_calendar"):
            raise FamilyError("Pick a calendar entity (not one of Family Calendar's own)")
        src = next((s for s in self.sources if s["entity"] == entity), None)
        if src is None:
            src = {"entity": entity}
            self.sources.append(src)
        members = raw.get("members")
        if members is None:
            members = [raw["member"]] if raw.get("member") else []
        src.update(
            {
                "name": _text(raw.get("name"), 60),
                # empty color = automatic (the first family member's color)
                "color": _color(raw.get("color")) or "",
                "members": [m for m in dict.fromkeys(members) if self.member(m)],
                "emoji": _text(raw.get("emoji"), 8),
                "hidden": bool(raw.get("hidden")),
                # calendars not linked to anyone only appear when switched on
                "show": bool(raw.get("show", src.get("show", False))),
                # events like "Winter Break" / "No School" in this calendar count as school breaks
                "breaks": bool(raw.get("breaks", src.get("breaks", False))),
            }
        )
        src.pop("member", None)
        await self._commit("sources")
        self.hass.async_create_task(self.async_refresh_cal_breaks())
        return src

    async def set_member_calendars(self, member_id: str, entities: list[str]) -> None:
        """Link a family member to exactly these other HA calendars."""
        if not self.member(member_id):
            raise FamilyError("Unknown family member")
        self._link_member(member_id, entities)
        await self._commit("sources")

    def _link_member(self, member_id: str, entities: list[str]) -> None:
        wanted = {e for e in entities if str(e).startswith("calendar.") and not str(e).startswith("calendar.family_calendar")}
        for src in self.sources:
            mine = member_id in src.get("members", [])
            if src["entity"] in wanted and not mine:
                src.setdefault("members", []).append(member_id)
            elif src["entity"] not in wanted and mine:
                src["members"].remove(member_id)
        known = {s["entity"] for s in self.sources}
        for entity in sorted(wanted - known):
            self.sources.append({"entity": entity, "name": "", "color": "", "members": [member_id], "emoji": "", "hidden": False})

    def linked_calendars(self, member_id: str, include_hidden: bool = True) -> list[str]:
        """Other HA calendars that belong to a family member (always used as theirs; hiding doesn't apply)."""
        return [s["entity"] for s in self.sources if member_id in s.get("members", []) and (include_hidden or not s.get("hidden"))]

    async def delete_source(self, entity: str) -> None:
        self.data["sources"] = [s for s in self.sources if s["entity"] != entity]
        await self._commit("sources")

    # -------------------------------------------------------------- meals

    async def set_meal(
        self, day: str, slot: str, text: str, recipe: dict[str, Any] | None = None, push: bool = True
    ) -> None:
        """Plan a meal: typed text, or a picked recipe (its name is the text).

        With the Cookidoo meal sync on, a recipe meal planned or removed here is sent
        to Cookidoo's planner (push=False: the change came from Cookidoo).
        """
        day = _date(day, "date")
        slot = _text(slot, 30).lower()
        if not slot:
            raise FamilyError("Missing meal slot")
        meals = self.data["meals"].setdefault(day, {})
        linked = self.data.setdefault("meal_recipes", {})
        text = _text(text, 200)
        rec = _clean_recipe(recipe)
        if rec and not text:
            text = rec["name"]
        if text:
            meals[slot] = text
        else:
            meals.pop(slot, None)
            if not meals:
                self.data["meals"].pop(day, None)
        # keep the recipe only while the meal is that recipe (a typed change unlinks it)
        old = (linked.get(day) or {}).get(slot)
        before = dict(old) if old else None
        if rec:
            if old and old.get("id") == rec["id"] and old.get("added"):
                rec["added"] = old["added"]  # same recipe again: still remember what was added
            linked.setdefault(day, {})[slot] = rec
        elif old and (not text or text != old.get("name")):
            linked[day].pop(slot, None)
            if not linked[day]:
                linked.pop(day, None)
        await self._commit("meals")
        after_rec = (linked.get(day) or {}).get(slot)
        if before and before.get("added") and (before.get("id") != (after_rec or {}).get("id")):
            # the meal's recipe went: take off what "Add ingredients" put on the list
            self.hass.async_create_task(self._undo_ingredients(before))
        sync = getattr(self, "cookidoo_meals", None)
        if push and sync is not None:
            after = (linked.get(day) or {}).get(slot)
            if (before or {}).get("id") != (after or {}).get("id"):
                self.hass.async_create_task(sync.meal_changed(day, before, dict(after) if after else None))

    async def _undo_ingredients(self, rec: dict[str, Any]) -> None:
        from . import recipes  # noqa: PLC0415

        added = rec.get("added") or {}
        entity = added.get("entity", "")
        if not entity.startswith("todo.") or self.hass.states.get(entity) is None:
            return
        try:
            resp = await self.hass.services.async_call(
                "todo", "get_items", {"entity_id": entity}, blocking=True, return_response=True
            )
            items = (resp or {}).get(entity, {}).get("items", [])
            ops = recipes.plan_undo(items, added.get("items") or [])
            gone = [o["uid"] for o in ops if o["op"] == "remove"]
            if gone:
                await self.hass.services.async_call("todo", "remove_item", {"entity_id": entity, "item": gone}, blocking=True)
            for o in ops:
                if o["op"] == "update":
                    await self.hass.services.async_call(
                        "todo", "update_item", {"entity_id": entity, "item": o["uid"], "description": o["description"]}, blocking=True
                    )
        except Exception:  # noqa: BLE001 - the list may be gone; the meal is removed either way
            _LOGGER.warning("Could not take the ingredients of %s off %s", rec.get("name"), entity, exc_info=True)

    async def save_quiet(self) -> None:
        """Save without telling the cards (bookkeeping only)."""
        await self._store.async_save(self.data)

    def meal_recipe(self, day: str, slot: str) -> dict[str, Any] | None:
        return (self.data.get("meal_recipes", {}).get(_date(day, "date")) or {}).get(_text(slot, 30).lower())

    # ------------------------------------------------------------ the card

    def snapshot(self, start: str, end: str) -> dict[str, Any]:
        """Everything the card needs for a date range (start inclusive, end exclusive)."""
        start_d = rec.parse_date(_date(start, "start"))
        end_d = rec.parse_date(_date(end, "end"))
        if end_d <= start_d or (end_d - start_d).days > 800:
            raise FamilyError("Invalid date range")
        today = dt_util.now().date()
        rng_s, rng_e = datetime.combine(start_d, datetime.min.time()), datetime.combine(end_d, datetime.min.time())
        return {
            "rev": self.rev,
            "today": today.isoformat(),
            "members": [{**m, "today": self.chore_summary(m["id"], today)} for m in self.members],
            "rewards": list(self.data["rewards"].values()),
            "redemptions": self.data["redemptions"][:30],
            "events": self.events_between(rng_s, rng_e),
            "chores": list(self.data["chores"].values()),
            "breaks": list(self.data["breaks"].values()),
            "completions": {k: v for k, v in self.data["completions"].items() if start <= k < end},
            "todo_sources": self.todo_sources,
            "todo_who": self.data["todo_who"],
            "settings": self.public_settings(),
            # Doodles without their strokes; the card loads those with doodle/get.
            "doodles": [{**{k: d[k] for k in ("id", "created", "by", "to", "bg", "aspect")}, "png": bool(d["png"])} for d in self.doodles.index[:GALLERY]],
            "meals": {k: v for k, v in self.data["meals"].items() if start <= k < end},
            "meal_recipes": {k: v for k, v in self.data.get("meal_recipes", {}).items() if start <= k < end},
            "sources": self.sources,
        }
