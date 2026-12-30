// Reads OpenStreetMap "opening_hours" text for the common cases:
//   24/7 · Mo-Fr 08:00-17:00 · Mo,We 11:30-14:30,17:00-22:00 · Sa-Su 10:00-02:00 · Su off · 18:00+
// Anything it doesn't fully understand (months, holidays-only rules, sunrise…) returns null,
// meaning "hours unknown" — so a place is never hidden because of a parsing guess.

const DAYS = ["Mo", "Tu", "We", "Th", "Fr", "Sa", "Su"];
const DAY_NAMES = ["Monday", "Tuesday", "Wednesday", "Thursday", "Friday", "Saturday", "Sunday"];

function parseDays(sel) {
  const days = new Set();
  for (const part of sel.split(",")) {
    const p = part.trim();
    if (p === "PH" || p === "SH") return null; // holidays: can't know, give up on this rule
    const m = p.match(/^(Mo|Tu|We|Th|Fr|Sa|Su)(?:-(Mo|Tu|We|Th|Fr|Sa|Su))?$/);
    if (!m) return undefined; // not a day selector
    const a = DAYS.indexOf(m[1]), b = m[2] ? DAYS.indexOf(m[2]) : a;
    for (let i = a; ; i = (i + 1) % 7) { days.add(i); if (i === b) break; }
  }
  return days;
}

const toMin = (h, m) => Number(h) * 60 + Number(m);

function parseTimes(sel) {
  const out = [];
  for (const part of sel.split(",")) {
    const p = part.trim();
    let m;
    if ((m = p.match(/^(\d{1,2}):(\d{2})-(\d{1,2}):(\d{2})\+?$/))) out.push([toMin(m[1], m[2]), toMin(m[3], m[4])]);
    else if ((m = p.match(/^(\d{1,2}):(\d{2})\+$/))) out.push([toMin(m[1], m[2]), 24 * 60, true]);
    else return null;
  }
  return out;
}

/** → array of 7 day lists of [start, end] minutes (end may exceed 1440 for past-midnight), or null. */
export function parseHours(text) {
  if (!text || typeof text !== "string") return null;
  const t = text.trim();
  if (t === "24/7") return Array.from({ length: 7 }, () => [[0, 1440]]);
  const week = Array.from({ length: 7 }, () => []);
  const rules = t.split(/\s*(?:;|\|\|)\s*/).filter(Boolean);
  if (!rules.length) return null;
  for (const raw of rules) {
    let rule = raw.replace(/"[^"]*"/g, "").trim(); // drop comments
    if (!rule) continue;
    let days = new Set([0, 1, 2, 3, 4, 5, 6]);
    const firstSpace = rule.indexOf(" ");
    const head = firstSpace === -1 ? rule : rule.slice(0, firstSpace);
    const parsedDays = /^[A-Z]/.test(head) ? parseDays(head) : undefined;
    if (parsedDays === null) continue; // a PH-only rule: ignore it
    if (parsedDays instanceof Set) { days = parsedDays; rule = firstSpace === -1 ? "" : rule.slice(firstSpace + 1).trim(); }
    else if (/^[A-Z]/.test(head)) return null; // months, "week", "sunrise"… → unknown
    if (rule === "" ) return null; // days with no times
    if (/^(off|closed)$/i.test(rule)) { for (const d of days) week[d] = []; continue; }
    const times = parseTimes(rule.replace(/\s+(open)$/i, ""));
    if (!times) return null;
    for (const d of days) {
      week[d] = times.map(([s, e, plus]) => [s, plus ? 1440 : e <= s ? e + 1440 : e]);
    }
  }
  return week;
}

const fmt = (min) => {
  const m = ((min % 1440) + 1440) % 1440;
  return `${String(Math.floor(m / 60)).padStart(2, "0")}:${String(m % 60).padStart(2, "0")}`;
};

/**
 * Is it open at `date`?  → { open: true, closes: "22:00", closingSoon } | { open: false, opens: "17:00" | "Tuesday 11:00" } | null
 */
export function openStatus(text, date = new Date()) {
  const week = parseHours(text);
  if (!week) return null;
  const day = (date.getDay() + 6) % 7; // Monday = 0
  const now = date.getHours() * 60 + date.getMinutes();
  const prev = (day + 6) % 7;
  // Past-midnight spill from yesterday
  for (const [s, e] of week[prev]) {
    if (e > 1440 && now < e - 1440) return { open: true, closes: fmt(e), closingSoon: e - 1440 - now <= 45 };
  }
  for (const [s, e] of week[day]) {
    if (now >= s && now < e) {
      const allDay = s === 0 && e >= 1440 && week.every((d) => d.some(([a, b]) => a === 0 && b >= 1440));
      return { open: true, closes: allDay ? null : fmt(e), closingSoon: !allDay && e - now <= 45 };
    }
  }
  // Next opening: later today, else the next day that opens
  const later = week[day].filter(([s]) => s > now).sort((a, b) => a[0] - b[0])[0];
  if (later) return { open: false, opens: fmt(later[0]) };
  for (let i = 1; i <= 7; i++) {
    const d = (day + i) % 7;
    const first = week[d].slice().sort((a, b) => a[0] - b[0])[0];
    if (first) return { open: false, opens: `${i === 1 ? "tomorrow" : DAY_NAMES[d]} ${fmt(first[0])}` };
  }
  return { open: false, opens: null };
}

/** Short human text for the UI. */
export function hoursText(status) {
  if (!status) return "Hours unknown";
  if (status.open) {
    if (!status.closes) return "Open 24 hours";
    return status.closingSoon ? `Closes soon, at ${status.closes}` : `Open until ${status.closes}`;
  }
  return status.opens ? `Closed now, opens ${status.opens}` : "Closed";
}
