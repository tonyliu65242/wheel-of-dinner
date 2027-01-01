// Finding real restaurants on the web, with free OpenStreetMap data:
//  • Nominatim turns a typed town into coordinates.
//  • Overpass finds restaurants around a point, by cuisine tag or by name.
// Both are free community services: keep requests light (one search per spin) and keep the attribution.
import { DIETS } from "./data.js";
import { haversine } from "./engine.js";
import { estimatePrice, isChain } from "./filters.js";

const OVERPASS = [
  "https://overpass-api.de/api/interpreter",
  "https://overpass.private.coffee/api/interpreter",
];

export async function geocodeTown(text) {
  const url = "https://nominatim.openstreetmap.org/search?format=jsonv2&limit=1&q=" + encodeURIComponent(text);
  const res = await fetch(url, { headers: { Accept: "application/json" } });
  if (!res.ok) throw new Error("Town search is busy. Try again in a moment.");
  const [hit] = await res.json();
  if (!hit) throw new Error("Couldn't find that place. Try a town or suburb name.");
  return { lat: Number(hit.lat), lng: Number(hit.lon), label: hit.name || text };
}

export function currentPosition() {
  return new Promise((resolve, reject) => {
    if (!navigator.geolocation) return reject(new Error("This browser can't share your location. Type a town instead."));
    navigator.geolocation.getCurrentPosition(
      (p) => resolve({ lat: p.coords.latitude, lng: p.coords.longitude, label: "Near you" }),
      (e) => reject(new Error(e.code === 1
        ? "Location is blocked for this site. Type a town instead, or allow location in your browser settings."
        : "Couldn't get your location. Type a town instead.")),
      { enableHighAccuracy: false, timeout: 12000, maximumAge: 300000 }
    );
  });
}

/** Overpass QL: every selector (see data.js) around a point, named places only. */
export function buildQuery({ selectors, lat, lng, radius, diet = "none" }) {
  const dietTag = DIETS.find((d) => d.id === diet)?.osm;
  const dietFilter = dietTag ? `["${dietTag}"~"^(yes|only)$"]` : "";
  const around = `(around:${Math.round(radius)},${lat.toFixed(5)},${lng.toFixed(5)})`;
  const body = selectors.map((sel) => `nwr${sel}["name"]${dietFilter}${around};`).join("");
  return `[out:json][timeout:25];(${body});out center 150;`;
}

function addressOf(t) {
  const street = [t["addr:housenumber"], t["addr:street"]].filter(Boolean).join(" ");
  const area = t["addr:suburb"] || t["addr:city"] || "";
  return [street, area].filter(Boolean).join(", ");
}

/** Normalised, de-duplicated places sorted by distance. Same shape as the app's Place. */
export function parsePlaces(json, origin, radius) {
  const seen = new Set();
  const out = [];
  for (const el of json.elements || []) {
    const t = el.tags || {};
    const lat = el.lat ?? el.center?.lat, lng = el.lon ?? el.center?.lon;
    if (!t.name || typeof lat !== "number" || typeof lng !== "number") continue;
    if (t.disused || t["disused:amenity"]) continue;
    const distance = haversine(origin.lat, origin.lng, lat, lng);
    if (distance > radius) continue;
    const key = t.name.toLowerCase() + "|" + Math.round(lat * 1e4) + "," + Math.round(lng * 1e4);
    if (seen.has(key)) continue;
    seen.add(key);
    out.push({
      id: `osm:${el.type}/${el.id}`, name: t.name, address: addressOf(t), lat, lng, distance,
      cuisineTag: t.cuisine || null,
      hours: t.opening_hours || null,
      phone: t.phone || t["contact:phone"] || null,
      website: t.website || t["contact:website"] || null,
      takeaway: /^(yes|only)$/.test(t.takeaway || "") || null,
      delivery: t.delivery === "yes" || null,
      wheelchair: t.wheelchair || null,
      outdoor: t.outdoor_seating === "yes" || null,
      price: estimatePrice(t),
      priceListed: Boolean(t.price_range || t["price:range"] || t.price_level),
      chain: isChain(t),
    });
  }
  return out.sort((a, b) => a.distance - b.distance);
}

async function runQuery(q) {
  let lastErr;
  for (const endpoint of OVERPASS) {
    try {
      const res = await fetch(endpoint, { method: "POST", body: "data=" + encodeURIComponent(q),
        headers: { "Content-Type": "application/x-www-form-urlencoded" } });
      if (res.ok) return await res.json();
      lastErr = new Error("Restaurant search is busy (" + res.status + ").");
    } catch (e) {
      lastErr = e;
    }
  }
  throw lastErr || new Error("Restaurant search failed.");
}

/** Search at the chosen radius; widen to 15 km if nothing turns up. */
export async function findPlaces({ selectors, origin, radiusKm = 5, diet = "none", widen = true }) {
  const radii = [Math.min(Math.max(radiusKm, 0.5), 15)];
  if (widen && radii[0] < 15) radii.push(15);
  for (const [i, km] of radii.entries()) {
    const json = await runQuery(buildQuery({ selectors, lat: origin.lat, lng: origin.lng, radius: km * 1000, diet }));
    const places = parsePlaces(json, origin, km * 1000);
    if (places.length) return { places, radiusKm: km, widened: i > 0 };
  }
  return { places: [], radiusKm: radii[radii.length - 1], widened: true };
}

export function googleMapsURL(p) {
  const q = p.address ? `${p.name} ${p.address}` : `${p.name} ${p.lat},${p.lng}`;
  return "https://www.google.com/maps/search/?api=1&query=" + encodeURIComponent(q);
}

export function appleMapsURL(p) {
  const mode = p.distance && p.distance > 2000 ? "d" : "w";
  return `https://maps.apple.com/?daddr=${p.lat},${p.lng}&q=${encodeURIComponent(p.name)}&dirflg=${mode}`;
}
