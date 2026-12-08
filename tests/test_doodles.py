"""Tests for doodles.py: files in the media folder (no Home Assistant needed)."""

import asyncio
import base64
import importlib.util
import json
from pathlib import Path
import tempfile

_spec = importlib.util.spec_from_file_location(
    "doodles", Path(__file__).parent.parent / "custom_components" / "family_calendar" / "doodles.py"
)
doodles = importlib.util.module_from_spec(_spec)
_spec.loader.exec_module(doodles)

PNG = "data:image/png;base64," + base64.b64encode(doodles.PNG_MAGIC + b"fake-image-data").decode()


class FakeConfig:
    def __init__(self, media):
        self.media_dirs = {"local": media}

    def path(self, *parts):
        return str(Path(*parts))


class FakeHass:
    def __init__(self, media):
        self.config = FakeConfig(media)

    async def async_add_executor_job(self, func, *args):
        return func(*args)


def _doodle(i, created):
    return {"id": f"abc{i:09d}", "created": created, "by": "m1", "bg": "#ffffff", "aspect": 1.5, "strokes": [{"t": "pen", "c": "#000", "w": 0.01, "p": [[0, 0], [1, 1]]}]}


def test_save_list_get_delete():
    with tempfile.TemporaryDirectory() as tmp:
        files = doodles.DoodleFiles(FakeHass(tmp))
        res = asyncio.run(files.async_save(_doodle(1, "2026-12-07T15:20:31-05:00"), PNG, "Alex"))
        folder = Path(tmp) / "doodles"
        assert res["file"] == "2026-12-07_1520_alex_abc000000001"
        assert (folder / f"{res['file']}.png").read_bytes().startswith(doodles.PNG_MAGIC)
        assert json.loads((folder / f"{res['file']}.json").read_text())["png"] == f"{res['file']}.png"
        asyncio.run(files.async_save(_doodle(2, "2026-12-08T09:00:00-05:00"), PNG, ""))
        assert [d["id"] for d in files.index] == ["abc000000002", "abc000000001"]  # newest first
        assert asyncio.run(files.async_get("abc000000001"))["strokes"]
        asyncio.run(files.async_delete("abc000000001"))
        assert [d["id"] for d in files.index] == ["abc000000002"]
        assert not list(folder.glob("*abc000000001*"))


def test_picture_deleted_in_media_browser_removes_doodle():
    with tempfile.TemporaryDirectory() as tmp:
        files = doodles.DoodleFiles(FakeHass(tmp))
        res = asyncio.run(files.async_save(_doodle(3, "2026-12-07T10:00:00-05:00"), PNG, "Mia"))
        (Path(tmp) / "doodles" / f"{res['file']}.png").unlink()  # what the media browser's delete does
        asyncio.run(files.async_refresh())
        assert files.index == []
        assert not list((Path(tmp) / "doodles").glob("*.json"))


def test_migrated_doodle_gets_picture_later():
    with tempfile.TemporaryDirectory() as tmp:
        files = doodles.DoodleFiles(FakeHass(tmp))
        asyncio.run(files.async_migrate([_doodle(4, "2026-12-01T08:00:00-05:00")], {"m1": "Alex"}))
        assert files.index[0]["png"] == ""  # kept although it has no picture yet
        asyncio.run(files.async_set_png("abc000000004", PNG))
        assert files.index[0]["png"].endswith(".png")


def test_bad_input_is_refused():
    with tempfile.TemporaryDirectory() as tmp:
        files = doodles.DoodleFiles(FakeHass(tmp))
        for bad in ["data:image/png;base64,bm90LWEtcG5n", "%%%"]:
            try:
                asyncio.run(files.async_save(_doodle(5, "2026-12-07T10:00:00"), bad, "x"))
            except doodles.DoodleError:
                pass
            else:
                raise AssertionError("bad PNG accepted")
        try:
            asyncio.run(files.async_get("../../etc/passwd"))
        except doodles.DoodleError:
            pass
        else:
            raise AssertionError("path accepted")


def test_media_url_for_phone_notifications():
    with tempfile.TemporaryDirectory() as tmp:
        files = doodles.DoodleFiles(FakeHass(tmp))
        assert files.media_url("2026-12-07_1520_alex_abc.png") == "/media/local/doodles/2026-12-07_1520_alex_abc.png"


def test_notify_targets_skip_the_sender():
    dad = {"id": "d", "phones": ["mobile_app_dad"]}
    mom = {"id": "m", "phones": ["mobile_app_mom", "mobile_app_tablet"]}
    kid = {"id": "k", "phones": []}
    fam = [dad, mom, kid]
    # to everyone, sent by dad: everybody's phones but dad's
    assert doodles.notify_targets(fam, dad, None) == ["mobile_app_mom", "mobile_app_tablet"]
    # to mom only
    assert doodles.notify_targets(fam, kid, mom) == ["mobile_app_mom", "mobile_app_tablet"]
    # to dad, sent by dad: nobody
    assert doodles.notify_targets(fam, dad, dad) == []
    # nobody has phones yet: the old global list is used
    assert doodles.notify_targets([kid], None, None, ["mobile_app_x"]) == ["mobile_app_x"]
