// Place filters that run in the browser on the search results (no new search needed).
// Price is an ESTIMATE: OpenStreetMap rarely records prices, so we infer it from the kind of place.

/** 1 = budget, 2 = mid-range, 3 = fancy. Uses a listed price range when there is one. */
export function estimatePrice(tags = {}) {
  const listed = tags["price_range"] || tags["price:range"] || tags["price_level"];
  if (listed) {
    const symbols = (String(listed).match(/[$€£¥₩]/g) || []).length;
    if (symbols >= 1) return Math.min(3, symbols >= 3 ? 3 : symbols);
    const word = String(listed).toLowerCase();
    if (/cheap|budget|low|inexpensive/.test(word)) return 1;
    if (/expensive|high|fine/.test(word)) return 3;
    if (/moderate|medium|mid/.test(word)) return 2;
  }
  const amenity = tags.amenity || "";
  const cuisine = (tags.cuisine || "").toLowerCase();
  if (tags["restaurant:type"] === "fine_dining" || /fine_dining/.test(cuisine) || tags.reservation === "required"
      || tags["michelin"] || tags["stars"]) return 3;
  if (["fast_food", "food_court", "cafe", "ice_cream"].includes(amenity) || tags.shop) return 1;
  if (/kebab|burger|pizza|sandwich|bubble_tea|donut|chicken|fish_and_chips/.test(cuisine) && amenity !== "restaurant") return 1;
  return 2;
}

export const PRICE_LABELS = { 1: "$", 2: "$$", 3: "$$$" };
export const PRICE_NAMES = { 1: "Budget", 2: "Mid-range", 3: "Fancy" };

export const isChain = (tags = {}) => Boolean(tags.brand || tags["brand:wikidata"]);

export const MUSTS = [
  { id: "takeaway", label: "Takeaway", test: (p) => p.takeaway === true },
  { id: "delivery", label: "Delivery", test: (p) => p.delivery === true },
  { id: "outdoor", label: "Outdoor seating", test: (p) => p.outdoor === true },
  { id: "wheelchair", label: "Wheelchair access", test: (p) => p.wheelchair === "yes" },
];

export const DEFAULT_FILTERS = { radiusKm: 5, diet: "none", openNow: true, prices: [], musts: [], hideChains: false };

/**
 * Apply filters. Returns the kept places and how many each rule left out,
 * so the page can explain what happened instead of just showing fewer places.
 */
export function applyFilters(places, f, { blocked = new Set(), recent = new Set() } = {}) {
  const dropped = { closed: 0, price: 0, musts: 0, chains: 0, blocked: 0, recent: 0 };
  const musts = MUSTS.filter((m) => (f.musts || []).includes(m.id));
  const prices = new Set(f.prices || []);
  let kept = [];
  for (const p of places) {
    if (blocked.has(p.id)) { dropped.blocked++; continue; }
    if (f.openNow && p.status && !p.status.open) { dropped.closed++; continue; }
    if (prices.size && !prices.has(p.price)) { dropped.price++; continue; }
    if (f.hideChains && p.chain) { dropped.chains++; continue; }
    if (musts.some((m) => !m.test(p))) { dropped.musts++; continue; }
    kept.push(p);
  }
  // Leave out places picked in the last two weeks, unless that would leave nothing.
  const fresh = kept.filter((p) => !recent.has(p.id));
  if (fresh.length && fresh.length < kept.length) { dropped.recent = kept.length - fresh.length; kept = fresh; }
  return { places: kept, dropped };
}

/** One readable sentence about what was left out. */
export function droppedText(d) {
  const parts = [];
  if (d.closed) parts.push(`${d.closed} closed now`);
  if (d.price) parts.push(`${d.price} outside your price range`);
  if (d.musts) parts.push(`${d.musts} without what you asked for`);
  if (d.chains) parts.push(`${d.chains} chain${d.chains === 1 ? "" : "s"}`);
  if (d.blocked) parts.push(`${d.blocked} you hid`);
  if (d.recent) parts.push(`${d.recent} you've had in the last two weeks`);
  if (!parts.length) return "";
  const last = parts.pop();
  return `Left out ${parts.length ? parts.join(", ") + " and " : ""}${last}.`;
}

/** Short summary for the Filters button, e.g. "Filters: $, takeaway, no chains". */
export function filtersSummary(f) {
  const bits = [];
  if (f.radiusKm <= 1.5) bits.push("walking distance"); else if (f.radiusKm !== 5) bits.push(`${f.radiusKm} km`);
  if (f.diet && f.diet !== "none") bits.push(f.diet.replace("_", "-"));
  if (f.prices?.length) bits.push(f.prices.slice().sort().map((p) => PRICE_LABELS[p]).join(" "));
  for (const m of MUSTS) if (f.musts?.includes(m.id)) bits.push(m.label.toLowerCase());
  if (f.hideChains) bits.push("no chains");
  if (!f.openNow) bits.push("incl. closed");
  return bits.length ? `Filters: ${bits.join(", ")}` : "Filters";
}
