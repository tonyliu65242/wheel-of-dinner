// Wheel maths and weighting. Mirrors WeightEngine.swift + WheelGeometry in the app,
// so the website and the app behave the same. Pure functions: tested in tests/engine.test.mjs.
import { CUISINES, moodMultiplier, PALETTE } from "./data.js";

export const MAX_PLACE_SLICES = 12;

/** First wheel. recent = { cuisineId: Date }, vetoed = Set of ids. */
export function cuisineSlices({ mood = "any", recent = {}, vetoed = new Set(), now = new Date() } = {}) {
  const hour = now.getHours();
  const lateNight = hour >= 22 || hour < 4;
  return CUISINES.filter((c) => !vetoed.has(c.id)).map((c, i) => {
    let w = moodMultiplier(mood, c.id);
    const last = recent[c.id];
    if (last) {
      const days = (now - new Date(last)) / 86_400_000;
      if (days < 7) w *= 0.25 + 0.75 * (Math.max(0, days) / 7); // eaten this week → thinner
    }
    if (lateNight) w *= c.late ? 2.0 : 0.5; // after 10 pm, favour late-night food
    return { id: c.id, label: `${c.emoji} ${c.name}`, color: PALETTE[i % PALETTE.length], weight: Math.max(w, 0.05) };
  });
}

/** Closer is bigger. Lazy mood cares more about distance. */
export function placeWeight(place, mood = "any") {
  const km = place.distance / 1000;
  const falloff = mood === "lazy" ? 0.8 : 0.35;
  return Math.max(1 / (1 + falloff * km), 0.02);
}

export function placeSlices(places, mood = "any") {
  return places.map((p, i) => ({ id: p.id, label: p.name, color: PALETTE[i % PALETTE.length], weight: placeWeight(p, mood) }));
}

/** Weighted random index. rand() in [0,1). */
export function pickIndex(weights, rand = Math.random) {
  const total = weights.reduce((a, b) => a + b, 0);
  if (total <= 0) return 0;
  let r = rand() * total;
  for (let i = 0; i < weights.length; i++) {
    if (r < weights[i]) return i;
    r -= weights[i];
  }
  return weights.length - 1;
}

/** Up to `limit` places for the wheel: weighted draw without replacement. */
export function chooseForWheel(places, mood = "any", limit = MAX_PLACE_SLICES, rand = Math.random) {
  if (places.length <= limit) return places.slice();
  const pool = places.slice();
  const chosen = [];
  while (chosen.length < limit && pool.length) {
    const i = pickIndex(pool.map((p) => placeWeight(p, mood)), rand);
    chosen.push(pool.splice(i, 1)[0]);
  }
  return chosen;
}

/** [{start,end}] in degrees, clockwise from the top. */
export function arcs(slices) {
  const total = slices.reduce((a, s) => a + s.weight, 0);
  let start = 0;
  return slices.map((s) => {
    const sweep = total > 0 ? (s.weight / total) * 360 : 0;
    const arc = { start, end: start + sweep };
    start += sweep;
    return arc;
  });
}

/** Rotation (deg, clockwise) that lands slice `index` under the top pointer after 5 turns. */
export function targetRotation(current, index, slices, rand = Math.random) {
  const a = arcs(slices)[index];
  const inset = (a.end - a.start) * 0.15;
  const lo = a.start + inset, hi = Math.max(lo, a.end - inset);
  const landing = lo + rand() * (hi - lo);
  const wanted = (((360 - landing) % 360) + 360) % 360;
  const currentMod = ((current % 360) + 360) % 360;
  let delta = wanted - currentMod;
  if (delta < 0) delta += 360;
  return current + 360 * 5 + delta;
}

/** Which slice is under the pointer for a rotation (used by tests). */
export function sliceAt(rotation, slices) {
  const ang = (((-rotation) % 360) + 360) % 360;
  return arcs(slices).findIndex((a) => ang >= a.start && ang < a.end);
}

export function formatDistance(m) {
  return m < 1000 ? `${Math.round(m)} m` : `${(m / 1000).toFixed(1)} km`;
}

export function travelText(m) {
  if (m <= 2000) return `about ${Math.max(1, Math.round(m / 80))} min walk`;
  return `about ${Math.max(2, Math.round(m / 500) + 3)} min drive`;
}

/** Great-circle distance in metres. */
export function haversine(lat1, lon1, lat2, lon2) {
  const R = 6371000, rad = Math.PI / 180;
  const dLat = (lat2 - lat1) * rad, dLon = (lon2 - lon1) * rad;
  const a = Math.sin(dLat / 2) ** 2 + Math.cos(lat1 * rad) * Math.cos(lat2 * rad) * Math.sin(dLon / 2) ** 2;
  return 2 * R * Math.asin(Math.sqrt(a));
}
