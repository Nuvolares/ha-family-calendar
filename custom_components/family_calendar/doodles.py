"""Doodles as files in Home Assistant's media folder (Media → My media → doodles).

Each doodle is two files:
  <date>_<time>_<sender>_<id>.png   the picture (shown in HA's media browser)
  <date>_<time>_<sender>_<id>.json  the strokes, so the card can play it back
                                    (HA's media browser only lists pictures, audio and video)

Nothing is deleted automatically. Delete a doodle in the card, or delete its
picture in the media browser: a .json whose picture is gone is cleaned up.
"""

from __future__ import annotations

import base64
import json
import logging
from pathlib import Path
import re
from typing import TYPE_CHECKING, Any

if TYPE_CHECKING:  # keeps this module testable without Home Assistant
    from homeassistant.core import HomeAssistant

_LOGGER = logging.getLogger(__name__)

FOLDER = "doodles"
GALLERY = 60  # newest doodles sent to the card
MAX_PNG = 6 * 1024 * 1024
PNG_MAGIC = b"\x89PNG\r\n\x1a\n"
ID_RE = re.compile(r"^[a-f0-9]{6,32}$")


class DoodleError(Exception):
    """Invalid doodle request."""


def media_folder(hass: HomeAssistant) -> Path:
    """Home Assistant's local media folder + /doodles."""
    dirs = getattr(hass.config, "media_dirs", None) or {}
    base = dirs.get("local") or next(iter(dirs.values()), None) or hass.config.path("media")
    return Path(base) / FOLDER


def _slug(text: str) -> str:
    return re.sub(r"[^a-z0-9]+", "-", str(text or "").lower()).strip("-")[:20] or "family"


def _decode_png(png: str | None) -> bytes | None:
    """'data:image/png;base64,...' (or bare base64) -> PNG bytes."""
    if not png:
        return None
    data = str(png).split(",", 1)[1] if "," in str(png) else str(png)
    try:
        raw = base64.b64decode(data, validate=True)
    except (ValueError, TypeError) as err:
        raise DoodleError("The picture of the doodle is not valid") from err
    if len(raw) > MAX_PNG or not raw.startswith(PNG_MAGIC):
        raise DoodleError("The picture of the doodle is not a PNG or too big")
    return raw


