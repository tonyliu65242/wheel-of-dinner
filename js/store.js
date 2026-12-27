// Everything the site remembers lives in this browser (localStorage). Nothing is sent to a server.
const KEY = "wod.v1";
const VETOES_PER_NIGHT = 2;

function load() {
  try { return JSON.parse(localStorage.getItem(KEY)) || {}; } catch { return {}; }
}
let data = load();
function save() {
  try { localStorage.setItem(KEY, JSON.stringify(data)); } catch { /* private mode: keep in memory */ }
}

/** A "night" runs 4 am → 4 am, like the app. */
export function nightKey(d = new Date()) {
  const s = new Date(d.getTime() - 4 * 3600_000);
  return `${s.getFullYear()}-${s.getMonth() + 1}-${s.getDate()}`;
}

export const store = {
  get recent() {
    const out = {}, now = Date.now();
    for (const [k, v] of Object.entries(data.recent || {})) if (now - new Date(v) < 7 * 86_400_000) out[k] = new Date(v);
    return out;
  },
  recordMeal(cuisineId) {
    if (!cuisineId) return;
    data.recent = { ...(data.recent || {}), [cuisineId]: new Date().toISOString() };
    save();
  },
  get vetoesLeft() {
    return data.vetoNight === nightKey() ? Math.max(0, VETOES_PER_NIGHT - (data.vetoesUsed || 0)) : VETOES_PER_NIGHT;
  },
  useVeto() {
    if (data.vetoNight !== nightKey()) { data.vetoNight = nightKey(); data.vetoesUsed = 0; }
    data.vetoesUsed = (data.vetoesUsed || 0) + 1;
    save();
  },
  resetTonight() {
    data.vetoNight = nightKey(); data.vetoesUsed = 0;
    const start = Date.now() - ((Date.now() - 4 * 3600_000) % 86_400_000);
    data.recent = Object.fromEntries(Object.entries(data.recent || {}).filter(([, v]) => new Date(v) < start));
    save();
  },
  addVerdict(place, cuisineId) {
    data.history = [{ date: new Date().toISOString(), cuisine: cuisineId || null, place: { id: place.id, name: place.name } }, ...(data.history || [])].slice(0, 50);
    save();
    this.recordMeal(cuisineId);
  },
  get recentPlaceIds() {
    const cutoff = Date.now() - 14 * 86_400_000;
    return new Set((data.history || []).filter((h) => new Date(h.date) > cutoff).map((h) => h.place.id));
  },
  get prefs() { return { mood: "any", radiusKm: 5, diet: "none", town: "", name: "", ...(data.prefs || {}) }; },
  setPref(k, v) { data.prefs = { ...(data.prefs || {}), [k]: v }; save(); },
};
