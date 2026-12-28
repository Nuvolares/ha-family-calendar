import test from "node:test";
import assert from "node:assert/strict";
import {
  addDays, breakKinds, buildRRule, choreDue, chorePaused, isBreakTitle, daysBetween, describeRRule, easter, holidays, isContiguous, lastDay,
  doodlePoints, hourRange, noteHtml, newGroupId, layoutColumns, minutesOn, monthGrid, occursOn, parseWho, renderDoodle, withWho, parseRRule, parseWhen, parseYmd, startOfWeek, textOn, themeFor, ymd,
  MONTH_THEMES, THEMES,
} from "../custom_components/family_calendar/frontend/family-calendar-card.js";

test("dates", () => {
  assert.equal(ymd(new Date(2026, 11, 7)), "2026-12-07");
  assert.equal(ymd(addDays(parseYmd("2026-02-28"), 1)), "2026-03-01");
  assert.equal(parseWhen("2026-12-07T09:30").getHours(), 9);
  assert.equal(ymd(startOfWeek(parseYmd("2026-12-07"), 0)), "2026-12-06"); // Sunday
  assert.equal(ymd(startOfWeek(parseYmd("2026-12-07"), 1)), "2026-12-07"); // Monday
});

test("month grid covers the month in whole weeks", () => {
  const g = monthGrid(new Date(2026, 11, 15), 0);
  assert.equal(ymd(g.start), "2026-11-29");
  assert.equal(g.weeks, 5);
  assert.equal(ymd(g.end), "2027-01-03");
  assert.equal(monthGrid(new Date(2026, 7, 1), 0).weeks, 6); // Aug 2026 starts on Saturday
});

test("event day spans", () => {
  const allDay = { all_day: true, start: "2026-12-24", end: "2026-12-27" };
  assert.equal(lastDay(allDay), "2026-12-26");
  assert.ok(occursOn(allDay, "2026-12-25"));
  assert.ok(!occursOn(allDay, "2026-12-27"));
  assert.equal(lastDay({ start: "2026-12-07T22:00", end: "2026-12-08T00:00" }), "2026-12-07");
  assert.equal(lastDay({ start: "2026-12-07T22:00", end: "2026-12-08T01:00" }), "2026-12-08");
  assert.deepEqual(daysBetween("2026-12-09", "2026-12-07"), ["2026-12-07", "2026-12-08", "2026-12-09"]);
  assert.ok(isContiguous(["2026-12-08", "2026-12-07"]));
  assert.ok(!isContiguous(["2026-12-07", "2026-12-09"]));
});

test("US holidays", () => {
  const h = holidays(2026, "us", [{ date: "03-14", name: "Pi", emoji: "🥧" }]);
  assert.equal(ymd(easter(2026)), "2026-04-05");
  assert.equal(h["2026-11-26"][0].name, "Thanksgiving");
  assert.equal(h["2026-05-25"][0].name, "Memorial Day");
  assert.equal(h["2026-05-10"][0].name, "Mother's Day");
  assert.equal(h["2026-09-07"][0].name, "Labor Day");
  assert.equal(h["2026-01-19"][0].name, "MLK Day");
  assert.equal(h["2026-03-14"][0].name, "Pi");
  assert.deepEqual(holidays(2026, "none"), {});
});

test("themes", () => {
  assert.equal(MONTH_THEMES.length, 12);
  MONTH_THEMES.forEach((t) => assert.ok(THEMES[t], t));
  assert.equal(themeFor({ theme: "auto" }, new Date(2026, 11, 1)).name, "christmas");
  assert.equal(themeFor({ theme: "auto" }, new Date(2026, 9, 1)).name, "halloween");
  assert.equal(themeFor({ theme: "auto", month_themes: { 12: "midnight" } }, new Date(2026, 11, 1)).name, "midnight");
  assert.equal(themeFor({ theme: "ocean" }, new Date()).name, "ocean");
  assert.equal(themeFor({ theme: "nope" }, new Date()).accent, THEMES.classic.accent);
});