class DoodleFiles:
    """Reads and writes the doodle files; keeps a small index for the card."""

    def __init__(self, hass: HomeAssistant) -> None:
        self.hass = hass
        self.folder = media_folder(hass)
        self.index: list[dict[str, Any]] = []  # newest first, without strokes

    # ----------------------------------------------------------- blocking

    def _scan(self) -> list[dict[str, Any]]:
        self.folder.mkdir(parents=True, exist_ok=True)
        items = []
        for path in self.folder.glob("*.json"):
            try:
                meta = json.loads(path.read_text(encoding="utf-8"))
            except (OSError, ValueError):
                continue
            png = meta.get("png") or ""
            if png and not (self.folder / png).exists():
                # the picture was deleted in the media browser: the doodle is gone
                path.unlink(missing_ok=True)
                continue
            items.append(
                {
                    "id": meta.get("id", ""),
                    "created": meta.get("created", ""),
                    "by": meta.get("by", ""),
                    "bg": meta.get("bg", "#ffffff"),
                    "aspect": meta.get("aspect", 1.333),
                    "to": meta.get("to", ""),
                    "png": png,
                    "file": path.stem,
                }
            )
        items.sort(key=lambda m: m["created"], reverse=True)
        return items

    def media_url(self, filename: str) -> str:
        """URL of a doodle file for the Companion app ('/media/<media dir key>/doodles/<file>')."""
        dirs = getattr(self.hass.config, "media_dirs", None) or {}
        key = next((k for k, v in dirs.items() if Path(v) == self.folder.parent), "local")
        return f"/media/{key}/{FOLDER}/{filename}"

    def _path(self, doodle_id: str) -> Path:
        if not ID_RE.match(doodle_id or ""):
            raise DoodleError("Unknown doodle")
        found = next(iter(self.folder.glob(f"*_{doodle_id}.json")), None)
        if found is None:
            raise DoodleError("Unknown doodle")
        return found

    def _write(self, doodle: dict[str, Any], stem: str, png: bytes | None) -> None:
        self.folder.mkdir(parents=True, exist_ok=True)
        if png:
            (self.folder / f"{stem}.png").write_bytes(png)
            doodle["png"] = f"{stem}.png"
        (self.folder / f"{stem}.json").write_text(json.dumps(doodle, ensure_ascii=False), encoding="utf-8")

    def _read(self, doodle_id: str) -> dict[str, Any]:
        return json.loads(self._path(doodle_id).read_text(encoding="utf-8"))

    def _delete(self, doodle_id: str) -> None:
        path = self._path(doodle_id)
        meta = json.loads(path.read_text(encoding="utf-8"))
        if meta.get("png"):
            (self.folder / meta["png"]).unlink(missing_ok=True)
        path.unlink(missing_ok=True)

    def _set_png(self, doodle_id: str, png: bytes) -> None:
        path = self._path(doodle_id)
        meta = json.loads(path.read_text(encoding="utf-8"))
        self._write(meta, path.stem, png)

    # -------------------------------------------------------------- async

    async def async_refresh(self) -> list[dict[str, Any]]:
        try:
            self.index = await self.hass.async_add_executor_job(self._scan)
        except OSError as err:
            _LOGGER.warning("Cannot read the doodles folder %s: %s", self.folder, err)
        return self.index

    async def async_migrate(self, legacy: list[dict[str, Any]], names: dict[str, str]) -> None:
        """Move doodles kept in .storage (up to 0.11) into the media folder (pictures follow later)."""
        for d in legacy:
            stem = f"{_stamp(d.get('created', ''))}_{_slug(names.get(d.get('by', ''), ''))}_{d.get('id', '')}"
            await self.hass.async_add_executor_job(self._write, {**d, "png": ""}, stem, None)
        await self.async_refresh()

    async def async_save(self, doodle: dict[str, Any], png: str | None, sender: str) -> dict[str, Any]:
        raw = _decode_png(png)
        stem = f"{_stamp(doodle['created'])}_{_slug(sender)}_{doodle['id']}"
        await self.hass.async_add_executor_job(self._write, doodle, stem, raw)
        await self.async_refresh()
        return {"id": doodle["id"], "created": doodle["created"], "file": stem}

    async def async_get(self, doodle_id: str) -> dict[str, Any]:
        try:
            return await self.hass.async_add_executor_job(self._read, doodle_id)
        except (OSError, ValueError) as err:
            raise DoodleError("Unknown doodle") from err

    async def async_delete(self, doodle_id: str) -> None:
        await self.hass.async_add_executor_job(self._delete, doodle_id)
        await self.async_refresh()

    async def async_set_png(self, doodle_id: str, png: str) -> None:
        raw = _decode_png(png)
        if raw:
            await self.hass.async_add_executor_job(self._set_png, doodle_id, raw)
            await self.async_refresh()


def notify_targets(members: list[dict[str, Any]], sender: dict[str, Any] | None, to: dict[str, Any] | None, fallback: list[str] | None = None) -> list[str]:
    """Phones to notify about a doodle.

    For one person: only their phones. For everyone: every family member's phones
    (or the old global list if nobody has phones yet). Never the sender's own phones.
    """
    if to:
        targets = list(to.get("phones") or [])
    else:
        targets = [p for m in members for p in (m.get("phones") or [])] or list(fallback or [])
    mine = set((sender or {}).get("phones") or [])
    return [t for t in dict.fromkeys(targets) if t not in mine]


def _stamp(created: str) -> str:
    """'2026-12-07T15:20:31-05:00' -> '2026-12-07_1520'."""
    m = re.match(r"(\d{4}-\d{2}-\d{2})T(\d{2}):(\d{2})", created or "")
    return f"{m.group(1)}_{m.group(2)}{m.group(3)}" if m else "doodle"
