/*
 * Family Calendar Card
 * A wall-display style family calendar for Home Assistant: Month, Week, Day and
 * Schedule views, color-coded family members, a chore chart, shared lists and a
 * meal plan. Data comes from the Family Calendar integration (served by it, so
 * no dashboard resource is needed).
 *
 * Themes: a fixed theme, or `theme: auto` = a seasonal/holiday look per month.
 * Background: theme | transparent | glass.
 */

const VERSION = "0.29.1";
const CARD = "family-calendar-card";
const WS = "family_calendar";

/* ------------------------------------------------------------------ */
/* Date helpers (exported for tests)                                  */
/* ------------------------------------------------------------------ */

const pad = (n) => String(n).padStart(2, "0");
/** The clock of the house: a Date whose hours and day are those at Home Assistant's place, wherever the browser is. */
let houseZone;
export const setHouseZone = (hass) => { houseZone = hass?.config?.time_zone || houseZone; };
export function houseTime(t = Date.now(), zone = houseZone) {
  const d = new Date(t);
  if (!zone || Number.isNaN(+d)) return d;
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: zone, hourCycle: "h23", year: "numeric", month: "numeric", day: "numeric", hour: "numeric", minute: "numeric", second: "numeric" }).formatToParts(d).map((x) => [x.type, Number(x.value)]));
    return new Date(p.year, p.month - 1, p.day, p.hour, p.minute, p.second);
  } catch {
    return d; // a browser that doesn't know the zone
  }
}
/** The other way round: the real moment for a day and time meant at the house. */
export function houseInstant(d, zone = houseZone) {
  let t = d.getTime();
  for (let i = 0; i < 2; i++) t += d.getTime() - houseTime(t, zone).getTime();
  return new Date(t);
}
export const ymd = (d) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`;
export const parseYmd = (s) => {
  const [y, m, d] = String(s).slice(0, 10).split("-").map(Number);
  return new Date(y, m - 1, d);
};
/** "YYYY-MM-DD" or "YYYY-MM-DDTHH:MM" -> local Date. */
export const parseWhen = (s) => {
  const d = parseYmd(s);
  if (String(s).length > 10) d.setHours(Number(s.slice(11, 13)), Number(s.slice(14, 16)), 0, 0);
  return d;
};
export const fmtWhen = (d, allDay) => (allDay ? ymd(d) : `${ymd(d)}T${pad(d.getHours())}:${pad(d.getMinutes())}`);
export const addDays = (d, n) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate(), d.getHours(), d.getMinutes());
  x.setDate(x.getDate() + n);
  return x;
};
export const dayDiff = (a, b) => Math.round((parseYmd(ymd(b)) - parseYmd(ymd(a))) / 864e5);
/** First day (0 = Sunday) of the week containing d. */
export const startOfWeek = (d, firstDay = 0) => {
  const x = new Date(d.getFullYear(), d.getMonth(), d.getDate());
  return addDays(x, -((x.getDay() - firstDay + 7) % 7));
};
/** The weeks shown for the month of `cursor`. */
export function monthGrid(cursor, firstDay = 0) {
  const first = new Date(cursor.getFullYear(), cursor.getMonth(), 1);
  const last = new Date(cursor.getFullYear(), cursor.getMonth() + 1, 0);
  const start = startOfWeek(first, firstDay);
  const end = addDays(startOfWeek(last, firstDay), 7);
  return { start, end, weeks: Math.round(dayDiff(start, end) / 7) };
}
/** Last calendar day an event covers ("YYYY-MM-DD"). All-day ends are exclusive. */
export function lastDay(ev) {
  if (ev.all_day) {
    const end = addDays(parseYmd(ev.end || ev.start), -1);
    return ymd(end) < ev.start.slice(0, 10) ? ev.start.slice(0, 10) : ymd(end);
  }
  const s = parseWhen(ev.start);
  const e = parseWhen(ev.end || ev.start);
  if (e <= s) return ev.start.slice(0, 10);
  return ymd(new Date(e.getTime() - 60000));
}
/** All-day or spanning several days: shown in the all-day row, not the time grid. */
export const isAllDayLike = (ev) => !!ev.all_day || lastDay(ev) !== ev.start.slice(0, 10);
/** Visible [startHour, endHour]: at least minH..maxH, widened to fit the events. */
export function hourRange(timed, minH = 7, maxH = 21) {
  let h0 = Math.max(0, Math.min(23, minH)), h1 = Math.max(h0 + 1, Math.min(24, maxH));
  for (const ev of timed) {
    const s = parseWhen(ev.start), e = parseWhen(ev.end || ev.start);
    h0 = Math.min(h0, s.getHours());
    h1 = Math.max(h1, ymd(e) > ymd(s) ? 24 : e.getHours() + (e.getMinutes() ? 1 : 0), s.getHours() + 1);
  }
  return [h0, Math.min(24, h1)];
}
/** Minutes from the grid start of an event on a given day, clamped to the grid. */
export function minutesOn(ev, day, h0, h1) {
  const total = (h1 - h0) * 60;
  const s = parseWhen(ev.start), e = parseWhen(ev.end || ev.start);
  const sm = ymd(s) < day ? 0 : (s.getHours() - h0) * 60 + s.getMinutes();
  const em = ymd(e) > day ? total : (e.getHours() - h0) * 60 + e.getMinutes();
  const a = Math.max(0, Math.min(total - 15, sm));
  return [a, Math.min(total, Math.max(a + 15, em))];
}
export const occursOn = (ev, day) => ev.start.slice(0, 10) <= day && day <= lastDay(ev);
/** Days from a to b inclusive (either order). */
export function daysBetween(a, b) {
  let [s, e] = a <= b ? [a, b] : [b, a];
  const out = [];
  for (let d = parseYmd(s); ymd(d) <= e; d = addDays(d, 1)) out.push(ymd(d));
  return out;
}
export const isContiguous = (days) => {
  const s = [...days].sort();
  return s.every((d, i) => i === 0 || dayDiff(parseYmd(s[i - 1]), parseYmd(d)) === 1);
};

/* ------------------------------------------------------------------ */
/* Holidays                                                           */
/* ------------------------------------------------------------------ */

function nthWeekday(y, m, wd, n) {
  if (n > 0) {
    const first = new Date(y, m, 1);
    return new Date(y, m, 1 + ((wd - first.getDay() + 7) % 7) + (n - 1) * 7);
  }
  const last = new Date(y, m + 1, 0);
  return new Date(y, m, last.getDate() - ((last.getDay() - wd + 7) % 7));
}
export function easter(y) {
  const a = y % 19, b = Math.floor(y / 100), c = y % 100, d = Math.floor(b / 4), e = b % 4;
  const f = Math.floor((b + 8) / 25), g = Math.floor((b - f + 1) / 3);
  const h = (19 * a + b - d - g + 15) % 30, i = Math.floor(c / 4), k = c % 4;
  const l = (32 + 2 * e + 2 * i - h - k) % 7, m = Math.floor((a + 11 * h + 22 * l) / 451);
  const month = Math.floor((h + l - 7 * m + 114) / 31), day = ((h + l - 7 * m + 114) % 31) + 1;
  return new Date(y, month - 1, day);
}
/** { "YYYY-MM-DD": [{name, emoji}] } for a year. */
export function holidays(year, region = "us", custom = []) {
  const out = {};
  const add = (d, name, emoji) => (out[ymd(d)] ||= []).push({ name, emoji });
  const D = (m, d) => new Date(year, m, d);
  if (region === "us") {
    add(D(0, 1), "New Year's Day", "🎆");
    add(nthWeekday(year, 0, 1, 3), "MLK Day", "✊");
    add(D(1, 14), "Valentine's Day", "💕");
    add(nthWeekday(year, 1, 1, 3), "Presidents' Day", "🇺🇸");
    add(D(2, 17), "St. Patrick's Day", "☘️");
    add(easter(year), "Easter", "🐣");
    add(nthWeekday(year, 4, 0, 2), "Mother's Day", "💐");
    add(nthWeekday(year, 4, 1, -1), "Memorial Day", "🇺🇸");
    add(nthWeekday(year, 5, 0, 3), "Father's Day", "👔");
    add(D(5, 19), "Juneteenth", "✊🏿");
    add(D(6, 4), "Independence Day", "🎆");
    add(nthWeekday(year, 8, 1, 1), "Labor Day", "🛠️");
    add(D(9, 31), "Halloween", "🎃");
    add(D(10, 11), "Veterans Day", "🎖️");
    add(nthWeekday(year, 10, 4, 4), "Thanksgiving", "🦃");
    add(D(11, 24), "Christmas Eve", "🕯️");
    add(D(11, 25), "Christmas", "🎄");
    add(D(11, 31), "New Year's Eve", "🥂");
  }
  for (const h of custom || []) {
    const m = String(h.date || "").match(/^(?:(\d{4})-)?(\d{2})-(\d{2})$/);
    if (!m || (m[1] && Number(m[1]) !== year)) continue;
    add(D(Number(m[2]) - 1, Number(m[3])), h.name || "", h.emoji || "⭐");
  }
  return out;
}

/* ------------------------------------------------------------------ */
/* Themes                                                             */
/* ------------------------------------------------------------------ */

export const THEMES = {
  classic: { label: "Classic", accent: "#5b7cfa", accent2: "#f5a524", decor: [] },
  ha: { label: "Home Assistant colors", accent: "var(--primary-color, #03a9f4)", accent2: "var(--accent-color, #ff9800)", decor: [] },
  midnight: { label: "Midnight", accent: "#7c83ff", accent2: "#40c9ff", decor: ["🌙", "✨"] },
  ocean: { label: "Ocean", accent: "#1f9ed1", accent2: "#36d1c4", decor: ["🌊", "🐚"] },
  forest: { label: "Forest", accent: "#3f9b5b", accent2: "#a3c76d", decor: ["🌲", "🍃"] },
  sunset: { label: "Sunset", accent: "#f2714b", accent2: "#f7b33b", decor: ["🌅"] },
  blossom: { label: "Blossom", accent: "#e86aa6", accent2: "#b38cf2", decor: ["🌸", "🌷"] },
  newyear: { label: "New Year (Jan)", accent: "#c9a227", accent2: "#7d8cff", decor: ["🎆", "✨", "❄️"], effect: "✨" },
  valentine: { label: "Valentine's (Feb)", accent: "#e5486f", accent2: "#ff9ab5", decor: ["💕", "💘", "🌹"], effect: "💕" },
  stpatrick: { label: "St. Patrick's (Mar)", accent: "#2f9e4f", accent2: "#d4af37", decor: ["☘️", "🍀", "🌈"], effect: "☘️" },
  spring: { label: "Easter & Spring (Apr)", accent: "#9b7be0", accent2: "#5cc49a", decor: ["🐣", "🌷", "🥚"], effect: "🌸" },
  mayflowers: { label: "May Flowers (May)", accent: "#e0709b", accent2: "#e3b02f", decor: ["💐", "🌼", "🌷"], effect: "🌼" },
  summer: { label: "Summer (Jun)", accent: "#f2a20c", accent2: "#1fb5d1", decor: ["☀️", "🏖️", "🍉"], effect: "☀️" },
  independence: { label: "Fourth of July (Jul)", accent: "#d63a4a", accent2: "#2f5fd0", decor: ["🎆", "🇺🇸", "⭐"], effect: "⭐" },
  summerfun: { label: "Late Summer (Aug)", accent: "#f08a24", accent2: "#2bb3a3", decor: ["🌻", "🍉", "🏊"], effect: "🌻" },
  autumn: { label: "Autumn (Sep)", accent: "#d9822b", accent2: "#b5523b", decor: ["🍂", "🍁", "🍎"], effect: "🍂" },
  halloween: { label: "Halloween (Oct)", accent: "#f2771f", accent2: "#8b5cf6", decor: ["🎃", "👻", "🦇"], effect: "🦇" },
  thanksgiving: { label: "Thanksgiving (Nov)", accent: "#c0692a", accent2: "#d9a441", decor: ["🦃", "🍂", "🥧"], effect: "🍁" },
  christmas: { label: "Christmas (Dec)", accent: "#d23a3a", accent2: "#2e8b57", decor: ["🎄", "❄️", "🎁"], effect: "❄️" },
};
export const MONTH_THEMES = [
  "newyear", "valentine", "stpatrick", "spring", "mayflowers", "summer",
  "independence", "summerfun", "autumn", "halloween", "thanksgiving", "christmas",
];
/** Theme for the month on screen. `theme: auto` follows MONTH_THEMES (overridable via month_themes). */
export function themeFor(config, date) {
  let name = config.theme || "auto";
  if (name === "auto") {
    const custom = config.month_themes || {};
    const m = date.getMonth();
    name = custom[m + 1] || custom[String(m + 1)] || MONTH_THEMES[m];
  }
  const t = THEMES[name] || THEMES.classic;
  const own = config.look === "dusk" ? { accent: "#f2ce78", accent2: "#c3b2f5" } : {};
  return { name, ...t, ...own, accent: config.accent || own.accent || t.accent };
}

/* ------------------------------------------------------------------ */
/* Repeat rules                                                       */
/* ------------------------------------------------------------------ */

const RR_DAYS = ["SU", "MO", "TU", "WE", "TH", "FR", "SA"];
export const REPEATS = [
  ["none", "Does not repeat"],
  ["daily", "Every day"],
  ["weekdays", "Every weekday (Mon–Fri)"],
  ["weekly", "Every week"],
  ["biweekly", "Every 2 weeks"],
  ["monthly", "Every month"],
  ["yearly", "Every year"],
];
/** Form {freq, days:[0..6 Sun-based], until:"YYYY-MM-DD"} -> RRULE string or null. */
export function buildRRule({ freq, days = [], until = "", raw = "" }) {
  let rule;
  const byday = [...new Set(days)].sort().map((d) => RR_DAYS[d]).join(",");
  switch (freq) {
    case "daily": rule = "FREQ=DAILY"; break;
    case "weekdays": rule = "FREQ=WEEKLY;BYDAY=MO,TU,WE,TH,FR"; break;
    case "weekly": rule = "FREQ=WEEKLY" + (byday ? `;BYDAY=${byday}` : ""); break;
    case "biweekly": rule = "FREQ=WEEKLY;INTERVAL=2" + (byday ? `;BYDAY=${byday}` : ""); break;
    case "monthly": rule = "FREQ=MONTHLY"; break;
    case "yearly": rule = "FREQ=YEARLY"; break;
    case "custom": return raw || null;
    default: return null;
  }
  if (until) rule += `;UNTIL=${until.replaceAll("-", "")}T235959`;
  return rule;
}
/** RRULE -> form (unknown rules keep their text as "custom"). */
export function parseRRule(rule) {
  const out = { freq: "none", days: [], until: "", raw: rule || "" };
  if (!rule) return out;
  const p = Object.fromEntries(String(rule).replace(/^RRULE:/i, "").split(";").filter(Boolean).map((kv) => {
    const [k, v = ""] = kv.split("=");
    return [k.toUpperCase(), v.toUpperCase()];
  }));
  const interval = Number(p.INTERVAL || 1);
  const days = (p.BYDAY || "").split(",").filter(Boolean).map((d) => RR_DAYS.indexOf(d)).filter((d) => d >= 0);
  if (p.UNTIL) out.until = `${p.UNTIL.slice(0, 4)}-${p.UNTIL.slice(4, 6)}-${p.UNTIL.slice(6, 8)}`;
  const known = Object.keys(p).every((k) => ["FREQ", "INTERVAL", "BYDAY", "UNTIL", "WKST"].includes(k));
  if (!known || (p.BYDAY && /\d/.test(p.BYDAY))) return { ...out, freq: "custom" };
  if (p.FREQ === "DAILY" && interval === 1 && !days.length) out.freq = "daily";
  else if (p.FREQ === "WEEKLY" && interval === 1 && days.join() === "1,2,3,4,5") out.freq = "weekdays";
  else if (p.FREQ === "WEEKLY" && interval <= 2) { out.freq = interval === 2 ? "biweekly" : "weekly"; out.days = days; }
  else if (p.FREQ === "MONTHLY" && interval === 1 && !days.length) out.freq = "monthly";
  else if (p.FREQ === "YEARLY" && interval === 1) out.freq = "yearly";
  else out.freq = "custom";
  return out;
}
export function describeRRule(rule, dayNames = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"]) {
  const f = parseRRule(rule);
  if (f.freq === "none") return "";
  if (f.freq === "custom") return `Repeats (${f.raw})`;
  let text = REPEATS.find(([k]) => k === f.freq)[1];
  if ((f.freq === "weekly" || f.freq === "biweekly") && f.days.length) text += " on " + f.days.map((d) => dayNames[d]).join(", ");
  if (f.until) text += ` until ${f.until}`;
  return text;
}

/* ------------------------------------------------------------------ */
/* Misc helpers                                                       */
/* ------------------------------------------------------------------ */

/** An item's note as safe HTML: text escaped, [name](https://…) links (recipe notes) made tappable. */
export function noteHtml(description) {
  const text = String(description || "");
  const re = /\[([^\]\n]+)\]\((https:\/\/[^)\s]+)\)/g;
  let out = "", last = 0, m;
  while ((m = re.exec(text))) {
    out += esc(text.slice(last, m.index)) + `<a href="${esc(m[2])}" target="_blank" rel="noopener">${esc(m[1])}</a>`;
    last = m.index + m[0].length;
  }
  return out + esc(text.slice(last));
}

/* "Who" for events in other calendars (Google has no family-member field):
   a last line "👪 Who: Alex, Mia (#k2p9x1)". The "#..." links the copies of one
   event that was saved in several people's calendars. */
const WHO_RE = /\n*👪 Who:[ \t]*(.*?)[ \t]*(?:\(#([a-z0-9]{4,16})\))?[ \t]*$/;
export function parseWho(description) {
  const text = String(description || "");
  const m = text.match(WHO_RE);
  if (!m) return { notes: text, names: [], group: "" };
  return { notes: text.slice(0, m.index).trimEnd(), names: m[1].split(",").map((n) => n.trim()).filter(Boolean), group: m[2] || "" };
}
export function withWho(notes, names, group = "") {
  const base = parseWho(notes).notes;
  if (!names.length && !group) return base;
  const line = `👪 Who: ${names.join(", ")}${group ? ` (#${group})` : ""}`.replace("Who:  (", "Who: (");
  return `${base}${base ? "\n\n" : ""}${line}`;
}
export const newGroupId = () => Math.random().toString(36).slice(2, 10);

/** A stable color per calendar entity. */
export function autoColor(id) {
  let h = 0;
  for (const ch of String(id)) h = (h * 31 + ch.charCodeAt(0)) >>> 0;
  return COLORS[h % COLORS.length];
}

export function esc(s) {
  return String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
}
/** Black or white text for a hex background. */
export function textOn(hex) {
  const m = String(hex || "").match(/^#?([0-9a-f]{3}|[0-9a-f]{6})$/i);
  if (!m) return "#fff";
  let h = m[1];
  if (h.length === 3) h = h.split("").map((c) => c + c).join("");
  const [r, g, b] = [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b > 0.45 ? "#1d1d1f" : "#fff";
}
/** Side-by-side layout of overlapping timed items ({s, e} minutes) -> adds col, cols. */
export function layoutColumns(items) {
  const sorted = [...items].sort((a, b) => a.s - b.s || b.e - a.e);
  let cluster = [], cols = [], clusterEnd = -1;
  const flush = () => { cluster.forEach((it) => (it.cols = cols.length)); cluster = []; cols = []; };
  for (const it of sorted) {
    if (it.s >= clusterEnd) { flush(); clusterEnd = -1; }
    let c = cols.findIndex((end) => end <= it.s);
    if (c < 0) { c = cols.length; cols.push(0); }
    cols[c] = Math.max(it.e, it.s + 15);
    it.col = c;
    cluster.push(it);
    clusterEnd = Math.max(clusterEnd, it.e, it.s + 15);
  }
  flush();
  return sorted;
}
const EMOJIS = ["", "🎂", "🎉", "⚽", "🏀", "⚾", "🏈", "🎾", "🏊", "🩰", "🎹", "🎸", "🎨", "📚", "🏫", "🎓", "🩺", "🦷", "💇", "✈️", "🚗", "🏖️", "🏕️", "🍽️", "🍕", "🛒", "🧹", "🐶", "🎬", "🎮", "💼", "🎁", "⛪", "❤️", "⭐", "🎄"];
const CHORE_EMOJIS = ["", "🛏️", "🧹", "🧺", "🍽️", "🗑️", "🐶", "🐱", "🪴", "📚", "🦷", "🛁", "👕", "🧸", "🚿", "🧽", "🎒", "🎹", "🏃", "💊"];
const COLORS = ["#4f8ef7", "#f2709c", "#34c38f", "#f7a23b", "#9b6cf2", "#f25f5c", "#2ec4d6", "#c2a83e", "#7f8c9a", "#e86ad6"];
const CHORE_REPEATS = [["daily", "Every day"], ["weekdays", "Weekdays"], ["weekly", "On certain days"], ["monthly", "Once a month"], ["once", "Just once"]];
const TIMES = [["", "Any time"], ["morning", "Morning"], ["afternoon", "Afternoon"], ["evening", "Evening"]];
const TABS = {
  overview: { icon: "mdi:view-dashboard-outline", label: "Overview" },
  calendar: { icon: "mdi:calendar-month", label: "Calendar" },
  chores: { icon: "mdi:check-circle-outline", label: "Chores" },
  lists: { icon: "mdi:format-list-checks", label: "Lists" },
  meals: { icon: "mdi:silverware-fork-knife", label: "Meals" },
  doodles: { icon: "mdi:draw", label: "Doodles" },
};
const VIEWS = [["day", "Day"], ["week", "Week"], ["month", "Month"], ["schedule", "Schedule"]];
// Overview: the calendar on the left, these boxes stacked on the right (in this order)
// kinds of break: [label, emoji]
const BREAK_KINDS = { school: ["School break", "🎒"], vacation: ["Vacation", "🏖️"] };
// what a chore does on break days (see breaks.py)
const CHORE_PAUSES = [["", "Always"], ["school", "Not on school breaks or vacations"], ["vacation", "Not on vacations"], ["only", "Only on school breaks"]];
const OV_WIDGETS = [["doodles", "Doodles (newest, flipping through)"], ["chores", "Today's chores"], ["meals", "Today's meals"], ["lists", "Lists (to-dos, shopping)"]];
const KID_DEFAULTS = { calendar: "own", events: false, meals: "view", pages: [], lists: [] };
const CHORE_EVERY = [[30, "every 30 minutes"], [60, "every hour"], [120, "every 2 hours"]];
const PEOPLE_TABS = ["calendar", "chores", "lists", "overview"];
const ACTIVITY = ["pointerdown", "keydown", "wheel", "touchstart"];
const IDLE_CHOICES =[[0, "Never"], [30, "30 seconds"], [60, "1 minute"], [120, "2 minutes"], [300, "5 minutes"], [600, "10 minutes"], [1800, "30 minutes"]];
const LOCK_LABELS = {
  settings: "Settings (family, calendars, lists, this lock)",
  chores: "Create, edit and delete chores",
  chore_undo: "Un-check chores that are done",
  rewards: "Create, edit and delete rewards",
  redeem: "Redeem rewards",
  events: "Create, edit and delete events",
  meals: "Change the meal plan",
  doodles: "Delete doodles",
};
const LOCK_DEFAULT = ["settings", "chores", "chore_undo", "rewards", "redeem"];
const VIEW_ICONS = { day: "mdi:view-day-outline", week: "mdi:view-week-outline", month: "mdi:calendar-month-outline", schedule: "mdi:format-list-bulleted" };
const REWARD_EMOJIS = ["🎁", "🍦", "🍕", "🍫", "🎮", "📱", "🎬", "🧸", "🛝", "🎨", "⏰", "💵", "🏊", "🚲", "📚", "🌙", "🍿", "🎟️", "🐾", "⭐"];
const WEATHER_ICONS = {
  "clear-night": "mdi:weather-night", cloudy: "mdi:weather-cloudy", exceptional: "mdi:alert-circle-outline", fog: "mdi:weather-fog",
  hail: "mdi:weather-hail", lightning: "mdi:weather-lightning", "lightning-rainy": "mdi:weather-lightning-rainy", partlycloudy: "mdi:weather-partly-cloudy",
  pouring: "mdi:weather-pouring", rainy: "mdi:weather-rainy", snowy: "mdi:weather-snowy", "snowy-rainy": "mdi:weather-snowy-rainy",
  sunny: "mdi:weather-sunny", windy: "mdi:weather-windy", "windy-variant": "mdi:weather-windy-variant",
};

const DEFAULTS = {
  title: "",
  default_view: "month",
  tabs: ["calendar", "chores", "lists", "meals", "doodles", "overview"],
  doodle_popup: true, // show doodles sent from another screen (played back)
  doodle_popup_seconds: 30,
  theme: "auto",
  background: "theme", // theme | transparent | glass
  effects: false,
  first_day: "sunday",
  time_format: "auto",
  holidays: "us",
  custom_holidays: [],
  weather_entity: "",
  height: "",
  month_max_events: 4,
  schedule_days: 14,
  day_start_hour: 7, // Day/Week grids show at least this range and widen for earlier/later events
  day_end_hour: 21,
  day_columns: "members", // members | single
  meal_slots: ["Breakfast", "Lunch", "Dinner", "Snack"],
  auto_calendars: true, // show every calendar Home Assistant has (Google, CalDAV, Local Calendar...)
  calendars: [], // extra calendar settings in YAML (the Settings dialog is the usual place)
  layout: "auto", // auto (panel when it's the only card of a Panel view) | panel | card
  side_panel: false, // "Up next" column next to Month/Week on wide panel screens
  show_clock: true,
  show_date: true, // the big date on top
  look: "theme", // theme | dusk (solid charcoal and gold, like the Dusk dashboard)
  show_version: false,
};

/* ------------------------------------------------------------------ */
/* The card                                                           */
/* ------------------------------------------------------------------ */

class FamilyCalendarCard extends (globalThis.HTMLElement ?? class {}) {
  constructor() {
    super();
    this.attachShadow({ mode: "open" });
    this._cursor = houseTime();
    this._tab = "calendar";
    this._data = null;
    this._ext = [];
    this._hidden = new Set();
    this._sel = new Set();
    this._selecting = false;
    this._listId = null;
    this._dlg = null;
    this._error = "";
  }

  /* ---------- HA plumbing ---------- */

  static getStubConfig() {
    return { theme: "auto", background: "transparent", default_view: "month" };
  }

  static getConfigForm() {
    const opt = (pairs) => pairs.map(([value, label]) => ({ value, label }));
    return {
      schema: [
        { name: "title", selector: { text: {} } },
        {
          type: "grid", name: "", schema: [
            { name: "start_page", selector: { select: { mode: "dropdown", options: opt(Object.entries(TABS).map(([k, t]) => [k, t.label])) } } },
            { name: "default_view", selector: { select: { mode: "dropdown", options: opt(VIEWS) } } },
            { name: "first_day", selector: { select: { mode: "dropdown", options: opt([["sunday", "Sunday"], ["monday", "Monday"]]) } } },
            { name: "theme", selector: { select: { mode: "dropdown", options: opt([["auto", "Automatic (holiday / season per month)"], ...Object.entries(THEMES).map(([k, t]) => [k, t.label])]) } } },
            { name: "background", selector: { select: { mode: "dropdown", options: opt([["theme", "Theme card"], ["transparent", "Transparent"], ["glass", "Frosted glass"]]) } } },
            { name: "look", selector: { select: { mode: "dropdown", options: opt([["theme", "Your theme"], ["dusk", "Dusk (solid charcoal and gold)"]]) } } },
            { name: "time_format", selector: { select: { mode: "dropdown", options: opt([["auto", "From profile"], ["12", "12 hour"], ["24", "24 hour"]]) } } },
            { name: "holidays", selector: { select: { mode: "dropdown", options: opt([["us", "US holidays"], ["none", "None"]]) } } },
          ],
        },
        { name: "hide_tabs", selector: { select: { multiple: true, options: opt(Object.entries(TABS).map(([k, t]) => [k, t.label])) } } },
        { name: "weather_entity", selector: { entity: { domain: "weather" } } },
        {
          type: "grid", name: "", schema: [
            { name: "height", selector: { text: {} } },
            { name: "month_max_events", selector: { number: { min: 1, max: 10, mode: "box" } } },
            { name: "day_start_hour", selector: { number: { min: 0, max: 23, mode: "box" } } },
            { name: "day_end_hour", selector: { number: { min: 1, max: 24, mode: "box" } } },
          ],
        },
        { name: "layout", selector: { select: { mode: "dropdown", options: opt([["auto", "Automatic"], ["panel", "Full screen (panel)"], ["card", "Normal card"]]) } } },
        { name: "effects", selector: { boolean: {} } },
        { name: "show_date", selector: { boolean: {} } },
        { name: "show_clock", selector: { boolean: {} } },
        { name: "doodle_popup", selector: { boolean: {} } },
      ],
      computeLabel: (s) => ({
        title: "Title (optional)", start_page: "Start page (the card's Settings → Home screen wins when set)", default_view: "Calendar view", first_day: "Week starts on", theme: "Theme", background: "Background",
        time_format: "Time format", holidays: "Holidays", hide_tabs: "Hide tabs (once the menu is sorted in the card's Settings, that wins)",weather_entity: "Weather (header)", height: "Height (e.g. 720px, empty = auto)",
        month_max_events: "Events per day (month)", day_start_hour: "Day/Week grid from (hour, widens when needed)", day_end_hour: "Day/Week grid until (hour, widens when needed)",
        effects: "Theme animation (falling snow, leaves...)", show_date: "Show the date on top", look: "Look", show_clock: "Show clock", doodle_popup: "Pop up new doodles from other screens",
        layout: "Layout", side_panel: "\"Up next\" column on wide screens (panel)",
      })[s.name],
    };
  }

  setConfig(config) {
    if (!config) throw new Error("Invalid configuration");
    const prevView = this._config?.default_view;
    const prevStart = this._config?.start_page;
    this._config = { ...DEFAULTS, ...config };
    const c = this._config;
    // `tabs` only sets the order; tabs added in later versions always show up
    // unless they are listed in `hide_tabs`.
    const hide = new Set(Array.isArray(c.hide_tabs) ? c.hide_tabs : []);
    const order = (Array.isArray(c.tabs) ? c.tabs : []).filter((t) => TABS[t]);
    for (const t of Object.keys(TABS)) if (!order.includes(t)) order.push(t);
    c.tabs = order.filter((t) => !hide.has(t));
    if (!c.tabs.length) c.tabs = ["calendar"];
    if (!this._view || prevView !== c.default_view) this._view = VIEWS.some(([v]) => v === c.default_view) ? c.default_view : "month";
    if (!c.tabs.includes(this._tab)) this._tab = c.tabs[0];
    if (this._data && prevStart !== c.start_page) {
      const [tab, view] = this._home();
      this._tab = tab;
      if (view) this._view = view;
    }
    try {
      this._hidden = new Set(JSON.parse(localStorage.getItem(this._storeKey()) || "[]"));
    } catch { /* private mode */ }
    this._render();
    this._fetch();
  }

  set hass(hass) {
    setHouseZone(hass);
    const first = !this._hass;
    const old = this._hass;
    this._hass = hass;
    if (first) {
      this._cursor = houseTime();
      this._subscribe();
      this._fetch();
      this._render();
      return;
    }
    // Re-render the header only when something it shows changed.
    const watch = [this._config?.weather_entity, ...(this._data?.members || []).map((m) => m.person)].filter(Boolean);
    if (watch.some((id) => old.states[id] !== hass.states[id])) this._renderHeader();
    if (this._tab === "lists" || this._tab === "overview") this._syncTodoSubs();
    this._bellCheck();
    if (this._bellEl && !this._bellEl._img) this._bellEl.hass = hass;
  }

  /** The doorbell chime. Browsers only play sound after a touch on the page, so the audio is unlocked on the first touch. */
  _dingDong() {
    const ctx = this._audioCtx();
    if (!ctx) return;
    const play = () => dingDong(ctx);
    if (ctx.state === "running") play();
    else ctx.resume().then(play).catch(() => {});
  }

  _audioCtx() {
    const AC = window.AudioContext || window.webkitAudioContext;
    if (!this._actx && AC) {
      try { this._actx = new AC(); } catch { this._actx = null; }
    }
    return this._actx;
  }

  /** Is the doorbell ringing? (Settings → Overview → Doorbell) */
  _ringing() {
    const s = this._screen();
    const st = s.bell_entity && this._hass?.states[s.bell_entity];
    if (!st) return false;
    if (s.bell_entity.startsWith("event.")) {
      // event entities keep the time of the last ring: show it for a while after that
      const t = Date.parse(st.state);
      return !Number.isNaN(t) && Date.now() - t < (Number(s.bell_hold) || 60) * 1000;
    }
    return String(st.state).toLowerCase() === String(s.bell_state || "on").trim().toLowerCase();
  }

  /** Doorbell started or stopped ringing: swap the Overview's doodles and the camera. */
  _bellCheck() {
    if (!this._data) return;
    const ring = this._ringing();
    clearTimeout(this._bellT);
    if (ring && this._screen().bell_entity?.startsWith("event.")) this._bellT = setTimeout(() => this._bellCheck(), 2000);
    if (ring === !!this._ring) return;
    this._ring = ring;
    this._ringAt = ring ? houseTime() : null;
    if (ring && this._screen().bell_sound !== false) this._dingDong();
    if (!ring) { this._bellEl = null; this._bellLive = false; clearInterval(this._bellPoll); } // stop streaming
    if (this._tab === "overview") this._renderBody();
  }

  /** Set by HA when the card is the single card of a Panel view. */
  set isPanel(v) {
    this._isPanel = !!v;
    if (this._config) this._render();
  }

  _panel() {
    const l = this._config.layout;
    return l === "panel" || (l !== "card" && !!this._isPanel);
  }

  getCardSize() {
    return 12;
  }

  getGridOptions() {
    return { columns: "full", rows: 10, min_columns: 6, min_rows: 6 };
  }

  connectedCallback() {
    if (this._hass && !this._unsub) this._subscribe();
    clearInterval(this._clock);
    this._clock = setInterval(() => this._tick(), 20000);
    this._up = () => this._endDrag();
    window.addEventListener("pointerup", this._up);
    // the screen changed size (rotated, TV zoom, window): fill it again
    this._winRsz ||= () => { clearTimeout(this._fitT); this._fitT = setTimeout(() => this._fitScreen(), 150); };
    window.addEventListener("resize", this._winRsz);
    // any touch, click or key anywhere on the page counts as "someone is using it"
    this._lastAct = Date.now();
    this._act ||= () => {
      this._lastAct = Date.now();
      // a touch allows sound: get the doorbell chime ready
      if (this._screen().bell_entity && this._screen().bell_sound !== false) {
        const ctx = this._audioCtx();
        if (ctx?.state === "suspended") ctx.resume().catch(() => {});
      }
    };
    for (const t of ACTIVITY) window.addEventListener(t, this._act, { capture: true, passive: true });
    clearInterval(this._idleTimer);
    this._idleTimer = setInterval(() => this._idleCheck(), 5000);
    // the app moved to this dashboard with …?list= (a list reminder): open that list
    this._loc ||= () => setTimeout(() => {
      this._listLinkDone = false;
      if (this._data && this._openListFromLink()) { this._closeDialog?.(); this._render(); }
    }, 60);
    window.addEventListener("location-changed", this._loc);
  }

  disconnectedCallback() {
    this._dropTodoSubs();
    clearInterval(this._clock);
    clearInterval(this._idleTimer);
    if (this._loc) window.removeEventListener("location-changed", this._loc);
    clearTimeout(this._ovTimer);
    cancelAnimationFrame(this._ovRaf);
    for (const t of ACTIVITY) window.removeEventListener(t, this._act, { capture: true });
    window.removeEventListener("pointerup", this._up);
    window.removeEventListener("resize", this._winRsz);
    clearTimeout(this._fitT);
    this._unsub?.then?.((u) => u()).catch(() => {});
    this._unsub = null;
    this._closeDialog();
  }

  _storeKey() {
    return `${CARD}:hidden:${this._config?.title || "default"}`;
  }

  _subscribe() {
    if (!this._hass?.connection || this._unsub) return;
    this._unsub = this._hass.connection
      .subscribeMessage((change) => {
        if (!this._data || change.rev !== this._data.rev) this._fetchSoon();
      }, { type: `${WS}/subscribe` })
      .catch((err) => {
        this._unsub = null;
        this._error = this._wsError(err);
        this._render();
      });
  }

  _wsError(err) {
    if (err?.code === "unknown_command" || err?.code === "not_loaded")
      return "The Family Calendar integration is not set up yet. Add it under Settings → Devices & services → Add integration → Family Calendar.";
    return err?.message || String(err);
  }

  _fetchSoon() {
    clearTimeout(this._fetchTimer);
    this._fetchTimer = setTimeout(() => this._fetch(), 150);
  }

  /** Date range covering every tab for the current cursor. */
  _range() {
    const fd = this._firstDay();
    const grid = monthGrid(this._cursor, fd);
    const ws = startOfWeek(this._cursor, fd);
    const start = grid.start < ws ? grid.start : ws;
    let end = addDays(this._cursor, Number(this._config.schedule_days) + 1);
    if (grid.end > end) end = grid.end;
    if (addDays(ws, 7) > end) end = addDays(ws, 7);
    let from = ymd(start), to = ymd(end);
    if (this._tab === "overview") {
      // the Overview's chores and meals are always today's, wherever the calendar is
      const today = this._today(), tomorrow = ymd(addDays(houseTime(), 1));
      if (today < from) from = today;
      if (tomorrow > to) to = tomorrow;
    }
    return { start: from, end: to };
  }

  /* ---------- screen: menu order, home screen, going back after idle ---------- */

  /** Shared screen settings (Settings → Menu & home screen). */
  _screen() {
    return this._data?.settings?.screen || {};
  }

  /** Menu order and hidden pages: from Settings, else from the card's YAML (tabs / hide_tabs). */
  _menuState() {
    const s = this._screen();
    const custom = !!(s.tabs?.length || s.hidden?.length);
    const order = (custom ? s.tabs || [] : this._config.tabs).filter((t) => TABS[t]);
    for (const t of Object.keys(TABS)) if (!order.includes(t)) order.push(t);
    const hidden = custom ? (s.hidden || []).filter((t) => TABS[t]) : order.filter((t) => !this._config.tabs.includes(t));
    return { order, hidden };
  }

  _tabs() {
    const { order, hidden } = this._menuState();
    let tabs = order.filter((t) => !hidden.includes(t));
    const lim = this._limits();
    if (lim) {
      // a kid's own menu (Family → the kid → Kid)
      const kidTabs = tabs.filter((t) => !lim.pages.includes(t) && !(t === "meals" && lim.meals === "hide"));
      if (kidTabs.length) tabs = kidTabs;
    }
    return tabs.length ? tabs : ["calendar"];
  }

  /** Every setting of the screen, filled with the current values (what gets saved). */
  _screenFull() {
    const s = this._screen();
    const { order, hidden } = this._menuState();
    return {
      tabs: order, hidden, home: s.home || "", idle: Number(s.idle || 0), ov_view: s.ov_view || "day",
      ov_widgets: Array.isArray(s.ov_widgets) ? s.ov_widgets : OV_WIDGETS.map(([k]) => k),
      ov_lists: s.ov_lists || [], ov_doodles: Number(s.ov_doodles || 5),
      bell_entity: s.bell_entity || "", bell_state: s.bell_state || "on", bell_camera: s.bell_camera || "", bell_hold: Number(s.bell_hold || 60), bell_still: s.bell_still || "",
      bell_actions: Array.isArray(s.bell_actions) ? s.bell_actions : [], bell_sound: s.bell_sound !== false,
    };
  }

  /** The home screen: [tab, calendar view or ""]. */
  _home() {
    const tabs = this._tabs();
    let [tab, view = ""] = (this._screen().home || this._config.start_page || "").split(":");
    if (!tabs.includes(tab)) { tab = tabs[0]; view = ""; }
    if (tab === "calendar" && !view) view = VIEWS.some(([v]) => v === this._config.default_view) ? this._config.default_view : "month";
    return [tab, view];
  }

  _atHome() {
    const [tab, view] = this._home();
    return this._tab === tab && (!view || this._view === view) && ymd(this._cursor) === this._today()
      && !this._vmenu && !(tab === "chores" && (this._choreMode || "chores") !== "chores");
  }

  _goHome() {
    const [tab, view] = this._home();
    const moved = ymd(this._cursor) !== this._today() || tab !== this._tab;
    this._tab = tab;
    if (view) this._view = view;
    this._cursor = houseTime();
    this._choreMode = "chores";
    this._vmenu = false;
    this._sel.clear();
    this._selecting = false;
    this._render();
    if (moved) this._fetch();
    this.shadowRoot.querySelectorAll(".scroll").forEach((el) => { el.scrollTop = 0; });
  }

  /** Nobody touched the screen for a while: close what's just being looked at and go back home. */
  _idleCheck() {
    const secs = Number(this._screen().idle || 0);
    if (!secs || !this._data || this._dzDrawing || Date.now() - (this._lastAct || 0) < secs * 1000) return;
    if (this._linkHold && Date.now() - this._linkHold < 30 * 60000) return; // opened from a list reminder
    if (this._dlg) {
      const f = this._form;
      // forms being filled in stay open; things only being looked at close
      const lookOnly = !f || ["pin", "sender", "recipient", "doodle", "day", "details", "itemwho"].includes(f.type)
        || (f.type === "settings" && !f.edit && !f.src && !f.pinEdit);
      if (!lookOnly) return;
      this._closeDialog();
    }
    if (!this._atHome()) this._goHome();
  }

  async _fetch() {
    if (!this._hass || !this._config) return;
    const { start, end } = this._range();
    const token = (this._fetchToken = {});
    try {
      const data = await this._hass.callWS({ type: `${WS}/fetch`, start, end });
      if (token !== this._fetchToken) return;
      if (this._pendingScreen) data.settings = { ...data.settings, screen: this._pendingScreen };
      this._data = data;
      this._error = "";
      if (!this._homeDone) {
        // start on the home screen (Settings → Menu & home screen)
        this._homeDone = true;
        const [tab, view] = this._home();
        this._tab = tab;
        if (view) this._view = view;
      }
      this._checkNewDoodles();
      this._openDoodleFromLink();
      this._openListFromLink();
      this._ring = this._ringing();
      if (this._ring && !this._ringAt) this._ringAt = houseTime();
    } catch (err) {
      if (token !== this._fetchToken) return;
      this._error = this._wsError(err);
    }
    const sources = [...this._sources(), ...this._allSources().filter((x) => x.breaks)];
    const extKey = `${start}|${end}|${JSON.stringify(sources)}`;
    if (!sources.length) { this._ext = []; this._calBreaks = []; }
    else if ((extKey !== this._extKey || Date.now() - (this._extAt || 0) > 600000)) {
      this._extKey = extKey;
      this._extAt = Date.now();
      this._ext = await this._fetchExternal(start, end);
    }
    this._indexEvents();
    this._render();
  }

  async _fetchExternal(start, end) {
    const out = [];
    const breaks = []; // "Winter Break", "No School" in calendars with breaks on
    const s = houseInstant(parseYmd(start)).toISOString();
    const e = houseInstant(parseYmd(end)).toISOString();
    const shown = this._sources();
    // calendars only used for their school breaks are read too, but their events aren't shown
    const breaksOnly = this._allSources().filter((x) => x.breaks && !shown.some((y) => y.entity === x.entity));
    for (const conf of [...shown, ...breaksOnly]) {
      const onlyBreaks = breaksOnly.includes(conf);
      const owners = this._isFamilyCal(conf.entity) ? [] : this._srcMembers(conf).map((m) => m.id);
      try {
        const items = await this._hass.callApi("GET", `calendars/${conf.entity}?start=${encodeURIComponent(s)}&end=${encodeURIComponent(e)}`);
        const feat = Number(this._hass.states[conf.entity]?.attributes.supported_features || 0);
        items.forEach((it, i) => {
          const allDay = !!it.start?.date;
          const who = parseWho(it.description);
          const tagged = who.names.map((n) => this._members().find((m) => m.name.toLowerCase() === n.toLowerCase())).filter(Boolean);
          const toLocal = (v) => (v.date ? v.date : fmtWhen(houseTime(v.dateTime), false));
          if (conf.breaks && allDay && isBreakTitle(it.summary)) {
            const last = ymd(addDays(parseYmd(toLocal(it.end || it.start)), -1));
            breaks.push({ id: `cal:${conf.entity}:${it.uid || i}`, title: it.summary, kind: "school", start: it.start.date, end: last < it.start.date ? it.start.date : last, members: owners, cal: conf.entity });
          }
          if (onlyBreaks) return;
          out.push({
            id: `ext:${conf.entity}:${it.uid || i}:${it.recurrence_id || ""}`,
            title: it.summary || "(no title)",
            all_day: allDay,
            start: toLocal(it.start),
            end: toLocal(it.end || it.start),
            notes: who.notes,
            group: who.group,
            location: it.location || "",
            members: tagged.length ? tagged.map((m) => m.id) : owners,
            // people tagged with "Who" -> their colors (split for several); else the calendar's color
            color: conf.color || (tagged.length ? "" : this._srcColor(conf)),
            emoji: conf.emoji || "",
            rrule: it.rrule || "",
            // Google & co. often can't update: then "edit" = create the new version + delete the old one
            readonly: !((feat & 4) || ((feat & 1) && (feat & 2))),
            canUpdate: !!(feat & 4),
            deletable: !!(feat & 2),
            src: conf.entity,
            uid: it.uid || "",
            rid: it.recurrence_id || "",
            source: this._srcName(conf),
            srcHidden: !!conf.hidden && !this._isFamilyCal(conf.entity),
            fromCard: who.names.length > 0 || !!who.group, // made by this card ("👪 Who" line)
          });
        });
      } catch (err) {
        console.warn(`${CARD}: could not read ${conf.entity}`, err);
      }
    }
    this._calBreaks = breaks;
    return out;
  }

  /**
   * Every other calendar in Home Assistant, with the family's settings applied
   * (name, color, owner, hidden) from the Settings dialog or `calendars:` in YAML.
   */
  _allSources() {
    const states = this._hass?.states || {};
    const stored = new Map((this._data?.sources || []).map((x) => [x.entity, x]));
    const yaml = new Map((this._config.calendars || []).map((c) => (typeof c === "string" ? { entity: c } : c)).filter((c) => c?.entity).map((c) => [c.entity, c]));
    const ids = new Set([...stored.keys(), ...yaml.keys()]);
    if (this._config.auto_calendars !== false) {
      Object.keys(states).filter((id) => id.startsWith("calendar.") && !id.startsWith("calendar.family_calendar")).forEach((id) => ids.add(id));
    }
    return [...ids].filter((id) => states[id]).sort((a, b) => this._srcName({ entity: a }).localeCompare(this._srcName({ entity: b }))).map((id) => {
      const st = stored.get(id), y = yaml.get(id);
      return { entity: id, name: "", members: [], emoji: "", hidden: false, show: !!y, color: "", ...(y || {}), ...(st || {}), stored: !!st, yaml: !!y && !st };
    });
  }

  /** A calendar that belongs to family members: used behind the scenes as theirs, never shown as a calendar of its own. */
  _isLinked(x) {
    return !this._isFamilyCal(x.entity) && (x.members || []).length > 0 && this._srcMembers(x).length > 0;
  }

  /**
   * Calendars whose events appear: the Family calendar, calendars linked to people
   * (their events count as that person's), and other calendars only when switched on.
   */
  _sources() {
    return this._allSources().filter((x) => this._isFamilyCal(x.entity) || this._isLinked(x) || x.show === true);
  }

  /** The HA calendar (e.g. Google) that holds the family events, or "" (stored in HA). */
  _familyCal() {
    const e = this._data?.settings?.family_calendar;
    return e && this._hass?.states[e] ? e : "";
  }

  _isFamilyCal(entity) {
    return !!entity && entity === this._familyCal();
  }

  /** Family members a calendar belongs to (stored ids, or names from YAML). */
  _srcMembers(x) {
    const ids = x.members || (x.member ? [x.member] : []);
    return ids.map((id) => this._member(id) || this._members().find((m) => m.name.toLowerCase() === String(id).toLowerCase())).filter(Boolean);
  }

  /** A calendar's color: its own, else its first member's, else automatic. */
  _srcColor(x) {
    if (this._isFamilyCal(x.entity)) return x.color || this._theme().accent;
    return x.color || this._srcMembers(x)[0]?.color || autoColor(x.entity);
  }

  _srcOwner(x) {
    if (this._isFamilyCal(x.entity)) return "Family calendar";
    const ms = this._srcMembers(x);
    return ms.length ? ms.map((m) => m.name).join(", ") : "Whole family";
  }

  _srcName(conf) {
    if (this._isFamilyCal(conf.entity) && !conf.name) return "Family";
    return conf.name || this._hass?.states[conf.entity]?.attributes.friendly_name || conf.entity;
  }

  /** Call HA's calendar websocket API for a linked calendar. */
  async _extCall(type, data) {
    try {
      await this._hass.callWS({ type, ...data });
      this._extAt = 0;
      this._extKey = "";
      this._fetchSoon();
    } catch (err) {
      this._toast(err?.message || String(err));
      throw err;
    }
  }

  /** Our event payload -> HA calendar event. */
  _haEvent(p) {
    const when = (v) => (p.all_day ? v : houseInstant(parseWhen(v)).toISOString());
    const ev = { summary: (p.emoji ? p.emoji + " " : "") + p.title, dtstart: when(p.start), dtend: when(p.end) };
    const names = (p.members || []).map((id) => this._member(id)?.name).filter(Boolean);
    const description = withWho(p.notes || "", names, p.group || "");
    if (description) ev.description = description;
    if (p.location) ev.location = p.location;
    if (p.rrule) {
      // Aware start times need a UTC UNTIL; all-day ones a plain date.
      ev.rrule = p.rrule.replace(/UNTIL=(\d{8})T235959/, (_, d) => {
        if (p.all_day) return `UNTIL=${d}`;
        const end = new Date(Number(d.slice(0, 4)), Number(d.slice(4, 6)) - 1, Number(d.slice(6, 8)), 23, 59, 59);
        return `UNTIL=${houseInstant(end).toISOString().replace(/[-:]/g, "").slice(0, 15)}Z`;
      });
    }
    return ev;
  }

  _indexEvents() {
    const all = [...(this._data?.events || []), ...this._ext];
    all.sort((a, b) => (a.start.slice(0, 10) < b.start.slice(0, 10) ? -1 : a.start.slice(0, 10) > b.start.slice(0, 10) ? 1 : (b.all_day ? 1 : 0) - (a.all_day ? 1 : 0) || (a.start < b.start ? -1 : a.start > b.start ? 1 : 0)));
    // copies of one event in several people's calendars (same link id + start) show as one.
    // Hidden calendars: only the family events made by this card show; their other events stay hidden.
    const out = [];
    const seen = new Map();
    for (const ev of all) {
      ev.copies = [this._copyRef(ev)];
      const key = ev.group ? `${ev.group}|${ev.start}` : "";
      const first = key && seen.get(key);
      if (first) {
        first.copies.push(ev.copies[0]);
        first.members = [...new Set([...(first.members || []), ...(ev.members || [])])];
        first.readonly = first.readonly || ev.readonly;
        continue;
      }
      if (key) seen.set(key, ev);
      out.push(ev);
    }
    out.forEach((ev, i) => (ev._i = i));
    this._events = out;
  }

  /** Where one copy of an event lives, and how it can be changed. */
  _copyRef(ev) {
    return ev.src
      ? { local: false, src: ev.src, uid: ev.uid, rid: ev.rid || "", recurring: !!ev.rid, canUpdate: ev.canUpdate !== false, readonly: !!ev.readonly }
      : { local: true, src: "", id: ev.id, occurrence: ev.occurrence || null, recurring: !!ev.rrule, canUpdate: true, readonly: false };
  }

  /**
   * Calendars a new/changed event goes to, from its people: everyone with an own
   * calendar gets a copy there; the others share one copy in the Family calendar.
   * Map: calendar entity ("" = stored in HA) -> member ids.
   */
  _planTargets(members = []) {
    // every event lives in the Family calendar (with "👪 Who"); people with their own
    // calendar ticked in their settings get a full copy there as well
    const fam = this._familyCal();
    const plan = new Map([[fam, [...members]]]);
    for (const id of members) {
      const cal = this._ownTargets(id)[0];
      if (!cal || cal.entity === fam) continue;
      if (!plan.has(cal.entity)) plan.set(cal.entity, []);
      plan.get(cal.entity).push(id);
    }
    return plan;
  }

  _calName(entity) {
    if (!entity) return "Family (Home Assistant)";
    if (this._isFamilyCal(entity)) return "Family";
    return this._srcName(this._allSources().find((x) => x.entity === entity) || { entity });
  }

  async _call(action, data, retried = false) {
    try {
      const res = await this._hass.callWS({ type: `${WS}/action`, action, data: { ...data, unlock: this._token() } });
      this._fetchSoon();
      return res.result;
    } catch (err) {
      if (err?.code === "locked" && !retried) {
        this._unlockTok = null;
        if (await this._askPin()) return this._call(action, data, true);
      }
      if (err?.code !== "locked") this._toast(err?.message || String(err));
      throw err;
    }
  }

  /* ---------- parent lock ---------- */

  _lockSettings() {
    return this._data?.settings || {};
  }

  _token() {
    return this._unlockTok && Date.now() < this._unlockUntil ? this._unlockTok : null;
  }

  _isLocked(feature) {
    const st = this._lockSettings();
    return !!st.pin_set && (st.locked || []).includes(feature) && !this._token();
  }

  /** Resolve true when the feature may be used (not locked, or the right PIN was entered). */
  async _guard(feature) {
    const lim = this._limits();
    if (lim) {
      // signed in as a kid: some things only parents do
      const allowed = { events: lim.events, meals: lim.meals === "edit", settings: false, chores: false, rewards: false, doodles: false }[feature];
      if (allowed === false) {
        this._toast("Ask a parent to do that 🙂");
        return false;
      }
    }
    if (!this._isLocked(feature)) return true;
    return this._askPin(LOCK_LABELS[feature]);
  }

  /** Show the PIN pad; resolves true once unlocked, false when closed. */
  _askPin(reason = "") {
    if (this._pinResolve) this._pinResolve(false);
    return new Promise((resolve) => {
      this._pinResolve = resolve;
      this._form = { type: "pin", pin: "", reason, error: "" };
      this._pinForm();
    });
  }

  _pinForm() {
    const f = this._form;
    const keys = ["1", "2", "3", "4", "5", "6", "7", "8", "9", "back", "0", "ok"];
    this._showDialog(this._head("🔒 Parent PIN") + `<div class="db pinpad">
      ${f.reason ? `<div class="hint center">${esc(f.reason)}</div>` : ""}
      <div class="pindots">${[...Array(Math.max(4, f.pin.length))].map((_, i) => `<i class="${i < f.pin.length ? "on" : ""}"></i>`).join("")}</div>
      <div class="err center" ${f.error ? "" : "hidden"}>${esc(f.error)}</div>
      <div class="keys">${keys.map((k) => k === "back"
        ? `<button class="key fn" data-a="pin-key" data-v="back" title="Delete"><ha-icon icon="mdi:backspace-outline"></ha-icon></button>`
        : k === "ok"
          ? `<button class="key ok" data-a="pin-key" data-v="ok" title="Unlock"><ha-icon icon="mdi:lock-open-variant"></ha-icon></button>`
          : `<button class="key" data-a="pin-key" data-v="${k}">${k}</button>`).join("")}</div>
    </div>`);
  }

  async _pinKey(v) {
    const f = this._form;
    if (f?.type !== "pin") return;
    if (v === "back") f.pin = f.pin.slice(0, -1);
    else if (/^\d$/.test(v) && f.pin.length < 8) f.pin += v;
    else if (v === "ok") {
      if (f.pin.length < 4) return;
      try {
        const res = await this._hass.callWS({ type: `${WS}/action`, action: "pin/unlock", data: { pin: f.pin } });
        this._unlockTok = res.result.token;
        this._unlockUntil = Date.now() + res.result.seconds * 1000 - 5000;
        const resolve = this._pinResolve;
        this._pinResolve = null;
        this._closeDialog();
        this._renderHeader();
        resolve?.(true);
        return;
      } catch (err) {
        f.error = err?.message || String(err);
        f.pin = "";
      }
    }
    if (v !== "ok") f.error = "";
    this._pinForm();
  }

  _lockNow() {
    const tok = this._unlockTok;
    this._unlockTok = null;
    this._renderHeader();
    if (tok) this._hass.callWS({ type: `${WS}/action`, action: "pin/lock", data: { unlock: tok } }).catch(() => {});
    this._toast("Locked 🔒");
  }

  /* ---------- small helpers ---------- */

  _firstDay() {
    return this._config.first_day === "monday" ? 1 : 0;
  }
  _lang() {
    return this._hass?.locale?.language || navigator.language || "en";
  }
  _hour12() {
    const f = this._config.time_format === "auto" ? this._hass?.locale?.time_format : this._config.time_format;
    return f === "12" ? true : f === "24" ? false : undefined;
  }
  _fmt(d, opts) {
    try {
      return new Intl.DateTimeFormat(this._lang(), opts).format(d);
    } catch {
      return new Intl.DateTimeFormat("en", opts).format(d);
    }
  }
  _time(d, short = false) {
    const h12 = this._hour12() ?? this._fmt(new Date(2020, 0, 1, 15), { hour: "numeric" }).match(/[ap]/i) != null;
    if (short && h12) {
      const h = d.getHours() % 12 || 12;
      return `${h}${d.getMinutes() ? ":" + pad(d.getMinutes()) : ""} ${d.getHours() < 12 ? "am" : "pm"}`;
    }
    return this._fmt(d, { hour: "numeric", minute: "2-digit", hour12: h12 });
  }
  _dayNames(style = "short") {
    const base = new Date(2023, 0, 1); // a Sunday
    return [...Array(7)].map((_, i) => this._fmt(addDays(base, i), { weekday: style }));
  }
  _today() {
    return ymd(houseTime());
  }
  _member(id) {
    return this._data?.members.find((m) => m.id === id);
  }
  _members() {
    return this._data?.members || [];
  }
  /** Colors of an event: its own color, else one per person on it. */
  _colors(ev) {
    if (ev.color) return [ev.color];
    // only people shown right now: hiding someone with their pill drops their stripe too
    const cs = [...new Set(this._shownMembers(ev).map((id) => this._member(id)?.color).filter(Boolean))];
    return cs.length ? cs : [this._color(ev)];
  }

  /** Inline background with equal color stripes when several people share an event ("" for one). */
  _stripes(ev, pct = 30, dir = "90deg") {
    const cs = this._colors(ev);
    if (cs.length < 2) return "";
    const n = cs.length;
    const col = (c) => (pct >= 100 ? c : `color-mix(in srgb, ${c} ${pct}%, transparent)`);
    return `background:linear-gradient(${dir}, ${cs.map((c, i) => `${col(c)} ${((i * 100) / n).toFixed(2)}% ${(((i + 1) * 100) / n).toFixed(2)}%`).join(", ")});`;
  }

  _dotStyle(ev) {
    const cs = this._colors(ev);
    if (cs.length < 2) return "";
    const n = cs.length;
    return `background:conic-gradient(${cs.map((c, i) => `${c} ${((i * 100) / n).toFixed(2)}% ${(((i + 1) * 100) / n).toFixed(2)}%`).join(", ")});`;
  }

  _color(ev) {
    return ev.color || this._member(this._shownMembers(ev)[0])?.color || this._theme().accent;
  }

  /** The event's people that aren't hidden (all of them if every one is hidden). */
  _shownMembers(ev) {
    const ids = ev.members || [];
    const shown = ids.filter((id) => !this._off(id));
    return shown.length ? shown : ids;
  }
  _visible(ev) {
    if (ev.src && this._hidden.has(`src:${ev.src}`)) return false;
    const ids = ev.members || [];
    if (!ids.length) return !this._off("_family");
    return ids.some((id) => !this._off(id));
  }
  _eventsOn(day) {
    return (this._events || []).filter((ev) => this._visible(ev) && occursOn(ev, day));
  }
  /** Holidays and birthdays, then school breaks and vacations (with .brk) of the people shown. */
  _holidays(day) {
    const brk = this._breaksOn(day).filter((b) => !b.members?.length || b.members.some((id) => !this._off(id)))
      .map((b) => ({ emoji: b.emoji || BREAK_KINDS[b.kind]?.[1] || "🎒", name: b.title, brk: b }));
    return [...this._holidayList(day), ...brk];
  }

  _holidayList(day) {
    if (this._config.holidays === "none" && !this._config.custom_holidays?.length && !this._members().some((m) => m.birthday)) return [];
    const year = Number(day.slice(0, 4));
    this._holCache ||= {};
    if (!this._holCache[year]) {
      const custom = [...(this._config.custom_holidays || [])];
      for (const m of this._members()) if (m.birthday) custom.push({ date: m.birthday.slice(5), name: `${m.name}'s birthday`, emoji: "🎂" });
      this._holCache[year] = holidays(year, this._config.holidays, custom);
    }
    return this._holCache[year][day] || [];
  }
  _theme() {
    return themeFor(this._config, this._cursor);
  }

  /* ---------- school breaks & vacations ---------- */

  /** Breaks kept in the integration plus those found in calendars with "breaks" on. */
  _breaks() {
    return [...(this._data?.breaks || []), ...(this._calBreaks || [])];
  }

  _breaksOn(day) {
    return this._breaks().filter((b) => b.start <= day && day <= b.end);
  }

  /** Click target for a break label: own breaks open their editor, calendar ones the calendar event. */
  _brkAttr(h) {
    return h.brk && !h.brk.cal ? ` data-a="edit-break" data-id="${esc(h.brk.id)}"` : "";
  }

  /** Is a chore due that day, and not resting for a school break or vacation? */
  _choreActive(chore, date) {
    if (!choreDue(chore, date)) return false;
    return !chore.pause || !chorePaused(chore.pause, breakKinds(ymd(date), chore.member || "", this._breaks()));
  }
  _avatar(m, size = 28) {
    if (!m) return "";
    // own photo first, then the picture of their Home Assistant person
    const pic = (m.photoNew ?? m.photo) || (m.person && this._hass?.states[m.person]?.attributes.entity_picture);
    const inner = pic ? `<img src="${esc(pic)}" alt="">` : esc(m.emoji || m.name.slice(0, 1).toUpperCase());
    return `<span class="av" style="--c:${esc(m.color)};--s:${size}px;color:${textOn(m.color)}">${inner}</span>`;
  }

  /* ---------- rendering ---------- */

  _render() {
    if (!this._config) return;
    const root = this.shadowRoot;
    if (!this._shell) {
      root.innerHTML = `<style>${STYLE}</style><style class="look"></style><ha-card><div class="fc"><div class="fx"></div><header class="hdr"></header><div class="main"><nav class="rail"></nav><section class="body"></section><button class="fab" data-a="fab" title="Add"><ha-icon icon="mdi:plus"></ha-icon></button></div><div class="toast"></div></div></ha-card>`;
      this._shell = root.querySelector(".fc");
      root.addEventListener("click", (e) => this._onClick(e));
      root.addEventListener("keydown", (e) => this._onKey(e));
      root.addEventListener("change", (e) => this._onChange(e));
      // the on-screen keyboard shrinks the screen: keep the card's height while typing
      root.addEventListener("focusin", (e) => {
        if (!e.target.matches?.("input:not([type=checkbox]), textarea") || !e.target.closest(".body") || !this._shell.style.height) return;
        this._shell.style.height = `${this._shell.getBoundingClientRect().height}px`;
        this._frozen = true;
      });
      root.addEventListener("focusout", () => setTimeout(() => {
        if (!this._frozen || this._typingIn()) return;
        this._frozen = false;
        this._render();
      }, 300));
    }
    const t = this._theme();
    const card = root.querySelector("ha-card");
    const dusk = this._config.look === "dusk";
    card.className = `bg-${dusk ? "theme" : this._config.background}`;
    const look = root.querySelector("style.look");
    if (look.textContent !== (dusk ? DUSK_STYLE : "")) look.textContent = dusk ? DUSK_STYLE : "";
    const panel = this._panel();
    // the Overview never scrolls: at most one screen high, also as a normal card
    const height = this._config.height || (panel || this._tab === "overview" ? "calc(100dvh - var(--header-height, 56px))" : "");
    const h = this._frozen && this._typingIn() ? this._shell.style.height : height;
    this._shell.style.cssText = `--fc-accent:${t.accent};--fc-accent2:${t.accent2};${h ? `height:${esc(h)};` : ""}`;
    this._shell.classList.toggle("fixed", !!height);
    this._shell.classList.toggle("panel", panel);
    card.classList.toggle("is-panel", panel);
    this._renderEffects(t);
    this._renderHeader();
    this._renderRail();
    if (h === height) this._fitScreen();
    this._renderBody();
  }

  /**
   * One screen high, measured: from the card's top to the bottom of the window.
   * "100dvh - header" alone leaves a gap where the browser doesn't know dvh (TVs,
   * older tablets) or the dashboard header is hidden (kiosk mode).
   */
  _fitScreen() {
    const shell = this._shell;
    if (!shell?.isConnected || this._config?.height || !shell.classList.contains("fixed")) return;
    if (this._frozen && this._typingIn()) return; // keyboard open: keep the height
    const r = shell.getBoundingClientRect();
    if (!r.width) { // not laid out yet: try again shortly
      clearTimeout(this._fitT);
      this._fitT = setTimeout(() => this._fitScreen(), 200);
      return;
    }
    const top = r.top;
    const H = window.innerHeight;
    if (!H || top < 0 || top > H / 2) return; // scrolled away or far down the page: keep the CSS height
    const card = shell.closest("ha-card") || shell.parentElement;
    const below = Math.max(0, (card?.getBoundingClientRect().bottom || 0) - r.bottom); // the card's own border
    const px = Math.floor(H - top - below);
    if (px > 200 && shell.style.height !== `${px}px`) shell.style.height = `${px}px`;
  }

  _renderEffects(t) {
    const fx = this.shadowRoot.querySelector(".fx");
    const key = `${t.name}|${this._config.effects}`;
    if (fx.dataset.key === key) return;
    fx.dataset.key = key;
    const decor = t.decor.length ? `<div class="decor">${t.decor.map((d, i) => `<span style="--i:${i}">${d}</span>`).join("")}</div>` : "";
    const fall = this._config.effects && t.effect
      ? [...Array(14)].map((_, i) => `<i style="left:${(i * 37) % 100}%;animation-delay:${-((i * 1.7) % 9)}s;animation-duration:${8 + (i % 5) * 1.5}s;font-size:${10 + (i % 4) * 4}px">${t.effect}</i>`).join("")
      : "";
    fx.innerHTML = decor + fall;
  }

  _renderHeader() {
    const hdr = this.shadowRoot.querySelector(".hdr");
    if (!hdr) return;
    const now = houseTime();
    const c = this._config;
    const weather = c.weather_entity && this._hass?.states[c.weather_entity];
    const wx = weather
      ? `<div class="wx" data-a="more" data-entity="${esc(c.weather_entity)}"><ha-icon icon="${WEATHER_ICONS[weather.state] || "mdi:weather-cloudy"}"></ha-icon><span>${esc(Math.round(Number(weather.attributes.temperature)))}°</span></div>`
      : "";
    const members = this._members();
    const pill = (m) => {
      const t = m.today || { total: 0, done: 0, open: [] };
      const left = t.total - t.done;
      const pct = t.total ? Math.round((t.done / t.total) * 100) : 100;
      const line = t.total ? (left ? `${left} of ${t.total} chores left` : "All chores done 🎉") : "No chores today";
      const stars = t.stars_balance ? ` · ⭐ ${t.stars_balance}` : "";
      const open = (t.open || []).map((x) => esc(x.emoji || "✔️")).join("");
      return `<button class="person ${this._hidden.has(m.id) ? "off" : ""}" style="--c:${esc(m.color)};--p:${t.total ? pct : 0}%" data-a="filter" data-id="${esc(m.id)}" title="${esc(m.name)}: ${esc(line)}">
        ${this._avatar(m, 30)}
        <span class="pinfo"><span class="prow"><b>${esc(m.name)}</b>${open ? `<span class="pchores" data-a="goto-chores" title="Open chores">${open}</span>` : ""}</span><small>${esc(line)}${stars}</small></span>
      </button>`;
    };
    const kid = this._kid();
    const chips = kid
      ? `<div class="people">${pill(kid)}</div>`
      : members.length
      ? `<div class="people">${members.map(pill).join("")}
         ${this._familyPill()}</div>`
      : `<div class="people"><button class="person add" data-a="settings"><span class="av" style="--c:var(--fc-accent);--s:34px"><ha-icon icon="mdi:account-plus"></ha-icon></span><span class="pinfo"><b>Add family</b></span></button></div>`;
    const cur = VIEWS.find(([v]) => v === this._view) || VIEWS[2];
    const viewPill = `<button class="vpill ${this._vmenu ? "open" : ""}" data-a="vmenu"><ha-icon icon="${VIEW_ICONS[cur[0]]}"></ha-icon><span>${cur[1]}</span><ha-icon class="chev" icon="mdi:chevron-down"></ha-icon></button>`;
    const sources = this._sources().filter((x) => !this._isFamilyCal(x.entity) && !this._isLinked(x));
    // the view pill only on the calendar; the people only where they filter something
    const showView = this._tab === "calendar";
    const showPeople = PEOPLE_TABS.includes(this._tab);
    if (!showView) this._vmenu = false;
    const was = this._hdrShown || { view: showView, people: showPeople };
    this._hdrShown = { view: showView, people: showPeople };
    const menu = this._vmenu
      ? `<div class="vmenu">${VIEWS.map(([v, l]) => `<button class="${this._view === v && this._tab === "calendar" ? "on" : ""}" data-a="view" data-view="${v}"><ha-icon icon="${VIEW_ICONS[v]}"></ha-icon><span>${l}</span>${this._view === v ? `<ha-icon class="tick" icon="mdi:check"></ha-icon>` : ""}</button>`).join("")}
         ${sources.length ? `<div class="vsec">Calendars</div>${sources.map((x) => `<button data-a="filter" data-id="src:${esc(x.entity)}"><i style="--c:${esc(this._srcColor(x))}" class="${this._hidden.has(`src:${x.entity}`) ? "off" : ""}"></i><span>${esc(this._srcName(x))}</span><ha-icon class="tick" icon="${this._hidden.has(`src:${x.entity}`) ? "mdi:eye-off-outline" : "mdi:eye-outline"}"></ha-icon></button>`).join("")}` : ""}</div>`
      : "";
    const slim = !c.title && !c.show_date && !c.show_clock && !wx; // nothing left for a row of its own
    this._shell.classList.toggle("slimhdr", slim);
    hdr.innerHTML = `
      <div class="top">
        ${slim ? "" : `<div class="today">
          ${c.title ? `<div class="ttl">${esc(c.title)}</div>` : ""}
          ${c.show_date ? `<div class="big">${esc(this._fmt(now, { weekday: "long", month: "long", day: "numeric" }))}</div>` : ""}
        </div>`}
        <div class="right">${c.show_clock ? `<div class="clock">${esc(this._time(now))}</div>` : ""}${wx}${this._lockSettings().pin_set && this._token() ? `<button class="vpill lockpill" data-a="lock-now" title="Lock again"><ha-icon icon="mdi:lock-open-variant-outline"></ha-icon><span>Lock</span></button>` : ""}<div class="vwrap ${was.view ? "in" : ""}"><div>${viewPill}</div></div></div>
      </div>
      <div class="pwrap ${was.people ? "in" : ""}"><div class="pinner">${chips}</div></div>${menu}`;
    if (was.view !== showView || was.people !== showPeople) {
      void hdr.offsetHeight; // lay out the old state first, so the change slides
      hdr.querySelector(".vwrap")?.classList.toggle("in", showView);
      hdr.querySelector(".pwrap")?.classList.toggle("in", showPeople);
    }
  }

  /** Signed in with a kid's own Home Assistant account (their Person): that kid, else null. */
  _kid() {
    const me = this._meMember();
    return me?.kid ? me : null;
  }

  /** The signed-in kid's limits (Family → the kid → Kid), else null. */
  _limits() {
    const k = this._kid();
    return k ? { ...KID_DEFAULTS, ...(k.limits || {}) } : null;
  }

  /** Are this person's events left out of the calendar? (The pills at the top, or a kid's limits.) */
  _off(id) {
    const lim = this._limits();
    if (!lim) return this._hidden.has(id);
    if (lim.calendar === "all") return false;
    if (id === "_family") return lim.calendar !== "own_family";
    return id !== this._kid().id;
  }

  /** Is this person (or "" = the family / anyone) switched on? A kid only ever sees their own chores and to-dos. */
  _shown(memberId) {
    const k = this._kid();
    if (k) return memberId === k.id;
    return !this._hidden.has(memberId || "_family");
  }

  /** To-do items linked only to people switched off in the pills are left out. */
  _itemShown(entity, item) {
    const k = this._kid();
    if ((!k && !this._hidden.size) || !this._listPeople(this._todoAll().find((x) => x.entity === entity))) return true;
    const who = this._itemWho(entity, item.uid);
    if (k) return who.some((m) => m.id === k.id); // a kid sees only their own to-dos
    return !who.length || who.some((m) => this._shown(m.id));
  }

  /** "Family" pill: shared events filter, filled by today's "Anyone" chores. */
  _familyPill() {
    const now = houseTime();
    const done = this._data?.completions?.[ymd(now)] || {};
    const due = (this._data?.chores || []).filter((c) => !c.member && this._choreActive(c, now));
    const n = due.filter((c) => done[c.id] !== undefined).length;
    const left = due.length - n;
    const line = due.length ? (left ? `${left} of ${due.length} shared chores left` : "Shared chores done 🎉") : "Shared events";
    const pct = due.length ? Math.round((n / due.length) * 100) : 0;
    const open = due.filter((c) => done[c.id] === undefined).map((c) => esc(c.emoji || "✔️")).join("");
    return `<button class="person ${this._hidden.has("_family") ? "off" : ""}" style="--c:var(--fc-accent);--p:${pct}%" data-a="filter" data-id="_family" title="Family: ${esc(line)}">
      <span class="av" style="--c:var(--fc-accent);--s:30px"><ha-icon icon="mdi:home-heart"></ha-icon></span>
      <span class="pinfo"><span class="prow"><b>Family</b>${open ? `<span class="pchores" data-a="goto-chores">${open}</span>` : ""}</span><small>${esc(line)}</small></span>
    </button>`;
  }

  _tick() {
    if (this._unlockTok && !this._token()) { this._unlockTok = null; this._renderHeader(); }
    const clock = this.shadowRoot.querySelector(".clock");
    if (clock) clock.textContent = this._time(houseTime());
    const today = this._today();
    if (this._lastDay && this._lastDay !== today) {
      this._lastDay = today;
      this._fetch();
    }
    this._lastDay = today;
    this._placeNowLine();
  }

  _renderRail() {
    const rail = this.shadowRoot.querySelector(".rail");
    const tabs = this._tabs();
    if (this._data && !tabs.includes(this._tab)) this._tab = tabs[0];
    rail.innerHTML = (tabs.length > 1 ? tabs : []).map((t) => `<button class="tab ${this._tab === t ? "on" : ""}" data-a="tab" data-tab="${t}" title="${TABS[t].label}"><ha-icon icon="${TABS[t].icon}"></ha-icon><span>${TABS[t].label}</span></button>`).join("")
      + `<span class="grow"></span>${this._kid() ? "" : `<button class="tab" data-a="settings" title="Family & settings"><ha-icon icon="mdi:cog-outline"></ha-icon><span>Settings</span></button>`}`
      + (this._config.show_version ? `<span class="ver">v${VERSION}</span>` : "");
    this._updateFab();
  }

  /** The round button: "+" for calendar/chores, "Send" on the Doodles tab (dimmed until something is drawn). */
  _updateFab() {
    const fab = this.shadowRoot.querySelector(".fab");
    if (!fab) return;
    const doodle = this._tab === "doodles";
    const lim = this._limits();
    const kidCant = lim && ((this._tab === "calendar" && !lim.events) || this._tab === "chores");
    // chores are only added in Chores → Chores (the list), not on Today
    const choreToday = this._tab === "chores" && (this._choreMode || "chores") === "chores";
    fab.hidden = !["calendar", "chores", "doodles"].includes(this._tab) || !!this._error || !!kidCant || choreToday;
    fab.querySelector("ha-icon")?.setAttribute("icon", doodle ? "mdi:send" : "mdi:plus");
    fab.title = doodle ? "Send doodle" : "Add";
    fab.classList.toggle("off", doodle && !this._dzState().strokes.length);
  }

  /** The text field in the card someone is typing in (the on-screen keyboard is open). */
  _typingIn() {
    const el = this.shadowRoot.activeElement;
    return el && el.matches("input:not([type=checkbox]), textarea") && el.closest(".body") ? el : null;
  }

  _renderBody() {
    const body = this.shadowRoot.querySelector(".body");
    // keep the field someone is typing in: same field, text and cursor after the redraw
    const typing = this._typingIn();
    const keep = typing && { form: typing.form?.dataset.form, list: typing.form?.dataset.list || "", name: typing.name, value: typing.value, a: typing.selectionStart, b: typing.selectionEnd };
    const scrolls = [...body.querySelectorAll(".scroll")].map((el) => el.scrollTop);
    if (this._error) {
      body.innerHTML = `<div class="empty"><ha-icon icon="mdi:calendar-alert"></ha-icon><p>${esc(this._error)}</p></div>`;
      return;
    }
    if (!this._data) {
      body.innerHTML = `<div class="empty"><p>Loading…</p></div>`;
      return;
    }
    if (this._tab === "doodles" && this._dzDrawing) {
      this._dzPending = true; // don't replace the canvas in the middle of a stroke
      return;
    }
    const html = { overview: () => this._overviewHtml(), calendar: () => this._calendarHtml(), chores: () => (this._choreMode === "rewards" ? this._rewardsHtml() : this._choreMode === "list" ? this._choreListHtml() : this._choresHtml()), lists: () => this._listsHtml(), meals: () => this._mealsHtml(), doodles: () => this._doodlesHtml() }[this._tab]();
    body.innerHTML = html;
    if (this._tab === "doodles") this._mountDoodle();
    if (this._tab === "overview") this._mountOverview();
    else { clearTimeout(this._ovTimer); cancelAnimationFrame(this._ovRaf); }
    this._updateFab();
    body.querySelectorAll(".scroll").forEach((el, i) => { if (scrolls[i] != null) el.scrollTop = scrolls[i]; });
    if (keep) {
      const field = [...body.querySelectorAll(`form[data-form="${keep.form}"] [name="${keep.name}"]`)].find((f) => (f.form?.dataset.list || "") === keep.list);
      if (field) {
        field.value = keep.value;
        field.focus({ preventScroll: true });
        try { field.setSelectionRange(keep.a, keep.b); } catch { /* not a text field */ }
      }
    }
    this._placeNowLine();
  }

  /* ---------- calendar ---------- */

  _toolbar(title, extra = "") {
    return `<div class="bar">
      <div class="nav">
        <button class="ib" data-a="prev" title="Previous"><ha-icon icon="mdi:chevron-left"></ha-icon></button>
        <button class="pill" data-a="today">Today</button>
        <button class="ib" data-a="next" title="Next"><ha-icon icon="mdi:chevron-right"></ha-icon></button>
        <h2>${esc(title)}</h2>
      </div>
      ${extra || ""}
    </div>`;
  }

  /** The calendar view being shown: the Overview has its own (Settings → Overview). */
  _cv() {
    if (this._tab !== "overview") return this._view;
    const v = this._screen().ov_view || "day";
    return VIEWS.some(([k]) => k === v) ? v : "day";
  }

  _calendarHtml() {
    const { title, inner } = this._calendarParts();
    // No day selection and no Today/Tomorrow column: just the calendar, full width.
    return this._toolbar(title) + inner;
  }

  _calendarParts() {
    const c = this._cursor;
    let title, inner;
    switch (this._cv()) {
      case "day":
        title = this._fmt(c, { weekday: "long", month: "long", day: "numeric", year: "numeric" });
        inner = this._dayHtml();
        break;
      case "week": {
        const s = startOfWeek(c, this._firstDay());
        const e = addDays(s, 6);
        title = s.getMonth() === e.getMonth()
          ? `${this._fmt(s, { month: "long", day: "numeric" })} – ${e.getDate()}, ${e.getFullYear()}`
          : `${this._fmt(s, { month: "short", day: "numeric" })} – ${this._fmt(e, { month: "short", day: "numeric", year: "numeric" })}`;
        inner = this._weekHtml();
        break;
      }
      case "schedule":
        title = "Coming up";
        inner = this._scheduleHtml();
        break;
      default:
        title = this._fmt(c, { month: "long", year: "numeric" });
        inner = this._monthHtml();
    }
    return { title, inner };
  }

  /** "Up next" column: today and tomorrow, plus today's chores. */
  _sideHtml() {
    const now = houseTime();
    const block = (d, label) => {
      const key = ymd(d);
      const evs = this._eventsOn(key).filter((ev) => key !== ymd(now) || ev.all_day || parseWhen(ev.end) > now);
      const hol = this._holidays(key);
      return `<div class="sblk"><div class="slabel">${esc(label)}</div>${hol.map((h) => `<div class="hol big${h.brk ? " brk" : ""}"${this._brkAttr(h)}>${esc(h.emoji)} ${esc(h.name)}</div>`).join("")}
        ${evs.map((ev) => `<div class="srow" style="--c:${esc(this._color(ev))}" data-a="event" data-i="${ev._i}"><i style="${esc(this._stripes(ev, 100, "180deg"))}"></i><span class="sn">${ev.emoji ? esc(ev.emoji) + " " : ""}${esc(ev.title)}<small>${esc(ev.all_day ? "All day" : this._time(parseWhen(ev.start)))}</small></span></div>`).join("") || `<div class="none">Nothing planned</div>`}</div>`;
    };
    let chores = "";
    if (this._tabs().includes("chores") && this._data.chores.length) {
      const today = ymd(now);
      const done = this._data.completions[today] || {};
      const due = this._data.chores.filter((c) => this._choreActive(c, now));
      chores = `<div class="sblk"><div class="slabel">Chores today</div>${this._members().map((m) => {
        const mine = due.filter((c) => c.member === m.id);
        if (!mine.length) return "";
        const n = mine.filter((c) => done[c.id] !== undefined).length;
        return `<div class="sch" data-a="tab" data-tab="chores">${this._avatar(m, 24)}<div class="prog" style="--c:${esc(m.color)}"><span style="width:${(n / mine.length) * 100}%"></span></div><small>${n}/${mine.length}</small></div>`;
      }).join("")}</div>`;
    }
    return `<aside class="side scroll">${block(now, "Today")}${block(addDays(now, 1), "Tomorrow")}${chores}</aside>`;
  }

  _chip(ev, day) {
    const color = this._color(ev);
    const emoji = ev.emoji ? `${esc(ev.emoji)} ` : "";
    const multi = ev.all_day || lastDay(ev) !== ev.start.slice(0, 10);
    if (multi) {
      const cont = day > ev.start.slice(0, 10) ? " cont" : "";
      const ends = day < lastDay(ev) ? " goes" : "";
      return `<div class="chip bar${cont}${ends}" style="--c:${esc(color)};${esc(this._stripes(ev, 32))}" data-a="event" data-i="${ev._i}">${emoji}${esc(ev.title)}</div>`;
    }
    return `<div class="chip dot" style="--c:${esc(color)}" data-a="event" data-i="${ev._i}"><i style="${esc(this._dotStyle(ev))}"></i><b>${esc(this._time(parseWhen(ev.start), true))}</b> ${emoji}${esc(ev.title)}</div>`;
  }

  _monthHtml() {
    const fd = this._firstDay();
    const { start, weeks } = monthGrid(this._cursor, fd);
    const names = this._dayNames();
    const today = this._today();
    const month = this._cursor.getMonth();
    const max = Number(this._config.month_max_events) || 4;
    let cells = "";
    for (let i = 0; i < weeks * 7; i++) {
      const d = addDays(start, i);
      const key = ymd(d);
      const evs = this._eventsOn(key);
      const hol = this._holidays(key);
      const cls = [d.getMonth() !== month && "out", key === today && "today", this._sel.has(key) && "sel", key < today && "past", hol.some((h) => h.brk) && "onbreak"].filter(Boolean).join(" ");
      cells += `<div class="cell ${cls}" data-a="day" data-day="${key}">
        <div class="dn"><span class="n">${d.getDate()}</span>${hol.map((h) => `<span class="hol${h.brk ? " brk" : ""}" title="${esc(h.name)}"${this._brkAttr(h)}>${esc(h.emoji)}<em>${esc(h.name)}</em></span>`).join("")}</div>
        <div class="evs">${evs.slice(0, max).map((ev) => this._chip(ev, key)).join("")}${evs.length > max ? `<div class="more">+${evs.length - max} more</div>` : ""}</div>
      </div>`;
    }
    const heads = [...Array(7)].map((_, i) => `<div class="wd">${esc(names[(i + fd) % 7])}</div>`).join("");
    return `<div class="month" style="--weeks:${weeks}"><div class="heads">${heads}</div><div class="grid">${cells}</div></div>`;
  }

  /** Week: a rounded column per day with event cards (as before), each card placed at its time; hours on the left, no grid lines. */
  _weekHtml() {
    const s0 = startOfWeek(this._cursor, this._firstDay());
    const today = this._today();
    const days = [...Array(7)].map((_, i) => {
      const d = addDays(s0, i);
      const key = ymd(d);
      const evs = this._eventsOn(key);
      const allDay = evs.filter((ev) => isAllDayLike(ev));
      return { d, key, allDay, timed: evs.filter((ev) => !allDay.includes(ev)), hol: this._holidays(key) };
    });
    const [h0, h1] = this._hourRange(days.flatMap((x) => x.timed));
    const total = (h1 - h0) * 60;
    const pct = (m) => `${((m / total) * 100).toFixed(3)}%`;
    const card = (ev, key, extra = "") => {
      const color = this._color(ev);
      const people = (ev.members || []).map((id) => this._avatar(this._member(id), 20)).join("");
      const multi = isAllDayLike(ev);
      const when = ev.all_day ? "All day" : multi ? `${this._time(parseWhen(ev.start), true)} → ${this._fmt(parseWhen(ev.end), { weekday: "short" })}` : `${this._time(parseWhen(ev.start))} – ${this._time(parseWhen(ev.end))}`;
      // timed cards: the people next to the time, so short cards still show them
      return extra
        ? `<div class="ecard" style="--c:${esc(color)};${esc(this._stripes(ev, 26))}${extra}" data-a="event" data-i="${ev._i}">
          <div class="et"><span>${esc(when)}</span>${people ? `<span class="ep">${people}</span>` : ""}</div><div class="en">${ev.emoji ? esc(ev.emoji) + " " : ""}${esc(ev.title)}</div></div>`
        : `<div class="ecard${ev.all_day ? " allday" : ""}" style="--c:${esc(color)};${esc(this._stripes(ev, 26))}" data-a="event" data-i="${ev._i}">
          <div class="et">${esc(when)}</div><div class="en">${ev.emoji ? esc(ev.emoji) + " " : ""}${esc(ev.title)}</div>${people ? `<div class="ep">${people}</div>` : ""}</div>`;
    };
    const hours = [];
    for (let h = h0; h < h1; h++) hours.push(`<div class="hr wkhr" style="top:${pct((h - h0) * 60)}"><span>${esc(this._time(new Date(2020, 0, 1, h), true))}</span></div>`);
    const anyTop = days.some((x) => x.allDay.length || x.hol.length);
    let cells = `<div class="wkgut" style="grid-row:3">${hours.join("")}${days.some((x) => x.key === today) ? `<div class="nowlbl" hidden></div>` : ""}</div>`;
    days.forEach((x, i) => {
      const col = `grid-column:${i + 2}`;
      const items = x.timed.map((ev) => {
        const [sm, em] = minutesOn(ev, x.key, h0, h1);
        return { ev, s: sm, e: em };
      });
      layoutColumns(items);
      const timed = items.map(({ ev, s, e, col: ci, cols: n }) => card(ev, x.key, `;top:${pct(s)};height:${pct(e - s)};left:calc(${(ci / n) * 100}% + 1px);width:calc(${100 / n}% - 2px)`)).join("");
      const now = x.key === today;
      cells += `<div class="wcol wkbg ${now ? "today" : ""} ${this._sel.has(x.key) ? "sel" : ""} ${x.hol.some((h) => h.brk) ? "onbreak" : ""}" style="${col};grid-row:1 / -1" data-a="day" data-day="${x.key}"></div>
        <div class="wh" style="${col};grid-row:1" data-a="day" data-day="${x.key}"><span class="wdn">${esc(this._fmt(x.d, { weekday: "short" }))}</span><span class="n">${x.d.getDate()}</span></div>
        ${anyTop ? `<div class="wl wkall" style="${col};grid-row:2">${x.hol.map((h) => `<div class="whol${h.brk ? " brk" : ""}"${this._brkAttr(h)}>${esc(h.emoji)} ${esc(h.name)}</div>`).join("")}${x.allDay.map((ev) => card(ev, x.key)).join("")}</div>` : ""}
        <div class="wktl" style="${col};grid-row:3" data-a="day" data-day="${x.key}">${timed}${now ? `<div class="now" hidden></div>` : ""}</div>`;
    });
    const nowAll = days.some((x) => x.key === today) ? `<div class="wknow" style="grid-column:2 / -1;grid-row:3"><div class="nowall" hidden></div></div>` : "";
    return `<div class="wkt scroll" style="--hours:${h1 - h0}" data-h0="${h0}" data-h1="${h1}">${cells}${nowAll}</div>`;
  }

  /** Visible hours for a set of timed events: the configured range, widened to fit them. */
  _hourRange(timed) {
    return hourRange(timed, Number(this._config.day_start_hour ?? 7), Number(this._config.day_end_hour ?? 21));
  }

  /** A time grid: columns of timed events placed by start, sized by duration. */
  _gridHtml(cols, h0, h1) {
    const total = (h1 - h0) * 60;
    const pct = (m) => `${((m / total) * 100).toFixed(3)}%`;
    const hours = [];
    for (let h = h0 + 1; h < h1; h++) hours.push(`<div class="hr" style="top:${pct((h - h0) * 60)}"><span>${esc(this._time(new Date(2020, 0, 1, h), true))}</span></div>`);
    const colHtml = cols.map((col) => {
      const items = col.timed.map((ev) => {
        const [sm, em] = minutesOn(ev, col.key, h0, h1);
        return { ev, s: sm, e: em };
      });
      layoutColumns(items);
      const blocks = items.map(({ ev, s, e, col: ci, cols: n }) => {
        const color = col.color || this._color(ev);
        const short = e - s < 75 ? " short" : "";
        return `<div class="blk${short}" style="top:${pct(s)};height:calc(${pct(e - s)} - 2px);left:calc(${(ci / n) * 100}% + 2px);width:calc(${100 / n}% - 4px);--c:${esc(color)};${col.color ? "" : esc(this._stripes(ev, 30))}" data-a="event" data-i="${ev._i}">
          <b>${ev.emoji ? esc(ev.emoji) + " " : ""}${esc(ev.title)}</b><span>${esc(this._time(parseWhen(ev.start), true))} – ${esc(this._time(parseWhen(ev.end), true))}</span></div>`;
      }).join("");
      return `<div class="dcol ${col.today ? "today" : ""}" data-a="slot" ${col.attrs}>${blocks}${col.today ? `<div class="now" hidden></div>` : ""}</div>`;
    }).join("");
    // the current time: a line across every day, the time on the left, strongest in today's column
    const hasToday = cols.some((col) => col.today);
    const nowAll = hasToday ? `<div class="nowall" hidden></div>` : "";
    const nowLbl = hasToday ? `<div class="nowlbl" hidden></div>` : "";
    return `<div class="scroll dscroll"><div class="dgrid" style="--hours:${h1 - h0}" data-h0="${h0}" data-h1="${h1}"><div class="gut">${hours.join("")}${nowLbl}</div><div class="dcols">${colHtml}${nowAll}</div></div></div>`;
  }

  _dayHtml() {
    const key = ymd(this._cursor);
    const c = this._config;
    const evs = this._eventsOn(key);
    const members = this._members().filter((m) => !this._off(m.id));
    let columns;
    if (c.day_columns === "single" || !members.length) columns = [{ id: null, name: "", m: null }];
    else {
      columns = members.map((m) => ({ id: m.id, name: m.name, m }));
      if (!this._off("_family")) columns.push({ id: "_family", name: "Family", m: null });
    }
    const inCol = (ev, col) => col.id === null || (col.id === "_family" ? !(ev.members || []).length : (ev.members || []).includes(col.id));
    const hol = this._holidays(key);
    const allDay = evs.filter((ev) => isAllDayLike(ev));
    const timed = evs.filter((ev) => !allDay.includes(ev));
    const [h0, h1] = this._hourRange(timed);
    const top = (allDay.length || hol.length)
      ? `<div class="dall">${hol.map((h) => `<span class="hol big${h.brk ? " brk" : ""}"${this._brkAttr(h)}>${esc(h.emoji)} ${esc(h.name)}</span>`).join("")}${allDay.map((ev) => this._chip(ev, key)).join("")}</div>`
      : "";
    const heads = columns.length > 1 || columns[0].m
      ? `<div class="dheads"><div class="gut"></div>${columns.map((col) => `<div class="dhead">${col.m ? this._avatar(col.m, 26) : `<span class="av" style="--c:var(--fc-accent);--s:26px"><ha-icon icon="mdi:home-heart"></ha-icon></span>`}<span>${esc(col.name)}</span></div>`).join("")}</div>`
      : "";
    const today = key === this._today();
    // a person's column shows their events in their own color only (no split stripes)
    const cols = columns.map((col) => ({ key, timed: timed.filter((ev) => inCol(ev, col)), attrs: `data-day="${key}" data-member="${esc(col.id || "")}"`, today, color: col.m?.color || "" }));
    return `<div class="day">${top}${heads}${this._gridHtml(cols, h0, h1)}</div>`;
  }

  _placeNowLine() {
    const grid = this.shadowRoot.querySelector(".dgrid, .wkt");
    if (!grid) return;
    const now = houseTime();
    const h0 = Number(grid.dataset.h0), h1 = Number(grid.dataset.h1);
    const mins = (now.getHours() - h0) * 60 + now.getMinutes();
    const show = mins >= 0 && mins <= (h1 - h0) * 60;
    this.shadowRoot.querySelectorAll(".now, .nowall, .nowlbl").forEach((line) => {
      line.hidden = !show;
      if (show) line.style.top = `${(mins / ((h1 - h0) * 60)) * 100}%`;
      if (show && line.classList.contains("nowlbl")) line.textContent = this._time(now);
    });
    // hide hour labels the time label would cover
    this.shadowRoot.querySelectorAll(".dgrid .hr, .wkt .hr").forEach((hr) => {
      const top = parseFloat(hr.style.top);
      hr.classList.toggle("near", show && Math.abs(top - (mins / ((h1 - h0) * 60)) * 100) < 2.5);
    });
  }

  _scheduleHtml() {
    const today = this._today();
    const days = Number(this._config.schedule_days) || 14;
    let out = "";
    for (let i = 0; i < days; i++) {
      const d = addDays(this._cursor, i);
      const key = ymd(d);
      const evs = this._eventsOn(key);
      const hol = this._holidays(key);
      if (!evs.length && !hol.length && key !== today) continue;
      const label = key === today ? "Today" : key === ymd(addDays(houseTime(), 1)) ? "Tomorrow" : this._fmt(d, { weekday: "long" });
      out += `<div class="sday ${key === today ? "today" : ""}">
        <div class="sdate" data-a="day" data-day="${key}"><span class="n">${d.getDate()}</span><span>${esc(this._fmt(d, { month: "short" }))}</span></div>
        <div class="slist"><div class="slabel">${esc(label)}${hol.map((h) => ` · ${esc(h.emoji)} ${esc(h.name)}`).join("")}</div>
        ${evs.map((ev) => {
          const color = this._color(ev);
          const when = ev.all_day ? "All day" : `${this._time(parseWhen(ev.start))} – ${this._time(parseWhen(ev.end))}`;
          return `<div class="srow" style="--c:${esc(color)}" data-a="event" data-i="${ev._i}"><i style="${esc(this._stripes(ev, 100, "180deg"))}"></i><span class="st">${esc(when)}</span><span class="sn">${ev.emoji ? esc(ev.emoji) + " " : ""}${esc(ev.title)}${ev.location ? `<small> · ${esc(ev.location)}</small>` : ""}</span><span class="ep">${(ev.members || []).map((id) => this._avatar(this._member(id), 22)).join("")}</span></div>`;
        }).join("") || `<div class="none">Nothing planned</div>`}</div></div>`;
    }
    return `<div class="sched scroll">${out}</div>`;
  }

  /* ---------- chores ---------- */

  _choresHtml() {
    const day = ymd(this._cursor);
    const date = this._cursor;
    const done = this._data.completions[day] || {};
    const due = this._data.chores.filter((c) => this._choreActive(c, date));
    // chores resting today for a school break or vacation (of the people shown)
    const resting = this._data.chores.filter((c) => choreDue(c, date) && !due.includes(c) && this._shown(c.member || ""));
    const brks = [...new Set(this._breaksOn(day).map((b) => `${b.emoji || BREAK_KINDS[b.kind]?.[1] || "🎒"} ${b.title}`))];
    const banner = brks.length ? `<div class="brkbar"><b>${esc(brks.join(" · "))}</b>${resting.length ? `<span>${resting.length} chore${resting.length > 1 ? "s" : ""} resting: ${esc([...new Set(resting.map((c) => c.title))].join(", "))}</span>` : ""}</div>` : "";
    const cols = this._members().filter((m) => this._shown(m.id)).map((m) => ({ id: m.id, name: m.name, m }));
    if ((due.some((c) => !c.member) || !this._members().length) && this._shown("")) cols.push({ id: "", name: "Anyone", m: null });
    if (!cols.length) return this._toolbar(title, this._choreSwitch()) + `<div class="empty"><ha-icon icon="mdi:account-off-outline"></ha-icon><p>Everyone is switched off.<br>Tap a person at the top to show their chores.</p></div>`;
    const order = { morning: 0, afternoon: 1, evening: 2, "": 3 };
    const title = day === this._today() ? `Today · ${this._fmt(date, { weekday: "long", month: "long", day: "numeric" })}` : this._fmt(date, { weekday: "long", month: "long", day: "numeric" });
    const body = cols.map((col) => {
      const mine = due.filter((c) => (c.member || "") === col.id).sort((a, b) => order[a.time || ""] - order[b.time || ""]);
      const n = mine.filter((c) => done[c.id] !== undefined).length;
      const pct = mine.length ? n / mine.length : 0;
      const color = col.m?.color || "var(--fc-accent)";
      const stars = col.m ? `<span class="stars" title="Stars earned this week">⭐ ${col.m.today?.stars_week ?? 0}</span>` : "";
      return `<div class="ccol" style="--c:${esc(color)}">
        <div class="chead">${col.m ? this._avatar(col.m, 40) : `<span class="av" style="--c:var(--fc-accent);--s:40px"><ha-icon icon="mdi:account-group"></ha-icon></span>`}
          <div><b>${esc(col.name)}</b><div class="prog"><span style="width:${pct * 100}%"></span></div><small>${n}/${mine.length} done ${stars}</small></div>
          ${mine.length && n === mine.length ? `<span class="party">🎉</span>` : ""}</div>
        ${mine.map((c) => `<div class="chore ${done[c.id] !== undefined ? "done" : ""}" data-a="chore" data-id="${esc(c.id)}">
            <span class="ce">${esc(c.emoji || "✔️")}</span><span class="cn">${esc(c.title)}${c.time ? `<small>${esc(c.time)}</small>` : ""}</span>
            <span class="cs">${"⭐".repeat(Math.min(c.stars || 1, 5))}</span><span class="ck"><ha-icon icon="mdi:check"></ha-icon></span>
            <button class="ib mini" data-a="edit-chore" data-id="${esc(c.id)}" title="Edit"><ha-icon icon="mdi:pencil"></ha-icon></button></div>`).join("") || `<div class="none">No chores</div>`}
      </div>`;
    }).join("");
    return this._toolbar(title, this._choreSwitch()) + banner + `<div class="chores scroll">${body}</div>`;
  }

  /** "Every day", "Mon, Wed", "Monthly on the 15th", "Once · Dec 12". */
  _choreWhen(c) {
    const r = c.repeat || {};
    if (r.type === "weekdays") return "Weekdays";
    if (r.type === "weekly") {
      const names = this._dayNames("short");
      return (r.days?.length ? r.days : [0]).map((n) => names[(n + 1) % 7]).join(", ");
    }
    if (r.type === "monthly") return `Monthly on day ${r.day || 1}`;
    if (r.type === "once") return `Once · ${this._fmt(parseYmd(r.date), { month: "short", day: "numeric", year: r.date?.slice(0, 4) === String(houseTime().getFullYear()) ? undefined : "numeric" })}`;
    return "Every day";
  }

  /** Chores → Chores: every chore, grouped (one row per chore, with everyone it's assigned to), to find and edit them. */
  _choreListHtml() {
    const bar = `<div class="bar"><div class="nav"><h2>Chores</h2></div>${this._choreSwitch()}</div>`;
    const groups = new Map();
    for (const c of this._data.chores || []) {
      const k = this._choreKey(c);
      if (!groups.has(k)) groups.set(k, []);
      groups.get(k).push(c);
    }
    const today = this._today();
    const rows = [...groups.values()].filter((g) => g.some((c) => this._shown(c.member || "")));
    if (!rows.length) return bar + `<div class="empty"><ha-icon icon="mdi:broom"></ha-icon><p>No chores yet.<br>Tap <b>+</b> to add one.</p></div>`;
    const sections = [
      ["Every day", (c) => !c.repeat?.type || c.repeat.type === "daily"],
      ["Weekdays", (c) => c.repeat?.type === "weekdays"],
      ["Certain days", (c) => c.repeat?.type === "weekly"],
      ["Monthly", (c) => c.repeat?.type === "monthly"],
      ["Coming up once", (c) => c.repeat?.type === "once" && c.repeat.date >= today],
      ["Done once (past)", (c) => c.repeat?.type === "once" && c.repeat.date < today],
    ];
    const pause = Object.fromEntries(CHORE_PAUSES);
    const html = sections.map(([label, test]) => {
      const list = rows.filter((g) => test(g[0])).sort((a, b) => a[0].title.localeCompare(b[0].title));
      if (!list.length) return "";
      return `<div class="clsec"><div class="slabel">${esc(label)} <small>${list.length}</small></div>${list.map((g) => {
        const c = g[0];
        const people = g.map((x) => this._member(x.member)).filter(Boolean);
        const anyone = g.some((x) => !x.member);
        const meta = [this._choreWhen(c), c.time ? TIMES.find(([k]) => k === c.time)?.[1] : "", c.pause ? pause[c.pause] : ""].filter(Boolean).join(" · ");
        return `<div class="clrow ${label.startsWith("Done") ? "past" : ""}" data-a="edit-chore" data-id="${esc(c.id)}">
          <span class="ce">${esc(c.emoji || "✔️")}</span>
          <span class="cn"><b>${esc(c.title)}</b><small>${esc(meta)}</small></span>
          <span class="clwho">${people.map((m) => this._avatar(m, 26)).join("")}${anyone ? `<span class="av" style="--c:var(--fc-accent);--s:26px" title="Anyone"><ha-icon icon="mdi:account-group"></ha-icon></span>` : ""}</span>
          <span class="cs">${"⭐".repeat(Math.min(c.stars || 1, 5))}</span>
          <ha-icon class="clgo" icon="mdi:chevron-right"></ha-icon></div>`;
      }).join("")}</div>`;
    }).join("");
    return bar + `<div class="clist scroll">${html}</div>`;
  }

  _choreSwitch() {
    const mode = this._choreMode || "chores";
    return `<div class="views">${[["chores", "Today"], ["list", "Chores"], ["rewards", "Rewards"]].map(([k, l]) => `<button class="${mode === k ? "on" : ""}" data-a="chore-mode" data-v="${k}">${l}</button>`).join("")}</div>`;
  }

  /* ---------- rewards ---------- */

  _rewardsHtml() {
    const rewards = [...(this._data.rewards || [])].sort((a, b) => a.stars - b.stars);
    const members = this._members();
    const bar = `<div class="bar"><div class="nav"><h2>Rewards</h2></div>${this._choreSwitch()}</div>`;
    if (!members.length) return bar + `<div class="empty"><p>Add family members in Settings first.</p></div>`;
    const cols = members.map((m) => {
      const balance = m.today?.stars_balance ?? 0;
      const mine = rewards.filter((r) => !r.members?.length || r.members.includes(m.id));
      return `<div class="ccol" style="--c:${esc(m.color)}">
        <div class="chead">${this._avatar(m, 40)}<div><b>${esc(m.name)}</b><div class="balance">⭐ ${balance} <small>to spend</small></div></div></div>
        ${mine.map((r) => {
          const ok = balance >= r.stars;
          return `<div class="reward ${ok ? "ready" : ""}">
            <span class="re">${esc(r.emoji || "🎁")}</span>
            <span class="rn"><b>${esc(r.title)}</b><span class="prog"><span style="width:${Math.min(100, (balance / r.stars) * 100)}%"></span></span><small>${ok ? "Ready!" : `${r.stars - balance} more ⭐`}</small></span>
            <span class="ract"><span class="rcost">${r.stars} ⭐</span><button class="pill ${ok ? "primary" : ""}" data-a="redeem" data-id="${esc(r.id)}" data-member="${esc(m.id)}" ${ok ? "" : "disabled"}>Redeem</button></span>
            <button class="redit" data-a="edit-reward" data-id="${esc(r.id)}" title="Edit reward"><ha-icon icon="mdi:pencil"></ha-icon></button>
          </div>`;
        }).join("") || `<div class="none">No rewards for ${esc(m.name)} yet.</div>`}
      </div>`;
    }).join("");
    const hist = (this._data.redemptions || []).slice(0, 10);
    const history = hist.length
      ? `<div class="rhist"><div class="slabel">Recently redeemed</div>${hist.map((x) => {
          const m = this._member(x.member);
          return `<div class="srow" style="--c:${esc(m?.color || "var(--fc-accent)")}"><i></i><span class="sn">${esc(x.emoji || "🎁")} ${esc(x.title)}<small> · ${esc(m?.name || "")} · ${esc(this._fmt(new Date(x.date), { month: "short", day: "numeric" }))}</small></span><span class="rcost">−${x.stars} ⭐</span><button class="pill" data-a="undo-redeem" data-id="${esc(x.id)}">Undo</button></div>`;
        }).join("")}</div>`
      : "";
    const empty = rewards.length ? "" : `<div class="hint big-hint">Make the stars mean something: tap <b>+</b> to create rewards, e.g. 🍦 Ice cream for 10 ⭐ or 🎮 30 min extra gaming for 25 ⭐.</div>`;
    return bar + empty + `<div class="chores scroll">${cols}</div>` + history;
  }

  async _redeem(id, memberId, e) {
    const r = this._data.rewards.find((x) => x.id === id);
    const m = this._member(memberId);
    if (!r || !m || !(await this._guard("redeem")) || !confirm(`Redeem "${r.title}" for ${m.name}? This uses ${r.stars} ⭐.`)) return;
    try {
      await this._call("reward/redeem", { id, member: memberId });
      this._confetti(e);
      this._toast(`${r.emoji || "🎁"} ${r.title} for ${m.name}!`);
    } catch { /* toast shown */ }
  }

  _openReward(reward = null) {
    this._form = reward
      ? { type: "reward", id: reward.id, title: reward.title, emoji: reward.emoji || "", stars: reward.stars, members: [...(reward.members || [])] }
      : { type: "reward", id: null, title: "", emoji: "🎁", stars: 10, members: [] };
    this._dlgFocused = false;
    this._rewardForm();
  }

  _rewardForm() {
    const f = this._form;
    const html = this._head(f.id ? "Edit reward" : "New reward") + `<form class="db form" onsubmit="return false">
      <div class="row titlerow">${this._emojiPicker(REWARD_EMOJIS, f.emoji)}<input name="title" class="big" placeholder="e.g. Ice cream" value="${esc(f.title)}" autofocus autocomplete="off"></div>
      <div class="row"><span class="lbl">Costs</span><input name="stars" type="number" min="1" max="1000" value="${esc(f.stars)}" style="flex:0 0 110px"><span>⭐</span>
        <span class="starpresets">${[5, 10, 20, 50, 100].map((n) => `<button type="button" class="dchip wide ${Number(f.stars) === n ? "on" : ""}" data-a="reward-stars" data-v="${n}">${n}</button>`).join("")}</span></div>
      <div class="sec">For</div>${this._memberPicker(f.members, false, true)}
      <div class="hint">${f.members.length ? "Only they see this reward." : "Nobody picked = everyone can earn it."}</div>
      <div class="err" hidden></div></form>
      <div class="df">${f.id ? `<button class="pill danger" data-a="delete-reward"><ha-icon icon="mdi:delete-outline"></ha-icon>Delete</button>` : ""}<span class="grow"></span><button class="pill" data-a="close">Cancel</button><button class="pill primary" data-a="save-reward"><ha-icon icon="mdi:check"></ha-icon>Save</button></div>`;
    this._showDialog(html);
  }

  /* ---------- lists ---------- */

  /** Every HA to-do list with the family's settings (own name, icon, hidden). */
  _todoAll() {
    const states = this._hass?.states || {};
    const stored = new Map((this._data?.todo_sources || []).map((x) => [x.entity, x]));
    return Object.keys(states)
      .filter((id) => id.startsWith("todo.") && !id.startsWith("todo.family_calendar"))
      .map((id) => ({ entity: id, name: "", icon: "", hidden: false, ...(stored.get(id) || {}), stored: stored.has(id) }))
      .sort((a, b) => this._todoName(a).localeCompare(this._todoName(b)));
  }

  /** Can this list's items belong to family members? Shopping and grocery lists: no (unless switched on). */
  _listPeople(x) {
    if (!x) return false;
    if (typeof x.people === "boolean") return x.people;
    const attr = this._hass?.states[x.entity]?.attributes.friendly_name || "";
    return !/shop|grocer|einkauf|cart|market|store/i.test(`${x.entity} ${x.name} ${attr}`);
  }

  _todoVisible() {
    const lim = this._limits();
    return this._todoAll().filter((x) => !x.hidden && (!lim?.lists.length || lim.lists.includes(x.entity)));
  }

  _todoName(x) {
    return x.name || this._hass?.states[x.entity]?.attributes.friendly_name || x.entity;
  }

  _todoIcon(x) {
    return x.icon || this._hass?.states[x.entity]?.attributes.icon || "mdi:format-list-checks";
  }

  /** Live item subscriptions for the visible lists (todo/item/subscribe). */
  _syncTodoSubs() {
    if (!this._hass?.connection || !this._config || !this.isConnected) return;
    const tabs = this._tabs();
    if (!tabs.includes("lists") && !(tabs.includes("overview") && this._screenFull().ov_widgets.includes("lists"))) return;
    this._todoSubs ||= new Map();
    this._todoItems ||= {};
    const want = new Set(this._todoVisible().map((x) => x.entity));
    for (const [id, unsub] of this._todoSubs) {
      if (!want.has(id)) {
        unsub.then((u) => u()).catch(() => {});
        this._todoSubs.delete(id);
      }
    }
    for (const id of want) {
      if (this._todoSubs.has(id)) continue;
      const sub = this._hass.connection.subscribeMessage((msg) => {
        this._todoItems[id] = msg.items || [];
        const links = this._data?.todo_who?.[id];
        if (links) {
          const uids = new Set(this._todoItems[id].map((i) => i.uid));
          if (Object.keys(links).some((u) => !uids.has(u))) this._call("todo/prune", { entity: id, uids: [...uids] }).catch(() => {});
        }
        if (this._tab === "lists" || this._tab === "overview") this._renderBody();
      }, { type: "todo/item/subscribe", entity_id: id });
      sub.catch((err) => console.warn(`${CARD}: cannot read ${id}`, err));
      this._todoSubs.set(id, sub);
    }
  }

  _dropTodoSubs() {
    for (const unsub of this._todoSubs?.values() || []) unsub.then((u) => u()).catch(() => {});
    this._todoSubs = new Map();
  }

  /** Family members a to-do item is linked to. */
  _itemWho(entity, uid) {
    return (this._data?.todo_who?.[entity]?.[uid] || []).map((id) => this._member(id)).filter(Boolean);
  }

  _whoBtn(entity, item, size) {
    if (!this._members().length || !this._listPeople(this._todoAll().find((x) => x.entity === entity))) return "";
    const who = this._itemWho(entity, item.uid);
    return `<button class="iwho ${who.length ? "" : "none"}" data-a="item-who" data-id="${esc(item.uid)}" data-list="${esc(entity)}" title="${who.length ? esc(who.map((m) => m.name).join(", ")) : "Who is it for?"}" style="--s:${size}px">${who.length ? who.map((m) => this._avatar(m, size)).join("") : `<ha-icon icon="mdi:account-plus-outline"></ha-icon>`}</button>`;
  }

  _openItemWho(entity, uid) {
    const it = (this._todoItems?.[entity] || []).find((i) => i.uid === uid);
    if (!it) return;
    this._form = { type: "itemwho", entity, uid };
    const ids = this._data.todo_who?.[entity]?.[uid] || [];
    this._showDialog(this._head(`Who is “${it.summary}” for?`) + `<div class="db"><div class="senders">
      ${this._members().map((m) => `<button class="sender ${ids.includes(m.id) ? "on" : ""}" style="--c:${esc(m.color)}" data-a="iw-toggle" data-id="${esc(m.id)}">${this._avatar(m, 64)}<span>${esc(m.name)}</span></button>`).join("")}
      </div><div class="df"><button class="pill" data-a="iw-none">Nobody</button><span class="grow"></span><button class="pill primary" data-a="close">Done</button></div></div>`, true);
  }

  _saveItemWho(ids) {
    const { entity, uid } = this._form;
    const all = (this._data.todo_who ||= {});
    all[entity] = { ...(all[entity] || {}) };
    if (ids.length) all[entity][uid] = ids; else delete all[entity][uid];
    this._renderBody();
    this._call("todo/assign", { entity, uid, members: ids }).catch(() => {});
  }

  _todoCall(service, data, entity = this._listId) {
    return this._hass.callService("todo", service, data, { entity_id: entity }).catch((err) => this._toast(err?.message || String(err)));
  }

  _listsHtml() {
    this._syncTodoSubs();
    const lists = this._todoVisible();
    if (!lists.length) {
      return `<div class="empty"><ha-icon icon="mdi:format-list-checks"></ha-icon><p>No to-do lists in Home Assistant yet.<br>Add one under Settings → Devices & services → Add integration → <b>Local To-do</b> (or Google Tasks, Shopping list...). It shows up here automatically.</p></div>`;
    }
    if (!lists.some((x) => x.entity === this._listId)) this._listId = lists[0].entity;
    const lst = lists.find((x) => x.entity === this._listId);
    const items = this._todoItems?.[lst.entity];
    const feat = Number(this._hass.states[lst.entity]?.attributes.supported_features || 0);
    const canAdd = !!(feat & 1), canDelete = !!(feat & 2), canUpdate = !!(feat & 4);
    const count = (x) => (this._todoItems?.[x.entity] || []).filter((i) => i.status !== "completed" && this._itemShown(x.entity, i)).length;
    const tabs = `<div class="ltabs">${lists.map((x) => `<button class="pill ${x === lst ? "on" : ""}" data-a="list" data-id="${esc(x.entity)}"><ha-icon icon="${esc(this._todoIcon(x))}"></ha-icon>${esc(this._todoName(x))}<span class="cnt">${count(x)}</span></button>`).join("")}</div>`;
    const open = (items || []).filter((i) => i.status !== "completed" && this._itemShown(lst.entity, i));
    const closed = (items || []).filter((i) => i.status === "completed" && this._itemShown(lst.entity, i));
    const row = (i) => `<div class="item ${i.status === "completed" ? "done" : ""}">${canUpdate ? `<button class="cb" data-a="item-toggle" data-id="${esc(i.uid)}"><ha-icon icon="${i.status === "completed" ? "mdi:checkbox-marked-circle" : "mdi:checkbox-blank-circle-outline"}"></ha-icon></button>` : ""}
      <span class="it">${esc(i.summary)}${i.due ? `<small> · ${esc(String(i.due).slice(0, 10))}</small>` : ""}${i.description ? `<span class="note">${noteHtml(i.description)}</span>` : ""}</span>${this._whoBtn(lst.entity, i, 26)}${canDelete ? `<button class="ib mini" data-a="item-del" data-id="${esc(i.uid)}" title="Remove"><ha-icon icon="mdi:close"></ha-icon></button>` : ""}</div>`;
    return `${tabs}<div class="list scroll">
      <div class="lhead"><h2>${esc(this._todoName(lst))}</h2><button class="ib" data-a="edit-list" data-id="${esc(lst.entity)}" title="Name, icon, hide"><ha-icon icon="mdi:dots-horizontal"></ha-icon></button></div>
      ${canAdd ? `<form class="addrow" data-form="item"><input name="item" placeholder="Add an item…" autocomplete="off" enterkeyhint="done"><button class="pill primary" type="submit"><ha-icon icon="mdi:plus"></ha-icon></button></form>` : ""}
      ${items === undefined ? `<div class="none">Loading…</div>` : open.map(row).join("") || `<div class="none">All done 🎉</div>`}
      ${closed.length ? `<div class="lsub"><span>Completed (${closed.length})</span>${canDelete ? `<button class="pill" data-a="clear-done">Clear</button>` : ""}</div>${closed.map(row).join("")}` : ""}
    </div>`;
  }

  /** Meals per day (default, like Cookidoo's planner) or per meal slot (Settings → Meals). */
  _mealDaily() {
    return (this._data?.settings?.meal_mode || "day") !== "slots";
  }

  /** A day's meals in order: [[key, text]]; by day the keys are m1, m2, … (older slot keys still show). */
  _dayMeals(day) {
    return Object.entries(this._data.meals?.[day] || {}).filter(([, v]) => v);
  }

  _newMealKey(day) {
    const used = this._data.meals?.[day] || {};
    for (let i = 1; i < 50; i++) if (!used[`m${i}`]) return `m${i}`;
    return `m${Date.now() % 100000}`;
  }

  _mealChip(day, key, text, cls = "meal") {
    const hat = this._mealRecipe(day, key) ? `<ha-icon class="mhat" icon="mdi:chef-hat"></ha-icon>` : "";
    return `<div class="${cls}" data-a="meal" data-day="${day}" data-slot="${esc(key)}">${hat}${esc(text)}</div>`;
  }

  _mealsHtml() {
    const s = startOfWeek(this._cursor, this._firstDay());
    if (this._mealDaily()) {
      const today = this._today();
      const e = addDays(s, 6);
      const title = `Meals · ${this._fmt(s, { month: "short", day: "numeric" })} – ${this._fmt(e, { month: "short", day: "numeric" })}`;
      let html = `<div class="meals daily scroll">`;
      for (let i = 0; i < 7; i++) {
        const d = addDays(s, i);
        const key = ymd(d);
        html += `<div class="mday ${key === today ? "today" : ""}"><span>${esc(this._fmt(d, { weekday: "short" }))}</span><b>${d.getDate()}</b></div>`;
        html += `<div class="mlist">${this._dayMeals(key).map(([k, v]) => this._mealChip(key, k, v, `meal ${key === today ? "today" : ""}`)).join("")}
          <div class="meal empty add" data-a="meal" data-day="${key}" data-slot="${this._newMealKey(key)}">+</div></div>`;
      }
      return this._toolbar(title, false) + html + "</div>";
    }
    const slots = this._config.meal_slots;
    const today = this._today();
    const e = addDays(s, 6);
    const title = `Meals · ${this._fmt(s, { month: "short", day: "numeric" })} – ${this._fmt(e, { month: "short", day: "numeric" })}`;
    let html = `<div class="meals scroll" style="--slots:${slots.length}"><div class="mh"></div>${slots.map((sl) => `<div class="mh slot">${esc(sl)}</div>`).join("")}`;
    for (let i = 0; i < 7; i++) {
      const d = addDays(s, i);
      const key = ymd(d);
      const meals = this._data.meals[key] || {};
      html += `<div class="mday ${key === today ? "today" : ""}"><span>${esc(this._fmt(d, { weekday: "short" }))}</span><b>${d.getDate()}</b></div>`;
      html += slots.map((sl) => {
        const v = meals[sl.toLowerCase()] || "";
        const hat = v && this._mealRecipe(key, sl) ? `<ha-icon class="mhat" icon="mdi:chef-hat"></ha-icon>` : "";
        return `<div class="meal ${v ? "" : "empty"} ${key === today ? "today" : ""}" data-a="meal" data-day="${key}" data-slot="${esc(sl)}">${v ? hat + esc(v) : "+"}</div>`;
      }).join("");
    }
    return this._toolbar(title, false) + html + "</div>";
  }

  /* ---------- Overview: calendar on the left (2/3), boxes on the right ---------- */

  _overviewHtml() {
    const s = this._screenFull();
    const showCal = s.ov_view !== "none";
    // while the doorbell rings, its camera takes the doodles' place (or comes first)
    const make = { doodles: () => (this._ring ? this._ovBell() : this._ovDoodles()), chores: () => this._ovChores(), meals: () => this._ovMeals(), lists: () => this._ovLists() };
    // a kid only gets the boxes of pages in their own menu (doodles always)
    const kidTabs = this._limits() ? this._tabs() : null;
    const widgets = OV_WIDGETS.filter(([k]) => s.ov_widgets.includes(k) && (!kidTabs || k === "doodles" || kidTabs.includes(k)));
    const side = (this._ring && !s.ov_widgets.includes("doodles") ? this._ovBell() : "") + widgets.map(([k]) => make[k]()).join("");
    if (!showCal && !side) return `<div class="empty"><ha-icon icon="mdi:view-dashboard-outline"></ha-icon><p>Nothing picked for the Overview yet.<br>Choose what it shows in Settings → Overview.</p></div>`;
    let cal = "";
    if (showCal) {
      const { title, inner } = this._calendarParts();
      const nav = `<button class="ib" data-a="prev" title="Previous"><ha-icon icon="mdi:chevron-left"></ha-icon></button><button class="pill" data-a="today">Today</button><button class="ib" data-a="next" title="Next"><ha-icon icon="mdi:chevron-right"></ha-icon></button>`;
      cal = this._ovBox(`ov-cal v-${this._cv()}`, "mdi:calendar-month-outline", title, "calendar", `<div class="ov-calb">${inner}</div>`, nav);
    }
    return `<div class="ov ${showCal ? "" : "nocal"} ${side ? "" : "noside"}">${cal}${side ? `<div class="ov-side">${side}</div>` : ""}</div>`;
  }

  _ovBell() {
    const cam = this._screen().bell_camera;
    const name = cam ? this._hass.states[cam]?.attributes.friendly_name || cam : "";
    const open = cam ? `<button class="pill" data-a="more" data-entity="${esc(cam)}"><ha-icon icon="mdi:fullscreen"></ha-icon><span>Open</span></button>` : "";
    return `<div class="ovw ovbell"><div class="ovh"><span class="ovt"><ha-icon icon="mdi:doorbell-video"></ha-icon><span>Someone's at the door</span></span><span class="grow"></span>${open}</div>
      <div class="ov-stage ov-bellstage">${cam ? "" : `<div class="bellnone"><ha-icon icon="mdi:bell-ring-outline"></ha-icon></div>`}</div>
      <div class="ov-meta"><span class="ov-by"><ha-icon icon="mdi:cctv"></ha-icon><span>${esc(name || "Doorbell")}</span><small>· ${esc(this._time(this._ringAt || houseTime()))}</small></span><span class="ringdot"></span></div></div>`;
  }

  /** Picture shown while the live stream starts: the chosen one, or an image entity of the camera's device. */
  _bellStill(idOnly = false) {
    const s = this._screen();
    const states = this._hass?.states || {};
    let id = s.bell_still && states[s.bell_still] ? s.bell_still : "";
    if (!id && s.bell_camera) {
      const reg = this._hass?.entities || {};
      const dev = reg[s.bell_camera]?.device_id;
      const imgs = dev ? Object.values(reg).filter((e) => e.device_id === dev && e.entity_id.startsWith("image.") && states[e.entity_id]).map((e) => e.entity_id) : [];
      const rank = (x) => (/snapshot|last|event|ring|ding|doorbell|motion|thumbnail/i.test(`${x} ${states[x]?.attributes.friendly_name || ""}`) ? 0 : 1);
      id = imgs.sort((a, b) => rank(a) - rank(b))[0] || (states[s.bell_camera] ? s.bell_camera : "");
    }
    if (idOnly) return id;
    return id ? states[id]?.attributes.entity_picture || "" : "";
  }

  /** Is the live picture really playing (video frames, or the MJPEG stream)? */
  _bellPlaying(el) {
    if (el._img) return el.complete && el.naturalWidth > 0;
    const video = deepFind(el, "video");
    if (video) return video.readyState >= 2 && video.currentTime > 0;
    const img = deepFind(el, "img");
    return !!(img && img.complete && img.naturalWidth > 0 && /camera_proxy_stream/.test(img.src));
  }

  /** The live camera of the doorbell: Home Assistant's own camera card (WebRTC/HLS), or the MJPEG stream. */
  async _mountBell() {
    const cam = this._screen().bell_camera;
    const first = this.shadowRoot.querySelector(".ov-bellstage");
    if (!cam || !first) return;
    // the last picture first, until the stream plays
    if (!first.querySelector(".bellstill")) {
      const still = this._bellStill();
      first.insertAdjacentHTML("afterbegin", `${still ? `<img class="bellstill" src="${esc(still)}" alt="">` : ""}<span class="bellwait"><i></i>Live in a moment…</span>`);
    }
    first.classList.toggle("live", !!this._bellLive);
    if (!this._bellEl || this._bellEl._cam !== cam) {
      let el = null;
      try {
        const helpers = await window.loadCardHelpers?.();
        el = helpers ? await helpers.createCardElement({ type: "picture-entity", entity: cam, camera_view: "live", show_name: false, show_state: false, tap_action: { action: "none" }, hold_action: { action: "none" } }) : null;
      } catch { el = null; }
      if (!el) { el = document.createElement("img"); el._img = true; }
      el._cam = cam;
      el.classList.add("bellfeed");
      if (!this._ring) return;
      this._bellEl = el;
    }
    const el = this._bellEl;
    if (el._img) {
      const src = `/api/camera_proxy_stream/${cam}?token=${this._hass.states[cam]?.attributes.access_token || ""}`;
      if (el.getAttribute("src") !== src) el.setAttribute("src", src);
    } else el.hass = this._hass;
    const stage = this.shadowRoot.querySelector(".ov-bellstage");
    if (stage && el.parentNode !== stage) stage.appendChild(el);
    clearInterval(this._bellPoll);
    if (this._bellLive) return;
    const t0 = Date.now();
    this._bellPoll = setInterval(() => {
      const st = this.shadowRoot.querySelector(".ov-bellstage");
      if (!this._ring || !st || this._bellEl !== el || Date.now() - t0 > 60000) return clearInterval(this._bellPoll);
      if (this._bellPlaying(el)) {
        this._bellLive = true;
        st.classList.add("live");
        clearInterval(this._bellPoll);
      }
    }, 250);
  }

  _ovBox(cls, icon, title, tab, body, extra = "") {
    return `<div class="ovw ${cls}"><div class="ovh"><button class="ovt" data-a="tab" data-tab="${tab}"><ha-icon icon="${icon}"></ha-icon><span>${esc(title)}</span></button><span class="grow"></span>${extra}</div>${body}</div>`;
  }

  _ovDoodleList() {
    return (this._data.doodles || []).slice(0, this._screenFull().ov_doodles);
  }

  _ovDoodles() {
    const list = this._ovDoodleList();
    const draw = this._tabs().includes("doodles") ? `<button class="pill" data-a="tab" data-tab="doodles"><ha-icon icon="mdi:draw"></ha-icon><span>Draw</span></button>` : "";
    if (!list.length) return this._ovBox("ovdz", "mdi:draw", "Doodles", "doodles", `<div class="none">No doodles yet. Draw one ✏️</div>`, draw);
    const i = (this._ovIdx || 0) % list.length;
    const x = list[i];
    const m = this._member(x.by), to = this._member(x.to);
    const who = `${m ? `${this._avatar(m, 20)}<span>${esc(m.name)}${to ? ` → ${esc(to.name)}` : ""}</span>` : `<span>Family</span>`}<small>· ${esc(this._fmt(houseTime(x.created), { month: "short", day: "numeric" }))}</small>`;
    const dots = list.length > 1 ? `<span class="ovdots">${list.map((_, k) => `<i class="${k === i ? "on" : ""}" data-a="ov-dz" data-v="${k}"></i>`).join("")}</span>` : "";
    return this._ovBox("ovdz", "mdi:draw", "Doodles", "doodles",
      `<button class="ov-stage" data-a="dz-play" data-id="${esc(x.id)}" style="background:${esc(x.bg)}"><canvas class="ov-canvas"></canvas></button>
       <div class="ov-meta"><span class="ov-by">${who}</span>${dots}</div>`, draw);
  }

  /** The Overview never scrolls: what doesn't fit in a box is counted in its "+N more". */
  _ovFit() {
    const side = this.shadowRoot.querySelector(".ov-side");
    if (!side) return;
    const boxes = [...side.children];
    for (const b of boxes) {
      b.style.flex = "";
      b.querySelectorAll("[data-fit][hidden], .ovc[hidden]").forEach((el) => { el.hidden = false; });
    }
    const st = getComputedStyle(side);
    if (st.display === "flex" && st.flexDirection === "column") {
      // share the column's height: boxes with rows get what they need, as far as it goes; the doodle gets the rest
      boxes.forEach((b) => { b.style.flex = "none"; });
      const gap = parseFloat(getComputedStyle(side).rowGap) || 0;
      let room = side.clientHeight - gap * (boxes.length - 1);
      const rows = [];
      for (const b of boxes) {
        const body = b.querySelector(".ovbody");
        if (b.classList.contains("ovdz") || b.classList.contains("ovbell")) room -= Math.max(150, side.clientHeight * (b.classList.contains("ovbell") ? 0.4 : 0.22));
        else if (!body) room -= b.offsetHeight;
        else {
          const head = b.offsetHeight - body.offsetHeight;
          // at least the first row (or the first person's chores), when there's room
          const first = body.querySelector(".ovc, [data-fit]");
          const min = Math.min(body.scrollHeight, first ? first.offsetHeight + 4 : 0);
          room -= head;
          rows.push({ b, head, need: body.scrollHeight, give: 0, min });
        }
      }
      for (const r of rows) if (r.min <= room) { r.give = r.min; room -= r.min; }
      rows.sort((x, y) => x.need - x.give - (y.need - y.give));
      rows.forEach((r, k) => {
        const add = Math.max(0, Math.min(r.need - r.give, room / (rows.length - k)));
        r.give += add;
        room -= add;
        r.b.style.flex = `0 0 ${Math.floor(r.head + r.give)}px`;
      });
      const dz = side.querySelector(".ovbell, .ovdz");
      if (dz) dz.style.flex = "1 1 0";
    }
    // what doesn't fit in a box is counted in its "+N more"
    for (const box of boxes) {
      const body = box.querySelector(".ovbody");
      const more = box.querySelector(".more[data-extra]");
      const items = [...box.querySelectorAll("[data-fit]")];
      if (!body || !more || !items.length) continue;
      const extra = Number(more.dataset.extra || 0);
      const over = () => body.scrollHeight > body.clientHeight + 1;
      let hidden = 0;
      if (over()) {
        more.hidden = false;
        const groups = [...box.querySelectorAll(".ovc")];
        for (let k = items.length - 1; k >= 0 && over(); k--) {
          items[k].hidden = true;
          hidden++;
          groups.forEach((g) => { g.hidden = !g.querySelector("[data-fit]:not([hidden])"); });
        }
      }
      more.hidden = !(hidden + extra);
      more.textContent = `+${hidden + extra} more`;
      if (hidden && box.style.flex.startsWith("0 0")) {
        // give the space left under the last row to the doodle
        const vis = [...body.children].filter((c) => !c.hidden);
        const used = vis.length ? vis[vis.length - 1].getBoundingClientRect().bottom - body.getBoundingClientRect().top : 0;
        box.style.flex = `0 0 ${Math.ceil(box.offsetHeight - body.clientHeight + used + 2)}px`;
      }
    }
  }

  /** Play the current doodle of the Overview, hold it, then flip to the next one. */
  async _mountOverview() {
    clearTimeout(this._ovTimer);
    cancelAnimationFrame(this._ovRaf);
    this._ovFit();
    const bodyEl = this.shadowRoot.querySelector(".body");
    const sizeKey = () => { const r = bodyEl.getBoundingClientRect(); return `${Math.round(r.width)}x${Math.round(r.height)}`; };
    this._ovSize = sizeKey();
    if (!this._ovRO && window.ResizeObserver) {
      const body = bodyEl;
      // the screen or the card changed size: lay the Overview out again
      this._ovRO = new ResizeObserver(() => {
        if (this._tab !== "overview" || sizeKey() === this._ovSize) return;
        clearTimeout(this._ovRsz);
        const later = () => {
          if (this._tab !== "overview" || sizeKey() === this._ovSize) return;
          if (this._typingIn()) { this._ovRsz = setTimeout(later, 500); return; } // keyboard open
          this._renderBody();
        };
        this._ovRsz = setTimeout(later, 120);
      });
      this._ovRO.observe(body);
    }
    this._mountBell();
    const canvas = this.shadowRoot.querySelector(".ov-canvas");
    const list = this._ovDoodleList();
    if (!canvas || !list.length) return;
    const i = (this._ovIdx || 0) % list.length;
    const id = list[i].id;
    let doodle;
    try { doodle = await this._loadDoodle(id); } catch { return; }
    if (!canvas.isConnected) return;
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    canvas.width = Math.max(1, Math.round(r.width * dpr));
    canvas.height = Math.max(1, Math.round(r.height * dpr));
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const total = doodlePoints(doodle.strokes);
    const HOLD = 7000;
    const next = (wait) => {
      if (list.length > 1) this._ovTimer = setTimeout(() => this._ovFlip((i + 1) % list.length), wait);
    };
    // a re-render (new data) shows the finished picture instead of drawing it again
    const played = this._ovPlayed;
    if (played?.id === id && played.done) {
      renderDoodle(ctx, doodle, r.width, r.height);
      return next(Math.max(1000, HOLD - (Date.now() - played.done)));
    }
    this._ovPlayed = { id, done: 0 };
    const duration = Math.min(6000, Math.max(1500, total * 6));
    const t0 = performance.now();
    const frame = (t) => {
      if (!canvas.isConnected) return;
      const k = Math.min(1, (t - t0) / duration);
      renderDoodle(ctx, doodle, r.width, r.height, Math.ceil(total * k));
      if (k < 1) this._ovRaf = requestAnimationFrame(frame);
      else { this._ovPlayed.done = Date.now(); next(HOLD); }
    };
    this._ovRaf = requestAnimationFrame(frame);
  }

  /** Show doodle number k of the Overview (only the doodle box is redrawn). */
  _ovFlip(k) {
    if (this._ring) return;
    this._ovIdx = k;
    this._ovPlayed = null;
    const box = this.shadowRoot.querySelector(".ovdz");
    if (!box || this._tab !== "overview") return;
    box.outerHTML = this._ovDoodles();
    this._mountOverview();
  }

  _ovChores() {
    const now = houseTime();
    const day = this._today();
    const done = this._data.completions?.[day] || {};
    const due = (this._data.chores || []).filter((c) => this._choreActive(c, now));
    const groups = [...this._members().map((m) => ({ id: m.id, m })), { id: "", m: null }].filter((g) => this._shown(g.id));
    const order = { morning: 0, afternoon: 1, evening: 2, "": 3 };
    const rows = groups.map(({ id, m }) => {
      const mine = due.filter((c) => (c.member || "") === id).sort((a, b) => order[a.time || ""] - order[b.time || ""]);
      if (!mine.length) return "";
      const n = mine.filter((c) => done[c.id] !== undefined).length;
      const color = m?.color || "var(--fc-accent)";
      const av = m ? this._avatar(m, 24) : `<span class="av" style="--c:var(--fc-accent);--s:24px"><ha-icon icon="mdi:account-group"></ha-icon></span>`;
      return `<div class="ovc" style="--c:${esc(color)}">
        <div class="ovch">${av}<b>${esc(m?.name || "Anyone")}</b><span class="prog"><span style="width:${(n / mine.length) * 100}%"></span></span><small>${n === mine.length ? "🎉" : `${n}/${mine.length}`}</small></div>
        <div class="ovcl">${mine.map((c) => `<button data-fit class="ovchip ${done[c.id] !== undefined ? "done" : ""}" data-a="chore" data-id="${esc(c.id)}" data-day="${day}"><span>${esc(c.emoji || "✔️")}</span>${esc(c.title)}</button>`).join("")}</div></div>`;
    }).join("");
    const more = rows ? `<button class="more" data-a="tab" data-tab="chores" data-extra="0" hidden></button>` : "";
    return this._ovBox("ovch-box", "mdi:check-circle-outline", "Today's chores", "chores", rows ? `<div class="ovbody">${rows}</div>` : `<div class="none">No chores today 🎉</div>`, more);
  }

  _ovMeals() {
    const day = this._today();
    const meals = this._data.meals?.[day] || {};
    if (this._mealDaily()) {
      const rows = this._dayMeals(day).map(([k, v]) => `<button class="ovm" data-a="meal" data-day="${day}" data-slot="${esc(k)}"><span>${this._mealRecipe(day, k) ? "🍳 " : ""}${esc(v)}</span></button>`).join("")
        + `<button class="ovm empty" data-a="meal" data-day="${day}" data-slot="${this._newMealKey(day)}"><span>+</span></button>`;
      return this._ovBox("ovmeals", "mdi:silverware-fork-knife", "Today's meals", "meals", `<div class="ovml">${rows}</div>`);
    }
    const rows = this._config.meal_slots.map((sl) => {
      const v = meals[sl.toLowerCase()] || "";
      return `<button class="ovm ${v ? "" : "empty"}" data-a="meal" data-day="${day}" data-slot="${esc(sl)}"><small>${esc(sl)}</small><span>${v ? esc(v) : "+"}</span></button>`;
    }).join("");
    return this._ovBox("ovmeals", "mdi:silverware-fork-knife", "Today's meals", "meals", `<div class="ovml">${rows}</div>`);
  }

  _ovLists() {
    this._syncTodoSubs();
    const pick = this._screenFull().ov_lists;
    const lists = this._todoVisible().filter((x) => !pick.length || pick.includes(x.entity));
    if (!lists.length) return this._ovBox("ovlist", "mdi:format-list-checks", "Lists", "lists", `<div class="none">No to-do lists in Home Assistant yet.</div>`);
    // one box for all lists: pills switch between them
    const x = lists.find((l) => l.entity === this._ovListId) || lists[0];
    const count = (l) => (this._todoItems?.[l.entity] || []).filter((i) => i.status !== "completed" && this._itemShown(l.entity, i)).length;
    const items = this._todoItems?.[x.entity];
    const feat = Number(this._hass.states[x.entity]?.attributes.supported_features || 0);
    const open = (items || []).filter((i) => i.status !== "completed" && this._itemShown(x.entity, i));
    const shown = open.slice(0, 40);
    const rows = items === undefined ? `<div class="none">Loading…</div>`
      : shown.map((i) => `<div class="item" data-fit>${feat & 4 ? `<button class="cb" data-a="item-toggle" data-id="${esc(i.uid)}" data-list="${esc(x.entity)}"><ha-icon icon="mdi:checkbox-blank-circle-outline"></ha-icon></button>` : ""}<span class="it">${esc(i.summary)}${i.description ? `<span class="note one">${noteHtml(i.description)}</span>` : ""}</span>${this._whoBtn(x.entity, i, 22)}</div>`).join("")
        || `<div class="none">All done 🎉</div>`;
    const more = `<button class="more" data-a="ov-list" data-id="${esc(x.entity)}" data-extra="${open.length - shown.length}" ${open.length > shown.length ? "" : "hidden"}>+${open.length - shown.length} more</button>`;
    const pills = lists.length > 1 ? `<div class="ovlp">${lists.map((l) => `<button class="pill ${l === x ? "on" : ""}" data-a="ov-lsel" data-id="${esc(l.entity)}"><ha-icon icon="${esc(this._todoIcon(l))}"></ha-icon><span>${esc(this._todoName(l))}</span><span class="cnt">${count(l)}</span></button>`).join("")}</div>` : "";
    const add = feat & 1 ? `<form class="addrow" data-form="item" data-list="${esc(x.entity)}"><input name="item" placeholder="Add to ${esc(this._todoName(x))}…" autocomplete="off" enterkeyhint="done"><button class="pill primary" type="submit"><ha-icon icon="mdi:plus"></ha-icon></button></form>` : "";
    return `<div class="ovw ovlist"><div class="ovh"><button class="ovt" data-a="ov-list" data-id="${esc(x.entity)}"><ha-icon icon="${esc(this._todoIcon(x))}"></ha-icon><span>${esc(lists.length > 1 ? "Lists" : this._todoName(x))}</span></button><span class="grow"></span>${more}<span class="cnt">${open.length}</span></div>${pills}${add}<div class="ovbody">${rows}</div></div>`;
  }

  /* ---------- Draw a Doodle ---------- */

  _dzState() {
    return (this._dz ||= { strokes: [], redo: [], type: "pen", size: 1, color: "#f25f5c", bg: "#ffffff", by: "" });
  }

  _doodlesHtml() {
    const z = this._dzState();
    const members = this._members();
    const list = (this._data.doodles || []).slice(0, 12);
    const tools = `<div class="dz-tools">
      <div class="dz-group">${DOODLE_TYPES.map(([k, l, icon]) => `<button class="pill ${z.type === k ? "on" : ""}" data-a="dz-type" data-v="${k}" title="${l}"><ha-icon icon="${icon}"></ha-icon><span>${l}</span></button>`).join("")}</div>
      <div class="dz-group">${DOODLE_SIZES.map((_, i) => `<button class="dz-size ${z.size === i ? "on" : ""}" data-a="dz-size" data-v="${i}" title="Size ${i + 1}"><i style="width:${6 + i * 7}px;height:${6 + i * 7}px"></i></button>`).join("")}</div>
      <div class="dz-group dz-colors">${DOODLE_COLORS.map((c) => `<button class="sw ${z.color === c && z.type !== "rainbow" ? "on" : ""}" style="--c:${c}" data-a="dz-color" data-v="${c}"></button>`).join("")}</div>
      <div class="dz-group"><span class="lbl">Paper</span>${DOODLE_PAPERS.map((c) => `<button class="sw paper ${z.bg === c ? "on" : ""}" style="--c:${c}" data-a="dz-paper" data-v="${c}"></button>`).join("")}</div>
      <div class="dz-group"><button class="ib" data-a="dz-undo" title="Undo" ${z.strokes.length ? "" : "disabled"}><ha-icon icon="mdi:undo"></ha-icon></button><button class="ib" data-a="dz-redo" title="Redo" ${z.redo.length ? "" : "disabled"}><ha-icon icon="mdi:redo"></ha-icon></button><button class="pill" data-a="dz-reset" ${z.strokes.length ? "" : "disabled"}><ha-icon icon="mdi:delete-sweep-outline"></ha-icon><span>Reset</span></button></div>
    </div>`;
    const gallery = list.length
      ? `<div class="dz-gallery"><div class="slabel">Recent doodles <small class="hint">· all saved in Media → My media → doodles</small></div><div class="dz-thumbs">${list.map((x) => {
          const m = this._member(x.by);
          return `<button class="dz-thumb" data-a="dz-play" data-id="${esc(x.id)}" style="background:${esc(x.bg)}"><canvas data-thumb="${esc(x.id)}"></canvas><span>${m ? this._avatar(m, 18) : ""}${esc(this._fmt(houseTime(x.created), { month: "short", day: "numeric" }))}</span></button>`;
        }).join("")}</div></div>`
      : "";
    return `<div class="dz">${tools}
      <div class="dz-stage" data-panel-noswipe style="background:${esc(z.bg)}"><canvas class="dz-canvas"></canvas>${z.strokes.length ? "" : `<div class="dz-hint">Draw a Doodle ✏️</div>`}</div>
      ${gallery}</div>`;
  }

  /** Wire up the drawing canvas after the tab rendered. */
  _mountDoodle() {
    const canvas = this.shadowRoot.querySelector(".dz-canvas");
    if (!canvas) return;
    const z = this._dzState();
    const ctx = canvas.getContext("2d");
    const size = () => {
      const r = canvas.getBoundingClientRect();
      const dpr = window.devicePixelRatio || 1;
      canvas.width = Math.max(1, Math.round(r.width * dpr));
      canvas.height = Math.max(1, Math.round(r.height * dpr));
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      this._dzBox = { x: 0, y: 0, w: r.width, h: r.height };
      ctx.clearRect(0, 0, r.width, r.height);
      for (const st of z.strokes) drawStroke(ctx, st, this._dzBox);
    };
    size();
    this._dzResize?.disconnect();
    if (window.ResizeObserver) {
      this._dzResize = new ResizeObserver(() => size());
      this._dzResize.observe(canvas);
    }
    let cur = null;
    const at = (e) => {
      const r = canvas.getBoundingClientRect();
      return [Math.min(1, Math.max(0, (e.clientX - r.left) / r.width)), Math.min(1, Math.max(0, (e.clientY - r.top) / r.height))];
    };
    // keep finger strokes to the board: no Panel swipes, no page scrolling
    for (const type of ["touchstart", "touchmove", "touchend"]) {
      canvas.addEventListener(type, (e) => {
        e.stopPropagation();
        if (type === "touchmove" && e.cancelable) e.preventDefault();
      }, { passive: false });
    }
    canvas.addEventListener("pointerdown", (e) => {
      if (e.button > 0) return;
      e.preventDefault();
      canvas.setPointerCapture(e.pointerId);
      this._dzDrawing = true;
      cur = { t: z.type, c: z.color, w: DOODLE_SIZES[z.size] || DOODLE_SIZES[1], p: [at(e)] };
      drawStroke(ctx, cur, this._dzBox);
      this.shadowRoot.querySelector(".dz-hint")?.remove();
    });
    canvas.addEventListener("pointermove", (e) => {
      if (!cur) return;
      const q = at(e), last = cur.p[cur.p.length - 1];
      if (Math.hypot(q[0] - last[0], q[1] - last[1]) < 0.002) return;
      cur.p.push(q);
      // draw just the newest piece (the whole stroke is redrawn on the next render)
      drawStroke(ctx, { ...cur, p: cur.p.slice(-2) }, this._dzBox);
    });
    const end = () => {
      if (!cur) return;
      z.strokes.push(cur);
      z.redo = [];
      cur = null;
      this._dzDrawing = false;
      this._dzPending = false;
      this._renderBody(); // updates Undo/Send buttons and redraws the clean stroke
    };
    canvas.addEventListener("pointerup", end);
    canvas.addEventListener("pointercancel", end);
    this._drawThumbs();
  }

  async _loadDoodle(id) {
    this._dzCache ||= {};
    if (!this._dzCache[id]) {
      const res = await this._hass.callWS({ type: `${WS}/action`, action: "doodle/get", data: { id } });
      this._dzCache[id] = res.result;
    }
    return this._dzCache[id];
  }

  async _drawThumbs() {
    for (const c of this.shadowRoot.querySelectorAll("canvas[data-thumb]")) {
      try {
        const doodle = await this._loadDoodle(c.dataset.thumb);
        const r = c.getBoundingClientRect();
        c.width = Math.max(1, Math.round(r.width * 2));
        c.height = Math.max(1, Math.round(r.height * 2));
        renderDoodle(c.getContext("2d"), doodle, c.width, c.height);
        // doodles moved over from an older version have no picture in the media folder yet
        const meta = (this._data?.doodles || []).find((x) => x.id === doodle.id);
        if (meta && !meta.png && !(this._pngSent ||= new Set()).has(doodle.id)) {
          this._pngSent.add(doodle.id);
          this._hass.callWS({ type: `${WS}/action`, action: "doodle/png", data: { id: doodle.id, png: doodlePng(doodle) } }).catch(() => {});
        }
      } catch { /* deleted meanwhile */ }
    }
  }

  /** The family member signed in to Home Assistant (their person entity belongs to this user), if any. */
  _meMember() {
    const uid = this._hass?.user?.id;
    if (!uid) return null;
    return this._members().find((m) => m.person && this._hass.states[m.person]?.attributes?.user_id === uid) || null;
  }

  /** "Who's sending this?": large picture tiles with the name below. Skipped when a family member is signed in. */
  _askSender() {
    const z = this._dzState();
    if (!z.strokes.length) return this._toast("Draw something first ✏️");
    const me = this._meMember();
    if (me) return this._askRecipient(me.id);
    const members = this._members();
    if (!members.length) return this._sendDoodle("");
    this._form = { type: "sender" };
    const tile = (id, avatar, name, color) => `<button class="sender" style="--c:${esc(color)}" data-a="dz-send-as" data-id="${esc(id)}">${avatar}<span>${esc(name)}</span></button>`;
    this._showDialog(this._head("Who's sending this? 💌") + `<div class="db"><div class="senders">
      ${members.map((m) => tile(m.id, this._avatar(m, 72), m.name, m.color)).join("")}
      ${tile("", `<span class="av" style="--c:var(--fc-accent);--s:72px"><ha-icon icon="mdi:home-heart"></ha-icon></span>`, "Family", "var(--fc-accent)")}
    </div></div>`, true);
  }

  /** Second step: "Who's it for?" (everyone, or one person with a linked phone; not the sender). */
  _askRecipient(from) {
    const members = this._members().filter((m) => m.id !== from && (m.phones || []).length);
    if (!members.length) { this._closeDialog(); return this._sendDoodle(from, ""); }
    this._form = { type: "recipient", from };
    const tile = (id, avatar, name, color) => `<button class="sender" style="--c:${esc(color)}" data-a="dz-send-to" data-id="${esc(id)}">${avatar}<span>${esc(name)}</span></button>`;
    this._showDialog(this._head("Who's it for? 💌") + `<div class="db"><div class="senders">
      ${tile("", `<span class="av" style="--c:var(--fc-accent);--s:72px"><ha-icon icon="mdi:account-group"></ha-icon></span>`, "Everyone", "var(--fc-accent)")}
      ${members.map((m) => tile(m.id, this._avatar(m, 72), m.name, m.color)).join("")}
    </div></div>`, true);
  }

  async _sendDoodle(by = "", to = "") {
    const z = this._dzState();
    if (!z.strokes.length) return;
    z.by = by;
    const box = this._dzBox || { w: 4, h: 3 };
    const doodle = { strokes: z.strokes, aspect: box.w / box.h, bg: z.bg, by: z.by, to };
    try {
      // the picture for Media → My media → doodles (the strokes are kept for playback)
      const res = await this._call("doodle/save", { doodle: { ...doodle, png: doodlePng(doodle) } });
      (this._sentDoodles ||= new Set()).add(res.id);
      this._seenDoodles?.add(res.id);
      this._dz = { ...z, strokes: [], redo: [] };
      const sent = (res.notified || []).map((p) => this._phoneName(p));
      const gone = (res.missing || []).map((p) => this._phoneName(p));
      this._toast(
        (sent.length ? `Doodle sent 💌 Notified: ${sent.join(", ")}` : "Doodle saved 💌 No phone to notify")
        + (gone.length ? ` · not found in Home Assistant: ${gone.join(", ")}` : ""),
        8000,
      );
      this._renderBody();
    } catch { /* toast shown */ }
  }

  /** A phone notification opens the dashboard with ?doodle=<id>: play it, then tidy the address. */
  /** A list reminder was tapped (…?list=todo.x): open that list. */
  _openListFromLink() {
    if (this._listLinkDone) return false;
    this._listLinkDone = true;
    let id = "";
    let tab = "";
    try {
      const q = new URLSearchParams(window.location.search);
      id = q.get("list") || "";
      tab = q.get("tab") || "";
    } catch { /* ignore */ }
    if (tab === "chores" && !id) {
      // the chore summary was tapped: open the Chores page
      try {
        const url = new URL(window.location.href);
        url.searchParams.delete("tab");
        window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
      } catch { /* ignore */ }
      this._tab = "chores";
      this._choreMode = "chores";
      this._cursor = houseTime();
      this._linkHold = Date.now();
      return true;
    }
    if (!/^todo\.[a-z0-9_]+$/.test(id)) return false;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("list");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch { /* ignore */ }
    this._tab = "lists";
    this._listId = id;
    this._linkHold = Date.now(); // don't jump back to the home screen while shopping
    return true;
  }

  _openDoodleFromLink() {
    if (this._linkDone) return;
    this._linkDone = true;
    let id = "";
    try { id = new URLSearchParams(window.location.search).get("doodle") || ""; } catch { /* ignore */ }
    if (!/^[a-f0-9]{6,32}$/.test(id)) return;
    try {
      const url = new URL(window.location.href);
      url.searchParams.delete("doodle");
      window.history.replaceState(window.history.state, "", url.pathname + url.search + url.hash);
    } catch { /* ignore */ }
    this._seenDoodles?.add(id);
    this._openDoodle(id, true);
  }

  /** Pop up doodles that arrived from another screen. */
  _checkNewDoodles() {
    const list = this._data?.doodles || [];
    if (!this._seenDoodles) {
      this._seenDoodles = new Set(list.map((x) => x.id));
      return;
    }
    const fresh = list.filter((x) => !this._seenDoodles.has(x.id));
    fresh.forEach((x) => this._seenDoodles.add(x.id));
    const show = fresh.find((x) => !this._sentDoodles?.has(x.id) && Date.now() - new Date(x.created).getTime() < 10 * 60000);
    if (show && this._config.doodle_popup !== false && !this._dlg) this._openDoodle(show.id, true);
  }

  async _openDoodle(id, popup = false) {
    let doodle;
    try { doodle = await this._loadDoodle(id); } catch (err) { return this._toast(err?.message || String(err)); }
    const m = this._member(doodle.by);
    const when = this._fmt(houseTime(doodle.created), { weekday: "short", hour: "numeric", minute: "2-digit" });
    this._form = { type: "doodle", id };
    const toM = this._member(doodle.to);
    this._showDialog(this._head(`${popup ? "New doodle " : "Doodle "}${m ? `from ${m.name}` : ""}${toM ? ` to ${toM.name}` : ""}`.trim() + " 💌")
      + `<div class="db"><canvas class="dz-play"></canvas><div class="hint">${esc(when)}</div></div>
      <div class="df"><button class="pill danger" data-a="dz-delete" data-id="${esc(id)}"><ha-icon icon="mdi:delete-outline"></ha-icon>Delete</button><span class="grow"></span>
      <button class="pill" data-a="dz-replay" data-id="${esc(id)}"><ha-icon icon="mdi:replay"></ha-icon>Play again</button><button class="pill primary" data-a="close">Close</button></div>`, true);
    this._playInDialog(doodle);
    clearTimeout(this._dzAutoClose);
    if (popup) {
      const secs = Number(this._config.doodle_popup_seconds) || 30;
      this._dzAutoClose = setTimeout(() => { if (this._form?.type === "doodle" && this._form.id === id) this._closeDialog(); }, secs * 1000);
    }
  }

  /** Play a doodle back stroke by stroke in the open dialog. */
  _playInDialog(doodle) {
    const canvas = this._dlgRoot()?.querySelector(".dz-play");
    if (!canvas || !doodle) return;
    const r = canvas.getBoundingClientRect();
    const dpr = window.devicePixelRatio || 1;
    const W = r.width, H = Math.min(window.innerHeight * 0.62, W / (doodle.aspect || 1.33));
    canvas.style.height = `${H}px`;
    canvas.width = Math.round(W * dpr);
    canvas.height = Math.round(H * dpr);
    const ctx = canvas.getContext("2d");
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    const total = doodlePoints(doodle.strokes);
    const duration = Math.min(6000, Math.max(1500, total * 6));
    const t0 = performance.now();
    cancelAnimationFrame(this._dzAnim);
    const frame = (t) => {
      const k = Math.min(1, (t - t0) / duration);
      renderDoodle(ctx, doodle, W, H, Math.ceil(total * k));
      if (k < 1 && canvas.isConnected) this._dzAnim = requestAnimationFrame(frame);
    };
    this._dzAnim = requestAnimationFrame(frame);
  }

  /* ---------- interaction ---------- */

  _onClick(e) {
    if (this._suppressClick) {
      this._suppressClick = false;
      return;
    }
    const el = e.composedPath().find((n) => n.dataset?.a);
    if (this._vmenu && el?.dataset.a !== "vmenu" && !e.composedPath().some((n) => n.classList?.contains("vmenu"))) {
      this._vmenu = false; // click outside the view menu closes it
      this._renderHeader();
      if (!el) return;
    }
    if (!el) return;
    const a = el.dataset.a;
    const d = el.dataset;
    e.stopPropagation();
    switch (a) {
      case "tab":
        this._tab = d.tab; this._sel.clear(); this._selecting = false; this._render();
        if (d.tab === "overview") this._fetch(); // its range includes today
        break;
      case "ov-list": this._listId = d.id; this._tab = "lists"; this._render(); break;
      case "ov-lsel": this._ovListId = d.id; this._renderBody(); break;
      case "ov-dz": this._ovFlip(Number(d.v)); break;
      case "view": this._view = d.view; this._tab = "calendar"; this._vmenu = false; this._render(); break;
      case "vmenu": this._vmenu = !this._vmenu; this._renderHeader(); break;
      case "goto-chores": this._tab = "chores"; this._choreMode = "chores"; this._cursor = houseTime(); this._render(); this._fetch(); break;
      case "chore-mode": this._choreMode = d.v; this._renderBody(); this._renderRail(); break;
      case "redeem": this._redeem(d.id, d.member, e); break;
      case "edit-reward": this._guard("rewards").then((ok) => ok && this._openReward(this._data.rewards.find((r) => r.id === d.id))); break;
      case "undo-redeem":
        this._guard("rewards").then((ok) => ok && confirm("Undo this redemption? The stars go back.") && this._call("reward/undo", { id: d.id }).catch(() => {}));
        break;
      case "lock-now": this._lockNow(); break;
      case "prev": case "next": this._move(a === "next" ? 1 : -1); break;
      case "today": this._cursor = houseTime(); this._fetch(); this._render(); break;
      case "filter": {
        if (this._kid() && !String(d.id).startsWith("src:")) break; // a kid's calendar is set by their limits
        this._hidden.has(d.id) ? this._hidden.delete(d.id) : this._hidden.add(d.id);
        try { localStorage.setItem(this._storeKey(), JSON.stringify([...this._hidden])); } catch { /* ignore */ }
        this._render();
        break;
      }
      case "select": this._selecting = !this._selecting; if (!this._selecting) this._sel.clear(); this._render(); break;
      case "clear-sel": this._sel.clear(); this._selecting = false; this._render(); break;
      case "add-selected": this._openEvent({ days: [...this._sel].sort() }); break;
      case "day": {
        if (this._selecting) {
          this._sel.has(d.day) ? this._sel.delete(d.day) : this._sel.add(d.day);
          this._renderBody();
        } else if (this._cv() === "month" || this._cv() === "schedule") this._openDay(d.day);
        else this._openEvent({ days: [d.day] });
        break;
      }
      case "slot": {
        const rect = el.getBoundingClientRect();
        const grid = this.shadowRoot.querySelector(".dgrid");
        const h0 = Number(grid?.dataset.h0 || 0), h1 = Number(grid?.dataset.h1 || 24);
        const mins = Math.min((h1 - h0) * 60 - 30, Math.max(0, Math.floor((((e.clientY - rect.top) / rect.height) * (h1 - h0) * 60) / 30) * 30));
        const day = parseYmd(d.day || ymd(this._cursor));
        if (this._selecting) { this._sel.has(ymd(day)) ? this._sel.delete(ymd(day)) : this._sel.add(ymd(day)); this._renderBody(); break; }
        const start = new Date(day.getFullYear(), day.getMonth(), day.getDate(), h0, mins);
        const member = d.member && d.member !== "_family" ? [d.member] : [];
        this._openEvent({ days: [ymd(start)], time: `${pad(start.getHours())}:${pad(start.getMinutes())}`, members: member });
        break;
      }
      case "event": this._openDetails(this._events[Number(d.i)]); break;
      case "edit-break": {
        const b = (this._data?.breaks || []).find((x) => x.id === d.id);
        if (b) this._guard("chores").then((ok) => ok && this._openBreak(b));
        break;
      }
      case "fab":
        if (this._tab === "doodles") { this._askSender(); break; }
        if (this._tab === "chores" && this._choreMode === "rewards") this._guard("rewards").then((ok) => ok && this._openReward());
        else if (this._tab === "chores") this._guard("chores").then((ok) => ok && this._openChore());
        else this._openEvent({ days: this._sel.size ? [...this._sel].sort() : [ymd(this._cursor)] });
        break;
      case "chore": this._toggleChore(d.id, e, d.day); break;
      case "edit-chore": this._guard("chores").then((ok) => ok && this._openChore(this._data.chores.find((c) => c.id === d.id))); break;
      case "list": this._listId = d.id; this._renderBody(); break;
      case "edit-list": this._openListDialog(this._todoAll().find((x) => x.entity === d.id)); break;
      case "item-toggle": {
        const list = d.list || this._listId;
        const it = (this._todoItems?.[list] || []).find((i) => i.uid === d.id);
        if (!it) break;
        it.status = it.status === "completed" ? "needs_action" : "completed";
        this._renderBody();
        this._todoCall("update_item", { item: it.uid, status: it.status }, list);
        break;
      }
      case "item-who": this._openItemWho(d.list || this._listId, d.id); break;
      case "item-del": this._todoCall("remove_item", { item: [d.id] }); break;
      case "clear-done": this._todoCall("remove_completed_items", {}); break;
      case "meal": this._openMeal(d.day, d.slot); break;
      case "dz-type": this._dzState().type = d.v; this._renderBody(); break;
      case "dz-size": this._dzState().size = Number(d.v); this._renderBody(); break;
      case "dz-color": this._dzState().color = d.v; if (this._dzState().type === "rainbow") this._dzState().type = "pen"; this._renderBody(); break;
      case "dz-paper": this._dzState().bg = d.v; this._renderBody(); break;
      case "dz-by": this._dzState().by = this._dzState().by === d.id ? "" : d.id; this._renderBody(); break;
      case "dz-undo": { const z = this._dzState(); if (z.strokes.length) { z.redo.push(z.strokes.pop()); this._renderBody(); } break; }
      case "dz-redo": { const z = this._dzState(); if (z.redo.length) { z.strokes.push(z.redo.pop()); this._renderBody(); } break; }
      case "dz-reset": { const z = this._dzState(); if (z.strokes.length && confirm("Clear the drawing?")) { z.strokes = []; z.redo = []; this._renderBody(); } break; }
      case "dz-send": this._askSender(); break;
      case "dz-play": this._openDoodle(d.id); break;
      case "settings": this._guard("settings").then((ok) => ok && this._openSettings()); break;
      case "more": this._moreInfo(d.entity); break;
      default: this._onDialogAction(a, el, e);
    }
  }

  _onKey(e) {
    if (e.key === "Escape" && this._dlg) this._closeDialog();
  }

  _onChange() {}

  _move(dir) {
    const c = this._cursor;
    const cal = this._tab === "calendar" || this._tab === "overview";
    const v = this._cv();
    if (cal && v === "month") this._cursor = new Date(c.getFullYear(), c.getMonth() + dir, 1);
    else if ((cal && v === "day") || this._tab === "chores") this._cursor = addDays(c, dir);
    else if (cal && v === "schedule") this._cursor = addDays(c, dir * (Number(this._config.schedule_days) || 14));
    else this._cursor = addDays(c, dir * 7);
    this._render();
    this._fetch();
  }

  _moreInfo(entityId) {
    this.dispatchEvent(new CustomEvent("hass-more-info", { bubbles: true, composed: true, detail: { entityId } }));
  }

  _toast(msg, ms = 4000) {
    const t = this.shadowRoot.querySelector(".toast");
    if (!t) return;
    t.textContent = msg;
    t.classList.add("on");
    clearTimeout(this._toastTimer);
    this._toastTimer = setTimeout(() => t.classList.remove("on"), ms);
  }

  /* drag across month days (mouse) to pick a range */
  _startDrag(e) {
    if (e.pointerType !== "mouse" || e.button !== 0 || this._tab !== "calendar" || this._view !== "month") return;
    const path = e.composedPath();
    if (path.some((n) => n.classList?.contains("chip"))) return;
    const cell = path.find((n) => n.classList?.contains("cell"));
    if (!cell) return;
    this._drag = { from: cell.dataset.day, to: cell.dataset.day, moved: false };
  }
  _moveDrag(e) {
    if (!this._drag) return;
    const cell = this.shadowRoot.elementFromPoint(e.clientX, e.clientY)?.closest?.(".cell");
    if (!cell || cell.dataset.day === this._drag.to) return;
    this._drag.to = cell.dataset.day;
    this._drag.moved = true;
    const days = new Set(daysBetween(this._drag.from, this._drag.to));
    this.shadowRoot.querySelectorAll(".cell").forEach((c) => c.classList.toggle("drag", days.has(c.dataset.day)));
  }
  _endDrag() {
    const d = this._drag;
    this._drag = null;
    if (!d?.moved) return;
    this._suppressClick = true;
    setTimeout(() => (this._suppressClick = false), 50);
    this.shadowRoot.querySelectorAll(".cell.drag").forEach((c) => c.classList.remove("drag"));
    this._openEvent({ days: daysBetween(d.from, d.to) });
  }

  async _toggleChore(id, e, dayKey = "") {
    const day = dayKey || ymd(this._cursor);
    const comp = (this._data.completions[day] ||= {});
    const nowDone = comp[id] === undefined;
    if (!nowDone && !(await this._guard("chore_undo"))) return;
    const chore = this._data.chores.find((c) => c.id === id);
    if (nowDone) comp[id] = chore?.member || "";
    else delete comp[id];
    this._renderBody();
    if (nowDone) this._confetti(e);
    this._call("chore/toggle", { id, date: day, done: nowDone }).catch(() => {});
  }

  _confetti(e) {
    const host = this.shadowRoot.querySelector(".fc");
    const r = host.getBoundingClientRect();
    const x = e.clientX - r.left, y = e.clientY - r.top;
    const t = this._theme();
    const colors = [t.accent, t.accent2, "#ffd34d", "#4fd1a5", "#f2709c"];
    for (let i = 0; i < 18; i++) {
      const p = document.createElement("span");
      p.className = "conf";
      const ang = (Math.PI * 2 * i) / 18;
      p.style.cssText = `left:${x}px;top:${y}px;background:${colors[i % colors.length]};--dx:${Math.cos(ang) * (40 + (i % 3) * 25)}px;--dy:${Math.sin(ang) * (40 + (i % 4) * 20) - 30}px`;
      host.appendChild(p);
      setTimeout(() => p.remove(), 900);
    }
  }

  /* ------------------------------------------------------------------ */
  /* Dialogs (rendered in document.body so card_mod/backdrop-filter     */
  /* on ha-card can't trap position:fixed)                              */
  /* ------------------------------------------------------------------ */

  _showDialog(html, wide = false) {
    if (!this._dlgHost) {
      this._dlgHost = document.createElement("div");
      this._dlgHost.className = "fc-dialog-host";
      const sr = this._dlgHost.attachShadow({ mode: "open" });
      sr.innerHTML = `<style>${STYLE}${DIALOG_STYLE}${this._config.look === "dusk" ? DUSK_STYLE : ""}</style><div class="scrim"><div class="dlg" role="dialog" aria-modal="true"></div></div>`;
      sr.addEventListener("click", (e) => {
        if (e.target.classList?.contains("scrim")) return this._closeDialog();
        this._onClick(e);
      });
      sr.addEventListener("submit", (e) => { e.preventDefault(); this._onDialogAction("submit", e.target, e); });
      sr.addEventListener("change", (e) => this._onDialogChange(e));
      // phones: bring the field being typed in into view once the keyboard is up
      sr.addEventListener("focusin", (e) => {
        if (!e.target.matches?.("input, textarea, select")) return;
        setTimeout(() => e.target.scrollIntoView?.({ block: "center", behavior: "smooth" }), 350);
      });
      // the scrim follows the visible area, so the sheet sits above the keyboard
      this._vv = () => this._fitViewport();
      window.visualViewport?.addEventListener("resize", this._vv);
      window.visualViewport?.addEventListener("scroll", this._vv);
      sr.addEventListener("keydown", (e) => {
        if (e.key === "Escape") return this._closeDialog();
        if (this._form?.type === "pin" && !e.target.matches?.("input")) {
          if (/^\d$/.test(e.key)) this._pinKey(e.key);
          else if (e.key === "Backspace") this._pinKey("back");
          else if (e.key === "Enter") this._pinKey("ok");
        }
      });
      document.body.appendChild(this._dlgHost);
    }
    const t = this._theme();
    const sr = this._dlgHost.shadowRoot;
    const dlg = sr.querySelector(".dlg");
    sr.querySelector(".scrim").style.cssText = `--fc-accent:${t.accent};--fc-accent2:${t.accent2}`;
    this._fitViewport();
    dlg.classList.toggle("wide", wide);
    dlg.innerHTML = html;
    this._dlg = dlg;
    const focus = dlg.querySelector("[autofocus]");
    // no automatic focus on touch screens: it would pop up the keyboard over the form
    const touch = window.matchMedia?.("(pointer: coarse)").matches;
    if (focus && !this._dlgFocused && !touch) { focus.focus(); this._dlgFocused = true; }
  }

  _fitViewport() {
    const vv = window.visualViewport;
    const scrim = this._dlgHost?.shadowRoot.querySelector(".scrim");
    if (!vv || !scrim) return;
    scrim.style.top = `${vv.offsetTop}px`;
    scrim.style.height = `${vv.height}px`;
    scrim.style.bottom = "auto";
  }

  _closeDialog() {
    if (this._vv) {
      window.visualViewport?.removeEventListener("resize", this._vv);
      window.visualViewport?.removeEventListener("scroll", this._vv);
      this._vv = null;
    }
    if (this._pinResolve) {
      const resolve = this._pinResolve;
      this._pinResolve = null;
      resolve(false);
    }
    this._dlgHost?.remove();
    this._dlgHost = null;
    this._dlg = null;
    this._form = null;
    this._dlgFocused = false;
  }

  _dlgRoot() {
    return this._dlgHost?.shadowRoot;
  }

  /** Copy every named input of the open dialog into this._form. */
  _readForm() {
    const root = this._dlgRoot();
    if (!root || !this._form) return this._form;
    root.querySelectorAll("[name]").forEach((el) => {
      if (el.type === "radio") { if (el.checked) this._form[el.name] = el.value; } else this._form[el.name] = el.type === "checkbox" ? el.checked : el.value;
    });
    return this._form;
  }

  /** Keep typed member fields when the member form re-renders. */
  _keepMember() {
    const f = this._readForm();
    Object.assign(f.edit, { name: f.m_name ?? f.edit.name, emoji: f.m_emoji ?? f.edit.emoji, person: f.m_person ?? f.edit.person, birthday: f.m_birthday ?? f.edit.birthday, kid: f.m_kid ?? f.edit.kid });
    const lim = this._readLimits();
    if (lim) f.edit.limits = lim;
  }

  /** Keep typed calendar fields when the calendar form re-renders. */
  _keepSrc() {
    const f = this._readForm();
    Object.assign(f.src, { name: f.s_name ?? f.src.name, entity: f.s_entity || f.src.entity, show: f.s_show === undefined ? f.src.show : !!f.s_show, breaks: f.s_breaks === undefined ? f.src.breaks : !!f.s_breaks });
  }

  _head(title, extra = "") {
    return `<div class="dh"><h3>${esc(title)}</h3>${extra}<button class="ib" data-a="close" title="Close"><ha-icon icon="mdi:close"></ha-icon></button></div>`;
  }

  _onDialogChange(e) {
    const name = e.target.name;
    if (!this._form) return;
    if (name === "m_person" && this._form.edit) {
      // tick the phones signed in with that person's account
      this._keepMember();
      const theirs = this._personPhones(this._form.edit.person);
      this._form.edit.phones = [...new Set([...(this._form.edit.phones || []), ...theirs])];
      this._renderForm();
      return;
    }
    if (name === "m_kid" && this._form.edit) {
      // show or hide the kid's limits
      this._keepMember();
      this._renderForm();
      return;
    }
    if (name === "m_photo" && this._form.edit) {
      const file = e.target.files?.[0];
      if (!file) return;
      this._keepMember();
      squarePhoto(file).then((url) => {
        if (!this._form?.edit) return;
        this._form.edit.photoNew = url;
        this._renderForm();
      }).catch(() => this._toast("That picture can't be opened. Try a JPEG or PNG."));
      return;
    }
    if (name?.startsWith("ph_") && this._form.edit) {
      const root = this._dlgRoot();
      this._form.edit.phones = [...root.querySelectorAll('input[name^="ph_"]')].filter((el) => el.checked).map((el) => el.name.slice(3));
      return;
    }
    if (name === "mm_mode") {
      const meal_mode = this._dlgRoot().querySelector('[name="mm_mode"]')?.value || "day";
      this._data.settings = { ...this._data.settings, meal_mode };
      this._call("settings/save", { settings: { meal_mode } }).then(() => this._renderForm()).catch(() => {});
      return;
    }
    if (name === "cm_sync" || name === "cm_slot") {
      const root = this._dlgRoot();
      const cookidoo_meals = {
        sync: !!root.querySelector('[name="cm_sync"]')?.checked,
        slot: root.querySelector('[name="cm_slot"]')?.value || "dinner",
        slots: this._config.meal_slots.map((x) => x.toLowerCase()),
      };
      this._data.settings = { ...this._data.settings, cookidoo_meals };
      this._call("settings/save", { settings: { cookidoo_meals } }).then(() => this._renderForm()).catch(() => {});
      return;
    }
    if (name?.startsWith("cn_p_") || name === "cn_every") {
      const root = this._dlgRoot();
      const chore_notify = {
        parents: [...root.querySelectorAll('input[name^="cn_p_"]')].filter((el) => el.checked).map((el) => el.name.slice(5)),
        every: Number(root.querySelector('[name="cn_every"]')?.value || 60),
      };
      this._data.settings = { ...this._data.settings, chore_notify };
      this._call("settings/save", { settings: { chore_notify } }).then(() => this._renderForm()).catch(() => {});
      return;
    }
    if (name?.startsWith("dn_")) {
      this._saveDoodleNotify();
      return;
    }
    if (name?.startsWith("sc_")) {
      // Settings → Home screen / Overview
      const root = this._dlgRoot();
      const val = (n, fallback) => root.querySelector(`[name="${n}"]`)?.value ?? fallback;
      const cur = this._screenFull();
      this._saveScreen({
        ...cur,
        home: val("sc_home", cur.home),
        idle: Number(val("sc_idle", cur.idle)),
        ov_view: val("sc_ov_view", cur.ov_view),
        ov_doodles: Number(val("sc_ov_doodles", cur.ov_doodles)),
        ov_widgets: root.querySelector('input[name^="sc_w_"]') ? OV_WIDGETS.map(([k]) => k).filter((k) => root.querySelector(`[name="sc_w_${k}"]`)?.checked) : cur.ov_widgets,
        bell_entity: val("sc_bell_entity", cur.bell_entity),
        bell_state: val("sc_bell_state", cur.bell_state),
        bell_camera: val("sc_bell_camera", cur.bell_camera),
        bell_hold: Number(val("sc_bell_hold", cur.bell_hold)),
        bell_still: val("sc_bell_still", cur.bell_still),
        bell_sound: root.querySelector('[name="sc_bell_sound"]') ? root.querySelector('[name="sc_bell_sound"]').checked : cur.bell_sound,
        bell_actions: name === "sc_bell_add" && e.target.value && !cur.bell_actions.includes(e.target.value) ? [...cur.bell_actions, e.target.value] : cur.bell_actions,
        ov_lists: root.querySelector('input[name^="sc_l_"]')
          ? [...root.querySelectorAll('input[name^="sc_l_"]')].filter((el) => el.checked).map((el) => el.name.slice(5))
          : cur.ov_lists,
      });
      this._ovPlayed = null;
      return;
    }
    if (name?.startsWith("lock_") && !this._form.pinEdit) {
      // which features the PIN protects (Settings is always protected)
      const root = this._dlgRoot();
      const locked = Object.keys(LOCK_LABELS).filter((k) => root.querySelector(`[name=lock_${k}]`)?.checked);
      this._call("pin/set", { locked }).then(() => setTimeout(() => this._renderForm(), 400)).catch(() => {});
      return;
    }
    if (name === "family_cal") {
      const entity = e.target.value;
      this._call("settings/save", { settings: { family_calendar: entity } })
        .then(() => { this._extKey = ""; this._lastTarget = undefined; setTimeout(() => this._renderForm(), 400); })
        .catch(() => {});
      return;
    }
    if (["all_day", "freq", "kind", "ctype", "span"].includes(name)) {
      this._readForm();
      this._renderForm();
    } else if (name === "sdate" && this._form.type === "event") {
      // keep the end on/after the start
      const prev = this._form.sdate;
      this._readForm();
      const shift = dayDiff(parseYmd(prev), parseYmd(this._form.sdate));
      if (shift && this._form.edate) this._form.edate = ymd(addDays(parseYmd(this._form.edate), shift));
      this._renderForm();
    }
  }

  _renderForm() {
    const f = this._form;
    if (!f) return;
    ({ event: () => this._eventForm(), chore: () => this._choreForm(), settings: () => this._settingsForm(), reward: () => this._rewardForm(), pin: () => this._pinForm() })[f.type]?.();
  }

  async _onDialogAction(a, el, e) {
    const d = el.dataset || {};
    const f = this._form;
    if (a.startsWith("meal-")) return this._mealAction(a, el);
    switch (a) {
      case "close": this._closeDialog(); return;
      case "pick-member": {
        this._readForm();
        if (f.type === "chore" && !d.id) f.members = [];
        else if (d.id === "_family") f.members = []; // Family = everyone: clears the single picks
        else f.members = f.members.includes(d.id) ? f.members.filter((x) => x !== d.id) : [...f.members, d.id];
        this._renderForm();
        return;
      }
      case "pick-emoji": this._readForm(); f.emoji = d.v; f.emojiOpen = false; this._renderForm(); return;
      case "emoji-toggle": this._readForm(); f.emojiOpen = !f.emojiOpen; this._renderForm(); return;
      case "pick-color": this._readForm(); f.color = d.v; this._renderForm(); return;
      case "pick-target": this._readForm(); f.target = d.v; f.targetManual = true; this._renderForm(); return;
      case "target-auto": this._readForm(); f.targetManual = false; this._renderForm(); return;
      case "pick-day": {
        this._readForm();
        const n = Number(d.v);
        f.days = f.days.includes(n) ? f.days.filter((x) => x !== n) : [...f.days, n];
        this._renderForm();
        return;
      }
      case "pick-stars": this._readForm(); f.stars = Number(d.v); this._renderForm(); return;
      case "save-event": return this._saveEvent();
      case "ev-kind": {
        this._readForm();
        f.kind = d.v;
        if (f.kind && f.edate < f.sdate) f.edate = f.sdate;
        this._renderForm();
        return;
      }
      case "delete-break":
        if (!confirm(`Delete "${f.title}"?`)) return;
        await this._call("break/delete", { id: f.breakId }).catch(() => {});
        this._closeDialog();
        return;
      case "delete-event": return this._deleteEvent();
      case "scope": return this._applyScope(d.v);
      case "edit-event": this._openEvent({ edit: this._events[Number(d.i)] }); return;
      case "add-on-day": this._openEvent({ days: [d.day] }); return;
      case "goto-day": this._closeDialog(); this._cursor = parseYmd(d.day); this._view = "day"; this._tab = "calendar"; this._render(); this._fetch(); return;
      case "dup-event": {
        const ev = this._events[Number(d.i)];
        this._openEvent({ edit: { ...ev, id: undefined, occurrence: null, rrule: null, readonly: false, src: undefined, copies: undefined, group: "" } });
        return;
      }
      case "save-chore": return this._saveChore();
      case "reward-stars": this._readForm(); f.stars = Number(d.v); this._renderForm(); return;
      case "save-reward": {
        this._readForm();
        if (!String(f.title).trim()) return this._formError("Please name the reward.");
        try {
          await this._call("reward/save", { reward: { id: f.id, title: f.title.trim(), emoji: f.emoji, stars: Number(f.stars) || 10, members: f.members } });
          this._closeDialog();
        } catch (err) { this._formError(err?.message || String(err)); }
        return;
      }
      case "delete-reward":
        if (!confirm(`Delete the reward "${f.title}"?`)) return;
        await this._call("reward/delete", { id: f.id }).catch(() => {});
        this._closeDialog();
        return;
      case "delete-chore": {
        const ids = Object.values(f.byMember || {});
        if (!confirm(ids.length > 1 ? `Delete the chore "${f.title}" for all ${ids.length} people?` : `Delete the chore "${f.title}"?`)) return;
        for (const id of ids.length ? ids : [f.id]) await this._call("chore/delete", { id }).catch(() => {});
        this._closeDialog();
        return;
      }
      case "edit-member": {
        this._readForm();
        const cals = this._allSources().filter((x) => (x.members || []).includes(d.id)).map((x) => x.entity);
        f.edit = { ...this._member(d.id), cals, phones: [...(this._member(d.id)?.phones || [])] };
        this._renderForm();
        return;
      }
      case "new-member": this._readForm(); f.edit = { name: "", color: COLORS[this._members().length % COLORS.length], emoji: "", person: "", birthday: "", cals: [], phones: [] }; this._renderForm(); return;
      case "member-cal": {
        this._keepMember();
        f.edit.cals = f.edit.cals.includes(d.id) ? f.edit.cals.filter((x) => x !== d.id) : [...f.edit.cals, d.id];
        this._renderForm();
        return;
      }
      case "cancel-member": f.edit = null; this._renderForm(); return;
      case "member-color": this._keepMember(); f.edit.color = d.v; this._renderForm(); return;
      case "member-photo-del": this._keepMember(); f.edit.photoNew = ""; this._renderForm(); return;
      case "save-member": {
        this._readForm();
        const { cals, photo, photoNew, ...rest } = f.edit;
        const m = { ...rest, ...(photoNew !== undefined ? { photo: photoNew } : {}), name: f.m_name, emoji: f.m_emoji, person: f.m_person, birthday: f.m_birthday, kid: !!f.m_kid, ...(f.m_kid ? { limits: this._readLimits() || f.edit.limits || {} } : {}), calendars: cals, phones: f.edit.phones || [] };
        // first phone added: remember this dashboard page as the one notifications open
        if ((f.edit.phones || []).length && !this._data?.settings?.doodle_notify?.url) {
          this._call("settings/save", { settings: { doodle_notify: { targets: [], url: window.location.pathname } } }).catch(() => {});
        }
        try { await this._call("member/save", { member: m }); f.edit = null; this._holCache = null; this._extKey = ""; } catch { return; }
        setTimeout(() => this._renderForm(), 400);
        return;
      }
      case "delete-member": {
        const m = this._member(d.id);
        if (!m || !confirm(`Remove ${m.name}? Their events stay, without ${m.name}.`)) return;
        await this._call("member/delete", { id: d.id }).catch(() => {});
        setTimeout(() => this._renderForm(), 400);
        return;
      }
      case "set-page": this._form.page = d.v || ""; this._renderForm(); return;
      case "chores-test": {
        const m = this._member(this._dlgRoot()?.querySelector('[name="cn_test"]')?.value || "");
        if (!m) return;
        try {
          const res = await this._call("chores/test", { member: m.id });
          this._toast(res?.sent ? `Test sent to ${m.name}'s ${res.sent === 1 ? "phone" : `${res.sent} phones`} 📲` : "Nothing sent: check the phones in Family → their settings.");
        } catch { /* toast shown */ }
        return;
      }
      case "bell-test": this._dingDong(); return;
      case "list-remind": {
        const form = this._dlgRoot()?.querySelector('form[data-form="list"]');
        const x = this._form?.list;
        if (!form || !x) return;
        const { zones, notify } = this._remindForm(form);
        try {
          await this._call("todo/save", { list: { entity: x.entity, name: form.querySelector("[name=name]").value, icon: form.querySelector("[name=icon]").value, hidden: !form.querySelector("[name=show]").checked, people: form.querySelector("[name=people]").checked, zones, notify } });
          const member = this._member(this._dlgRoot().querySelector('[name="rt_member"]')?.value || "");
          if (!member) return this._toast("Link a phone to a family member first (Settings → Family → their settings → Phones).");
          const res = await this._call("todo/remind", { entity: x.entity, member: member.id });
          this._toast(res?.sent ? `Test sent to ${member.name}'s ${res.sent === 1 ? "phone" : `${res.sent} phones`} 📲` : `Nothing sent: ${this._todoName(x)} has no open items${(x.people || this._listPeople(x)) ? ` for ${member.name}` : ""}.`);
        } catch { /* toast shown */ }
        return;
      }
      case "bell-act-del": {
        const cur = this._screenFull();
        return this._saveScreen({ ...cur, bell_actions: cur.bell_actions.filter((x) => x !== d.id) });
      }
      case "menu-move": {
        const cur = this._screenFull();
        const i = cur.tabs.indexOf(d.id), j = i + Number(d.dir);
        if (i < 0 || j < 0 || j >= cur.tabs.length) return;
        [cur.tabs[i], cur.tabs[j]] = [cur.tabs[j], cur.tabs[i]];
        return this._saveScreen(cur);
      }
      case "menu-hide": {
        const cur = this._screenFull();
        const hidden = new Set(cur.hidden);
        hidden.has(d.id) ? hidden.delete(d.id) : hidden.add(d.id);
        if (cur.tabs.every((t) => hidden.has(t))) return this._toast("Keep at least one page in the menu");
        cur.hidden = [...hidden];
        return this._saveScreen(cur);
      }
      case "move-member": {
        const ids = this._members().map((m) => m.id);
        const i = ids.indexOf(d.id), j = i + Number(d.dir);
        if (j < 0 || j >= ids.length) return;
        [ids[i], ids[j]] = [ids[j], ids[i]];
        this._data.members.sort((x, y) => ids.indexOf(x.id) - ids.indexOf(y.id));
        this._renderForm();
        this._render();
        this._call("member/reorder", { ids }).catch(() => {});
        return;
      }
      case "new-src": this._readForm(); f.src = { isNew: true, entity: "", name: "", color: "", members: [] }; this._renderForm(); return;
      case "edit-src": this._readForm(); f.src = { ...this._allSources().find((x) => x.entity === d.id) }; f.src.members = [...(f.src.members || [])]; this._renderForm(); return;
      case "src-member": {
        this._keepSrc();
        f.src.members = f.src.members.includes(d.id) ? f.src.members.filter((x) => x !== d.id) : [...f.src.members, d.id];
        this._renderForm();
        return;
      }
      case "cancel-src": f.src = null; this._renderForm(); return;
      case "toggle-src": {
        const x = this._allSources().find((y) => y.entity === d.id);
        if (!x) return;
        x.show = !x.show;
        (this._data.sources ||= []).splice(0, this._data.sources.length, ...this._data.sources.filter((y) => y.entity !== x.entity), { ...x });
        this._renderForm();
        this._render();
        this._call("source/save", { source: { entity: x.entity, name: x.name, color: x.color, members: x.members || [], show: x.show } }).catch(() => {});
        this._extKey = "";
        return;
      }
      case "src-color": this._keepSrc(); f.src.color = d.v; this._renderForm(); return;
      case "save-src": {
        this._readForm();
        const src = { entity: f.src.isNew ? f.s_entity : f.src.entity, name: f.s_name, color: f.src.color, members: f.src.members || [], show: f.s_show === undefined ? !!f.src.show : !!f.s_show, breaks: f.s_breaks === undefined ? !!f.src.breaks : !!f.s_breaks };
        if (!src.entity) return;
        try { await this._call("source/save", { source: src }); f.src = null; this._extKey = ""; } catch { return; }
        setTimeout(() => this._renderForm(), 400);
        return;
      }
      case "delete-src": {
        if (!confirm(`Reset ${this._srcName(f.src)} to its own name and an automatic color?`)) return;
        await this._call("source/delete", { entity: f.src.entity }).catch(() => {});
        f.src = null;
        this._extKey = "";
        setTimeout(() => this._renderForm(), 400);
        return;
      }
      case "submit": return this._submit(el);
      case "dn-here": e.preventDefault?.(); return this._saveDoodleNotify(window.location.pathname);
      case "dz-send-as": return this._askRecipient(d.id);
      case "iw-toggle": {
        el.classList.toggle("on");
        this._saveItemWho([...this._dlgRoot().querySelectorAll(".sender.on")].map((b) => b.dataset.id));
        return;
      }
      case "iw-none":
        this._dlgRoot().querySelectorAll(".sender.on").forEach((b) => b.classList.remove("on"));
        this._saveItemWho([]);
        return this._closeDialog();
      case "dz-send-to": {
        const from = this._form?.from || "";
        this._closeDialog();
        return this._sendDoodle(from, d.id);
      }
      case "pin-key": return this._pinKey(d.v);
      case "pin-new": this._readForm(); f.pinEdit = { mode: this._lockSettings().pin_set ? "change" : "new", locked: [...(this._lockSettings().locked?.length ? this._lockSettings().locked : LOCK_DEFAULT)] }; this._renderForm(); return;
      case "pin-cancel": f.pinEdit = null; this._renderForm(); return;
      case "pin-save": {
        this._readForm();
        const p1 = String(f.p1 || ""), p2 = String(f.p2 || "");
        if (!/^\d{4,8}$/.test(p1)) return this._formError("The PIN must be 4 to 8 digits.");
        if (p1 !== p2) return this._formError("The two PINs don't match.");
        const locked = f.pinEdit.mode === "new" ? Object.keys(LOCK_LABELS).filter((k) => f[`lock_${k}`]) : undefined;
        try {
          await this._call("pin/set", { pin: p1, ...(locked ? { locked } : {}) });
          // unlock with the new PIN right away, so Settings stays open
          const res = await this._hass.callWS({ type: `${WS}/action`, action: "pin/unlock", data: { pin: p1 } });
          this._unlockTok = res.result.token;
          this._unlockUntil = Date.now() + res.result.seconds * 1000 - 5000;
          f.pinEdit = null;
          this._toast("Parent PIN saved 🔒");
          setTimeout(() => { this._renderForm(); this._renderHeader(); }, 400);
        } catch (err) { if (err?.code !== "locked") this._formError(err?.message || String(err)); }
        return;
      }
      case "pin-remove":
        if (!confirm("Remove the parent PIN? Everything will be unlocked.")) return;
        await this._call("pin/set", { pin: "" }).catch(() => {});
        this._unlockTok = null;
        setTimeout(() => { this._renderForm(); this._renderHeader(); }, 400);
        return;
      case "dz-replay": return this._playInDialog(this._dzCache?.[d.id]);
      case "dz-delete": {
        if (!(await this._guard("doodles")) || !confirm("Delete this doodle?")) return;
        await this._call("doodle/delete", { id: d.id }).catch(() => {});
        this._closeDialog();
        return;
      }
      case "toggle-list": {
        const x = this._todoAll().find((y) => y.entity === d.id);
        if (!x) return;
        await this._call("todo/save", { list: { entity: x.entity, name: x.name, icon: x.icon, hidden: !x.hidden } }).catch(() => {});
        setTimeout(() => this._renderForm(), 300);
        return;
      }
      case "move-family": return this._moveFamilyEvents();
      case "reset-list":
        await this._call("todo/delete", { entity: f.list.entity }).catch(() => {});
        this._closeDialog();
        return;
    }
  }

  _remindForm(form) {
    const ticked = (prefix) => [...form.querySelectorAll(`input[name^="${prefix}"]`)].filter((el) => el.checked).map((el) => el.name.slice(prefix.length));
    return { zones: ticked("z_"), notify: ticked("n_") };
  }

  async _submit(form) {
    // Forms: card "add item" (in the card), dialog "meal", dialog "list".
    const kind = form.dataset.form;
    if (kind === "meal-search") {
      const m = this._meal;
      m.query = form.querySelector("[name=q]").value.trim();
      if (!m.query) return;
      m.busy = "search";
      m.msg = "";
      this._renderMeal();
      try { m.results = (await this._ws("recipes/search", { query: m.query })).recipes; } catch (err) { m.results = []; m.msg = err?.message || String(err); }
      m.busy = "";
      this._renderMeal();
      return;
    }
    if (kind === "meal") {
      const text = form.querySelector("[name=text]").value;
      await this._call("meal/set", { date: this._form.day, slot: this._form.slot.toLowerCase(), text }).catch(() => {});
      this._closeDialog();
    } else if (kind === "list") {
      const x = this._form.list;
      const name = form.querySelector("[name=name]").value;
      const icon = form.querySelector("[name=icon]").value;
      const hidden = !form.querySelector("[name=show]").checked;
      const people = form.querySelector("[name=people]").checked;
      const { zones, notify } = this._remindForm(form);
      try {
        await this._call("todo/save", { list: { entity: x.entity, name, icon, hidden, people, zones, notify } });
        this._closeDialog();
        if (this._form?.type === "settings") this._renderForm();
      } catch { /* toast shown */ }
    }
  }

  /* ---------- day sheet ---------- */

  _openDay(day) {
    const d = parseYmd(day);
    const evs = this._eventsOn(day);
    const hol = this._holidays(day);
    const html = this._head(this._fmt(d, { weekday: "long", month: "long", day: "numeric" }))
      + `<div class="db">${hol.map((h) => `<div class="hol big${h.brk ? " brk" : ""}"${this._brkAttr(h)}>${esc(h.emoji)} ${esc(h.name)}</div>`).join("")}
        ${evs.map((ev) => {
          const color = this._color(ev);
          const when = ev.all_day ? "All day" : `${this._time(parseWhen(ev.start))} – ${this._time(parseWhen(ev.end))}`;
          return `<div class="srow" style="--c:${esc(color)}" data-a="edit-event" data-i="${ev._i}"><i style="${esc(this._stripes(ev, 100, "180deg"))}"></i><span class="st">${esc(when)}</span><span class="sn">${ev.emoji ? esc(ev.emoji) + " " : ""}${esc(ev.title)}</span><span class="ep">${(ev.members || []).map((id) => this._avatar(this._member(id), 22)).join("")}</span></div>`;
        }).join("") || `<div class="none">Nothing planned yet.</div>`}</div>
      <div class="df"><button class="pill" data-a="goto-day" data-day="${day}"><ha-icon icon="mdi:calendar-today"></ha-icon>Open day</button><span class="grow"></span><button class="pill primary" data-a="add-on-day" data-day="${day}"><ha-icon icon="mdi:plus"></ha-icon>Add event</button></div>`;
    this._form = { type: "day" };
    this._showDialog(html);
  }

  /* ---------- event details ---------- */

  _openDetails(ev) {
    if (!ev) return;
    const color = this._color(ev);
    const s = parseWhen(ev.start), e = parseWhen(ev.end);
    let when;
    if (ev.all_day) {
      const last = parseYmd(lastDay(ev));
      when = ymd(s) === ymd(last) ? this._fmt(s, { weekday: "long", month: "long", day: "numeric" }) : `${this._fmt(s, { month: "short", day: "numeric" })} – ${this._fmt(last, { month: "short", day: "numeric" })}`;
    } else {
      when = ymd(s) === ymd(e) || e <= s
        ? `${this._fmt(s, { weekday: "long", month: "long", day: "numeric" })}<br>${esc(this._time(s))} – ${esc(this._time(e))}`
        : `${this._fmt(s, { month: "short", day: "numeric" })} ${esc(this._time(s))} – ${this._fmt(e, { month: "short", day: "numeric" })} ${esc(this._time(e))}`;
    }
    const people = (ev.members || []).map((id) => this._member(id)).filter(Boolean);
    const repeat = ev.rrule ? describeRRule(ev.rrule, this._dayNames()) : "";
    const html = `<div class="dbanner" style="--c:${esc(color)};color:${textOn(color)};${esc(this._stripes(ev, 100, "90deg"))}"><span class="emo">${esc(ev.emoji || "")}</span><h3>${esc(ev.title)}</h3><button class="ib" data-a="close" title="Close"><ha-icon icon="mdi:close"></ha-icon></button></div>
      <div class="db info">
        <div><ha-icon icon="mdi:clock-outline"></ha-icon><span>${when}</span></div>
        ${repeat ? `<div><ha-icon icon="mdi:repeat"></ha-icon><span>${esc(repeat)}</span></div>` : ""}
        ${people.length ? `<div><ha-icon icon="mdi:account-multiple"></ha-icon><span class="plist">${people.map((m) => `${this._avatar(m, 24)} ${esc(m.name)}`).join(" ")}</span></div>` : ""}
        ${ev.location ? `<div><ha-icon icon="mdi:map-marker-outline"></ha-icon><span>${esc(ev.location)}</span></div>` : ""}
        ${ev.notes ? `<div><ha-icon icon="mdi:text"></ha-icon><span class="notes">${esc(ev.notes)}</span></div>` : ""}
        ${ev.copies?.length > 1 || ev.src ? `<div><ha-icon icon="mdi:calendar-sync"></ha-icon><span>${esc((ev.copies || []).map((c) => this._calName(c.src)).join(", "))}${ev.readonly ? " (read only)" : ""}</span></div>` : ""}
      </div>
      <div class="df">${(!ev.src || ev.deletable) ? `<button class="pill danger" data-a="delete-event"><ha-icon icon="mdi:delete-outline"></ha-icon>Delete</button>` : ""}
        <span class="grow"></span>
        <button class="pill" data-a="dup-event" data-i="${ev._i}" title="Make a copy (for example in another calendar)"><ha-icon icon="mdi:content-copy"></ha-icon>Duplicate</button>
        ${ev.readonly ? "" : `<button class="pill primary" data-a="edit-event" data-i="${ev._i}"><ha-icon icon="mdi:pencil"></ha-icon>Edit</button>`}</div>`;
    this._form = { type: "details", ev, id: ev.id, occurrence: ev.occurrence, rrule: ev.rrule, target: ev.src || "", uid: ev.uid, rid: ev.rid, copies: ev.copies || [this._copyRef(ev)], group: ev.group || "" };
    this._showDialog(html);
  }

  /* ---------- event editor ---------- */

  async _openEvent({ days = null, edit = null, time = null, members = null } = {}) {
    if (!(await this._guard("events"))) return;
    let f;
    if (edit && !edit.readonly) {
      const s = parseWhen(edit.start);
      const e = parseWhen(edit.end);
      const rr = parseRRule(edit.rrule);
      f = {
        type: "event", id: edit.id, occurrence: edit.occurrence || null, wasRecurring: !!edit.rrule,
        target: edit.src || "", uid: edit.uid || "", rid: edit.rid || "", canUpdate: edit.canUpdate !== false,
        copies: edit.copies || [this._copyRef(edit)], group: edit.group || "",
        title: edit.title, emoji: edit.emoji || "", members: [...(edit.members || [])], color: edit.color || "",
        all_day: !!edit.all_day, sdate: ymd(s), stime: `${pad(s.getHours())}:${pad(s.getMinutes())}`,
        edate: edit.all_day ? lastDay(edit) : ymd(e), etime: `${pad(e.getHours())}:${pad(e.getMinutes())}`,
        freq: rr.freq, days: rr.days, until: rr.until, raw: rr.raw, location: edit.location || "", notes: edit.notes || "",
        multi: null, span: true,
      };
    } else {
      const list = (days && days.length ? days : [ymd(this._cursor)]).slice().sort();
      const now = houseTime();
      let st = time || (list[0] === ymd(now) ? `${pad(Math.min(now.getHours() + 1, 23))}:00` : "09:00");
      const [h, m] = st.split(":").map(Number);
      const endH = Math.min(h + 1, 23);
      const contiguous = list.length > 1 && isContiguous(list);
      const visible = this._members().filter((mm) => !this._off(mm.id));
      f = {
        type: "event", id: null, target: "", targetManual: false, copies: [], group: "", title: edit?.title || "", emoji: edit?.emoji || "",
        members: members || edit?.members || (visible.length === 1 ? [visible[0].id] : []), color: "",
        all_day: edit ? !!edit.all_day : list.length > 1 && contiguous, sdate: list[0], stime: st,
        edate: contiguous ? list[list.length - 1] : list[0], etime: `${pad(endH)}:${pad(endH === h ? Math.min(m + 30, 59) : m)}`,
        freq: "none", days: [parseYmd(list[0]).getDay()], until: "", raw: "", location: edit?.location || "", notes: edit?.notes || "",
        multi: list.length > 1 ? list : null, span: contiguous,
      };
      if (edit) {
        const s = parseWhen(edit.start), e = parseWhen(edit.end);
        Object.assign(f, { sdate: ymd(s), stime: `${pad(s.getHours())}:${pad(s.getMinutes())}`, edate: edit.all_day ? lastDay(edit) : ymd(e), etime: `${pad(e.getHours())}:${pad(e.getMinutes())}` });
      }
    }
    if (!f.id) { f.target = ""; f.targetManual = false; }
    this._form = f;
    this._dlgFocused = false;
    this._eventForm();
  }

  /** Who for events: a Family pill (on when nobody is picked) and one pill per person. */
  _whoPicker(selected) {
    const ms = this._members();
    const fam = `<button type="button" class="mchip ${selected.length ? "" : "on"}" style="--c:var(--fc-accent)" data-a="pick-member" data-id="_family"><span class="av" style="--c:var(--fc-accent);--s:26px"><ha-icon icon="mdi:home-heart"></ha-icon></span><span>Family</span></button>`;
    return `<div class="mchips">${fam}${ms.map((m) => `<button type="button" class="mchip ${selected.includes(m.id) ? "on" : ""}" style="--c:${esc(m.color)}" data-a="pick-member" data-id="${esc(m.id)}">${this._avatar(m, 26)}<span>${esc(m.name)}</span></button>`).join("")}</div>`;
  }

  /** Which personal calendars also get a copy (and who can't, because their calendar is read-only). */
  _copyHint(members = []) {
    const fam = this._familyCal();
    const copies = [], readOnly = [];
    for (const id of members) {
      const m = this._member(id);
      if (!m) continue;
      if (this._ownTargets(id).some((x) => x.entity !== fam)) copies.push(m.name);
      else if (this._allSources().some((x) => x.entity !== fam && this._srcMembers(x).some((o) => o.id === id))) readOnly.push(m.name);
    }
    const parts = [];
    if (copies.length) parts.push(`<div class="hint">Saved in Family, with a copy in ${esc(copies.join(" and "))}'s own calendar${copies.length > 1 ? "s" : ""}.</div>`);
    if (readOnly.length) parts.push(`<div class="hint warnhint">${esc(readOnly.join(", "))}'s calendar is read-only in Home Assistant, so no copy there. For Google: Settings → Devices & services → Google Calendar → Configure → allow read/write access.</div>`);
    return parts.join("");
  }

  _memberPicker(selected, single = false, anyone = false) {
    const ms = this._members();
    if (!ms.length) return `<div class="hint">Add family members in Settings to color-code events.</div>`;
    const chips = ms.map((m) => `<button type="button" class="mchip ${(single ? selected === m.id : selected.includes(m.id)) ? "on" : ""}" style="--c:${esc(m.color)}" data-a="pick-member" data-id="${esc(m.id)}">${this._avatar(m, 26)}<span>${esc(m.name)}</span></button>`).join("");
    const anyChip = single || anyone ? `<button type="button" class="mchip ${single ? (!selected ? "on" : "") : (!selected.length ? "on" : "")}" style="--c:var(--fc-accent)" data-a="pick-member" data-id=""><span class="av" style="--c:var(--fc-accent);--s:26px"><ha-icon icon="mdi:account-group"></ha-icon></span><span>Anyone</span></button>` : "";
    return `<div class="mchips">${chips}${anyChip}</div>`;
  }

  _emojiPicker(list, current) {
    const f = this._form;
    return `<div class="emo-wrap"><button type="button" class="emo-btn" data-a="emoji-toggle" title="Pick an emoji">${current ? esc(current) : `<ha-icon icon="mdi:emoticon-outline"></ha-icon>`}</button>
      ${f.emojiOpen ? `<div class="emo-grid">${list.map((x) => `<button type="button" data-a="pick-emoji" data-v="${esc(x)}">${x || "∅"}</button>`).join("")}</div>` : ""}</div>`;
  }

  /** Linked calendars new events can be added to. */
  _writable() {
    return this._sources().filter((x) => this._canCreate(x.entity));
  }

  _canCreate(entity) {
    return !!(Number(this._hass?.states[entity]?.attributes.supported_features || 0) & 1);
  }

  /** A person's own calendars that accept new events. */
  _ownTargets(memberId) {
    const fam = this._familyCal();
    return this._allSources().filter((x) => x.entity !== fam && this._canCreate(x.entity) && this._srcMembers(x).some((m) => m.id === memberId));
  }

  /** Calendar for a new event from its people: one person's own calendar, a calendar they all share, else Family. */
  _autoTarget(members = []) {
    const fam = this._familyCal();
    const own = this._writable().filter((x) => x.entity !== fam);
    if (members.length) {
      const ownedByAll = own.find((x) => {
        const ids = this._srcMembers(x).map((m) => m.id);
        return ids.length && members.every((id) => ids.includes(id));
      });
      if (ownedByAll) return ownedByAll.entity;
    }
    return fam || "";
  }

  /** Picked people without an own calendar end up in Family: say so, with how to fix it. */
  _unlinkedHint(members = []) {
    const fam = this._familyCal();
    const notes = [];
    for (const id of members) {
      const m = this._member(id);
      if (!m || this._ownTargets(id).length) continue;
      const linked = this._allSources().filter((x) => x.entity !== fam && this._srcMembers(x).some((o) => o.id === id));
      if (!linked.length) {
        notes.push(`${m.name} has no own calendar linked (Settings → ${m.name} → Calendars)`);
      } else {
        const names = linked.map((x) => this._srcName(x)).join(", ");
        notes.push(`${m.name}'s calendar (${names}) is read-only in Home Assistant. For Google: Settings → Devices & services → Google Calendar → Configure → allow read/write access`);
      }
    }
    if (!notes.length) return "";
    return `<div class="hint warnhint">${notes.map((n) => esc(n)).join(".<br>")}.<br>So ${notes.length > 1 ? "their" : "this"} copy goes to Family.</div>`;
  }

  _calendarPicker() {
    const f = this._form;
    const fam = this._familyCal();
    const famName = fam ? this._hass.states[fam].attributes.friendly_name || fam : "";
    const planned = new Set(this._planTargets(f.members).keys());
    const cards = [fam
      ? { entity: fam, name: "Family", sub: famName, color: "var(--fc-accent)", icon: "mdi:home-heart" }
      : { entity: "", name: "Family", sub: "Stored in Home Assistant", color: "var(--fc-accent)", icon: "mdi:home-heart" }]
      .concat(this._allSources()
        // visible calendars that accept events, plus hidden ones this event will be saved in
        .filter((x) => x.entity !== fam && this._canCreate(x.entity) && (this._isLinked(x) || x.show === true || planned.has(x.entity)))
        .map((x) => ({ entity: x.entity, name: this._srcName(x), sub: this._srcOwner(x), color: this._srcColor(x), icon: "mdi:calendar-sync" })));
    if (f.id) return ""; // an event stays in its calendar when edited
    if (cards.length < 2) return "";
    const on = f.targetManual ? new Set([f.target]) : planned;
    const hint = f.targetManual
      ? `<div class="hint">Only saved in the picked calendar. <a href="#" data-a="target-auto">Back to automatic</a></div>`
      : `<div class="hint">${on.size > 1 ? `Saved in each person's calendar (${on.size} copies, kept in sync).` : "Picked from Who."} Tap a calendar to save only there.</div>${this._unlinkedHint(f.members)}`;
    return `<div class="sec">Calendar</div>${hint}<div class="calpick">${cards.map((c) => `<button type="button" class="cal ${on.has(c.entity) ? "on" : ""}" style="--c:${esc(c.color)}" data-a="pick-target" data-v="${esc(c.entity)}">
      <span class="cdot"><ha-icon icon="${c.icon}"></ha-icon></span><span><b>${esc(c.name)}</b><small>${esc(c.sub)}</small></span>${on.has(c.entity) ? `<ha-icon class="tick" icon="mdi:check-circle"></ha-icon>` : ""}</button>`).join("")}</div>`;
  }

  /** Event, school break or vacation: the type pills at the top of a new event. */
  _kindRow() {
    const f = this._form;
    if (f.id) return ""; // an existing calendar event stays an event
    const kinds = [["", "📅", "Event"], ...Object.entries(BREAK_KINDS).map(([k, [l, e]]) => [k, e, l])].filter(([k]) => !f.breakId || k);
    return `<div class="row kinds">${kinds.map(([k, e, l]) => `<button type="button" class="pill ${(f.kind || "") === k ? "on" : ""}" data-a="ev-kind" data-v="${k}">${e} ${esc(l)}</button>`).join("")}</div>`;
  }

  /** A school break or vacation: title, who, from-to. Chores can rest on these days. */
  _breakForm() {
    const f = this._form;
    const [label] = BREAK_KINDS[f.kind] || BREAK_KINDS.school;
    const paused = (this._data?.chores || []).filter((c) => c.pause && c.pause !== "only").length;
    const html = this._head(f.breakId ? `Edit ${label.toLowerCase()}` : `New ${label.toLowerCase()}`) + `<form class="db form" onsubmit="return false">
      ${this._kindRow()}
      <div class="row titlerow">${this._emojiPicker(EMOJIS, f.emoji)}<input name="title" class="big" placeholder="${f.kind === "vacation" ? "e.g. Beach trip" : "e.g. Winter break"}" value="${esc(f.title)}" autofocus autocomplete="off"></div>
      <div class="sec">Who</div>${this._whoPicker(f.members)}
      <div class="hint">${f.members.length ? "Only their chores rest." : "Family = everyone's chores rest."}</div>
      <div class="row when"><span class="lbl">From</span><input type="date" name="sdate" value="${esc(f.sdate)}"></div>
      <div class="row when"><span class="lbl">Until</span><input type="date" name="edate" value="${esc(f.edate)}"></div>
      <div class="hint">${f.kind === "vacation"
        ? "Chores set to rest on vacations (or on school breaks and vacations) are paused on these days."
        : "Chores set to rest on school breaks (like homework) are paused on these days; chores set to <i>Only on school breaks</i> show up."}
        ${paused ? "" : " Choose that per chore: edit a chore → <i>On breaks</i>."} Shown on the calendar, kept in the Family Calendar.</div>
      <div class="err" hidden></div>
    </form>
    <div class="df">${f.breakId ? `<button class="pill danger" data-a="delete-break"><ha-icon icon="mdi:delete-outline"></ha-icon>Delete</button>` : ""}<span class="grow"></span><button class="pill" data-a="close">Cancel</button><button class="pill primary" data-a="save-event"><ha-icon icon="mdi:check"></ha-icon>Save</button></div>`;
    this._showDialog(html, true);
  }

  _openBreak(b) {
    this._form = { type: "event", kind: b.kind || "school", breakId: b.id, title: b.title, emoji: b.emoji || "", members: [...(b.members || [])], sdate: b.start, edate: b.end, copies: [] };
    this._dlgFocused = false;
    this._breakForm();
  }

  async _saveBreak() {
    const f = this._readForm();
    const start = f.sdate, end = f.edate && f.edate >= f.sdate ? f.edate : f.sdate;
    if (!start) return this._formError("Please pick the first day.");
    try {
      await this._call("break/save", { break: { id: f.breakId || null, title: String(f.title || "").trim(), emoji: f.emoji, kind: f.kind, start, end, members: f.members } });
      this._closeDialog();
    } catch (err) { this._formError(err?.message || String(err)); }
  }

  _eventForm() {
    const f = this._form;
    if (f.kind) return this._breakForm();
    const names = this._dayNames("narrow");
    const fd = this._firstDay();
    const isEdit = !!f.id;
    const title = isEdit ? "Edit event" : f.multi ? `New event · ${f.multi.length} days` : "New event";
    const multiOpts = f.multi
      ? `<div class="row seg">${isContiguous(f.multi) ? `<label><input type="radio" name="span" value="1" ${f.span ? "checked" : ""}> One event across these days</label>` : ""}
         <label><input type="radio" name="span" value="" ${!f.span ? "checked" : ""}> A separate event on each day</label></div>
         <div class="hint">${f.multi.map((x) => this._fmt(parseYmd(x), { month: "short", day: "numeric" })).join(", ")}</div>`
      : "";
    const spanning = f.multi && f.span;
    const showDates = !f.multi || spanning;
    const dateRow = (label, dn, tn) => `<div class="row when"><span class="lbl">${label}</span>${showDates ? `<input type="date" name="${dn}" value="${esc(f[dn])}">` : ""}${f.all_day ? "" : `<input type="time" name="${tn}" value="${esc(f[tn])}">`}</div>`;
    const repeat = f.multi && !spanning ? "" : `<div class="row"><span class="lbl">Repeat</span><select name="freq">${REPEATS.map(([k, l]) => `<option value="${k}" ${f.freq === k ? "selected" : ""}>${l}</option>`).join("")}${f.freq === "custom" ? `<option value="custom" selected>Custom (${esc(f.raw)})</option>` : ""}</select></div>
      ${f.freq === "weekly" || f.freq === "biweekly" ? `<div class="row days">${[...Array(7)].map((_, i) => { const n = (i + fd) % 7; return `<button type="button" class="dchip ${f.days.includes(n) ? "on" : ""}" data-a="pick-day" data-v="${n}">${esc(names[n])}</button>`; }).join("")}</div>` : ""}
      ${f.freq !== "none" ? `<div class="row"><span class="lbl">Until</span><input type="date" name="until" value="${esc(f.until)}"><span class="hint">empty = forever</span></div>` : ""}`;
    const html = this._head(title) + `<form class="db form" onsubmit="return false">
      ${this._kindRow()}
      <div class="row titlerow">${this._emojiPicker(EMOJIS, f.emoji)}<input name="title" class="big" placeholder="Add a title" value="${esc(f.title)}" autofocus autocomplete="off"></div>
      <div class="sec">Who</div>${this._whoPicker(f.members)}${this._copyHint(f.members)}
      ${multiOpts}
      <div class="row"><label class="tog"><input type="checkbox" name="all_day" ${f.all_day ? "checked" : ""}><span></span>All day</label></div>
      ${dateRow("Starts", "sdate", "stime")}
      ${dateRow("Ends", "edate", "etime")}
      ${repeat}
      ${!(f.id ? f.copies.some((c) => c.local) : this._planTargets(f.members).has("")) ? "" : `<div class="sec">Color</div>
      <div class="row colors"><button type="button" class="sw auto ${!f.color ? "on" : ""}" data-a="pick-color" data-v="" title="Member color">A</button>${COLORS.map((c) => `<button type="button" class="sw ${f.color === c ? "on" : ""}" style="--c:${c}" data-a="pick-color" data-v="${c}"></button>`).join("")}</div>`}
      <div class="row"><ha-icon icon="mdi:map-marker-outline"></ha-icon><input name="location" placeholder="Location" value="${esc(f.location)}"></div>
      <div class="row"><textarea name="notes" placeholder="Notes" rows="2">${esc(f.notes)}</textarea></div>
      <div class="err" hidden></div>
    </form>
    <div class="df">${isEdit ? `<button class="pill danger" data-a="delete-event"><ha-icon icon="mdi:delete-outline"></ha-icon>Delete</button>` : ""}<span class="grow"></span><button class="pill" data-a="close">Cancel</button><button class="pill primary" data-a="save-event"><ha-icon icon="mdi:check"></ha-icon>Save</button></div>`;
    this._showDialog(html, true);
  }

  _formError(msg) {
    const el = this._dlgRoot()?.querySelector(".err");
    if (el) { el.textContent = msg; el.hidden = false; }
  }

  /** Event payload(s) from the form. */
  _eventPayloads() {
    const f = this._readForm();
    const allDay = f.all_day === true || f.all_day === "on";
    const rrule = buildRRule({ freq: f.freq, days: f.days, until: f.until, raw: f.raw });
    const base = { title: f.title.trim(), emoji: f.emoji, members: f.members, color: f.color, all_day: allDay, location: f.location, notes: f.notes, rrule };
    const one = (sd, ed) => {
      if (allDay) return { ...base, start: sd, end: ymd(addDays(parseYmd(ed < sd ? sd : ed), 1)) };
      let start = `${sd}T${f.stime || "09:00"}`;
      let end = `${ed}T${f.etime || f.stime || "10:00"}`;
      if (end < start) end = sd === ed ? start : `${sd}T${f.etime}`;
      if (end < start) end = start;
      return { ...base, start, end };
    };
    if (f.multi && !(f.span === true || f.span === "1")) return f.multi.map((d) => ({ ...one(d, d), rrule: null }));
    return [one(f.sdate, f.edate)];
  }

  async _saveEvent() {
    const f = this._form;
    if (f.kind) return this._saveBreak();
    let payloads;
    try { payloads = this._eventPayloads(); } catch (err) { return this._formError(String(err)); }
    if (!payloads[0].title) return this._formError("Please add a title.");
    try {
      if (f.id) {
        if (f.copies.some((c) => c.recurring) && (f.occurrence || f.rid)) {
          f.pending = { kind: "update", event: payloads[0] };
          return this._askScope("Change a repeating event", f.copies.some((c) => !c.local));
        }
        await this._updateAll(payloads[0], "all");
      } else {
        for (const p of payloads) {
          const plan = this._planTargets(p.members);
          const ev = { ...p, group: plan.size > 1 ? newGroupId() : "" };
          for (const target of plan.keys()) await this._createCopy(target, ev);
        }
      }
      this._closeDialog();
      this._render();
    } catch (err) {
      if (err?.code !== "locked") this._formError(err?.message || String(err));
    }
  }

  /** Apply a change to every copy: update the ones still needed, remove copies of people taken off, add copies for new people. */
  async _updateAll(payload, scope) {
    const f = this._form;
    const plan = this._planTargets(payload.members);
    const group = f.group || (plan.size > 1 || f.copies.length > 1 ? newGroupId() : "");
    const ev = { ...payload, group };
    const done = new Set();
    for (const c of f.copies) {
      if (plan.has(c.src) && !done.has(c.src)) {
        done.add(c.src);
        await this._updateCopy(c, ev, scope);
      } else {
        await this._deleteCopy(c, scope);
      }
    }
    for (const target of plan.keys()) {
      if (!done.has(target)) await this._createCopy(target, scope === "this" ? { ...ev, rrule: null } : ev);
    }
  }

  async _createCopy(target, ev) {
    if (!target) return this._call("event/create", { event: ev });
    return this._extCall("calendar/event/create", { entity_id: target, event: this._haEvent(ev) });
  }

  async _updateCopy(c, ev, scope) {
    if (c.local) return this._call("event/update", { id: c.id, event: ev, occurrence: c.occurrence, scope: c.recurring ? scope : "all" });
    const base = { entity_id: c.src, uid: c.uid, ...(c.rid ? { recurrence_id: c.rid, ...(scope === "future" ? { recurrence_range: "THISANDFUTURE" } : {}) } : {}) };
    const changed = this._haEvent(scope === "this" ? { ...ev, rrule: null } : ev);
    if (c.canUpdate) return this._extCall("calendar/event/update", { ...base, event: changed });
    // the calendar can't change events (Google in HA): add the new version, then remove the old one
    await this._extCall("calendar/event/create", { entity_id: c.src, event: changed });
    return this._extCall("calendar/event/delete", base);
  }

  async _deleteCopy(c, scope) {
    if (c.local) return this._call("event/delete", { id: c.id, occurrence: c.occurrence, scope: c.recurring ? scope : "all" });
    const base = { entity_id: c.src, uid: c.uid, ...(c.rid && scope !== "all" ? { recurrence_id: c.rid, ...(scope === "future" ? { recurrence_range: "THISANDFUTURE" } : {}) } : {}) };
    return this._extCall("calendar/event/delete", base);
  }

  async _deleteEvent() {
    const keep = this._form;
    if (!(await this._guard("events"))) return;
    this._form = keep;
    const f = this._form;
    const copies = f.copies?.length ? f.copies : [this._copyRef(f.ev || f)];
    f.copies = copies;
    if (copies.some((c) => c.recurring) && (f.occurrence || f.rid || copies.some((c) => c.rid || c.occurrence))) {
      f.pending = { kind: "delete" };
      return this._askScope("Delete a repeating event", copies.some((c) => !c.local));
    }
    const where = copies.map((c) => this._calName(c.src)).join(", ");
    if (!confirm(copies.length > 1 ? `Delete this event from all ${copies.length} calendars (${where})?` : `Delete this event from ${where}?`)) return;
    try {
      for (const c of copies) await this._deleteCopy(c, "all");
      this._closeDialog();
    } catch { /* toast shown */ }
  }

  /** Copy the family events stored in HA to the family calendar (e.g. Google), then remove them here. */
  async _moveFamilyEvents() {
    const target = this._familyCal();
    if (!target) return;
    const name = this._hass.states[target]?.attributes.friendly_name || target;
    let events;
    try {
      events = (await this._hass.callWS({ type: `${WS}/action`, action: "events/export", data: {} })).result || [];
    } catch (err) { return this._toast(err?.message || String(err)); }
    if (!events.length || !confirm(`Move ${events.length} event(s) to ${name}? They are created there and then removed from Home Assistant. Skipped single dates of repeating events are not carried over.`)) return;
    let moved = 0;
    for (const ev of events) {
      try {
        await this._hass.callWS({ type: "calendar/event/create", entity_id: target, event: this._haEvent(ev) });
        await this._hass.callWS({ type: `${WS}/action`, action: "event/delete", data: { id: ev.id, scope: "all", unlock: this._token() } });
        moved++;
        this._toast(`Moving… ${moved}/${events.length}`);
      } catch (err) {
        this._toast(`Stopped at "${ev.title}": ${err?.message || err}`);
        break;
      }
    }
    if (moved === events.length) this._toast(`Moved ${moved} event(s) to ${name}`);
    this._extKey = "";
    this._fetchSoon();
    this._form.localCount = events.length - moved;
    this._renderForm();
  }

  _askScope(title, external = false) {
    const html = this._head(title) + `<div class="db"><p>This event repeats. What should change?</p>
      <button class="pill wide" data-a="scope" data-v="this">Only this event</button>
      <button class="pill wide" data-a="scope" data-v="future">This and following events</button>
      ${external ? "" : `<button class="pill wide" data-a="scope" data-v="all">All events in the series</button>`}</div>`;
    this._showDialog(html);
  }

  async _applyScope(scope) {
    const f = this._form;
    try {
      if (f.pending.kind === "delete") for (const c of f.copies) await this._deleteCopy(c, scope);
      else await this._updateAll(f.pending.event, scope);
      this._closeDialog();
    } catch { /* toast shown */ }
  }

  /* ---------- chore editor ---------- */

  /** Chores given to several people are one chore per person; these share a group (older ones: the same settings). */
  _choreKey(c) {
    return c.group || `old:${c.title}|${c.emoji || ""}|${JSON.stringify(c.repeat || {})}|${c.time || ""}|${c.stars || 1}|${c.pause || ""}`;
  }

  _choreGroup(chore) {
    const key = this._choreKey(chore);
    return (this._data?.chores || []).filter((c) => this._choreKey(c) === key);
  }

  /** What makes a chore the same chore (to tell "only people removed" from "changed"). */
  _choreSig(f) {
    return JSON.stringify([String(f.title || "").trim(), f.emoji || "", f.kind, f.kind === "weekly" ? [...f.days].sort() : "", f.kind === "once" ? f.date : "", f.kind === "monthly" ? Number(f.mday) : "", f.time || "", Number(f.stars) || 1, f.pause || ""]);
  }

  _openChore(chore = null) {
    const wd = this._cursor.getDay() === 0 ? 6 : this._cursor.getDay() - 1;
    if (!chore) {
      this._form = { type: "chore", id: null, title: "", emoji: "", members: [], kind: "daily", days: [wd], date: ymd(this._cursor), mday: this._cursor.getDate(), time: "", stars: 1, pause: "", byMember: {} };
    } else {
      const group = this._choreGroup(chore);
      const r = chore.repeat || {};
      this._form = {
        type: "chore", id: chore.id, title: chore.title, emoji: chore.emoji || "",
        members: group.some((c) => !c.member) ? [] : group.map((c) => c.member),
        kind: r.type || "daily", days: r.days || [wd], date: r.date || ymd(this._cursor), mday: r.day || this._cursor.getDate(),
        time: chore.time || "", stars: chore.stars || 1, pause: chore.pause || "",
        group: chore.group || "", byMember: Object.fromEntries(group.map((c) => [c.member || "", c.id])),
      };
      this._form.orig = this._choreSig(this._form);
    }
    this._dlgFocused = false;
    this._choreForm();
  }

  _choreForm() {
    const f = this._form;
    // Chore weekdays are Monday-based (0 = Monday), like Python.
    const names = this._dayNames("narrow");
    const before = Object.keys(f.byMember || {});
    const who = f.members.length ? f.members : [""];
    const removed = before.filter((m) => !who.includes(m)).map((m) => this._member(m)?.name || "Anyone");
    const whoHint = removed.length
      ? `Saving takes it away from ${esc(removed.join(" and "))}. If you also change something, ${esc(removed.join(" and "))} keep${removed.length > 1 ? "" : "s"} the chore as it was, and the changed one becomes a new chore for the people picked.`
      : f.members.length > 1 ? `One chore for each of them (${f.members.length}), so everyone checks off and earns stars on their own. Changes apply to all of them.` : f.members.length ? "" : "Nobody picked = anyone can do it.";
    const html = this._head(f.id ? "Edit chore" : "New chore") + `<form class="db form" onsubmit="return false">
      <div class="row titlerow">${this._emojiPicker(CHORE_EMOJIS, f.emoji)}<input name="title" class="big" placeholder="e.g. Make your bed" value="${esc(f.title)}" autofocus autocomplete="off"></div>
      <div class="sec">Who</div>${this._memberPicker(f.members, false, true)}
      <div class="hint ${removed.length ? "warnhint" : ""}">${whoHint}</div>
      <div class="row"><span class="lbl">Repeat</span><select name="kind">${CHORE_REPEATS.map(([k, l]) => `<option value="${k}" ${f.kind === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      ${f.kind === "weekly" ? `<div class="row days">${[0, 1, 2, 3, 4, 5, 6].map((n) => `<button type="button" class="dchip ${f.days.includes(n) ? "on" : ""}" data-a="pick-day" data-v="${n}">${esc(names[(n + 1) % 7])}</button>`).join("")}</div>` : ""}
      ${f.kind === "monthly" ? `<div class="row"><span class="lbl">On day</span><select name="mday">${[...Array(31)].map((_, i) => `<option value="${i + 1}" ${Number(f.mday) === i + 1 ? "selected" : ""}>${i + 1}${i + 1 >= 29 ? " (or the last day)" : ""}</option>`).join("")}</select></div>` : ""}
      ${f.kind === "once" ? `<div class="row"><span class="lbl">On</span><input type="date" name="date" value="${esc(f.date)}"></div>` : ""}
      <div class="row"><span class="lbl">When</span><select name="time">${TIMES.map(([k, l]) => `<option value="${k}" ${f.time === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="row"><span class="lbl">On breaks</span><select name="pause">${CHORE_PAUSES.map(([k, l]) => `<option value="${k}" ${f.pause === k ? "selected" : ""}>${l}</option>`).join("")}</select></div>
      <div class="hint">School breaks and vacations come from the calendar (New event → School break / Vacation) and from school calendars with <i>Use its breaks for chores</i> on.</div>
      <div class="row"><span class="lbl">Stars</span><span class="starpick">${[1, 2, 3, 4, 5].map((n) => `<button type="button" class="${n <= f.stars ? "on" : ""}" data-a="pick-stars" data-v="${n}">⭐</button>`).join("")}</span></div>
      <div class="err" hidden></div></form>
      <div class="df">${f.id ? `<button class="pill danger" data-a="delete-chore"><ha-icon icon="mdi:delete-outline"></ha-icon>Delete</button>` : ""}<span class="grow"></span><button class="pill" data-a="close">Cancel</button><button class="pill primary" data-a="save-chore"><ha-icon icon="mdi:check"></ha-icon>Save</button></div>`;
    this._showDialog(html);
  }

  async _saveChore() {
    const f = this._readForm();
    if (!f.title.trim()) return this._formError("Please name the chore.");
    const base = { title: f.title.trim(), emoji: f.emoji, stars: f.stars, time: f.time, pause: f.pause || "", repeat: { type: f.kind, days: f.days, date: f.date, day: Number(f.mday) || 1 } };
    // one chore per person; the copies share a group
    const who = f.members.length ? f.members : [""];
    const before = f.byMember || {};
    const removed = Object.keys(before).filter((m) => !who.includes(m));
    const save = (member, id, group) => this._call("chore/save", { chore: { ...base, id: id || null, member, group } });
    try {
      if (f.id && removed.length && this._choreSig(f) !== f.orig) {
        // people removed AND something changed: the others keep the chore as it was,
        // the picked people get the changed one as a new chore (their own copies keep their history)
        const group = who.length > 1 ? newGroupId() : "";
        for (const m of who) await save(m, before[m], group);
        const names = (ids) => ids.map((m) => this._member(m)?.name || "Anyone").join(", ");
        this._toast(`New chore for ${names(who)} · ${names(removed)} keep${removed.length > 1 ? "" : "s"} the old one`, 6000);
      } else {
        // a new chore, a change for everyone, or people only added/removed
        const group = who.length > 1 ? f.group || newGroupId() : "";
        for (const m of removed) await this._call("chore/delete", { id: before[m] });
        for (const m of who) await save(m, before[m], group);
      }
      this._closeDialog();
    } catch (err) {
      this._formError(err?.message || String(err));
    }
  }

  /* ---------- meals & lists ---------- */

  async _openMeal(day, slot) {
    if (!(await this._guard("meals"))) return;
    this._form = { type: "meal", day, slot };
    this._meal = { day, slot, tab: "recent", available: null, recent: null, collections: null, results: null, query: "", busy: "", msg: "" };
    this._dlgFocused = false;
    this._renderMeal();
    // Recent works without Cookidoo; recipes only when the Cookidoo integration is there.
    const [status, recent] = await Promise.all([
      this._ws("recipes/status").catch(() => ({ available: false })),
      this._ws("recipes/recent").catch(() => []),
    ]);
    if (this._form?.type !== "meal") return;
    Object.assign(this._meal, { available: !!status?.available, sync: !!status?.sync, recent: recent || [] });
    this._renderMeal();
  }

  /** A read-only family_calendar action without toasts or PIN prompts (recipes). */
  async _ws(action, data = {}) {
    const res = await this._hass.callWS({ type: `${WS}/action`, action, data });
    return res.result;
  }

  _mealRecipe(day, slot) {
    return this._data.meal_recipes?.[day]?.[slot.toLowerCase()] || null;
  }

  /** Lists the ingredients can go to: shopping lists first, the last one used preselected. */
  _mealLists() {
    const lists = this._todoVisible();
    const shop = lists.filter((x) => !this._listPeople(x));
    const order = [...shop, ...lists.filter((x) => !shop.includes(x))];
    let last = "";
    try { last = localStorage.getItem("fc-meal-list") || ""; } catch { /* ignore */ }
    return { order, pick: order.find((x) => x.entity === last)?.entity || order[0]?.entity || "" };
  }

  _renderMeal() {
    const m = this._meal;
    if (!m || this._form?.type !== "meal") return;
    const cur = this._data.meals[m.day]?.[m.slot.toLowerCase()] || "";
    const rec = this._mealRecipe(m.day, m.slot);
    const card = (r, attrs) => `<button class="rcp" type="button" data-a="meal-pick" ${attrs}>
        ${r.image ? `<img src="${esc(r.image)}" alt="" loading="lazy" referrerpolicy="no-referrer">` : `<span class="noimg"><ha-icon icon="mdi:silverware-fork-knife"></ha-icon></span>`}
        <span class="rn">${esc(r.name)}</span>${r.minutes ? `<small>${r.minutes} min</small>` : ""}</button>`;

    let planned = "";
    if (rec) {
      const { order, pick } = this._mealLists();
      planned = `<div class="planned">
          ${rec.image ? `<img src="${esc(rec.image)}" alt="" referrerpolicy="no-referrer">` : ""}
          <div class="pinfo"><b>${esc(rec.name)}</b>${rec.url ? `<a href="${esc(rec.url)}" target="_blank" rel="noopener">Open recipe</a>` : ""}</div>
        </div>
        ${m.sync ? `<div class="hint">Its ingredients are on the shopping list through Cookidoo. Removing this meal takes them off again (unless it's planned on another day).</div>` : order.length ? `<div class="row ingr"><select name="meal_list">${order.map((x) => `<option value="${esc(x.entity)}" ${x.entity === pick ? "selected" : ""}>${esc(this._todoName(x))}</option>`).join("")}</select>
          <button class="pill primary" type="button" data-a="meal-ingr" ${m.busy ? "disabled" : ""}><ha-icon icon="mdi:cart-plus"></ha-icon>${m.busy === "ingr" ? "Adding…" : "Add ingredients"}</button></div>
          <div class="hint">Each ingredient says how much is for this recipe. Items already on the list get the recipe added to their note.</div>` : ""}`;
    }

    const tabs = [["recent", "Type or recent"]];
    if (m.available) tabs.push(["collections", "Collections"], ["search", "Search"]);
    let body = "";
    if (m.tab === "recent") {
      if (m.recent === null) body = `<div class="hint">Loading…</div>`;
      else if (!m.recent.length) body = `<div class="hint">Meals you plan show up here, so you can pick them again.</div>`;
      else body = `<div class="rgrid">${m.recent.map((r, i) => r.recipe
        ? card({ ...r.recipe, name: r.text }, `data-src="recent" data-i="${i}"`)
        : `<button class="rcp text" type="button" data-a="meal-pick" data-src="recent" data-i="${i}"><span class="noimg"><ha-icon icon="mdi:pencil-outline"></ha-icon></span><span class="rn">${esc(r.text)}</span></button>`).join("")}</div>`;
    } else if (m.tab === "collections") {
      if (m.collections === null) body = `<div class="hint">Loading your Cookidoo collections…</div>`;
      else if (!m.collections.length) body = `<div class="hint">No collections in Cookidoo yet. Tip: make one called “Favorites”, it is listed first.</div>`;
      else body = m.collections.map((c, ci) => `<div class="sec">${esc(c.name)}</div><div class="rgrid">${c.recipes.map((r, i) => card(r, `data-src="col" data-c="${ci}" data-i="${i}"`)).join("")}</div>`).join("");
    } else {
      body = `<form class="rsearch" data-form="meal-search"><input name="q" class="big" placeholder="Search Cookidoo recipes" value="${esc(m.query)}" autocomplete="off" enterkeyhint="search" ${m.query ? "" : "autofocus"}>
          <button class="pill primary wide" type="submit" ${m.busy ? "disabled" : ""}><ha-icon icon="mdi:magnify"></ha-icon>Search</button></form>`
        + (m.busy === "search" ? `<div class="hint">Searching…</div>`
          : m.results === null ? "" : m.results.length ? `<div class="rgrid">${m.results.map((r, i) => card(r, `data-src="search" data-i="${i}"`)).join("")}</div>` : `<div class="hint">Nothing found.</div>`);
    }

    const when = this._fmt(parseYmd(m.day), { weekday: "long", month: "short", day: "numeric" });
    this._showDialog(this._head(this._mealDaily() ? `Meal · ${when}` : `${m.slot} · ${when}`)
      + `<div class="db mealdlg">
        ${planned}
        <div class="mtabs">${tabs.map(([k, l]) => `<button class="pill ${m.tab === k ? "on" : ""}" type="button" data-a="meal-tab" data-v="${k}">${l}</button>`).join("")}</div>
        ${m.tab === "recent" ? `<form class="form" data-form="meal"><div class="row"><input name="text" class="big" placeholder="Type a meal" value="${esc(cur)}" autofocus autocomplete="off">
          <button class="pill primary" type="submit"><ha-icon icon="mdi:check"></ha-icon>Save</button></div></form>` : ""}
        ${m.msg ? `<div class="hint">${esc(m.msg)}</div>` : ""}
        ${m.available === false ? `<div class="hint">Recipes from Cookidoo show up here when the Cookidoo integration is set up. Typing a meal always works.</div>` : ""}
        ${body}
      </div>
      <div class="df"><span class="grow"></span>${cur ? `<button class="pill danger" type="button" data-a="meal-clear">Clear</button>` : ""}<button class="pill" type="button" data-a="close">Done</button></div>`, true);
  }

  async _mealAction(a, el) {
    const m = this._meal;
    const d = el.dataset || {};
    if (!m) return;
    if (a === "meal-tab") {
      m.tab = d.v;
      m.msg = "";
      this._dlgFocused = false; // the new tab's field gets the cursor (not on touch screens)
      this._renderMeal();
      if (d.v === "collections" && m.collections === null) {
        try { m.collections = await this._ws("recipes/collections"); } catch (err) { m.collections = []; m.msg = err?.message || String(err); }
        this._renderMeal();
      }
      return;
    }
    if (a === "meal-clear") {
      await this._call("meal/set", { date: m.day, slot: m.slot.toLowerCase(), text: "" }).catch(() => {});
      this._closeDialog();
      return;
    }
    if (a === "meal-pick") {
      const src = d.src, i = Number(d.i);
      let text = "", recipe = null;
      if (src === "recent") { const r = m.recent[i]; text = r.text; recipe = r.recipe; }
      else if (src === "col") { recipe = m.collections[Number(d.c)].recipes[i]; }
      else { recipe = m.results[i]; }
      if (recipe) recipe = { id: recipe.id, name: recipe.name, url: recipe.url || "", image: recipe.image || "" };
      const slot = m.slot.toLowerCase();
      try {
        await this._call("meal/set", { date: m.day, slot, text: text || recipe?.name || "", recipe });
      } catch { return; }
      // show it right away; the next fetch brings the same
      (this._data.meals[m.day] ||= {})[slot] = text || recipe.name;
      this._data.meal_recipes ||= {};
      if (recipe) (this._data.meal_recipes[m.day] ||= {})[slot] = recipe;
      else if (this._data.meal_recipes[m.day]) delete this._data.meal_recipes[m.day][slot];
      if (!recipe) { this._closeDialog(); return; }
      m.msg = "";
      this._renderMeal();
      return;
    }
    if (a === "meal-ingr") {
      const entity = this._dlg?.querySelector("[name=meal_list]")?.value;
      if (!entity) return;
      try { localStorage.setItem("fc-meal-list", entity); } catch { /* ignore */ }
      m.busy = "ingr";
      this._renderMeal();
      try {
        const r = await this._call("meal/ingredients", { date: m.day, slot: m.slot.toLowerCase(), entity });
        const name = this._todoName(this._todoAll().find((x) => x.entity === entity) || { entity });
        m.msg = r.added || r.updated
          ? `${r.added} added to ${name}${r.updated ? `, ${r.updated} already there (recipe added to their note)` : ""}.`
          : `Everything for this recipe is on ${name} already.`;
      } catch (err) {
        m.msg = err?.message || String(err);
      }
      m.busy = "";
      this._renderMeal();
    }
  }

  /** List settings → Arrival reminder: zones and the people whose phones get the list there. */
  _remindSection(x) {
    const states = this._hass?.states || {};
    const zones = Object.keys(states).filter((id) => id.startsWith("zone.")).sort((a, b) => (a === "zone.home" ? -1 : b === "zone.home" ? 1 : (states[a].attributes.friendly_name || a).localeCompare(states[b].attributes.friendly_name || b)));
    const picked = x.zones || [];
    const who = x.notify || [];
    const ms = this._members();
    const ready = (m) => m.person && (m.phones || []).length;
    return `<div class="sec">Arrival reminder</div>
      ${zones.length ? `<div class="locks">${zones.map((z) => `<label class="lockrow"><input type="checkbox" name="z_${esc(z)}" ${picked.includes(z) ? "checked" : ""}><span>${esc(states[z].attributes.friendly_name || z)}<small class="hint"> · ${esc(z)}</small></span></label>`).join("")}</div>`
        : `<div class="hint">No zones yet. Add the stores in Home Assistant under Settings → Areas, labels & zones → Zones.</div>`}
      <div class="hint">When someone below arrives at one of the ticked places, their phones get this list's open items, with a sound. Tapping it opens this list.</div>
      ${ms.length ? `<div class="mchips">${ms.map((m) => `<label class="mchip ${ready(m) ? "" : "dim"}" style="--c:${esc(m.color)}"><input type="checkbox" name="n_${esc(m.id)}" ${who.includes(m.id) ? "checked" : ""} ${ready(m) ? "" : "disabled"} hidden>${this._avatar(m, 26)}<span>${esc(m.name)}</span></label>`).join("")}</div>
        <div class="hint">Nobody ticked = everyone who can get it. Needs the person's <i>Person</i> (their location) and <i>Phones</i> in their family member settings${ms.some((m) => !ready(m)) ? `; greyed out: ${esc(ms.filter((m) => !ready(m)).map((m) => m.name).join(", "))}` : ""}.</div>
        <div class="sec">Test</div>
        <div class="row"><span class="lbl">Send to</span><select name="rt_member">${ms.filter((m) => (m.phones || []).length).map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("") || `<option value="">— nobody has a phone linked —</option>`}</select><button type="button" class="pill" data-a="list-remind" ${ms.some((m) => (m.phones || []).length) ? "" : "disabled"}><ha-icon icon="mdi:send-outline"></ha-icon>Send test</button></div>
        <div class="hint">Sends this list to that person's phones right now, as if they had arrived at a store (also saves the settings above).</div>` : ""}`;
  }

  _openListDialog(x) {
    if (!x) return;
    this._form = { type: "list", list: x };
    this._dlgFocused = false;
    const icons = ["", "mdi:cart-outline", "mdi:format-list-checks", "mdi:gift-outline", "mdi:bag-suitcase-outline", "mdi:home-outline", "mdi:school-outline", "mdi:hammer-wrench", "mdi:star-outline", "mdi:food-apple-outline"];
    const own = this._hass.states[x.entity]?.attributes.friendly_name || x.entity;
    this._showDialog(this._head(`List · ${this._todoName(x)}`)
      + `<form class="db form" data-form="list">
        <div class="row"><span class="lbl">List</span><span>${esc(own)}<small class="hint"> · ${esc(x.entity)}</small></span></div>
        <div class="row"><span class="lbl">Name</span><input name="name" class="big" placeholder="${esc(own)}" value="${esc(x.name)}" autofocus autocomplete="off"></div>
        <div class="hint">Leave empty to use the list's own name.</div>
        <div class="row"><span class="lbl">Icon</span><select name="icon">${icons.map((i) => `<option value="${i}" ${x.icon === i ? "selected" : ""}>${i ? i.replace("mdi:", "").replace("-outline", "") : "— automatic —"}</option>`).join("")}</select></div>
        <div class="row"><label class="tog"><input type="checkbox" name="show" ${x.hidden ? "" : "checked"}><span></span>Show in the Lists tab</label></div>
        <div class="row"><label class="tog"><input type="checkbox" name="people" ${this._listPeople(x) ? "checked" : ""}><span></span>Items can belong to family members</label></div>
        <div class="hint">Shows a person button on each item, e.g. for a to-do list. Off by default for shopping and grocery lists.</div>
        ${this._remindSection(x)}
        <div class="df">${x.stored ? `<button class="pill" type="button" data-a="reset-list"><ha-icon icon="mdi:restore"></ha-icon>Reset</button>` : ""}<span class="grow"></span><button class="pill primary" type="submit"><ha-icon icon="mdi:check"></ha-icon>Save</button></div></form>`);
  }

  /* ---------- settings (family members) ---------- */

  _openSettings() {
    this._form = { type: "settings", edit: null, src: null, localCount: 0 };
    this._hass.callWS({ type: `${WS}/action`, action: "events/export", data: {} }).then((r) => {
      if (this._form?.type !== "settings") return;
      this._form.localCount = (r.result || []).length;
      if (!this._form.edit && !this._form.src) this._renderForm();
    }).catch(() => {});
    this._dlgFocused = false;
    this._settingsForm();
  }

  /** Phones (Companion app) that get a notification with the picture when a doodle is sent. */
  _phoneName(svc) {
    return svc.replace(/^mobile_app_/, "").split("_").map((w) => w.charAt(0).toUpperCase() + w.slice(1)).join(" ");
  }

  /** A person's phones (Companion apps, notify.mobile_app_*), for doodle notifications. */
  _phonePicker(selected, theirs = []) {
    const all = Object.keys(this._hass?.services?.notify || {}).filter((s) => s.startsWith("mobile_app_")).sort();
    if (!all.length) return `<div class="hint">No phones found. Install the Home Assistant Companion app on a phone and sign in; it then appears here.</div>`;
    // the person's own Companion apps first
    const phones = [...all.filter((s) => theirs.includes(s)), ...all.filter((s) => !theirs.includes(s))];
    return `<div class="locks">${phones.map((svc) => `<label class="lockrow"><input type="checkbox" name="ph_${esc(svc)}" ${selected.includes(svc) ? "checked" : ""}><span>${esc(this._phoneName(svc))}${theirs.includes(svc) ? ` <small class="hint">· signed in as them</small>` : ""}<small class="hint"> · notify.${esc(svc)}</small></span></label>`).join("")}</div>
      <div class="hint">Phones signed in to the app with their Person's account are ticked when you pick the Person. Their phones get list reminders, chore summaries and doodles sent to them or to everyone (not their own).</div>`;
  }

  /** The Companion apps signed in with this Person's Home Assistant account. */
  _personPhones(person) {
    const user = person && this._hass?.states?.[person]?.attributes?.user_id;
    return (user && this._data?.user_phones?.[user]) || [];
  }

  /** Which family members have phones, and which page a notification opens. */
  _doodleNotifySection() {
    const conf = this._data?.settings?.doodle_notify || { targets: [], url: "" };
    const withPhones = this._members().filter((m) => (m.phones || []).length);
    const here = window.location.pathname;
    return `<div class="hint">New doodles notify the family's phones (with sound and the picture); tapping it opens the dashboard and plays the drawing. Add phones per person: edit a family member → Phones.</div>
      ${withPhones.length
        ? `<div class="hint">${withPhones.map((m) => `${esc(m.name)}: ${m.phones.map((p) => esc(this._phoneName(p))).join(", ")}`).join(" · ")}</div>
           <div class="hint">Opens: ${esc(conf.url || "(default dashboard)")}${conf.url !== here ? ` <a href="#" data-a="dn-here">Use this page</a>` : ""}</div>`
        : `<div class="hint">No phones linked to anyone yet.</div>`}`;
  }

  _saveDoodleNotify(urlOverride) {
    const root = this._dlgRoot();
    const conf = this._data?.settings?.doodle_notify || { targets: [], url: "" };
    const targets = root ? [...root.querySelectorAll('input[name^="dn_"]')].filter((el) => el.checked).map((el) => el.name.slice(3)) : conf.targets || [];
    // the page the notification opens: this dashboard view (where the card is), unless chosen before
    const url = urlOverride || conf.url || window.location.pathname;
    this._call("settings/save", { settings: { doodle_notify: { targets, url } } }).then(() => setTimeout(() => this._renderForm(), 400)).catch(() => {});
  }

  /** Settings → Menu, Home screen, Overview (shared by every screen). */
  _screenSection(part = "menu") {
    const s = this._screenFull();
    const [homeTab, homeView] = this._home();
    const home = homeTab === "calendar" ? `calendar:${homeView}` : homeTab;
    const visible = this._tabs();
    const menu = s.tabs.map((t, i) => {
      const off = s.hidden.includes(t);
      return `<div class="mrow"><span class="av" style="--c:var(--fc-accent);--s:32px"><ha-icon icon="${TABS[t].icon}"></ha-icon></span>
        <span class="mn ${off ? "dim" : ""}">${esc(TABS[t].label)}<small>${off ? "Hidden" : "In the menu"}</small></span>
        <button class="ib mini" data-a="menu-move" data-id="${t}" data-dir="-1" ${i === 0 ? "disabled" : ""} title="Up"><ha-icon icon="mdi:chevron-up"></ha-icon></button>
        <button class="ib mini" data-a="menu-move" data-id="${t}" data-dir="1" ${i === s.tabs.length - 1 ? "disabled" : ""} title="Down"><ha-icon icon="mdi:chevron-down"></ha-icon></button>
        <button class="ib mini" data-a="menu-hide" data-id="${t}" title="${off ? "Show" : "Hide"}"><ha-icon icon="${off ? "mdi:eye-off-outline" : "mdi:eye-outline"}"></ha-icon></button></div>`;
    }).join("");
    const homeOpts = visible.flatMap((t) => (t === "calendar" ? VIEWS.map(([v, l]) => [`calendar:${v}`, `Calendar · ${l}`]) : [[t, TABS[t].label]]));
    const opt = (pairs, cur) => pairs.map(([v, l]) => `<option value="${esc(v)}" ${String(cur) === String(v) ? "selected" : ""}>${esc(l)}</option>`).join("");
    const lists = this._todoVisible();
    if (part === "bell") return this._bellSection(s, opt);
    if (part === "menu") return `<div class="sec">Menu</div>${menu}
      <div class="hint">Order of the pages in the side menu. Hidden pages are left out on every screen.</div>
      <div class="sec">Home screen</div>
      <div class="form">
        <div class="row"><span class="lbl">Start on</span><select name="sc_home">${opt(homeOpts, home)}</select></div>
        <div class="row"><span class="lbl">Go back</span><select name="sc_idle">${opt(IDLE_CHOICES.map(([v, l]) => [v, v ? `after ${l} without a touch` : l]), s.idle)}</select></div>
      </div>
      <div class="hint">The card opens on this page and returns to it (today, open pop-ups closed) when nobody touched the screen for that long. Forms being filled in are never closed.</div>`;
    return `<div class="sec">Calendar</div>
      <div class="form">
        <div class="row"><span class="lbl">Calendar</span><select name="sc_ov_view">${opt([...VIEWS, ["none", "No calendar"]], s.ov_view)}</select></div>
      </div>
      <div class="hint">Shows on the left, two thirds of the width. On the right, stacked:</div>
      <div class="locks">${OV_WIDGETS.map(([k, l]) => `<label class="lockrow"><input type="checkbox" name="sc_w_${k}" ${s.ov_widgets.includes(k) ? "checked" : ""}><span>${esc(l)}</span></label>`).join("")}</div>
      ${s.ov_widgets.includes("doodles") ? `<div class="form"><div class="row"><span class="lbl">Doodles</span><select name="sc_ov_doodles">${opt([1, 3, 5, 10].map((n) => [n, n === 1 ? "Only the newest" : `Newest ${n}, flipping through`]), s.ov_doodles)}</select></div></div>` : ""}
      ${s.ov_widgets.includes("lists") && lists.length ? `<div class="hint">Lists on the Overview (none ticked = all):</div>
        <div class="locks">${lists.map((x) => `<label class="lockrow"><input type="checkbox" name="sc_l_${esc(x.entity)}" ${s.ov_lists.includes(x.entity) ? "checked" : ""}><span>${esc(this._todoName(x))}</span></label>`).join("")}</div>` : ""}
      ${visible.includes("overview") ? "" : `<div class="hint">The Overview page is hidden in Menu & home screen.</div>`}`;
  }

  /** Family → a kid → what they may see and do when signed in with their own account. */
  _kidLimitsHtml(m) {
    const lim = { ...KID_DEFAULTS, ...(m.limits || {}) };
    const opt = (pairs, cur) => pairs.map(([v, l]) => `<option value="${v}" ${cur === v ? "selected" : ""}>${esc(l)}</option>`).join("");
    const pages = Object.keys(TABS).filter((t) => t !== "meals");
    const lists = this._todoAll().filter((x) => !x.hidden);
    const who = m.name || "this kid";
    return `<div class="sec">When ${esc(who)} is signed in</div>
      <div class="hint">${m.person ? `Applies when the card is opened with ${esc(who)}'s own Home Assistant account (their Person). On other accounts, like the wall tablet, everything stays as it is.` : `Pick ${esc(who)}'s Person above first: the limits apply when the card is opened with their own Home Assistant account.`} Kids never see Settings and can't create, change or delete chores and rewards; drawing and sending doodles always works.</div>
      <div class="form">
        <div class="row"><span class="lbl">Calendar</span><select name="kl_calendar">${opt([["own", "Only their own events"], ["own_family", "Their own and family events"], ["all", "Everyone's events"]], lim.calendar)}</select></div>
        <div class="row"><label class="tog"><input type="checkbox" name="kl_events" ${lim.events ? "checked" : ""}><span></span>Can add, change and delete events</label></div>
        <div class="row"><span class="lbl">Meal plan</span><select name="kl_meals">${opt([["hide", "Hidden"], ["view", "View only"], ["edit", "Can change it"]], lim.meals)}</select></div>
      </div>
      <div class="hint">Pages in ${esc(who)}'s menu:</div>
      <div class="locks">${pages.map((t) => `<label class="lockrow"><input type="checkbox" name="kl_pg_${t}" ${lim.pages.includes(t) ? "" : "checked"}><span>${esc(TABS[t].label)}</span></label>`).join("")}</div>
      ${lists.length ? `<div class="hint">Lists ${esc(who)} sees (none ticked = all). On to-do lists they only see the items linked to them.</div>
        <div class="locks">${lists.map((x) => `<label class="lockrow"><input type="checkbox" name="kl_ls_${esc(x.entity)}" ${lim.lists.includes(x.entity) ? "checked" : ""}><span>${esc(this._todoName(x))}</span></label>`).join("")}</div>` : ""}`;
  }

  /** The kid limits as ticked in the member form (null when the form has none). */
  _readLimits() {
    const root = this._dlgRoot();
    const cal = root?.querySelector('[name="kl_calendar"]');
    if (!cal) return null;
    const ticked = (prefix, on) => [...root.querySelectorAll(`input[name^="${prefix}"]`)].filter((el) => el.checked === on).map((el) => el.name.slice(prefix.length));
    return {
      calendar: cal.value,
      events: !!root.querySelector('[name="kl_events"]')?.checked,
      meals: root.querySelector('[name="kl_meals"]')?.value || "view",
      pages: ticked("kl_pg_", false),
      lists: ticked("kl_ls_", true),
    };
  }

  /** Is the Cookidoo integration set up in Home Assistant? */
  _cookidooReady() {
    return Object.values(this._hass?.entities || {}).some((e) => e.platform === "cookidoo");
  }

  /** Settings → Meals: keep the meal plan in step with Cookidoo's week planner. */
  _mealSyncSection() {
    const cm = this._data?.settings?.cookidoo_meals || {};
    const slots = this._config.meal_slots;
    const slot = (cm.slot || "dinner").toLowerCase();
    const daily = this._mealDaily();
    const mode = `<div class="sec">Meal plan</div>
      <div class="form"><div class="row"><span class="lbl">Plan</span><select name="mm_mode">
        <option value="day" ${daily ? "selected" : ""}>By day (one or more meals a day)</option>
        <option value="slots" ${daily ? "" : "selected"}>By meal (${esc(slots.join(", "))})</option></select></div></div>
      <div class="hint">By day matches Cookidoo's week planner. Meals you already planned stay either way.</div>`;
    if (!this._cookidooReady()) {
      return mode + `<div class="sec">Recipes</div>
        <div class="hint">Meals are typed in, and <b>Recent</b> offers the ones you planned lately. With the Cookidoo integration set up in Home Assistant (Settings → Devices & services → Add integration → Cookidoo), you can also pick recipes from your Cookidoo collections and search, and keep the meal plan in step with Cookidoo's week planner.</div>`;
    }
    return mode + `<div class="sec">Cookidoo week planner</div>
      <div class="form"><label class="lockrow"><input type="checkbox" name="cm_sync" ${cm.sync ? "checked" : ""}><span>Keep the meal plan and Cookidoo's week planner in step</span></label></div>
      <div class="hint">A recipe you plan here is added to that day in Cookidoo, and its ingredients go on Cookidoo's shopping list (and from there on your shopping list, with how much is for which recipe). A recipe planned in the Cookidoo app shows up here. Removing a meal on either side removes it on the other, and its ingredients leave the shopping list, unless the recipe is planned on another day too. Typed meals stay here only.</div>
      ${daily ? "" : `<div class="form"><div class="row"><span class="lbl">Recipes from the app go to</span><select name="cm_slot" ${cm.sync ? "" : "disabled"}>${slots.map((sl) => `<option value="${esc(sl.toLowerCase())}" ${sl.toLowerCase() === slot ? "selected" : ""}>${esc(sl)}</option>`).join("")}</select></div></div>
      <div class="hint">Cookidoo's planner has days, not meals. When that meal is taken, the next free one that day is used.</div>`}`;
  }

  _choreNotify() {
    const cn = this._data?.settings?.chore_notify || {};
    return { parents: cn.parents || [], every: Number(cn.every || 60) };
  }

  /** Settings → Chores: which parents get the kids' chore summary, and how often. */
  _choreNotifySection() {
    const cn = this._choreNotify();
    const ms = this._members();
    const grownups = ms.filter((m) => !m.kid);
    const kids = ms.filter((m) => m.kid);
    const can = (m) => (m.phones || []).length;
    return `<div class="sec">Summary for parents</div>
      <div class="hint">When ${kids.length ? esc(kids.map((m) => m.name).join(", ")) : "the kids"} tick chores off, they're collected and sent as one message${cn.parents.length ? "" : " (off until a parent is picked)"}: who did what, with their stars. Nothing is sent when nothing was done.${kids.length ? "" : " Mark the kids first: Family → their settings → Kid."}</div>
      ${grownups.length ? `<div class="mchips">${grownups.map((m) => `<label class="mchip ${can(m) ? "" : "dim"}" style="--c:${esc(m.color)}"><input type="checkbox" name="cn_p_${esc(m.id)}" ${cn.parents.includes(m.id) ? "checked" : ""} ${can(m) ? "" : "disabled"} hidden>${this._avatar(m, 26)}<span>${esc(m.name)}</span></label>`).join("")}</div>
        <div class="hint">Parents get it on their own phones (Family → their settings → Phones)${grownups.some((m) => !can(m)) ? `; greyed out, no phone linked: ${esc(grownups.filter((m) => !can(m)).map((m) => m.name).join(", "))}` : ""}. Tapping it opens the Chores page.</div>` : `<div class="none">Add the grown-ups in Family first.</div>`}
      <div class="form"><div class="row"><span class="lbl">Send</span><select name="cn_every">${CHORE_EVERY.map(([v, l]) => `<option value="${v}" ${cn.every === v ? "selected" : ""}>${esc(l)}</option>`).join("")}</select></div></div>
      ${grownups.some(can) ? `<div class="sec">Test</div>
<div class="form"><div class="row"><span class="lbl">Send to</span><select name="cn_test">${grownups.filter(can).map((m) => `<option value="${esc(m.id)}">${esc(m.name)}</option>`).join("")}</select><button type="button" class="pill" data-a="chores-test"><ha-icon icon="mdi:send-outline"></ha-icon>Send test</button></div></div>
        <div class="hint">Sends the summary that would go out next (or the kids' chores done so far today) to that parent's phones now.</div>` : ""}`;
  }

  /** The tiles of the settings start page: [page, icon, title, summary]. */
  _settingTiles() {
    const ms = this._members();
    const s = this._screenFull();
    const states = this._hass?.states || {};
    const name = (id) => states[id]?.attributes.friendly_name || id;
    const [homeTab, homeView] = this._home();
    const lists = this._todoAll();
    const reminders = lists.filter((x) => (x.zones || []).length).length;
    const shown = this._allSources().filter((x) => !this._isFamilyCal(x.entity) && (x.show || this._isLinked(x))).length;
    const lock = this._lockSettings();
    const phones = ms.filter((m) => (m.phones || []).length).length;
    const boxes = s.ov_widgets.length;
    return [
      ["family", "mdi:account-group-outline", "Family", ms.length ? ms.map((m) => m.name).join(", ") : "Add the family members"],
      ["screen", "mdi:menu", "Menu & home screen", `Starts on ${TABS[homeTab]?.label || homeTab}${homeTab === "calendar" && homeView ? ` · ${homeView}` : ""}${s.idle ? ` · back after ${(IDLE_CHOICES.find(([v]) => v === s.idle) || [0, `${s.idle} s`])[1]}` : ""}`],
      ["overview", "mdi:view-dashboard-outline", "Overview", `${s.ov_view === "none" ? "No calendar" : `Calendar: ${s.ov_view}`} · ${boxes} box${boxes === 1 ? "" : "es"}`],
      ["doorbell", "mdi:doorbell-video", "Doorbell", s.bell_entity ? `${name(s.bell_entity)}${s.bell_camera ? ` · ${name(s.bell_camera)}` : ""}${s.bell_actions.length ? ` · ${s.bell_actions.length} action${s.bell_actions.length === 1 ? "" : "s"}` : ""}` : "Off"],
      ["calendars", "mdi:calendar-multiple", "Calendars", `Family events: ${this._familyCal() ? name(this._familyCal()) : "Home Assistant"} · ${shown} other${shown === 1 ? "" : "s"} shown`],
      ["lists", "mdi:format-list-checks", "Lists", `${lists.length} list${lists.length === 1 ? "" : "s"}${reminders ? ` · ${reminders} with arrival reminder` : ""}`],
      ["chores", "mdi:check-circle-outline", "Chores", (() => {
        const cn = this._choreNotify();
        const names = cn.parents.map((id) => this._member(id)?.name).filter(Boolean);
        return names.length ? `Summary to ${names.join(", ")} · ${CHORE_EVERY.find(([v]) => v === cn.every)?.[1] || "every hour"}` : "No summary to parents";
      })()],
      ["meals", "mdi:silverware-fork-knife", "Meals", this._cookidooReady() ? (this._data?.settings?.cookidoo_meals?.sync ? "In step with Cookidoo's week planner" : "Cookidoo planner not linked") : "Typed meals and recent ones"],
      ["doodles", "mdi:draw", "Doodle notifications", phones ? `${phones} ${phones === 1 ? "person" : "people"} with phones` : "No phones linked"],
      ["lock", "mdi:lock-outline", "Parent lock", lock.pin_set ? "PIN set" : "No PIN"],
    ];
  }

  /** Settings → Overview → Doorbell → Additional actions (run by the integration on each ring). */
  _bellActions(s, states, name) {
    const verb = { button: "Press", input_button: "Press", script: "Run", automation: "Trigger", scene: "Turn on" };
    const icon = { switch: "mdi:toggle-switch-outline", light: "mdi:lightbulb-outline", button: "mdi:gesture-tap-button", input_button: "mdi:gesture-tap-button", script: "mdi:script-text-outline", scene: "mdi:palette-outline", automation: "mdi:robot-outline", input_boolean: "mdi:toggle-switch-outline", fan: "mdi:fan", siren: "mdi:bullhorn-outline" };
    const domain = (id) => id.split(".")[0];
    const tablet = (id) => /screen|kiosk|fully|tablet|display|foreground|wake|panel/i.test(`${id} ${name(id)}`);
    const choices = Object.keys(states).filter((id) => icon[domain(id)] && !s.bell_actions.includes(id))
      .sort((a, b) => Number(tablet(b)) - Number(tablet(a)) || name(a).localeCompare(name(b)));
    const rows = s.bell_actions.map((id) => `<div class="mrow"><span class="av" style="--c:var(--fc-accent);--s:32px"><ha-icon icon="${icon[domain(id)] || "mdi:flash"}"></ha-icon></span>
      <span class="mn ${states[id] ? "" : "dim"}">${esc(verb[domain(id)] || "Turn on")} ${esc(name(id))}<small>${esc(id)}${states[id] ? "" : " · not found"}</small></span>
      <button class="ib mini" data-a="bell-act-del" data-id="${esc(id)}" title="Remove"><ha-icon icon="mdi:close"></ha-icon></button></div>`).join("");
    return `<div class="sec">Additional actions</div>${rows}
      <div class="form"><div class="row"><span class="lbl">Add</span><select name="sc_bell_add"><option value="">— pick a switch, light, button, script… —</option>${choices.map((id) => `<option value="${esc(id)}">${esc(verb[domain(id)] || "Turn on")}: ${esc(name(id))} · ${esc(id)}</option>`).join("")}</select></div></div>
      <div class="hint">Done by Home Assistant once on every ring, even when no screen is open. E.g. a wall tablet's Fully Kiosk <i>Screen</i> switch turns its screen on (add one per tablet), or <i>Bring to foreground</i> shows the dashboard.</div>`;
  }

  /** Settings → Overview → Doorbell. */
  _bellSection(s, opt) {
    const states = this._hass?.states || {};
    const name = (id) => states[id]?.attributes.friendly_name || id;
    const bellish = (id) => states[id]?.attributes.device_class === "doorbell" || /door|bell|ring|ding|klingel/i.test(`${id} ${name(id)}`);
    const sensors = Object.keys(states).filter((id) => /^(binary_sensor|event|sensor|input_boolean|switch)\./.test(id))
      .sort((a, b) => Number(bellish(b)) - Number(bellish(a)) || name(a).localeCompare(name(b)));
    const cams = Object.keys(states).filter((id) => id.startsWith("camera.")).sort((a, b) => name(a).localeCompare(name(b)));
    const isEvent = s.bell_entity.startsWith("event.");
    const cur = s.bell_entity && states[s.bell_entity] ? states[s.bell_entity].state : "";
    return `<div class="sec">Doorbell</div>
      <div class="form">
        <div class="row"><span class="lbl">Doorbell</span><select name="sc_bell_entity">${opt([["", "— none —"], ...sensors.map((id) => [id, `${name(id)} · ${id}`])], s.bell_entity)}</select></div>
        ${s.bell_entity && !isEvent ? `<div class="row"><span class="lbl">Rings when</span><input name="sc_bell_state" value="${esc(s.bell_state)}" placeholder="on" autocomplete="off"></div>` : ""}
        ${isEvent ? `<div class="row"><span class="lbl">Show for</span><select name="sc_bell_hold">${opt([15, 30, 60, 120, 300].map((n) => [n, n < 60 ? `${n} seconds` : `${n / 60} minute${n > 60 ? "s" : ""}`]), s.bell_hold)}</select></div>` : ""}
        <div class="row"><span class="lbl">Camera</span><select name="sc_bell_camera">${opt([["", "— none —"], ...cams.map((id) => [id, name(id)])], s.bell_camera)}</select></div>
        ${s.bell_camera ? `<div class="row"><span class="lbl">While loading</span><select name="sc_bell_still">${opt([["", `Automatic${this._bellStill(true) ? ` (${name(this._bellStill(true))})` : ""}`], ...Object.keys(states).filter((id) => id.startsWith("image.") || id.startsWith("camera.")).sort((a, b) => name(a).localeCompare(name(b))).map((id) => [id, `${name(id)} · ${id}`])], s.bell_still)}</select></div>` : ""}
      </div>
      ${s.bell_entity ? `<div class="row"><label class="tog"><input type="checkbox" name="sc_bell_sound" ${s.bell_sound ? "checked" : ""}><span></span>Ding-dong sound</label><span class="grow"></span><button type="button" class="pill" data-a="bell-test"><ha-icon icon="mdi:volume-high"></ha-icon>Test</button></div>
        <div class="hint">Every screen showing the card plays it once when the doorbell starts ringing. Browsers only allow sound after the screen was touched once; in Fully Kiosk you can also turn on <i>Web content → Autoplay audio</i>.</div>` : ""}
      ${s.bell_entity ? this._bellActions(s, states, name) : ""}
      ${s.bell_camera ? `<div class="hint">Shown until the live picture plays. Automatic = the last picture of the camera's device (e.g. its snapshot or last event image), otherwise the camera's current still.</div>` : ""}
      <div class="hint">${s.bell_entity
        ? (isEvent ? "An event entity: the camera shows after each ring for the time picked above." : `While the doorbell's state is “${esc(s.bell_state)}” (it is “${esc(cur)}” right now), the Overview shows the camera live where the doodles are. When it changes back, the doodles return.`)
        : "When someone rings, the Overview shows the doorbell camera live in place of the doodles, until the doorbell goes back to normal."}</div>`;
  }

  /** Save the screen settings (shown right away, stored for every screen). */
  _saveScreen(screen) {
    this._data.settings = { ...this._data.settings, screen };
    this._bellEl = null;
    this._bellLive = false;
    this._ring = !this._ringing(); // force a fresh check below
    this._bellCheck();
    this._render();
    this._renderForm();
    // until the save is stored, a reload must not bring back the old settings
    const pending = (this._pendingScreen = screen);
    this._call("settings/save", { settings: { screen } }).catch(() => {}).finally(() => {
      setTimeout(() => { if (this._pendingScreen === pending) this._pendingScreen = null; }, 1500);
    });
  }

  _lockSection() {
    const st = this._lockSettings();
    const f = this._form;
    const boxes = (checked) => `<div class="locks">${Object.entries(LOCK_LABELS).map(([k, label]) => `<label class="lockrow"><input type="checkbox" name="lock_${k}" ${checked.includes(k) || k === "settings" ? "checked" : ""} ${k === "settings" ? "disabled" : ""}><span>${esc(label)}</span></label>`).join("")}</div>`;
    if (f.pinEdit) {
      return `<div class="form pinedit">
        <div class="row"><span class="lbl">${f.pinEdit.mode === "new" ? "PIN" : "New PIN"}</span><input name="p1" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" placeholder="4–8 digits" autocomplete="new-password"></div>
        <div class="row"><span class="lbl">Repeat</span><input name="p2" type="password" inputmode="numeric" pattern="[0-9]*" maxlength="8" autocomplete="new-password"></div>
        ${f.pinEdit.mode === "new" ? `<div class="hint">The PIN protects:</div>${boxes(f.pinEdit.locked)}` : ""}
        <div class="err" hidden></div>
        <div class="row"><span class="grow"></span><button class="pill" data-a="pin-cancel">Cancel</button><button class="pill primary" data-a="pin-save"><ha-icon icon="mdi:lock"></ha-icon>Save PIN</button></div>
      </div>`;
    }
    if (!st.pin_set) {
      return `<div class="hint">Protect Settings, chores, rewards and more with a PIN, so only parents can change them.</div>
        <button class="pill wide" data-a="pin-new"><ha-icon icon="mdi:lock-plus-outline"></ha-icon>Set a parent PIN</button>`;
    }
    return `<div class="hint">A PIN is set. Ticked items need it; after entering it, everything stays unlocked for ${st.unlock_minutes || 5} minutes or until you tap Lock. Settings is always protected.</div>
      ${boxes(st.locked || [])}
      <div class="row"><button class="pill" data-a="pin-new"><ha-icon icon="mdi:form-textbox-password"></ha-icon>Change PIN</button><button class="pill danger" data-a="pin-remove"><ha-icon icon="mdi:lock-off-outline"></ha-icon>Remove PIN</button></div>
      <div class="hint">Forgot the PIN? A Home Assistant admin can run the action <b>family_calendar.reset_pin</b>.</div>`;
  }

  _settingsForm() {
    const f = this._form;
    const persons = Object.keys(this._hass?.states || {}).filter((id) => id.startsWith("person."));
    let body;
    if (f.src) {
      const x = f.src;
      const used = new Set(this._sources().map((y) => y.entity));
      const cals = Object.keys(this._hass?.states || {}).filter((id) => id.startsWith("calendar.") && !id.startsWith("calendar.family_calendar") && (id === x.entity || !used.has(id)));
      const fname = (id) => this._hass.states[id]?.attributes.friendly_name || id;
      body = `<form class="db form" onsubmit="return false">
        ${x.isNew
          ? `<div class="row"><span class="lbl">Calendar</span><select name="s_entity">${cals.map((id) => `<option value="${esc(id)}" ${x.entity === id ? "selected" : ""}>${esc(fname(id))}</option>`).join("")}</select></div>
             ${cals.length ? "" : `<div class="hint">No other calendars found. Add Google Calendar, CalDAV (iCloud, Nextcloud...) or another calendar integration in Home Assistant first.</div>`}`
          : `<div class="row"><span class="lbl">Calendar</span><span>${esc(fname(x.entity))}<small class="hint"> · ${esc(x.entity)}</small></span></div>`}
        <div class="row"><span class="lbl">Name</span><input name="s_name" class="big" placeholder="Your name for it, e.g. Soccer" value="${esc(x.name)}" autocomplete="off"></div>
        <div class="hint">Leave empty to use the calendar's own name.</div>
        <div class="sec">Color</div>
        <div class="row colors"><button type="button" class="sw auto ${!x.color ? "on" : ""}" data-a="src-color" data-v="" title="Automatic: the person's color">A</button>${COLORS.map((c) => `<button type="button" class="sw ${x.color === c ? "on" : ""}" style="--c:${c}" data-a="src-color" data-v="${c}"></button>`).join("")}</div>
        <div class="sec">Belongs to</div>
        ${this._members().length
          ? `<div class="mchips">${this._members().map((m) => `<button type="button" class="mchip ${(x.members || []).includes(m.id) ? "on" : ""}" style="--c:${esc(m.color)}" data-a="src-member" data-id="${esc(m.id)}">${this._avatar(m, 26)}<span>${esc(m.name)}</span></button>`).join("")}</div>
             <div class="hint">${(x.members || []).length ? "" : "Nobody picked = the whole family. "}Pick one or more people.</div>`
          : `<div class="hint">Add family members first.</div>`}
        ${(x.members || []).length
          ? `<div class="hint">This is ${esc(this._srcOwner(x))}'s calendar: its events show as theirs (their color, their pill filter, their Day column) and their events are saved here. It is not shown as a calendar of its own.</div>`
          : `<div class="row"><label class="tog"><input type="checkbox" name="s_show" ${x.show ? "checked" : ""}><span></span>Show on the calendar</label></div>
             <div class="hint">Off = not used at all. On = its events show (in this color) and it can be switched on/off in the view menu.</div>`}
        <div class="sec">School breaks</div>
        <div class="row"><label class="tog"><input type="checkbox" name="s_breaks" ${x.breaks ? "checked" : ""}><span></span>Use its breaks for chores</label></div>
        <div class="hint">All-day events like "Winter Break", "Spring Break", "No School" or "Teacher Workday" count as school breaks${(x.members || []).length ? ` for ${esc(this._srcOwner(x))}` : " for everyone"}: chores set to rest on school breaks are paused on those days. Good for a school calendar.</div>
      </form>
      <div class="df">${x.stored ? `<button class="pill" data-a="delete-src" title="Forget your name, color and owner for this calendar"><ha-icon icon="mdi:restore"></ha-icon>Reset</button>` : ""}<span class="grow"></span><button class="pill" data-a="cancel-src">Back</button><button class="pill primary" data-a="save-src"><ha-icon icon="mdi:check"></ha-icon>Save</button></div>`;
    } else if (f.edit) {
      const m = f.edit;
      body = `<form class="db form" onsubmit="return false">
        <div class="row center">${this._avatar({ ...m, name: m.name || "?" }, 56)}</div>
        <div class="row"><input name="m_name" class="big" placeholder="Name" value="${esc(m.name)}" autofocus autocomplete="off"></div>
        <div class="sec">Color</div>
        <div class="row colors">${COLORS.map((c) => `<button type="button" class="sw ${m.color === c ? "on" : ""}" style="--c:${c}" data-a="member-color" data-v="${c}"></button>`).join("")}</div>
        <div class="row"><span class="lbl">Emoji</span><input name="m_emoji" placeholder="e.g. 🦖 (optional)" value="${esc(m.emoji)}" maxlength="8"></div>
        <div class="row"><span class="lbl">Photo</span><label class="pill"><ha-icon icon="mdi:camera-outline"></ha-icon>${(m.photoNew ?? m.photo) ? "Change photo" : "Add photo"}<input type="file" accept="image/*" name="m_photo" hidden></label>${(m.photoNew ?? m.photo) ? `<button type="button" class="pill" data-a="member-photo-del"><ha-icon icon="mdi:close"></ha-icon>Remove</button>` : ""}</div>
        <div class="hint">For people without a Home Assistant account. It's used instead of the Person's picture.</div>
        <div class="row"><span class="lbl">Person</span><select name="m_person"><option value="">— none —</option>${persons.map((p) => `<option value="${esc(p)}" ${m.person === p ? "selected" : ""}>${esc(this._hass.states[p].attributes.friendly_name || p)}</option>`).join("")}</select></div>
        <div class="hint">Their Home Assistant person: their picture (unless a photo is added above), and how the card knows it's them when they're signed in (Doodles are then sent from them automatically).</div>
        <div class="row"><span class="lbl">Birthday</span><input type="date" name="m_birthday" value="${esc(m.birthday)}"></div>
        <div class="row"><label class="tog"><input type="checkbox" name="m_kid" ${m.kid ? "checked" : ""}><span></span>Kid</label></div>
        <div class="hint">The chores kids tick off are collected for the parents' summary (Settings → Chores).</div>
        ${m.kid ? this._kidLimitsHtml(m) : ""}
        <div class="sec">Calendars</div>
        ${this._allSources().some((x) => !this._isFamilyCal(x.entity))
          ? `<div class="calpick">${this._allSources().filter((x) => !this._isFamilyCal(x.entity)).map((x) => {
              const on = m.cals.includes(x.entity);
              const color = x.color || (on ? m.color : "") || this._srcColor(x);
              return `<button type="button" class="cal ${on ? "on" : ""}" style="--c:${esc(color)}" data-a="member-cal" data-id="${esc(x.entity)}"><span class="cdot"><ha-icon icon="mdi:calendar-sync"></ha-icon></span><span><b>${esc(this._srcName(x))}</b><small>${esc(x.entity.replace("calendar.", ""))}</small></span>${on ? `<ha-icon class="tick" icon="mdi:check-circle"></ha-icon>` : ""}</button>`;
            }).join("")}</div>
            <div class="hint">Pick the Home Assistant calendars that are ${esc(m.name || "this person")}'s (Google, school, sports...). Their events show in ${esc(m.name || "their")} color and filter.</div>`
          : `<div class="hint">No other calendars in Home Assistant yet. Google Calendar, CalDAV and Local Calendar ones appear here.</div>`}
        <div class="sec">Phones</div>
        ${this._phonePicker(m.phones || [], this._personPhones(m.person))}
        <div class="hint">Birthdays appear on the calendar every year. Adding or renaming someone briefly reloads the Family Calendar entities.</div>
      </form>
      <div class="df"><button class="pill" data-a="cancel-member">Back</button><span class="grow"></span><button class="pill primary" data-a="save-member"><ha-icon icon="mdi:check"></ha-icon>Save</button></div>`;
    } else {
      // the start page shows tiles; each opens one part of the settings
      const ms = this._members();
      const pages = {
        family: () => `        <div class="sec">Family members</div>
        ${ms.map((m, i) => `<div class="mrow">${this._avatar(m, 36)}<span class="mn">${esc(m.name)}${m.birthday || m.kid ? `<small>${m.kid ? "Kid" : ""}${m.kid && m.birthday ? " · " : ""}${m.birthday ? `🎂 ${esc(this._fmt(parseYmd(m.birthday), { month: "short", day: "numeric" }))}` : ""}</small>` : ""}</span>
          <button class="ib mini" data-a="move-member" data-id="${esc(m.id)}" data-dir="-1" ${i === 0 ? "disabled" : ""}><ha-icon icon="mdi:chevron-up"></ha-icon></button>
          <button class="ib mini" data-a="move-member" data-id="${esc(m.id)}" data-dir="1" ${i === ms.length - 1 ? "disabled" : ""}><ha-icon icon="mdi:chevron-down"></ha-icon></button>
          <button class="ib mini" data-a="edit-member" data-id="${esc(m.id)}"><ha-icon icon="mdi:pencil"></ha-icon></button>
          <button class="ib mini" data-a="delete-member" data-id="${esc(m.id)}"><ha-icon icon="mdi:delete-outline"></ha-icon></button></div>`).join("") || `<div class="none">No one yet. Add each family member to give them a color.</div>`}
        <button class="pill wide" data-a="new-member"><ha-icon icon="mdi:account-plus"></ha-icon>Add family member</button>
`,
        screen: () => this._screenSection("menu"),
        overview: () => this._screenSection("overview"),
        doorbell: () => this._screenSection("bell"),
        calendars: () => `        <div class="sec">Family calendar</div>
        <div class="row form"><select name="family_cal" data-a-change="family-cal">
          <option value="">Stored in Home Assistant</option>
          ${this._allSources().filter((x) => Number(this._hass?.states[x.entity]?.attributes.supported_features || 0) & 1).map((x) => `<option value="${esc(x.entity)}" ${this._familyCal() === x.entity ? "selected" : ""}>${esc(this._hass.states[x.entity]?.attributes.friendly_name || x.entity)}</option>`).join("")}</select></div>
        <div class="hint">Where events of the whole family live. Pick a Google (or other) calendar to keep them there; "Who" is saved in the event's description.</div>
        ${this._familyCal() && f.localCount ? `<button class="pill wide" data-a="move-family"><ha-icon icon="mdi:calendar-export"></ha-icon>Move ${f.localCount} family event${f.localCount > 1 ? "s" : ""} from Home Assistant to ${esc(this._hass.states[this._familyCal()]?.attributes.friendly_name || "it")}</button>` : ""}
        <div class="sec">Family members' calendars</div>
        ${(() => {
          const linked = this._allSources().filter((x) => this._isLinked(x));
          return linked.map((x) => {
            const ok = this._canCreate(x.entity);
            return `<div class="mrow"><span class="av" style="--c:${esc(this._srcColor(x))};--s:36px"><ha-icon icon="mdi:calendar-account"></ha-icon></span>
              <span class="mn">${esc(this._srcOwner(x))}<small>${esc(this._hass.states[x.entity]?.attributes.friendly_name || x.entity)} · ${ok ? "events are saved here" : "read only in Home Assistant"}</small></span>
              <button class="ib mini" data-a="edit-src" data-id="${esc(x.entity)}" title="Name, color, people"><ha-icon icon="mdi:pencil"></ha-icon></button></div>`;
          }).join("") || `<div class="none">None yet. Link a person's own calendar (e.g. their Google calendar) in Family → their settings → Calendars.</div>`;
        })()}
        <div class="sec">Other calendars</div>
        ${(() => {
          const others = this._allSources().filter((x) => !this._isFamilyCal(x.entity) && !this._isLinked(x));
          return others.map((x) => `<div class="mrow"><span class="av" style="--c:${esc(this._srcColor(x))};--s:36px"><ha-icon icon="mdi:calendar-sync"></ha-icon></span>
              <span class="mn ${x.show ? "" : "dim"}">${esc(this._srcName(x))}<small>${x.show ? "Shown on the calendar" : "Not shown"}</small></span>
              <button class="ib mini" data-a="toggle-src" data-id="${esc(x.entity)}" title="${x.show ? "Don't show" : "Show on the calendar"}"><ha-icon icon="${x.show ? "mdi:eye-outline" : "mdi:eye-off-outline"}"></ha-icon></button>
              <button class="ib mini" data-a="edit-src" data-id="${esc(x.entity)}" title="Name, color, people"><ha-icon icon="mdi:pencil"></ha-icon></button></div>`).join("")
            || `<div class="none">No other calendars in Home Assistant.</div>`;
        })()}
        <div class="hint">Other calendars are only shown if you switch them on with the eye.</div>
`,
        lists: () => `        <div class="sec">Lists</div>
        ${this._todoAll().map((x) => `<div class="mrow"><span class="av" style="--c:var(--fc-accent2);--s:36px"><ha-icon icon="${esc(this._todoIcon(x))}"></ha-icon></span>
            <span class="mn ${x.hidden ? "dim" : ""}">${esc(this._todoName(x))}<small>${x.hidden ? "Hidden · " : ""}${esc(x.entity)}</small></span>
            <button class="ib mini" data-a="toggle-list" data-id="${esc(x.entity)}" title="${x.hidden ? "Show" : "Hide"}"><ha-icon icon="${x.hidden ? "mdi:eye-off-outline" : "mdi:eye-outline"}"></ha-icon></button>
            <button class="ib mini" data-a="edit-list" data-id="${esc(x.entity)}" title="Name, icon"><ha-icon icon="mdi:pencil"></ha-icon></button></div>`).join("") || `<div class="none">No to-do lists in Home Assistant yet (Local To-do, Google Tasks, Shopping list...).</div>`}
`,
        chores: () => this._choreNotifySection(),
        meals: () => this._mealSyncSection(),
        doodles: () => `        <div class="sec">Doodle notifications</div>
        ${this._doodleNotifySection()}
`,
        lock: () => `        <div class="sec">Parent lock</div>
        ${this._lockSection()}
`,
      };
      const page = pages[f.page] ? f.page : "";
      body = page
        ? `<div class="db setpage">${pages[page]()}</div>`
        : `<div class="db"><div class="settiles">${this._settingTiles().map(([k, icon, title, sub]) => `<button class="settile" data-a="set-page" data-v="${k}"><span class="av" style="--c:var(--fc-accent);--s:40px"><ha-icon icon="${icon}"></ha-icon></span><span class="mn">${esc(title)}<small>${esc(sub)}</small></span><ha-icon class="chev" icon="mdi:chevron-right"></ha-icon></button>`).join("")}</div>
        <div class="hint">Theme, background and views are set in the card's editor. Family Calendar v${VERSION}${this._data?.version && this._data.version !== VERSION ? ` (integration v${esc(this._data.version)} – reload the page)` : ""}.</div>
      </div>`;
    }
    const tile = !f.src && !f.edit && this._settingTiles().find(([k]) => k === f.page);
    const head = f.src ? (f.src.isNew ? "Link a calendar" : `Edit ${this._srcName(f.src)}`) : f.edit ? (f.edit.id ? `Edit ${f.edit.name}` : "New family member") : tile ? tile[2] : "Settings";
    const back = tile ? `<button class="ib" data-a="set-page" data-v="" title="All settings"><ha-icon icon="mdi:arrow-left"></ha-icon></button>` : "";
    this._showDialog((back ? this._head(head).replace('<div class="dh">', `<div class="dh">${back}`) : this._head(head)) + body);
    if (this._pageShown !== (f.page || "") + (f.edit ? "e" : "") + (f.src ? "s" : "")) {
      this._pageShown = (f.page || "") + (f.edit ? "e" : "") + (f.src ? "s" : "");
      const d = this._dlgRoot()?.querySelector(".dlg");
      if (d) d.scrollTop = 0; // a new page starts at the top
    }
  }
}

/* ------------------------------------------------------------------ */
/* Draw a Doodle: strokes of normalized points, drawn and played back */
/* ------------------------------------------------------------------ */

export const DOODLE_TYPES = [["pen", "Pen", "mdi:pen"], ["marker", "Marker", "mdi:marker"], ["neon", "Neon", "mdi:creation"], ["rainbow", "Rainbow", "mdi:looks"]];
export const DOODLE_SIZES = [0.005, 0.011, 0.022];
export const DOODLE_COLORS = ["#1d1d1f", "#ffffff", "#f25f5c", "#f7a23b", "#ffd34d", "#34c38f", "#2ec4d6", "#4f8ef7", "#9b6cf2", "#f2709c", "#8d5a3b", "#7f8c9a"];
export const DOODLE_PAPERS = ["#ffffff", "#fff6e5", "#1d1f2b", "#dff1ff"];

export const doodlePoints = (strokes) => strokes.reduce((n, st) => n + st.p.length, 0);

/** Draw one stroke (optionally only its first `upto` points) into a box {x, y, w, h}. */
export function drawStroke(ctx, st, box, upto = Infinity) {
  const pts = st.p.slice(0, Math.max(1, Math.min(upto, st.p.length)));
  if (!pts.length) return;
  const X = (q) => box.x + q[0] * box.w;
  const Y = (q) => box.y + q[1] * box.h;
  const lw = Math.max(1, st.w * box.w);
  ctx.save();
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  const path = () => {
    ctx.beginPath();
    ctx.moveTo(X(pts[0]), Y(pts[0]));
    if (pts.length === 1) ctx.lineTo(X(pts[0]) + 0.01, Y(pts[0]));
    for (let i = 1; i < pts.length; i++) ctx.lineTo(X(pts[i]), Y(pts[i]));
  };
  if (st.t === "rainbow") {
    ctx.lineWidth = lw * 1.4;
    for (let i = 0; i < pts.length; i++) {
      const a = pts[Math.max(0, i - 1)], b = pts[i];
      ctx.strokeStyle = `hsl(${(i * 7) % 360} 90% 58%)`;
      ctx.beginPath();
      ctx.moveTo(X(a), Y(a));
      ctx.lineTo(X(b) + (i === 0 ? 0.01 : 0), Y(b));
      ctx.stroke();
    }
  } else {
    ctx.strokeStyle = st.c;
    ctx.lineWidth = st.t === "marker" ? lw * 2.4 : lw;
    if (st.t === "marker") ctx.globalAlpha = 0.5;
    if (st.t === "neon") { ctx.shadowColor = st.c; ctx.shadowBlur = lw * 2.5; }
    path();
    ctx.stroke();
    if (st.t === "neon") {
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255,255,255,.85)";
      ctx.lineWidth = Math.max(1, lw * 0.35);
      ctx.stroke();
    }
  }
  ctx.restore();
}

/** A doodle as a PNG data URL (for the media folder), 1200 px wide. */
export function doodlePng(doodle, width = 1200) {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = Math.max(1, Math.round(width / (doodle.aspect || 1.333)));
  renderDoodle(canvas.getContext("2d"), doodle, canvas.width, canvas.height);
  return canvas.toDataURL("image/png");
}

/** Paper + all strokes, up to `upto` points in total (for playback), letterboxed into the canvas. */
/** A two-tone doorbell chime (ding … dong), made with Web Audio: bell-like partials that fade out. */
export function dingDong(ctx, volume = 0.5) {
  const out = ctx.createGain();
  out.gain.value = volume;
  out.connect(ctx.destination);
  const strike = (freq, at) => {
    for (const [mult, amp, len] of [[1, 1, 1.9], [2, 0.25, 1.1], [3, 0.12, 0.7], [4.2, 0.06, 0.4]]) {
      const osc = ctx.createOscillator();
      const gain = ctx.createGain();
      osc.type = "sine";
      osc.frequency.value = freq * mult;
      gain.gain.setValueAtTime(0.0001, at);
      gain.gain.exponentialRampToValueAtTime(amp, at + 0.012);
      gain.gain.exponentialRampToValueAtTime(0.0001, at + len);
      osc.connect(gain).connect(out);
      osc.start(at);
      osc.stop(at + len + 0.05);
    }
  };
  const t = ctx.currentTime + 0.05;
  strike(659.25, t); // E5: ding
  strike(523.25, t + 0.6); // C5: dong
}

/** First element matching sel inside el, looking through shadow roots too. */
export function deepFind(el, sel, depth = 0) {
  const root = el?.shadowRoot || el;
  if (!root || depth > 10) return null;
  const hit = root.querySelector?.(sel);
  if (hit) return hit;
  for (const child of root.querySelectorAll?.("*") || []) {
    if (child.shadowRoot) {
      const found = deepFind(child, sel, depth + 1);
      if (found) return found;
    }
  }
  return null;
}

/** A photo file -> a centered square JPEG data URL (small enough to store and show fast). */
export function squarePhoto(file, size = 320) {
  return new Promise((resolve, reject) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      const side = Math.min(img.naturalWidth, img.naturalHeight);
      if (!side) { URL.revokeObjectURL(url); return reject(new Error("empty")); }
      const c = document.createElement("canvas");
      c.width = c.height = size;
      const ctx = c.getContext("2d");
      ctx.fillStyle = "#ffffff";
      ctx.fillRect(0, 0, size, size);
      ctx.drawImage(img, (img.naturalWidth - side) / 2, (img.naturalHeight - side) / 2, side, side, 0, 0, size, size);
      URL.revokeObjectURL(url);
      resolve(c.toDataURL("image/jpeg", 0.85));
    };
    img.onerror = () => { URL.revokeObjectURL(url); reject(new Error("bad image")); };
    img.src = url;
  });
}

export function renderDoodle(ctx, doodle, W, H, upto = Infinity) {
  ctx.clearRect(0, 0, W, H);
  const aspect = doodle.aspect || W / H;
  let w = W, h = W / aspect;
  if (h > H) { h = H; w = H * aspect; }
  const box = { x: (W - w) / 2, y: (H - h) / 2, w, h };
  ctx.fillStyle = doodle.bg || "#ffffff";
  ctx.fillRect(box.x, box.y, box.w, box.h);
  let left = upto;
  for (const st of doodle.strokes || []) {
    if (left <= 0) break;
    drawStroke(ctx, st, box, left);
    left -= st.p.length;
  }
  return box;
}

/* Chore schedule, mirrors recurrence.chore_due (weekdays are Monday = 0). */
export function choreDue(chore, date) {
  const r = chore.repeat || {};
  const day = ymd(date);
  if (chore.since && day < chore.since) return false;
  const wd = (date.getDay() + 6) % 7;
  if (r.type === "once") return r.date === day;
  if (r.type === "weekdays") return wd < 5;
  if (r.type === "weekly") return (r.days && r.days.length ? r.days : [0]).includes(wd);
  if (r.type === "monthly") {
    // on that day of the month; the 31st falls on the last day of shorter months
    const last = new Date(date.getFullYear(), date.getMonth() + 1, 0).getDate();
    return date.getDate() === Math.min(Number(r.day) || 1, last);
  }
  return true;
}

// Words in a calendar event's title that mean "no school" (same as breaks.py).
const BREAK_WORDS = /\b(break|vacation|holidays?|no school|school closed|recess|day off|teacher work ?day|inservice|in-service|staff development|ferien|vacances|vacaciones|vakantie)\b/i;
export function isBreakTitle(title) {
  return BREAK_WORDS.test(title || "");
}

/** Kinds of break ("school", "vacation") a member has on a day; "" member = a chore for anyone. */
export function breakKinds(day, member, breaks) {
  const out = new Set();
  for (const b of breaks || []) {
    if (b.start <= day && day <= b.end && (!b.members?.length || !member || b.members.includes(member))) out.add(b.kind || "school");
  }
  return out;
}

/** Does a chore with this pause rest on a day with these kinds of break? (see breaks.py) */
export function chorePaused(pause, kinds) {
  if (pause === "school") return kinds.size > 0;
  if (pause === "vacation") return kinds.has("vacation");
  if (pause === "only") return !kinds.has("school") || kinds.has("vacation");
  return false;
}

// The add-item form inside the card.
FamilyCalendarCard.prototype._onCardSubmit = async function (e) {
  const form = e.composedPath().find((n) => n.dataset?.form === "item");
  if (!form) return;
  e.preventDefault();
  const input = form.querySelector("input");
  const text = input.value.trim();
  const list = form.dataset.list || this._listId;
  if (!text || !list) return;
  input.value = "";
  this._todoCall("add_item", { item: text }, list).then(() => this.shadowRoot.querySelector(`.addrow[data-list="${list}"] input, .addrow:not([data-list]) input`)?.focus());
};
const _origRender = FamilyCalendarCard.prototype._render;
FamilyCalendarCard.prototype._render = function () {
  const first = !this._shell;
  _origRender.call(this);
  if (first && this._shell) this.shadowRoot.addEventListener("submit", (e) => this._onCardSubmit(e));
};


const STYLE = `
:host { display:block; }
ha-card { overflow:hidden; height:100%; position:relative; }
ha-card.bg-transparent { background:none !important; box-shadow:none !important; border:none !important; --ha-card-border-width:0; backdrop-filter:none; }
ha-card.bg-glass { background:rgba(30,32,44,0.45) !important; backdrop-filter:blur(18px) saturate(1.5); -webkit-backdrop-filter:blur(18px) saturate(1.5); border:0.5px solid rgba(255,255,255,0.14) !important; }
.fc { --fc-text:var(--primary-text-color,#1d1d1f); --fc-muted:var(--secondary-text-color,#6b6b70);
  --fc-line:rgba(127,127,127,0.22); --fc-line:color-mix(in srgb, var(--fc-text) 13%, transparent);
  --fc-tint:rgba(127,127,127,0.06); --fc-tint:color-mix(in srgb, var(--fc-text) 4%, transparent);
  --fc-soft:color-mix(in srgb, var(--fc-accent) 14%, transparent);
  position:relative; display:flex; flex-direction:column; color:var(--fc-text); font-family:var(--paper-font-body1_-_font-family, inherit); container-type:inline-size; min-height:560px; }
.fc.fixed { min-height:0; }
.fx { position:absolute; inset:0 0 auto 0; height:120px; overflow:hidden; pointer-events:none; z-index:0;
  background:linear-gradient(120deg, color-mix(in srgb, var(--fc-accent) 22%, transparent), color-mix(in srgb, var(--fc-accent2) 10%, transparent) 60%, transparent);
  -webkit-mask-image:linear-gradient(#000 55%, transparent); mask-image:linear-gradient(#000 55%, transparent); }
.fx .decor { position:absolute; left:46%; top:8px; display:flex; gap:10px; font-size:30px; opacity:.55; }
.fx .decor span { transform:rotate(calc(var(--i) * 12deg - 10deg)); }
.fx i { position:absolute; top:-30px; font-style:normal; opacity:.7; animation:fall linear infinite; }
@keyframes fall { to { transform:translate(30px, 150px) rotate(220deg); opacity:0; } }
@media (prefers-reduced-motion: reduce) { .fx i { display:none; } }
.hdr { position:relative; z-index:1; padding:14px 18px 6px; }
.top { display:flex; align-items:flex-start; justify-content:space-between; gap:12px; }
.ttl { font-size:13px; text-transform:uppercase; letter-spacing:.08em; color:var(--fc-muted); }
.big { font-size:clamp(20px, 3.4cqi, 34px); font-weight:700; line-height:1.15; }
.right { display:flex; align-items:center; gap:14px; }
.clock { font-size:clamp(20px, 3cqi, 32px); font-weight:300; font-variant-numeric:tabular-nums; }
.wx { display:flex; align-items:center; gap:4px; font-size:clamp(18px, 2.4cqi, 26px); cursor:pointer; }
.wx ha-icon { --mdc-icon-size:30px; color:var(--fc-accent2); }
/* no date, clock or weather: the people and the view button share one row */
.slimhdr .hdr { display:flex; align-items:center; padding:12px 18px 6px; }
.slimhdr .pwrap { flex:1; min-width:0; }
.slimhdr .top { order:1; flex:none; align-items:center; }
.slimhdr .people { margin-top:0; }
.slimhdr .vwrap.in { margin-left:12px; }
.slimhdr .vwrap:not(.in) { height:0; }
.slimhdr .lockpill { margin-left:12px; }
.slimhdr .fx .decor { display:none; }
.slimhdr .vmenu { top:56px; }
.people { display:flex; flex-wrap:nowrap; gap:8px; margin-top:10px; min-width:0; }
.person { flex:1 1 0; min-width:0; max-width:300px; container-type:inline-size; display:flex; align-items:center; gap:8px; border:none; text-align:left;
  background:color-mix(in srgb, var(--c, var(--fc-accent)) 16%, transparent); color:var(--fc-text); border-radius:999px; padding:4px 14px 4px 4px; cursor:pointer; font:inherit; font-size:14px; transition:opacity .2s, filter .2s; }
.person.fam, .person.add { flex:0 0 auto; padding:4px; container-type:normal; }
.person.add { padding-right:14px; }
.person.off { opacity:.4; filter:grayscale(1); }
.ring { flex:none; padding:3px; border-radius:50%; display:flex; background:conic-gradient(var(--c) var(--p), color-mix(in srgb, var(--c) 22%, transparent) 0); }
.ring .av { box-shadow:none; }
.pinfo { min-width:0; display:flex; flex-direction:column; line-height:1.2; }
.pinfo b, .pinfo small, .pchores { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.pinfo small { color:var(--fc-muted); font-size:12px; }
.pchores { font-size:15px; letter-spacing:1px; margin-top:1px; }
@container (max-width: 150px) { .pchores, .pinfo small { display:none; } }
@container (max-width: 80px) { .pinfo { display:none; } }
.vwrap { display:grid; grid-template-columns:0fr; opacity:0; transform:translateX(60px); margin-left:-14px; transition:grid-template-columns .4s ease, opacity .3s ease, transform .4s ease, margin-left .4s ease; pointer-events:none; }
.vwrap > div { min-width:0; overflow:hidden; }
.vwrap.in { grid-template-columns:1fr; opacity:1; transform:none; margin-left:0; pointer-events:auto; }
.pwrap { display:grid; grid-template-rows:0fr; opacity:0; transform:translateY(-14px); transition:grid-template-rows .4s ease, opacity .3s ease, transform .4s ease; pointer-events:none; }
.pwrap > .pinner { min-height:0; overflow:hidden; padding:3px; margin:-3px; }
.pwrap.in { grid-template-rows:1fr; opacity:1; transform:none; pointer-events:auto; }
@media (prefers-reduced-motion: reduce) { .vwrap, .pwrap { transition:none; } }
.vpill { display:flex; align-items:center; gap:6px; border:none; background:var(--fc-soft); color:var(--fc-text); border-radius:999px; padding:8px 12px 8px 14px; font:inherit; font-size:15px; font-weight:600; cursor:pointer; }
.vpill ha-icon { --mdc-icon-size:20px; color:var(--fc-accent); }
.vpill .chev { transition:transform .2s; color:var(--fc-muted); }
.vpill.open .chev { transform:rotate(180deg); }
.lockpill { background:color-mix(in srgb, #34c38f 22%, transparent); }
.lockpill ha-icon { color:#34c38f; }
.hdr { position:relative; z-index:5; } /* above the body so the view menu isn't covered */
.vmenu { position:absolute; right:18px; top:64px; z-index:20; min-width:220px; padding:6px; border-radius:16px; background:var(--card-background-color, #23252f); box-shadow:0 12px 40px rgba(0,0,0,.45); border:0.5px solid var(--fc-line); display:flex; flex-direction:column; }
.vmenu button { display:flex; align-items:center; gap:10px; border:none; background:none; color:var(--fc-text); padding:10px 12px; border-radius:10px; font:inherit; font-size:15px; cursor:pointer; text-align:left; }
.vmenu button:hover { background:var(--fc-tint); }
.vmenu button.on { color:var(--fc-accent); font-weight:600; }
.vmenu button span { flex:1; }
.vmenu .tick { --mdc-icon-size:18px; color:var(--fc-muted); }
.vmenu i { width:14px; height:14px; border-radius:4px; background:var(--c); }
.vmenu i.off { opacity:.3; }
.vsec { font-size:11px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:var(--fc-muted); padding:10px 12px 4px; border-top:1px solid var(--fc-line); margin-top:4px; }
.av { width:var(--s); height:var(--s); min-width:var(--s); border-radius:50%; background:var(--c); display:inline-flex; align-items:center; justify-content:center; font-size:calc(var(--s) * .48); font-weight:700; overflow:hidden; box-shadow:0 0 0 2px var(--c); color:#fff; }
.av img { width:100%; height:100%; object-fit:cover; }
.av ha-icon { --mdc-icon-size:calc(var(--s) * .6); color:#fff; }
.main { position:relative; z-index:1; display:flex; flex:1; min-height:0; }
.rail { display:flex; flex-direction:column; gap:4px; padding:6px; border-right:1px solid var(--fc-line); }
.rail:empty { display:none; }
.tab { display:flex; flex-direction:column; align-items:center; gap:2px; border:none; background:none; color:var(--fc-muted); padding:8px 6px; border-radius:14px; cursor:pointer; font:inherit; font-size:11px; min-width:62px; }
.tab ha-icon { --mdc-icon-size:26px; }
.tab.on { background:var(--fc-soft); color:var(--fc-accent); font-weight:600; }
.grow { flex:1; }
.ver { font-size:10px; color:var(--fc-muted); text-align:center; }
.body { flex:1; min-width:0; display:flex; flex-direction:column; padding:4px 12px 12px; position:relative; }
.fixed .body { overflow:hidden; }
.bar { display:flex; align-items:center; flex-wrap:wrap; gap:8px 12px; padding:4px 0 10px; }
.nav { display:flex; align-items:center; gap:4px; margin-right:auto; }
.nav h2 { margin:0 0 0 8px; font-size:clamp(17px, 2.2cqi, 24px); font-weight:600; }
.ib { border:none; background:var(--fc-tint); color:var(--fc-text); width:36px; height:36px; border-radius:50%; display:inline-flex; align-items:center; justify-content:center; cursor:pointer; flex:none; }
.ib.mini { width:28px; height:28px; background:none; color:var(--fc-muted); }
.ib.mini ha-icon { --mdc-icon-size:18px; }
.ib[disabled] { opacity:.3; }
.pill { border:none; background:var(--fc-tint); color:var(--fc-text); border-radius:999px; padding:8px 14px; cursor:pointer; font:inherit; font-size:14px; display:inline-flex; align-items:center; gap:6px; }
.pill ha-icon { --mdc-icon-size:18px; }
.pill.on { background:var(--fc-soft); color:var(--fc-accent); font-weight:600; }
.pill.primary { background:var(--fc-accent); color:#fff; font-weight:600; }
.pill.danger { color:var(--error-color, #db4437); }
.pill.wide { width:100%; justify-content:center; margin-top:8px; }
.views { display:flex; background:var(--fc-tint); border-radius:999px; padding:3px; }
.views button { border:none; background:none; color:var(--fc-muted); padding:6px 14px; border-radius:999px; cursor:pointer; font:inherit; font-size:14px; }
.views button.on { background:var(--fc-accent); color:#fff; font-weight:600; }
.selbar { display:flex; align-items:center; gap:8px; padding:8px 12px; margin-bottom:8px; border-radius:14px; background:var(--fc-soft); }
.selbar span { margin-right:auto; font-weight:600; }
.scroll { overflow:auto; }
.fixed .scroll, .fixed .month { flex:1; min-height:0; }
.none { color:var(--fc-muted); font-size:13px; padding:6px 2px; }
.empty { flex:1; display:flex; flex-direction:column; align-items:center; justify-content:center; text-align:center; color:var(--fc-muted); padding:40px; }
.empty ha-icon { --mdc-icon-size:48px; }
.hint { color:var(--fc-muted); font-size:12px; margin:6px 0; }

/* panel / split */
ha-card.is-panel { border-radius:0; }
.panel .grid { grid-template-rows:repeat(var(--weeks), minmax(0, 1fr)); }
.panel .cell .evs { overflow:hidden; }
.split { display:flex; gap:12px; flex:1; min-height:0; }
.splitmain { flex:1; min-width:0; display:flex; flex-direction:column; }
.split > .side { width:300px; flex:none; display:flex; flex-direction:column; gap:12px; }
.sblk { background:var(--fc-tint); border-radius:16px; padding:10px 8px; }
.sblk .slabel { padding:0 6px 4px; }
.side .srow { padding:5px 6px; }
.side .sn small { display:block; font-weight:400; color:var(--fc-muted); font-size:12px; }
.sch { display:flex; align-items:center; gap:8px; padding:5px 6px; cursor:pointer; }
.sch .prog { flex:1; margin:0; }
.sch .prog span { background:var(--c); }
.person.src { padding:3px 12px 3px 8px; }
.person.src i { width:12px; height:12px; border-radius:4px; background:var(--c); }
@container (max-width: 1100px) { .side { display:none; } }

/* month */
.month { display:flex; flex-direction:column; flex:1; }
.heads, .grid { display:grid; grid-template-columns:repeat(7, minmax(0,1fr)); }
.wd { font-size:12px; font-weight:600; text-transform:uppercase; letter-spacing:.06em; color:var(--fc-muted); padding:0 6px 6px; }
.grid { flex:1; grid-template-rows:repeat(var(--weeks), minmax(104px, 1fr)); gap:4px; }
.cell { background:var(--fc-tint); border-radius:12px; padding:5px; min-width:0; overflow:hidden; cursor:pointer; display:flex; flex-direction:column; gap:3px; transition:background .15s, box-shadow .15s; user-select:none; }
.cell:hover { background:color-mix(in srgb, var(--fc-text) 8%, transparent); }
.cell.out { opacity:.45; }
.cell.past .n { opacity:.7; }
.cell.sel, .cell.drag, .wcol.sel { box-shadow:inset 0 0 0 2px var(--fc-accent); background:var(--fc-soft); }
.dn { display:flex; align-items:center; gap:4px; min-width:0; }
.n { font-weight:600; font-size:14px; min-width:26px; height:26px; display:inline-flex; align-items:center; justify-content:center; border-radius:50%; }
.today .n { background:var(--fc-accent); color:#fff; }
.hol { font-size:12px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; color:var(--fc-muted); }
.hol em { font-style:normal; margin-left:3px; }
.row.kinds { flex-wrap:wrap; gap:6px; }
.brkbar { display:flex; flex-wrap:wrap; align-items:center; gap:4px 12px; margin:0 12px 10px; padding:8px 14px; border-radius:14px; background:color-mix(in srgb, #f5b942 20%, var(--fc-tint)); font-size:14px; }
.brkbar span { color:var(--fc-muted); }
.clist { flex:1; min-height:0; overflow:auto; padding:0 12px 90px; }
.clsec { margin-bottom:14px; }
.clsec .slabel small { color:var(--fc-muted); font-weight:400; margin-left:4px; }
.clrow { display:flex; align-items:center; gap:12px; padding:10px 14px; margin-top:6px; border-radius:14px; background:var(--fc-tint); cursor:pointer; }
.clrow:hover { background:var(--fc-soft); }
.clrow.past { opacity:.55; }
.clrow .ce { font-size:22px; width:28px; text-align:center; }
.clrow .cn { flex:1; min-width:0; display:flex; flex-direction:column; }
.clrow .cn b { font-weight:600; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.clrow .cn small { color:var(--fc-muted); font-size:13px; text-transform:none; }
.clwho { display:flex; gap:2px; flex-wrap:wrap; justify-content:flex-end; }
.clrow .cs { font-size:12px; white-space:nowrap; }
.clgo { color:var(--fc-muted); --mdc-icon-size:20px; }
.row.kinds .pill.on { background:var(--fc-accent); color:#fff; }
.hol.brk, .whol.brk { cursor:pointer; color:var(--fc-text); }
.hol.big.brk { background:color-mix(in srgb, #f5b942 24%, var(--fc-soft)); }
.cell.onbreak, .wkbg.onbreak { background-image:repeating-linear-gradient(135deg, color-mix(in srgb, #f5b942 6%, transparent) 0 8px, transparent 8px 22px); }
.whol.brk { border-radius:8px; background:color-mix(in srgb, #f5b942 22%, transparent); padding:2px 6px; }
.hol.big { font-size:14px; display:inline-block; padding:3px 10px; background:var(--fc-soft); border-radius:999px; color:var(--fc-text); margin:0 6px 6px 0; }
.evs { display:flex; flex-direction:column; gap:2px; min-height:0; }
.chip { font-size:12px; line-height:1.35; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; border-radius:6px; padding:1px 6px; cursor:pointer; }
.chip.bar { background:var(--c); font-weight:600; }
.chip.bar.cont { border-top-left-radius:0; border-bottom-left-radius:0; margin-left:-5px; padding-left:11px; }
.chip.bar.goes { border-top-right-radius:0; border-bottom-right-radius:0; margin-right:-5px; }
.chip.dot { display:flex; align-items:center; gap:4px; }
.chip.dot i { width:8px; height:8px; border-radius:50%; background:var(--c); flex:none; }
.chip.dot b { font-weight:600; color:var(--fc-muted); }
.more { font-size:11px; color:var(--fc-muted); padding-left:6px; }

/* week */
.week { display:grid; grid-template-columns:repeat(7, minmax(120px,1fr)); gap:6px; flex:1; align-items:stretch; }
.wcol { background:var(--fc-tint); border-radius:14px; padding:8px 6px; display:flex; flex-direction:column; gap:6px; min-height:300px; cursor:pointer; }
.wcol.today { background:var(--fc-soft); }
.wh { display:flex; align-items:center; justify-content:space-between; padding:0 4px; }
.wdn { font-size:12px; font-weight:600; text-transform:uppercase; color:var(--fc-muted); }
.whol { font-size:12px; color:var(--fc-muted); padding:0 4px; }
.wl { display:flex; flex-direction:column; gap:6px; }
.wl .none { text-align:center; font-size:20px; opacity:0; }
.wcol:hover .wl .none { opacity:.5; }
.ecard { border-radius:10px; padding:6px 8px; background:color-mix(in srgb, var(--c) 20%, transparent); border-left:4px solid var(--c); cursor:pointer; }
.ecard.allday { background:var(--c); border-left-color:transparent; }
.et { font-size:11px; opacity:.8; }
.en { font-size:14px; font-weight:600; line-height:1.25; word-break:break-word; }
.ep { display:flex; gap:3px; margin-top:4px; }

/* day */
.day { display:flex; flex-direction:column; flex:1; min-height:0; }
.dall { padding:0 0 8px 56px; display:flex; flex-wrap:wrap; gap:4px; }
.dall .chip { flex:0 1 auto; font-size:13px; padding:3px 10px; }
.dheads { display:flex; gap:6px; }
.dheads .gut { width:56px; flex:none; }
.dhead { flex:1; display:flex; align-items:center; gap:8px; justify-content:center; font-weight:600; min-width:0; padding:10px 4px 8px; border-radius:16px 16px 0 0; background:var(--fc-tint); }
.dscroll { flex:1; display:flex; flex-direction:column; min-height:0; }
.dgrid { position:relative; display:flex; gap:6px; flex:1; min-height:calc(var(--hours) * 40px); }
.fixed .dgrid { min-height:calc(var(--hours) * 26px); }
.dgrid .gut { width:56px; flex:none; position:relative; }
.hr { position:absolute; left:0; right:8px; font-size:12px; color:var(--fc-muted); transform:translateY(-8px); text-align:right; white-space:nowrap; }
/* Skylight-style columns: each day is one rounded column from its header to the bottom */
.dcols { flex:1; display:flex; gap:6px; position:relative; }
.dcol { flex:1; position:relative; cursor:pointer; min-width:0; border-radius:0 0 16px 16px; background-color:var(--fc-tint);
  background-image:linear-gradient(to bottom, color-mix(in srgb, var(--fc-text) 7%, transparent) 0 1px, transparent 1px); background-size:100% calc(100% / var(--hours)); }
.dcol.today { background-color:var(--fc-soft); }
.blk { position:absolute; border-radius:8px; background:var(--c); padding:3px 6px; overflow:hidden; font-size:12px; cursor:pointer; box-shadow:0 1px 3px rgba(0,0,0,.25); display:flex; flex-direction:column; min-height:18px; box-sizing:border-box; }
.blk b { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:13px; line-height:1.25; }
.blk span { opacity:.85; white-space:nowrap; }
.blk.short { flex-direction:row; gap:6px; align-items:center; padding:1px 6px; }
.blk.short b { flex:0 1 auto; min-width:3em; }
.blk.short span { font-size:11px; flex:0 100 auto; overflow:hidden; text-overflow:ellipsis; }
.dhead.wk { flex-direction:column; gap:2px; cursor:pointer; padding:10px 0 8px; }
.dhead.wk.today { background:var(--fc-soft); }
.dhead.wk .wdn { font-size:12px; letter-spacing:.08em; }
.dhead.wk .n { font-size:20px; width:36px; height:36px; }
.dhead.wk { position:relative; }
.dhead.wk .hol { position:absolute; right:8px; top:4px; font-size:14px; }
.dhead.wk.sel { box-shadow:inset 0 0 0 2px var(--fc-accent); background:var(--fc-soft); }
.wall { display:flex; gap:6px; }
.wall .gut { width:56px; flex:none; }
.wallc { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; padding:2px 4px 4px; background:var(--fc-tint); }
.wallc.today { background:var(--fc-soft); }
.wallc .chip.bar.cont, .wallc .chip.bar.goes { margin:0; border-radius:6px; }
.now { position:absolute; left:0; right:0; height:2px; background:var(--error-color, #e53935); z-index:2; pointer-events:none; }
.wkt { flex:1; min-height:0; display:grid; grid-template-columns:52px repeat(7, minmax(0, 1fr)); grid-template-rows:auto auto minmax(calc(var(--hours) * 36px), 1fr); column-gap:6px; padding-bottom:8px; }
.fixed .wkt, .ov-calb .wkt { grid-template-rows:auto auto minmax(0, 1fr); }
.wkt .wkbg { min-height:0; padding:0; z-index:0; }
.wkt .wh { z-index:1; padding:10px 10px 6px; cursor:pointer; }
.wkt .wkall { z-index:1; padding:0 6px 6px; }
.wktl { position:relative; z-index:1; margin:6px 6px 10px; cursor:pointer; min-height:0; }
.wktl .ecard { position:absolute; box-sizing:border-box; min-height:40px; overflow:hidden; padding:4px 7px; }
.wktl .ecard:hover { z-index:3; overflow:visible; min-height:fit-content; }
.wktl .ecard .et { display:flex; align-items:center; gap:6px; }
.wktl .ecard .et > span:first-child { flex:1; min-width:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.wktl .ecard .ep { margin:0; flex:none; }
.wktl .ecard .ep .av { --s:16px !important; width:16px; height:16px; min-width:16px; font-size:9px; }
.wkgut { position:relative; margin:6px 0 10px; }
.wkhr { right:2px; transform:translateY(-50%); }
.wknow { position:relative; margin:6px 6px 10px; pointer-events:none; z-index:2; }
.nowall { position:absolute; left:0; right:0; height:0; border-top:1.5px solid color-mix(in srgb, var(--error-color, #e53935) 55%, transparent); z-index:1; pointer-events:none; }
.nowlbl { position:absolute; right:4px; transform:translateY(-50%); z-index:3; padding:1px 6px; border-radius:999px; background:var(--error-color, #e53935); color:#fff; font-size:11px; font-weight:700; white-space:nowrap; pointer-events:none; }
.hr.near { visibility:hidden; }
.now::before { content:""; position:absolute; left:-5px; top:-4px; width:10px; height:10px; border-radius:50%; background:inherit; }

/* schedule */
.sched { display:flex; flex-direction:column; gap:10px; }
.sday { display:flex; gap:14px; padding:10px; border-radius:14px; background:var(--fc-tint); }
.sday.today { background:var(--fc-soft); }
.sdate { width:54px; flex:none; display:flex; flex-direction:column; align-items:center; cursor:pointer; color:var(--fc-muted); font-size:12px; text-transform:uppercase; }
.sdate .n { font-size:22px; width:40px; height:40px; color:var(--fc-text); }
.slist { flex:1; min-width:0; display:flex; flex-direction:column; gap:4px; }
.slabel { font-weight:700; font-size:15px; margin-bottom:2px; }
.srow { display:flex; align-items:center; gap:10px; padding:6px 8px; border-radius:10px; cursor:pointer; }
.srow:hover { background:var(--fc-tint); }
.srow i { width:5px; align-self:stretch; border-radius:3px; background:var(--c); flex:none; }
.st { width:150px; flex:none; font-size:13px; color:var(--fc-muted); }
.sn { flex:1; font-weight:600; min-width:0; }
.sn small { font-weight:400; color:var(--fc-muted); }

/* chores */
.balance { font-size:20px; font-weight:700; }
.balance small { font-size:12px; font-weight:400; color:var(--fc-muted); }
.reward { position:relative; display:flex; align-items:center; gap:10px; padding:10px 12px; border-radius:12px; background:color-mix(in srgb, var(--c) 10%, transparent); }
.ract { display:flex; flex-direction:column; align-items:flex-end; gap:4px; flex:none; }
.ract .pill { padding:6px 12px; font-size:13px; }
.redit { position:absolute; top:4px; right:4px; border:none; background:none; color:var(--fc-muted); padding:2px; cursor:pointer; opacity:.6; display:flex; }
.redit ha-icon { --mdc-icon-size:14px; }
.reward .rcost { margin-right:16px; }
.reward.ready { background:color-mix(in srgb, var(--c) 24%, transparent); box-shadow:inset 0 0 0 1px var(--c); }
.reward .re { font-size:26px; }
.reward .rn { flex:1; min-width:0; display:flex; flex-direction:column; gap:2px; }
.reward .rn b { line-height:1.2; overflow-wrap:anywhere; }
.reward .rn small { color:var(--fc-muted); font-size:11px; }
.reward .prog { margin:2px 0 0; }
.rcost { font-weight:700; white-space:nowrap; font-size:13px; }
.rhist { margin-top:14px; display:flex; flex-direction:column; gap:2px; padding-right:84px; } /* keep Undo clear of the + button */
.big-hint { font-size:14px; padding:10px 14px; border-radius:12px; background:var(--fc-soft); margin-bottom:10px; }
.chores { display:grid; grid-template-columns:repeat(auto-fit, minmax(210px, 1fr)); gap:10px; align-items:start; }
.ccol { background:var(--fc-tint); border-radius:16px; padding:10px; display:flex; flex-direction:column; gap:8px; border-top:4px solid var(--c); }
.chead { display:flex; align-items:center; gap:10px; }
.chead > div { flex:1; min-width:0; }
.chead small { color:var(--fc-muted); }
.prog { height:6px; border-radius:3px; background:var(--fc-line); overflow:hidden; margin:4px 0 2px; }
.prog span { display:block; height:100%; background:var(--c); transition:width .4s; }
.stars { margin-left:6px; }
.party { font-size:26px; animation:pop .5s; }
@keyframes pop { 0% { transform:scale(0); } 70% { transform:scale(1.3); } }
.chore { display:flex; align-items:center; gap:8px; padding:10px; border-radius:12px; background:color-mix(in srgb, var(--c) 12%, transparent); cursor:pointer; transition:transform .1s, background .2s; user-select:none; }
.chore:active { transform:scale(.97); }
.ce { font-size:22px; }
.cn { flex:1; font-weight:600; min-width:0; }
.cn small { display:block; font-weight:400; color:var(--fc-muted); text-transform:capitalize; font-size:11px; }
.cs { font-size:10px; }
.ck { width:28px; height:28px; border-radius:50%; border:2px solid var(--c); display:flex; align-items:center; justify-content:center; flex:none; }
.ck ha-icon { --mdc-icon-size:18px; opacity:0; color:#fff; }
.chore.done { background:color-mix(in srgb, var(--c) 30%, transparent); }
.chore.done .cn { text-decoration:line-through; opacity:.7; }
.chore.done .ck { background:var(--c); }
.chore.done .ck ha-icon { opacity:1; }
.conf { position:absolute; width:8px; height:8px; border-radius:2px; pointer-events:none; z-index:5; animation:conf .9s ease-out forwards; }
@keyframes conf { to { transform:translate(var(--dx), var(--dy)) rotate(360deg); opacity:0; } }

/* lists */
.ltabs { display:flex; gap:6px; flex-wrap:wrap; padding:4px 0 10px; }
.cnt { background:var(--fc-line); border-radius:999px; padding:0 7px; font-size:12px; }
.list { max-width:720px; width:100%; }
.lhead { display:flex; align-items:center; justify-content:space-between; }
.lhead h2 { margin:4px 0; }
.addrow { display:flex; gap:6px; margin:6px 0 10px; }
.addrow input, .form input, .form select, .form textarea { flex:1; min-width:0; background:var(--fc-tint); border:1px solid var(--fc-line); color:var(--fc-text); border-radius:12px; padding:10px 12px; font:inherit; font-size:16px; }
.item { display:flex; align-items:center; gap:8px; padding:6px 4px; border-bottom:1px solid var(--fc-line); }
.item .it { flex:1; font-size:16px; }
.item.done .it { text-decoration:line-through; color:var(--fc-muted); }
.item .note { display:block; font-size:13px; color:var(--fc-muted); margin-top:2px; line-height:1.3; text-decoration:none; }
.item .note a { color:var(--fc-accent); text-decoration:none; }
.item .note.one { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; font-size:12px; }
.item .it { min-width:0; }
.iwho { display:flex; align-items:center; flex:none; border:none; background:none; padding:2px; cursor:pointer; color:var(--fc-muted); }
.iwho .av + .av { margin-left:calc(var(--s) * -.3); }
.iwho .av { box-shadow:0 0 0 2px var(--fc-tint); }
.iwho.none ha-icon { --mdc-icon-size:calc(var(--s) * .85); opacity:.55; }
.iwho.none:hover ha-icon { opacity:1; }
.cb { border:none; background:none; color:var(--fc-accent); cursor:pointer; padding:2px; display:flex; }
.cb ha-icon { --mdc-icon-size:26px; }
.lsub { display:flex; align-items:center; justify-content:space-between; margin:14px 0 4px; color:var(--fc-muted); font-size:13px; }

/* meals */
.meals { display:grid; grid-template-columns:70px repeat(var(--slots), minmax(110px,1fr)); gap:6px; align-content:start; }
.mh { font-size:12px; font-weight:600; text-transform:uppercase; letter-spacing:.06em; color:var(--fc-muted); padding:0 6px; }
.mday { display:flex; flex-direction:column; align-items:center; justify-content:center; border-radius:12px; color:var(--fc-muted); font-size:12px; text-transform:uppercase; }
.mday b { font-size:20px; color:var(--fc-text); }
.meals.daily { grid-template-columns:70px 1fr; }
.mlist { display:flex; flex-wrap:wrap; gap:6px; align-items:stretch; }
.mlist .meal { flex:1 1 180px; max-width:420px; }
.mlist .meal.add { flex:0 0 56px; }
.mday.today { background:var(--fc-accent); color:#fff; }
.mday.today b { color:#fff; }
.meal { background:var(--fc-tint); border-radius:12px; padding:10px; min-height:56px; cursor:pointer; font-weight:600; font-size:14px; display:flex; align-items:center; word-break:break-word; }
.meal .mhat { --mdc-icon-size:16px; margin-right:6px; color:var(--fc-accent); flex:none; }
.meal.empty { justify-content:center; color:var(--fc-muted); font-weight:400; font-size:20px; opacity:.5; }
.meal.today { box-shadow:inset 0 0 0 1px var(--fc-accent); }

/* doodles */
.dz { display:flex; flex-direction:column; gap:10px; flex:1; min-height:0; }
.dz-tools { display:flex; flex-wrap:wrap; gap:10px 18px; align-items:center; }
.dz-group { display:flex; gap:6px; align-items:center; flex-wrap:wrap; }
.dz-group .lbl { color:var(--fc-muted); font-size:13px; margin-right:2px; }
.dz-size { width:36px; height:36px; border-radius:50%; border:none; background:var(--fc-tint); cursor:pointer; display:flex; align-items:center; justify-content:center; }
.dz-size i { border-radius:50%; background:var(--fc-text); }
.dz-size.on { box-shadow:inset 0 0 0 2px var(--fc-accent); }
.sw { width:28px; height:28px; border-radius:50%; border:3px solid transparent; background:var(--c); cursor:pointer; box-shadow:0 0 0 1px var(--fc-line); }
.sw.on { border-color:var(--fc-accent); }
.sw.paper { border-radius:8px; }
.dz-stage { position:relative; flex:1; min-height:320px; border-radius:18px; overflow:hidden; box-shadow:0 4px 20px rgba(0,0,0,.25); }
.dz-canvas { position:absolute; inset:0; width:100%; height:100%; touch-action:none; cursor:crosshair; }
.dz-hint { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; font-size:26px; color:rgba(0,0,0,.3); pointer-events:none; font-weight:600; }
.dz-foot { display:flex; align-items:center; gap:8px; flex-wrap:wrap; }
.dz-from { display:flex; align-items:center; gap:6px; flex-wrap:wrap; }
.dz-from .lbl { color:var(--fc-muted); font-size:13px; }
.mchip { display:flex; align-items:center; gap:6px; border:2px solid transparent; background:var(--fc-tint); color:var(--fc-text); border-radius:999px; padding:2px 12px 2px 2px; cursor:pointer; font:inherit; opacity:.6; }
.mchip.on { border-color:var(--c); background:color-mix(in srgb, var(--c) 20%, transparent); opacity:1; font-weight:600; }
.pill.big { padding:12px 22px; font-size:16px; }
.pill[disabled], .ib[disabled] { opacity:.35; pointer-events:none; }
.dz-gallery .slabel { font-weight:700; margin-bottom:6px; }
.dz-gallery { padding-right:88px; } /* keep the recent doodles clear of the round Send button */
.fab.off { opacity:.45; }
.dz-thumbs { display:flex; gap:8px; overflow-x:auto; padding-bottom:4px; }
.dz-thumb { flex:none; width:120px; border:none; border-radius:12px; padding:0; overflow:hidden; cursor:pointer; position:relative; box-shadow:0 2px 8px rgba(0,0,0,.25); }
.dz-thumb canvas { display:block; width:120px; height:84px; }
.dz-thumb span { position:absolute; left:0; right:0; bottom:0; display:flex; align-items:center; gap:4px; padding:3px 6px; font-size:11px; color:#fff; background:linear-gradient(transparent, rgba(0,0,0,.55)); }
.fixed .dz-stage { min-height:0; }
.fab { position:absolute; right:18px; bottom:18px; width:58px; height:58px; border-radius:50%; border:none; background:var(--fc-accent); color:#fff; cursor:pointer; box-shadow:0 6px 18px rgba(0,0,0,.3); z-index:3; display:flex; align-items:center; justify-content:center; }
.fab ha-icon { --mdc-icon-size:30px; }
.fab[hidden] { display:none; }
.toast { position:absolute; left:50%; bottom:20px; transform:translate(-50%, 40px); opacity:0; background:#323232; color:#fff; padding:10px 16px; border-radius:10px; font-size:14px; transition:.25s; z-index:6; pointer-events:none; }
.toast.on { transform:translate(-50%, 0); opacity:1; }

/* ===== Minimal look: thin quiet lines, no tinted boxes, soft pastel events ===== */
.fc { --fc-hair:rgba(127,127,127,.16); --fc-hair:color-mix(in srgb, var(--fc-text) 9%, transparent); }
.person { background:linear-gradient(90deg, color-mix(in srgb, var(--c) 46%, transparent) var(--p), color-mix(in srgb, var(--c) 13%, transparent) var(--p)); transition:background .4s, opacity .2s, filter .2s; }
.person .av { box-shadow:none; }
.fx { height:96px; background:linear-gradient(120deg, color-mix(in srgb, var(--fc-accent) 12%, transparent), transparent 70%); }
.fx .decor { opacity:.35; font-size:24px; }
/* month */
.heads { border-bottom:1px solid var(--fc-hair); }
.wd { text-align:left; padding:0 8px 8px; font-weight:500; }
.grid { gap:0; }
.cell { background:none; border-radius:0; border-right:1px solid var(--fc-hair); border-bottom:1px solid var(--fc-hair); padding:6px 6px 4px; }
.cell:nth-child(7n) { border-right:none; }
.cell:hover { background:var(--fc-tint); }
.cell.out { opacity:1; }
.cell.out .n, .cell.out .evs { opacity:.4; }
.cell.sel, .cell.drag { box-shadow:inset 0 0 0 2px var(--fc-accent); background:var(--fc-soft); }
.n { font-weight:500; }
.chip { border-radius:5px; padding:1px 6px; color:var(--fc-text); }
.chip.bar { background:color-mix(in srgb, var(--c) 30%, transparent); font-weight:500; }
.chip.bar.cont { margin-left:-7px; padding-left:13px; }
.chip.bar.goes { margin-right:-7px; }
.chip.dot b { font-weight:500; }
/* week + day: thin column lines that run up through the day headers */
.dheads, .dcols, .wall, .dgrid { gap:0; }
.dhead { background:none; border-radius:0; border-left:1px solid var(--fc-hair); padding:6px 4px 10px; font-weight:500; }
.dhead.wk.today, .wallc.today, .dcol.today { background-color:transparent; } /* color only: keep the hour lines on today */
.dhead.wk .wdn { font-weight:500; }
.dhead.wk .n { font-size:22px; font-weight:500; }
.wallc { background:none; border-left:1px solid var(--fc-hair); padding:2px 3px 6px; }
.wall { border-bottom:1px solid var(--fc-hair); }
.dcol { background-color:transparent; border-radius:0; border-left:1px solid var(--fc-hair);
  background-image:linear-gradient(to bottom, var(--fc-hair) 0 1px, transparent 1px); }
.dgrid .gut { width:58px; }
.dheads .gut, .wall .gut { width:58px; }
.blk { background:color-mix(in srgb, var(--c) 28%, transparent); color:var(--fc-text); border-left:3px solid var(--c); border-radius:6px; box-shadow:none; backdrop-filter:blur(6px); }
.blk b { font-weight:600; }
.blk span { color:var(--fc-muted); opacity:1; }
.ecard { background:color-mix(in srgb, var(--c) 22%, transparent); }
.ecard.allday { background:color-mix(in srgb, var(--c) 30%, transparent); }
/* schedule */
.sday { background:none; border-bottom:1px solid var(--fc-hair); border-radius:0; }
.sday.today { background:none; }
.sday.today .sdate .n { background:var(--fc-accent); color:#fff; }

/* ===== Compact family pills: picture, then name + open chores on one line, count below ===== */
.people { margin-top:8px; gap:6px; }
.person { padding:3px 12px 3px 3px; gap:8px; min-height:0; }
.pinfo { justify-content:center; gap:1px; line-height:1.15; }
.prow { display:flex; align-items:center; gap:6px; min-width:0; }
.prow b { flex:0 1 auto; min-width:2.5em; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; font-size:14px; }
.prow .pchores { flex:0 1 auto; min-width:0; margin:0; font-size:13px; letter-spacing:0; }
.pinfo small { font-size:11.5px; }
@container (max-width: 150px) { .prow .pchores, .pinfo small { display:none; } }

/* ===== Modern touch: one soft panel, a strong header divider, today highlighted ===== */
.fc { --fc-divider:rgba(127,127,127,.35); --fc-divider:color-mix(in srgb, var(--fc-text) 24%, transparent); }
.month, .day { background:color-mix(in srgb, var(--fc-text) 3%, transparent); border:1px solid var(--fc-hair); border-radius:20px; padding:0 8px 8px; overflow:hidden; }
.heads { border-bottom:2px solid var(--fc-divider); padding-top:12px; }
.dheads { border-bottom:2px solid var(--fc-divider); }
.dhead { padding-top:12px; }
.wd, .dhead.wk .wdn { font-size:11px; font-weight:700; letter-spacing:.12em; opacity:.8; }
.dhead.wk .n { font-size:24px; font-weight:600; }
.n { font-weight:600; }
.dhead.wk.today, .wallc.today, .dcol.today, .cell.today { background-color:color-mix(in srgb, var(--fc-accent) 9%, transparent); }
.dhead.wk.today .wdn { color:var(--fc-accent); opacity:1; }
.cell:hover { background:color-mix(in srgb, var(--fc-accent) 6%, transparent); }
.blk { border-radius:10px; border-left-width:4px; box-shadow:0 2px 10px rgba(0,0,0,.18); }
.chip.bar { border-radius:7px; padding:2px 7px; }
.chip.bar.cont { border-top-left-radius:0; border-bottom-left-radius:0; }
.chip.bar.goes { border-top-right-radius:0; border-bottom-right-radius:0; }
.now { box-shadow:0 0 8px var(--error-color, #e53935); }
.wall .gut, .dheads .gut { border:none; }

/* Overview: calendar 2/3 on the left, boxes stacked on the right */
.ov { flex:1; min-height:0; display:grid; grid-template-columns:minmax(0,2fr) minmax(0,1fr); grid-template-rows:minmax(0,1fr); gap:14px; overflow:hidden; }
.ov.nocal, .ov.noside { grid-template-columns:minmax(0,1fr); }
.ov.nocal .ov-side { flex-direction:row; }
.ov.nocal .ov-side > .ovw { flex:1 1 0; min-width:0; }
.ov-side { display:flex; flex-direction:column; gap:12px; min-height:0; min-width:0; overflow:hidden; }
.ovw { box-sizing:border-box; background:var(--fc-tint); border:1px solid var(--fc-line); border-radius:18px; padding:10px 12px 12px; display:flex; flex-direction:column; min-height:0; min-width:0; overflow:hidden; }
.ov-side > .ovw { flex:0 1 auto; }
.ov-side > .ovmeals { flex:none; }
.ov-side > .ovdz, .ov-side > .ovbell { flex:1 1 160px; min-height:150px; }
.ovbell .ovt { cursor:default; }
.ovbell .ovt ha-icon { animation:bellshake 1.2s ease-in-out infinite; transform-origin:50% 10%; }
.ov-bellstage { background:#000; cursor:default; position:relative; }
.ov-bellstage > .bellstill { position:absolute; inset:0; width:100%; height:100%; object-fit:contain; z-index:1; transition:opacity .5s ease; pointer-events:none; }
.ov-bellstage.live > .bellstill { opacity:0; }
.ov-bellstage:not(.live) > .bellfeed { opacity:0; }
.bellwait { position:absolute; right:10px; bottom:10px; z-index:2; display:flex; align-items:center; gap:6px; padding:4px 10px; border-radius:999px; background:rgba(0,0,0,.55); color:#fff; font-size:12px; transition:opacity .4s; }
.bellwait i { width:8px; height:8px; border-radius:50%; background:#fff; animation:bellwait 1s ease-in-out infinite; }
.ov-bellstage.live > .bellwait { opacity:0; }
@keyframes bellwait { 50% { opacity:.25; } }
.ov-bellstage > .bellfeed { position:absolute; inset:0; width:100%; height:100%; display:block; object-fit:contain; --ha-card-border-radius:0; --ha-card-border-width:0; --ha-card-background:#000; }
.bellnone { position:absolute; inset:0; display:flex; align-items:center; justify-content:center; color:var(--fc-accent); }
.bellnone ha-icon { --mdc-icon-size:72px; animation:bellshake 1.2s ease-in-out infinite; }
.ringdot { width:10px; height:10px; border-radius:50%; background:#e53935; animation:bellglow 1s ease-in-out infinite; }
@keyframes bellglow { 50% { box-shadow:0 0 0 6px color-mix(in srgb, var(--fc-accent) 20%, transparent); } }
@keyframes bellshake { 0%, 50%, 100% { transform:rotate(0); } 10%, 30% { transform:rotate(-14deg); } 20%, 40% { transform:rotate(14deg); } }
@media (prefers-reduced-motion: reduce) { .ovbell .ovt ha-icon, .bellnone ha-icon, .ringdot, .bellwait i { animation:none; } }
.ovh { display:flex; align-items:center; gap:8px; margin-bottom:8px; flex:none; min-height:34px; }
.ovh .ib { width:34px; height:34px; }
.ovbody { flex:1 1 auto; min-height:0; overflow:hidden; }
.ov [hidden] { display:none !important; }
.ov-cal .ovt { font-size:17px; }
.ov-calb { flex:1; min-height:0; display:flex; flex-direction:column; overflow:hidden; }
.ov-calb .dgrid { min-height:0; }
.ov-calb .month, .ov-calb .day { background:none; border:none; border-radius:0; padding:0; }
.ov-calb .grid { grid-template-rows:repeat(var(--weeks), minmax(0, 1fr)); min-height:0; }
.ov-calb .scroll { overflow:hidden; }
.ovt { display:flex; align-items:center; gap:8px; border:none; background:none; color:var(--fc-text); font:inherit; font-size:15px; font-weight:600; padding:0; cursor:pointer; min-width:0; }
.ovt ha-icon { --mdc-icon-size:20px; color:var(--fc-accent); }
.ovt span { white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.ovh .pill { padding:4px 10px; font-size:13px; }
.ov-stage { display:block; flex:1; min-height:0; width:100%; border:none; border-radius:14px; padding:0; cursor:pointer; overflow:hidden; box-shadow:inset 0 0 0 1px var(--fc-line); }
.ov-canvas { width:100%; height:100%; display:block; }
.ov-meta { display:flex; align-items:center; gap:8px; margin-top:8px; font-size:13px; flex:none; }
.ov-by { flex:1; min-width:0; display:flex; align-items:center; gap:6px; white-space:nowrap; overflow:hidden; }
.ov-by small { color:var(--fc-muted); }
.ovdots { display:flex; gap:5px; }
.ovdots i { width:8px; height:8px; border-radius:50%; background:var(--fc-line); cursor:pointer; transition:background .3s, transform .3s; }
.ovdots i.on { background:var(--fc-accent); transform:scale(1.25); }
.ovc + .ovc { margin-top:10px; }
.ovch { display:flex; align-items:center; gap:8px; font-size:14px; }
.ovch b { white-space:nowrap; }
.ovch .prog { flex:1; margin:0; }
.ovch small { color:var(--fc-muted); min-width:2.2em; text-align:right; }
.ovcl { display:flex; flex-wrap:wrap; gap:6px; margin-top:6px; }
.ovchip { display:flex; align-items:center; gap:5px; border:none; border-radius:999px; padding:5px 11px 5px 8px; font:inherit; font-size:13px; cursor:pointer; color:var(--fc-text);
  background:color-mix(in srgb, var(--c) 16%, transparent); transition:background .2s, opacity .2s; }
.ovchip.done { background:color-mix(in srgb, var(--c) 45%, transparent); opacity:.65; text-decoration:line-through; }
.ovml { display:grid; grid-template-columns:repeat(auto-fit, minmax(78px, 1fr)); gap:6px; }
.ovlp { display:flex; flex-wrap:wrap; gap:6px; margin:0 0 8px; flex:none; }
.ovlp .pill { padding:4px 10px; font-size:13px; }
.ovlp .pill ha-icon { --mdc-icon-size:16px; }
.ovm { display:flex; flex-direction:column; align-items:flex-start; gap:2px; border:none; border-radius:12px; padding:8px 10px; background:var(--fc-soft); color:var(--fc-text); font:inherit; font-size:14px; text-align:left; cursor:pointer; min-width:0; }
.ovm small { color:var(--fc-muted); font-size:11px; text-transform:uppercase; letter-spacing:.04em; }
.ovm span { max-width:100%; overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.ovm.empty { background:transparent; box-shadow:inset 0 0 0 1px var(--fc-line); }
.ovm.empty span { color:var(--fc-muted); }
.ovlist .item { padding:4px 2px; }
.ovlist .item .it { font-size:15px; }
.ovlist .cb ha-icon { --mdc-icon-size:22px; }
.ovlist .addrow { margin:0 0 6px; flex:none; }
.ovlist .addrow input { padding:6px 10px; }
.ovlist .addrow .pill { padding:5px 9px; }
.ov .more { flex:none; white-space:nowrap; border:none; background:none; color:var(--fc-accent); cursor:pointer; font:inherit; font-size:13px; padding:4px 6px; font-weight:600; }
@container (max-width: 900px) {
  .ov { grid-template-columns:minmax(0,1fr); grid-template-rows:minmax(0,3fr) minmax(0,2fr); }
  .ov.nocal, .ov.noside { grid-template-rows:minmax(0,1fr); }
  .ov-side { display:grid; grid-template-columns:repeat(2, minmax(0,1fr)); grid-auto-rows:minmax(0,1fr); gap:8px; }
  .ov.nocal .ov-side { grid-template-columns:repeat(2, minmax(0,1fr)); }
  .ov-side > .ovw { min-height:0; padding:8px 10px; }
  .ovh { min-height:28px; margin-bottom:4px; }
}

/* narrow cards: tabs at the bottom, compact views */
@container (max-width: 640px) {
  .main { flex-direction:column-reverse; }
  .rail { flex-direction:row; border-right:none; border-top:1px solid var(--fc-line); justify-content:space-around; }
  .rail .grow { display:none; }
  .tab { min-width:0; flex:1; }
  .people { gap:4px; }
  .vpill span { display:none; }
  .dheads, .dcols, .wall, .dgrid { gap:0; }
  .grid { grid-template-rows:repeat(var(--weeks), minmax(64px, 1fr)); gap:2px; }
  .cell { padding:3px; border-radius:8px; }
  .chip.dot b, .hol em { display:none; }
  .chip { font-size:10px; padding:0 3px; }
  .week { grid-template-columns:1fr; }
  .wcol { min-height:0; }
  .st { width:90px; }
  .pill span { display:none; }
  .fab { bottom:84px; }
  .fx .decor { display:none; }
  /* Week grid on phones: readable columns, swipe sideways */
  .wkt { overflow-x:auto; grid-template-columns:44px repeat(7, 88px); }
  .day.wk7 { overflow-x:auto; }
  .day.wk7 > * { min-width:620px; }
  .dgrid .gut, .dheads .gut, .wall .gut { width:40px; }
  .dall { padding-left:40px; }
  .blk { padding:2px 4px; }
  .blk b { font-size:12px; }
  .dhead span:not(.av):not(.n):not(.wdn) { display:none; }
}
`;

/* look: dusk. Everything sits on a solid panel, events are solid too, so nothing shines through the text. */
const DUSK_STYLE = `
:host { --primary-color:#f2ce78; --primary-text-color:#edf1f6; --secondary-text-color:#b4bdc8; --card-background-color:#303338; --error-color:#ff8b82; --divider-color:rgba(255,255,255,.1);
  --paper-font-body1_-_font-family:"Dusk Sans", "Manrope", system-ui, sans-serif; color-scheme:dark; -webkit-font-smoothing:antialiased;
  --dk-panel:linear-gradient(135deg, #46484c, #24262a); --dk-btn:linear-gradient(155deg, #55585d, #45484d 42%, #35383c); --dk-gold:linear-gradient(105deg, #ffe7a3, #e9c569 55%, #c9a24b);
  --dk-lift:inset 0 1px 0 rgba(255,255,255,.14), inset 0 -1px 0 rgba(0,0,0,.35), 0 3px 8px rgba(0,0,0,.28); }
ha-card { background:var(--dk-panel) !important; border:1px solid rgba(255,255,255,.11) !important; border-radius:17px !important; box-shadow:inset 0 1px 0 rgba(255,255,255,.12), 0 10px 26px rgba(0,0,0,.28) !important; backdrop-filter:none !important; -webkit-backdrop-filter:none !important; }
ha-card::before { content:none !important; }
.fx { background:none; }
.month, .day, .ovw, .sblk, .ccol, .brkbar { background-color:#282b2f; border-color:rgba(255,255,255,.09); }
.ov-calb .month, .ov-calb .day { background:none; }
.person { background:linear-gradient(90deg, color-mix(in srgb, var(--c) 58%, #33363b) var(--p), color-mix(in srgb, var(--c) 26%, #33363b) var(--p)); box-shadow:var(--dk-lift); }
.pinfo small, .blk span { color:#d3dae2; }
.blk, .ecard { background:color-mix(in srgb, var(--c) 40%, #2b2e32); color:#fff; backdrop-filter:none; }
.ecard.allday, .chip.bar { background:color-mix(in srgb, var(--c) 48%, #2b2e32); color:#fff; }
.et { opacity:.9; }
.chore { background:color-mix(in srgb, var(--c) 22%, #33363b); } .chore.done { background:color-mix(in srgb, var(--c) 40%, #33363b); }
.ovchip { background:color-mix(in srgb, var(--c) 30%, #33363b); }
.wcol, .wkt .wkbg { background-color:#2d3034; } .wcol.today, .wkt .wkbg.today { background-color:#3d3a30; }
.dhead.wk.today, .wallc.today, .cell.today { background-color:rgba(242,206,120,.1); } .dcol.today { background-color:transparent; }
.pill, .ib:not(.mini), .vpill, .views { background:var(--dk-btn); box-shadow:var(--dk-lift); color:#edf1f6; } .pill, .vpill { border-radius:11px; }
.pill.on, .pill.primary, .views button.on, .row.kinds .pill.on, .fab, .mday.today { background:var(--dk-gold); color:#2a2112; }
.pill.on ha-icon, .pill.primary ha-icon, .fab ha-icon, .mday.today b, .mday.today { color:#2a2112; }
.pill.on .cnt { background:rgba(42,33,18,.2); }
.today .n, .sday.today .sdate .n { background:#f2ce78; color:#2a2112; }
.meal { background:#33363b; } .meal.empty { background:#2d3034; }
.addrow input, .form input, .form select, .form textarea { background:#1f2125; border-color:rgba(255,255,255,.12); }
.scrim { background:rgba(6,9,15,.72); --fc-accent:#f2ce78; --fc-accent2:#c3b2f5; }
.dlg { background:var(--dk-panel); backdrop-filter:none; -webkit-backdrop-filter:none; border:1px solid rgba(255,255,255,.11); color:var(--fc-text); }
`;

const DIALOG_STYLE = `
.scrim { position:fixed; inset:0; z-index:1000; background:rgba(0,0,0,.45); display:flex; align-items:center; justify-content:center; padding:16px; font-family:var(--paper-font-body1_-_font-family, Roboto, sans-serif);
  --fc-text:var(--primary-text-color,#1d1d1f); --fc-muted:var(--secondary-text-color,#6b6b70);
  --fc-line:color-mix(in srgb, var(--fc-text) 13%, transparent); --fc-tint:color-mix(in srgb, var(--fc-text) 5%, transparent); --fc-soft:color-mix(in srgb, var(--fc-accent) 16%, transparent); color:var(--fc-text); animation:fade .15s; }
@keyframes fade { from { opacity:0; } }
.dlg { background:var(--card-background-color, #fff); background:color-mix(in srgb, var(--card-background-color, #1c1c1e) 92%, transparent); backdrop-filter:blur(24px) saturate(1.4); -webkit-backdrop-filter:blur(24px) saturate(1.4);
  border-radius:22px; width:min(460px, 100%); max-height:calc(100vh - 32px); overflow:auto; box-shadow:0 20px 60px rgba(0,0,0,.45); border:0.5px solid rgba(255,255,255,.12); animation:up .2s ease-out; }
.dlg.wide { width:min(560px, 100%); }
@keyframes up { from { transform:translateY(20px); opacity:0; } }
.dh { display:flex; align-items:center; gap:8px; padding:16px 16px 4px 20px; }
.dh h3 { margin:0; flex:1; font-size:20px; }
.dbanner { display:flex; align-items:center; gap:10px; padding:18px 16px 18px 20px; background:var(--c); }
.dbanner h3 { margin:0; flex:1; font-size:22px; }
.dbanner .emo { font-size:28px; }
.dbanner .ib { background:rgba(0,0,0,.15); color:inherit; }
.db { padding:8px 20px 12px; }
.db p { margin:4px 0 10px; }
.info > div { display:flex; gap:12px; align-items:flex-start; padding:7px 0; }
.info ha-icon { color:var(--fc-muted); flex:none; }
.notes { white-space:pre-wrap; }
.plist { display:flex; flex-wrap:wrap; gap:6px; align-items:center; }
.df { display:flex; gap:8px; align-items:center; padding:10px 16px 16px; border-top:1px solid var(--fc-line); }
.form .row { display:flex; align-items:center; gap:8px; margin:8px 0; }
.form .row.center { justify-content:center; }
.form .lbl { width:76px; flex:none; color:var(--fc-muted); font-size:14px; }
.form input.big { font-size:18px; font-weight:600; }
.form textarea { resize:vertical; }
.form .when input[type=time] { flex:0 0 120px; }
.sec { font-size:12px; font-weight:700; text-transform:uppercase; letter-spacing:.06em; color:var(--fc-muted); margin:14px 0 4px; }
.mchips { display:flex; flex-wrap:wrap; gap:6px; }
.settiles { display:grid; grid-template-columns:repeat(auto-fill, minmax(260px, 1fr)); gap:10px; padding:4px 0 10px; }
.settile { display:flex; align-items:center; gap:12px; text-align:left; border:1px solid var(--fc-line); background:var(--fc-tint); color:var(--fc-text); border-radius:16px; padding:12px; font:inherit; cursor:pointer; min-width:0; }
.settile:hover, .settile:active { border-color:var(--fc-accent); }
.settile .mn { flex:1; min-width:0; display:flex; flex-direction:column; font-weight:600; font-size:16px; }
.settile .mn small { font-weight:400; color:var(--fc-muted); font-size:13px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; }
.settile .chev { color:var(--fc-muted); --mdc-icon-size:20px; }
.setpage > .sec:first-child { margin-top:0; }
.dh > .ib:first-child { margin-right:4px; }
.mchip { display:flex; align-items:center; gap:6px; border:2px solid transparent; background:var(--fc-tint); color:var(--fc-text); border-radius:999px; padding:2px 12px 2px 2px; cursor:pointer; font:inherit; opacity:.6; }
.mchip.on { border-color:var(--c); background:color-mix(in srgb, var(--c) 20%, transparent); opacity:1; font-weight:600; }
.mchip:has(input:checked) { border-color:var(--c); background:color-mix(in srgb, var(--c) 20%, transparent); opacity:1; font-weight:600; }
.mchip.dim { opacity:.3; cursor:not-allowed; }
.seg { flex-direction:column; align-items:flex-start !important; gap:4px !important; }
.tog { display:flex; align-items:center; gap:10px; cursor:pointer; }
.tog input { display:none; }
.tog span { width:42px; height:24px; border-radius:12px; background:var(--fc-line); position:relative; transition:.2s; }
.tog span::after { content:""; position:absolute; width:20px; height:20px; border-radius:50%; background:#fff; top:2px; left:2px; transition:.2s; }
.tog input:checked + span { background:var(--fc-accent); }
.tog input:checked + span::after { left:20px; }
.days { gap:6px !important; }
.dchip { width:36px; height:36px; border-radius:50%; border:none; background:var(--fc-tint); color:var(--fc-text); cursor:pointer; font:inherit; font-weight:600; }
.dchip.on { background:var(--fc-accent); color:#fff; }
.dchip.wide { width:auto; padding:0 12px; border-radius:999px; }
.starpresets { display:flex; gap:4px; flex-wrap:wrap; }
.colors { flex-wrap:wrap; }
.sw { width:30px; height:30px; border-radius:50%; border:3px solid transparent; background:var(--c); cursor:pointer; }
.sw.on { border-color:var(--fc-text); }
.sw.auto { background:var(--fc-tint); color:var(--fc-muted); font-weight:700; font-size:12px; }
.titlerow { position:relative; }
.emo-wrap { position:relative; }
.emo-btn { width:46px; height:46px; border-radius:12px; border:1px solid var(--fc-line); background:var(--fc-tint); font-size:24px; cursor:pointer; color:var(--fc-muted); display:flex; align-items:center; justify-content:center; }
.emo-grid { position:absolute; z-index:3; top:50px; left:0; width:280px; display:grid; grid-template-columns:repeat(7, 1fr); gap:2px; padding:8px; border-radius:14px; background:var(--card-background-color, #222); box-shadow:0 8px 30px rgba(0,0,0,.4); }
.emo-grid button { border:none; background:none; font-size:22px; padding:4px; cursor:pointer; border-radius:8px; color:var(--fc-muted); }
.emo-grid button:hover { background:var(--fc-tint); }
.starpick button { border:none; background:none; font-size:22px; cursor:pointer; filter:grayscale(1); opacity:.4; padding:2px; }
.starpick button.on { filter:none; opacity:1; }
.mrow { display:flex; align-items:center; gap:10px; padding:6px 0; border-bottom:1px solid var(--fc-line); }
.mn { flex:1; font-weight:600; }
.mn small { display:block; font-weight:400; color:var(--fc-muted); }
.mn.dim { opacity:.5; }
.err { color:var(--error-color, #db4437); font-size:14px; margin:6px 0; }
.dz-play { display:block; width:100%; border-radius:14px; }
.senders { display:grid; grid-template-columns:repeat(auto-fill, minmax(110px, 1fr)); gap:12px; padding:6px 0 12px; }
.sender { display:flex; flex-direction:column; align-items:center; gap:8px; padding:14px 6px; border-radius:18px; border:2px solid transparent;
  background:color-mix(in srgb, var(--c) 12%, transparent); color:var(--fc-text); font:inherit; font-size:16px; font-weight:600; cursor:pointer; }
.sender:hover, .sender:active { border-color:var(--c); background:color-mix(in srgb, var(--c) 24%, transparent); }
.sender .av { box-shadow:none; }
.sender.on { border-color:var(--c); background:color-mix(in srgb, var(--c) 30%, transparent); }
.sender.on .av { box-shadow:0 0 0 3px var(--fc-bg, #fff), 0 0 0 6px var(--c); }
.warnhint { color:var(--warning-color, #f7a23b); }
.pinpad { display:flex; flex-direction:column; align-items:center; gap:14px; padding-bottom:22px; }
.center { text-align:center; }
.pindots { display:flex; gap:14px; margin:6px 0; }
.pindots i { width:16px; height:16px; border-radius:50%; border:2px solid var(--fc-muted); }
.pindots i.on { background:var(--fc-accent); border-color:var(--fc-accent); }
.keys { display:grid; grid-template-columns:repeat(3, 76px); gap:12px; }
.key { height:64px; border-radius:50%; border:none; background:var(--fc-tint); color:var(--fc-text); font:inherit; font-size:26px; font-weight:500; cursor:pointer; display:flex; align-items:center; justify-content:center; }
.key:active { background:var(--fc-soft); }
.key.fn { background:none; color:var(--fc-muted); }
.key.ok { background:var(--fc-accent); color:#fff; }
.locks { display:flex; flex-direction:column; gap:2px; margin:6px 0 10px; }
.lockrow { display:flex; align-items:center; gap:10px; padding:6px 2px; cursor:pointer; }
.lockrow input, .form .lockrow input { flex:0 0 auto; width:18px; height:18px; padding:0; margin:0; border:none; background:none; accent-color:var(--fc-accent); }
.lockrow span { flex:1; min-width:0; }
.pinedit { padding:4px 0 8px; }
.calpick { display:grid; grid-template-columns:repeat(auto-fill, minmax(150px, 1fr)); gap:8px; margin:4px 0 6px; }
.calpick.one { grid-template-columns:1fr; margin-top:10px; }
.cal { position:relative; display:flex; align-items:center; gap:10px; text-align:left; padding:10px; border-radius:14px; border:2px solid transparent; background:var(--fc-tint); color:var(--fc-text); cursor:pointer; font:inherit; }
.cal b { display:block; font-size:14px; }
.cal small { display:block; color:var(--fc-muted); font-size:11px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis; max-width:120px; }
.cal .cdot { width:34px; height:34px; border-radius:10px; background:var(--c); display:flex; align-items:center; justify-content:center; flex:none; }
.cal .cdot ha-icon { --mdc-icon-size:20px; color:#fff; }
.cal.on { border-color:var(--c); background:color-mix(in srgb, var(--c) 16%, transparent); }
.cal .tick { position:absolute; top:6px; right:6px; --mdc-icon-size:18px; color:var(--c); }
@media (max-width: 600px) {
  .scrim { align-items:flex-end; padding:0; }
  .dlg, .dlg.wide { width:100%; border-radius:22px 22px 0 0; max-height:100%; }
  .form .lbl { width:64px; }
}
/* meal picker */
.mealdlg .row { display:flex; gap:8px; align-items:center; }
.mealdlg .row input, .mealdlg .row select { flex:1; min-width:0; }
.mtabs { display:flex; gap:6px; margin:4px 0 10px; flex-wrap:wrap; }
.rsearch { display:flex; flex-direction:column; gap:8px; margin-bottom:6px; }
.rsearch input { width:100%; box-sizing:border-box; font-size:18px; padding:14px 16px; border-radius:14px; border:1px solid var(--fc-line); background:var(--fc-tint); color:var(--fc-text); }
.rsearch .pill.wide { margin-top:0; padding:12px; font-size:16px; }
.rgrid { display:grid; grid-template-columns:repeat(auto-fill, minmax(120px, 1fr)); gap:10px; padding:4px 0 8px; }
.rcp { border:none; background:var(--fc-tint); color:var(--fc-text); border-radius:14px; padding:0 0 8px; cursor:pointer; font:inherit; text-align:left; display:flex; flex-direction:column; overflow:hidden; }
.rcp img, .rcp .noimg { width:100%; aspect-ratio:4/3; object-fit:cover; display:flex; align-items:center; justify-content:center; background:var(--fc-soft); }
.rcp .noimg ha-icon { --mdc-icon-size:28px; color:var(--fc-muted); }
.rcp.text .noimg { aspect-ratio:auto; height:44px; }
.rcp .rn { font-size:13px; font-weight:600; padding:6px 8px 0; line-height:1.25; display:-webkit-box; -webkit-line-clamp:2; -webkit-box-orient:vertical; overflow:hidden; }
.rcp small { color:var(--fc-muted); font-size:11px; padding:2px 8px 0; }
.planned { display:flex; gap:12px; align-items:center; margin:12px 0 8px; padding:10px; border-radius:14px; background:var(--fc-soft); }
.planned img { width:72px; height:54px; object-fit:cover; border-radius:10px; flex:none; }
.planned .pinfo { display:flex; flex-direction:column; gap:2px; min-width:0; }
.planned a { color:var(--fc-accent); font-size:13px; }
.ingr { margin-top:6px; }
/* 16px+ text in fields: phones don't zoom in when you tap them */
.addrow input, .form input, .form select, .form textarea { font-size:16px; }
.dlg { max-height:calc(100% - 32px); }
/* phones: never wider than the screen, and the close button and the bottom buttons stay in reach while it scrolls */
.dlg { overflow-x:hidden; overscroll-behavior:contain; }
.mealdlg * { min-width:0; max-width:100%; box-sizing:border-box; }
.dlg .dh { position:sticky; top:0; z-index:3; background:var(--card-background-color, #1c1c1e); }
.dlg .df { position:sticky; bottom:0; z-index:3; background:var(--card-background-color, #1c1c1e); }
.dlg .dh h3 { overflow:hidden; text-overflow:ellipsis; white-space:nowrap; }
.dlg .dh .ib { flex:none; }
.mealdlg .planned b { overflow-wrap:anywhere; }
`;

if (globalThis.customElements && !customElements.get(CARD)) {
  customElements.define(CARD, FamilyCalendarCard);
  window.customCards = window.customCards || [];
  window.customCards.push({
    type: CARD,
    name: "Family Calendar",
    description: "Family calendar with month/week/day/schedule views, member colors, chores, lists and meals.",
    preview: false,
    documentationURL: "https://github.com/Nuvolares/ha-family-calendar",
  });
  console.info(`%c FAMILY-CALENDAR-CARD %c ${VERSION} `, "background:#d23a3a;color:#fff", "background:#ddd;color:#000");
  watchListReminders();
}

/**
 * A list reminder was tapped while the Home Assistant app was closed: some app versions then open
 * their start page instead of the notification's link. This script is loaded on every Home Assistant
 * page, so it asks the integration whether a reminder is waiting for the signed-in person (once, for
 * 10 minutes after it was sent) and goes there: on start and whenever the app comes back to the front.
 */
function watchListReminders() {
  let busy = false;
  const check = async () => {
    const hass = document.querySelector("home-assistant")?.hass;
    if (busy || document.visibilityState === "hidden" || !hass?.connection || !hass.user) return false;
    busy = true;
    try {
      const res = await hass.callWS({ type: "family_calendar/pending_open" });
      if (res?.url && res.url.startsWith("/")) {
        window.history.pushState(null, "", res.url);
        window.dispatchEvent(new CustomEvent("location-changed", { detail: { replace: false } }));
      }
    } catch { /* Family Calendar not set up (yet) */ }
    busy = false;
    return true;
  };
  let tries = 0;
  const boot = setInterval(async () => { if ((await check()) || ++tries > 90) clearInterval(boot); }, 1000);
  document.addEventListener("visibilitychange", () => { if (document.visibilityState === "visible") setTimeout(check, 700); });
}

export { FamilyCalendarCard, VERSION };