test("repeat rules round-trip", () => {
  assert.equal(buildRRule({ freq: "none" }), null);
  assert.equal(buildRRule({ freq: "weekly", days: [3, 1] }), "FREQ=WEEKLY;BYDAY=MO,WE");
  assert.equal(buildRRule({ freq: "daily", until: "2027-01-31" }), "FREQ=DAILY;UNTIL=20270131T235959");
  for (const f of ["daily", "weekdays", "monthly", "yearly"]) assert.equal(parseRRule(buildRRule({ freq: f })).freq, f);
  const bi = parseRRule("FREQ=WEEKLY;INTERVAL=2;BYDAY=TU;UNTIL=20270601T235959");
  assert.deepEqual([bi.freq, bi.days, bi.until], ["biweekly", [2], "2027-06-01"]);
  assert.equal(parseRRule("FREQ=MONTHLY;BYDAY=2TU").freq, "custom");
  assert.equal(describeRRule("FREQ=WEEKLY;BYDAY=MO,FR"), "Every week on Mon, Fri");
});

test("overlap layout", () => {
  const items = layoutColumns([{ s: 0, e: 60 }, { s: 30, e: 90 }, { s: 120, e: 150 }]);
  assert.deepEqual(items.map((i) => [i.col, i.cols]), [[0, 2], [1, 2], [0, 1]]);
});

test("chores schedule (Monday = 0)", () => {
  const mon = parseYmd("2026-12-07");
  assert.ok(choreDue({ repeat: { type: "daily" } }, mon));
  assert.ok(choreDue({ repeat: { type: "weekly", days: [0] } }, mon));
  assert.ok(!choreDue({ repeat: { type: "weekly", days: [5, 6] } }, mon));
  assert.ok(!choreDue({ repeat: { type: "weekdays" } }, addDays(mon, 5)));
  assert.ok(choreDue({ repeat: { type: "once", date: "2026-12-07" } }, mon));
  assert.ok(!choreDue({ since: "2026-12-08", repeat: { type: "daily" } }, mon));
});

test("readable text color", () => {
  assert.equal(textOn("#ffffff"), "#1d1d1f");
  assert.equal(textOn("#203080"), "#fff");
  assert.equal(textOn("var(--x)"), "#fff");
});

test("time grid hours fit the events", () => {
  assert.deepEqual(hourRange([]), [7, 21]);
  assert.deepEqual(hourRange([{ start: "2026-12-07T06:30", end: "2026-12-07T07:30" }]), [6, 21]);
  assert.deepEqual(hourRange([{ start: "2026-12-07T20:00", end: "2026-12-07T22:15" }]), [7, 23]);
  assert.deepEqual(hourRange([{ start: "2026-12-07T23:00", end: "2026-12-08T00:00" }]), [7, 24]);
  // a 5-hour event is 2.5x a 2-hour one
  const five = minutesOn({ start: "2026-12-07T09:00", end: "2026-12-07T14:00" }, "2026-12-07", 7, 21);
  const two = minutesOn({ start: "2026-12-07T15:00", end: "2026-12-07T17:00" }, "2026-12-07", 7, 21);
  assert.equal((five[1] - five[0]) / (two[1] - two[0]), 2.5);
  assert.deepEqual(five, [120, 420]);
});

test("Who line for events in other calendars", () => {
  assert.deepEqual(parseWho("Bring towels\n\n👪 Who: Alex, Mia"), { notes: "Bring towels", names: ["Alex", "Mia"], group: "" });
  assert.deepEqual(parseWho("Just notes"), { notes: "Just notes", names: [], group: "" });
  assert.equal(withWho("Bring towels", ["Alex"]), "Bring towels\n\n👪 Who: Alex");
  assert.equal(withWho("", ["Alex", "Mia"]), "👪 Who: Alex, Mia");
  // replacing an old Who line instead of adding a second one
  assert.equal(withWho("Bring towels\n\n👪 Who: Alex", ["Mia"]), "Bring towels\n\n👪 Who: Mia");
  assert.equal(withWho("Bring towels\n\n👪 Who: Alex", []), "Bring towels");
});

test("doodle playback draws strokes progressively and letterboxes", () => {
  const calls = { lineTo: 0, fillRect: [] };
  const ctx = new Proxy({}, {
    get: (_, k) => (k === "lineTo" ? () => calls.lineTo++ : k === "fillRect" ? (...a) => calls.fillRect.push(a) : () => {}),
    set: () => true,
  });
  const doodle = { aspect: 2, bg: "#fff", strokes: [
    { t: "pen", c: "#000", w: 0.01, p: [[0, 0], [0.5, 0.5], [1, 1]] },
    { t: "marker", c: "#f00", w: 0.01, p: [[0, 1], [1, 0]] },
  ] };
  assert.equal(doodlePoints(doodle.strokes), 5);
  const box = renderDoodle(ctx, doodle, 400, 400);
  assert.deepEqual(box, { x: 0, y: 100, w: 400, h: 200 }); // 2:1 drawing centered in a square
  const full = calls.lineTo;
  calls.lineTo = 0;
  renderDoodle(ctx, doodle, 400, 400, 2); // first two points only
  assert.ok(calls.lineTo > 0 && calls.lineTo < full);
});

