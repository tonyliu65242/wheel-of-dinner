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

/** Only what's needed to show a place again later. */
function slim(p) {
  const { id, name, address, lat, lng, phone, website, hours } = p;
  return { id, name, address: address || "", lat, lng, phone: phone || null, website: website || null, hours: hours || null };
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
  addVerdict(place, cuisineId, mode = "dinner") {
    data.history = [{ date: new Date().toISOString(), cuisine: cuisineId || null, mode, place: slim(place) }, ...(data.history || [])].slice(0, 100);
    save();
    this.recordMeal(cuisineId);
  },
  get history() { return data.history || []; },
  clearHistory() { data.history = []; data.recent = {}; save(); },

  // Favourites
  get favourites() { return data.favourites || []; },
  isFavourite(id) { return (data.favourites || []).some((p) => p.id === id); },
  toggleFavourite(place) {
    const favs = data.favourites || [];
    data.favourites = this.isFavourite(place.id) ? favs.filter((p) => p.id !== place.id) : [...favs, slim(place)];
    save();
    return this.isFavourite(place.id);
  },
  removeFavourite(id) { data.favourites = (data.favourites || []).filter((p) => p.id !== id); save(); },

  // Wheel edits per meal type: { hidden: [kindId], custom: [name] }
  kindEdits(modeId) { return (data.kindEdits || {})[modeId] || { hidden: [], custom: [] }; },
  setKindEdits(modeId, edits) { data.kindEdits = { ...(data.kindEdits || {}), [modeId]: edits }; save(); },

  // Custom wheels: [{ id, title, options: [] }]
  get wheels() {
    if (!data.wheels) {
      data.wheels = [
        { id: "w-who-pays", title: "Who pays?", options: ["Me", "You", "Split it", "Loser of rock-paper-scissors"] },
        { id: "w-dessert", title: "Dessert run", options: ["Gelato", "Bubble tea", "Donuts", "Churros", "Cheesecake", "Waffles"] },
        { id: "w-movie", title: "Movie night", options: ["Comedy", "Horror", "Action", "Romcom", "Documentary", "Animated"] },
      ];
    }
    return data.wheels;
  },
  saveWheel(w) {
    const list = this.wheels.filter((x) => x.id !== w.id);
    data.wheels = [w, ...list].slice(0, 100);
    save();
  },
  deleteWheel(id) { data.wheels = this.wheels.filter((x) => x.id !== id); save(); },
  get recentPlaceIds() {
    const cutoff = Date.now() - 14 * 86_400_000;
    return new Set((data.history || []).filter((h) => new Date(h.date) > cutoff).map((h) => h.place.id));
  },
  get prefs() {
    return {
      mood: "any", radiusKm: 5, diet: "none", town: "", name: "", mode: "dinner", openNow: true,
      prices: [], musts: [], hideChains: false, spinSpeed: "normal", sound: false, rememberTown: true,
      ...(data.prefs || {}),
    };
  },
  get filters() {
    const p = this.prefs;
    return { radiusKm: p.radiusKm, diet: p.diet, openNow: p.openNow, prices: p.prices, musts: p.musts, hideChains: p.hideChains };
  },
  setFilters(f) { data.prefs = { ...(data.prefs || {}), ...f }; save(); },

  // A typed town, so next time there's a "Use Carlton again" button. Only typed towns, never GPS.
  get lastPlace() { return data.lastPlace || null; },
  setLastPlace(p) { data.lastPlace = p ? { lat: p.lat, lng: p.lng, label: p.label } : null; save(); },

  // Places you never want on the wheel: [{ id, name }]
  get blocked() { return data.blocked || []; },
  get blockedIds() { return new Set((data.blocked || []).map((b) => b.id)); },
  block(place) { if (!this.blockedIds.has(place.id)) { data.blocked = [...(data.blocked || []), { id: place.id, name: place.name }]; save(); } },
  unblock(id) { data.blocked = (data.blocked || []).filter((b) => b.id !== id); save(); },

  clearAll() { data = {}; save(); },
  setPref(k, v) { data.prefs = { ...(data.prefs || {}), [k]: v }; save(); },
};