test("Who line links copies of one event", () => {
  const line = withWho("Bring towels", ["Alex", "Mia"], "k2p9x1");
  assert.equal(line, "Bring towels\n\n👪 Who: Alex, Mia (#k2p9x1)");
  assert.deepEqual(parseWho(line), { notes: "Bring towels", names: ["Alex", "Mia"], group: "k2p9x1" });
  assert.deepEqual(parseWho("👪 Who: Alex"), { notes: "", names: ["Alex"], group: "" });
  assert.match(newGroupId(), /^[a-z0-9]{4,10}$/);
});

test("monthly chores and school breaks", () => {
  const monthly = (day) => ({ repeat: { type: "monthly", day } });
  assert.ok(choreDue(monthly(15), new Date(2026, 11, 15)));
  assert.ok(!choreDue(monthly(15), new Date(2026, 11, 16)));
  assert.ok(choreDue(monthly(31), new Date(2027, 1, 28))); // the 31st falls on the last day of February
  assert.ok(!choreDue(monthly(31), new Date(2027, 1, 27)));
  assert.ok(isBreakTitle("Winter Break"));
  assert.ok(isBreakTitle("No School - Teacher Workday"));
  assert.ok(!isBreakTitle("Breakfast with Santa"));
  const breaks = [
    { start: "2026-12-21", end: "2027-01-01", kind: "school", members: ["kid"] },
    { start: "2026-12-26", end: "2026-12-30", kind: "vacation", members: [] },
  ];
  assert.deepEqual([...breakKinds("2026-12-22", "kid", breaks)], ["school"]);
  assert.deepEqual([...breakKinds("2026-12-22", "mom", breaks)], []);
  assert.deepEqual([...breakKinds("2026-12-27", "kid", breaks)].sort(), ["school", "vacation"]);
  const school = new Set(["school"]), away = new Set(["school", "vacation"]), none = new Set();
  assert.ok(chorePaused("school", school) && chorePaused("school", away) && !chorePaused("school", none));
  assert.ok(!chorePaused("vacation", school) && chorePaused("vacation", away));
  assert.ok(!chorePaused("only", school) && chorePaused("only", none) && chorePaused("only", away));
  assert.ok(!chorePaused("", away));
});

test("item notes: recipe links are tappable, everything else is escaped", () => {
  assert.equal(noteHtml("1/4 gal for [Soup](https://x.com/r1)"), '1/4 gal for <a href="https://x.com/r1" target="_blank" rel="noopener">Soup</a>');
  assert.equal(noteHtml("3 for [A](https://a/1) + 2 for [B](https://b/2)").match(/<a /g).length, 2);
  assert.equal(noteHtml("[x](javascript:alert(1)) <b>"), "[x](javascript:alert(1)) &lt;b&gt;");
  assert.equal(noteHtml(null), "");
});

import { houseTime } from "../custom_components/family_calendar/frontend/family-calendar-card.js";
test("clock follows the house, not the browser", () => {
  const t = Date.UTC(2026, 11, 28, 4, 30); // Dec 27, 11:30 PM in New York
  const f = (z) => { const d = houseTime(t, z); return [d.getDate(), d.getHours(), d.getMinutes()]; };
  assert.deepEqual(f("America/New_York"), [27, 23, 30]);
  assert.deepEqual(f("Europe/Berlin"), [28, 5, 30]);
  assert.equal(+houseTime(t, "No/Zone"), t);
});
test("a time meant at the house becomes the right moment", async () => {
  const { houseInstant } = await import("../custom_components/family_calendar/frontend/family-calendar-card.js");
  assert.equal(houseInstant(new Date(2026, 6, 4, 9, 0), "America/New_York").toISOString(), "2026-07-04T13:00:00.000Z");
  assert.equal(houseInstant(new Date(2026, 11, 28, 9, 0), "Europe/Berlin").toISOString(), "2026-12-28T08:00:00.000Z");
});
