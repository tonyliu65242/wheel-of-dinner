// Wheel of Dinner — the page logic. Same flow as the iPhone app:
// food wheel → (where are you?) → restaurant wheel → verdict → ask friends.
import { CUISINES, MOODS, DIETS, cuisineById, recipeURL } from "./data.js";
import { cuisineSlices, placeSlices, chooseForWheel, pickIndex, formatDistance, travelText, MAX_PLACE_SLICES } from "./engine.js";
import { Wheel } from "./wheel.js";
import { findPlaces, geocodeTown, currentPosition, googleMapsURL, appleMapsURL } from "./places.js";
import { decodePick, pickURL, pickMessage } from "./share.js";
import { store } from "./store.js";

const $ = (id) => document.getElementById(id);
const prefs = store.prefs;
const state = {
  mood: prefs.mood, vetoed: new Set(), chosenCuisine: null, scope: null,
  origin: null, all: [], excluded: new Set(), onWheel: [], chosenPlace: null, pending: false,
};

const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
const siteBase = new URL("./", location.href).toString();

// ---------- helpers ----------
function show(id, on = true) { $(id).hidden = !on; }
function scrollTo(id) { $(id).scrollIntoView({ behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth", block: "start" }); }
let toastTimer;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}
function vibrate() { try { navigator.vibrate?.(20); } catch {} }

async function share(text, url) {
  if (navigator.share) {
    try { await navigator.share({ title: "Wheel of Dinner", text, url }); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast("Link copied. Paste it to your friends."); }
  catch { prompt("Copy this link:", url); }
}

function myName() {
  if (prefs.name) return prefs.name;
  const n = (prompt("Your name, so friends know who's asking (optional):") || "").trim().slice(0, 30);
  if (n) { prefs.name = n; store.setPref("name", n); }
  return n || null;
}

// ---------- food wheel ----------
const foodWheel = new Wheel($("foodWheel"));
let foodSlices = [];

function refreshFood() {
  foodSlices = cuisineSlices({ mood: state.mood, recent: store.recent, vetoed: state.vetoed });
  foodWheel.setSlices(foodSlices);
}

function renderMoods() {
  const box = $("moods");
  box.innerHTML = "";
  for (const m of MOODS) {
    const b = document.createElement("button");
    b.className = "chip"; b.type = "button"; b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(m.id === state.mood));
    b.textContent = `${m.icon} ${m.label}`;
    b.onclick = () => {
      if (foodWheel.spinning) return;
      state.mood = m.id; store.setPref("mood", m.id); renderMoods(); refreshFood();
    };
    box.append(b);
  }
}

async function spinFood() {
  if (foodWheel.spinning || !foodSlices.length) return;
  show("foodResult", false); show("foodSpinRow", true);
  $("btnSpinFood").disabled = true; $("btnSpinFood").textContent = "Spinning…";
  const i = pickIndex(foodSlices.map((s) => s.weight));
  await foodWheel.spinTo(i);
  vibrate();
  state.chosenCuisine = foodSlices[i].id;
  const c = cuisineById(state.chosenCuisine);
  $("foodResultText").textContent = `Tonight: ${c.emoji} ${c.name}`;
  $("btnFind").textContent = `🍴 Find ${c.name.toLowerCase()} near me`;
  updateVetoButton();
  $("btnSpinFood").disabled = false; $("btnSpinFood").textContent = "SPIN";
  show("foodSpinRow", false); show("foodResult", true);
}

function updateVetoButton() {
  const left = store.vetoesLeft;
  $("btnVetoFood").textContent = `👎 Not that (${left} left)`;
  $("btnVetoFood").disabled = left === 0 || foodSlices.length <= 1;
}

async function vetoFood() {
  if (store.vetoesLeft === 0 || !state.chosenCuisine) return;
  store.useVeto();
  state.vetoed.add(state.chosenCuisine);
  state.chosenCuisine = null;
  refreshFood();
  await spinFood();
}

function openCook() {
  const c = cuisineById(state.chosenCuisine);
  if (!c) return;
  store.recordMeal(c.id);
  $("cookTitle").textContent = `${c.emoji} Cook ${c.name.toLowerCase()} at home`;
  const pickDish = (avoid) => {
    const options = c.home.filter((d) => d !== avoid);
    const dish = options[Math.floor(Math.random() * options.length)];
    $("cookPick").innerHTML = "";
    const a = document.createElement("a"); a.href = recipeURL(dish); a.target = "_blank"; a.rel = "noopener"; a.textContent = dish;
    $("cookPick").append(a);
    return dish;
  };
  let current = pickDish();
  $("cookRepick").onclick = () => { current = pickDish(current); };
  $("cookList").innerHTML = "";
  for (const d of c.home) {
    const li = document.createElement("li"), a = document.createElement("a");
    a.href = recipeURL(d); a.target = "_blank"; a.rel = "noopener"; a.textContent = d;
    li.append(a); $("cookList").append(li);
  }
  $("cookDialog").showModal();
}

// ---------- where ----------
function wantPlaces(scope) {
  state.scope = scope;
  if (state.origin) return runSearch();
  state.pending = true;
  show("stageWhere"); scrollTo("stageWhere");
}

async function setOrigin(getter) {
  $("whereError").textContent = "";
  try {
    state.origin = await getter();
    show("stageWhere", false);
    if (state.pending) { state.pending = false; await runSearch(); }
  } catch (e) {
    $("whereError").textContent = e.message || String(e);
  }
}

// ---------- restaurant wheel ----------
const placeWheel = new Wheel($("placeWheel"));
let map, markers;

function scopeName() {
  const c = cuisineById(state.scope);
  return c ? `${c.name.toLowerCase()} places` : "restaurants";
}

async function runSearch() {
  show("stageVerdict", false); show("stagePlaces");
  show("placesReady", false); show("placesEmpty", false); show("placesLoading");
  $("loadingText").textContent = `Finding ${scopeName()} near ${state.origin.label === "Near you" ? "you" : state.origin.label}…`;
  scrollTo("stagePlaces");
  try {
    const radiusKm = Number($("radius").value), diet = $("diet").value;
    const res = await findPlaces({ cuisineId: state.scope, origin: state.origin, radiusKm, diet });
    let places = res.places, skipped = 0;
    const recentIds = store.recentPlaceIds;
    const fresh = places.filter((p) => !recentIds.has(p.id));
    if (fresh.length && fresh.length < places.length) { skipped = places.length - fresh.length; places = fresh; }
    state.all = places; state.excluded = new Set(); state.res = res; state.skipped = skipped;
    show("placesLoading", false);
    if (!places.length) { showEmpty("Nothing found nearby", "No matching places within 15 km. Try a wider search, no diet filter, another spin, or cooking at home."); return; }
    show("placesReady"); // visible first, so the wheel and map can measure themselves
    rebuildPlaceWheel();
  } catch (e) {
    show("placesLoading", false); show("placesReady", false);
    console.warn(e);
    showEmpty("Couldn't reach the restaurant search", "The free map service is busy or offline. Please try again in a moment.");
  }
}

function showEmpty(title, text) {
  $("placesEmpty").querySelector("h2").textContent = title;
  $("placesEmpty").querySelector("p").textContent = text;
  show("placesEmpty");
}

function rebuildPlaceWheel() {
  const available = state.all.filter((p) => !state.excluded.has(p.id));
  state.onWheel = chooseForWheel(available, state.mood);
  placeWheel.reset();
  placeWheel.setSlices(placeSlices(state.onWheel, state.mood));
  const r = state.res;
  let s = `${state.all.length} ${scopeName()} within ${r.radiusKm} km`;
  if (r.widened) s += " (search widened)";
  if (state.all.length > MAX_PLACE_SLICES) s += `. ${MAX_PLACE_SLICES} are on the wheel. Closer ones get bigger slices.`;
  else s += ". Closer ones get bigger slices.";
  if (state.skipped) s += ` Skipped ${state.skipped} you've had lately.`;
  $("placesSummary").textContent = s;
  $("btnShuffle").disabled = available.length <= MAX_PLACE_SLICES;
  drawMap();
}

function drawMap() {
  if (!window.L) return; // map is a nice-to-have; the wheel works without it
  if (!map) {
    map = L.map("map", { scrollWheelZoom: false, attributionControl: true, zoomControl: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    markers = L.layerGroup().addTo(map);
  }
  markers.clearLayers();
  const pts = [];
  for (const p of state.onWheel) {
    const hit = state.chosenPlace?.id === p.id;
    L.circleMarker([p.lat, p.lng], { radius: hit ? 9 : 6, color: "#fff", weight: 2, fillColor: hit ? "#E2622F" : "#F58A3A", fillOpacity: 1 })
      .bindTooltip(p.name).addTo(markers);
    pts.push([p.lat, p.lng]);
  }
  L.circleMarker([state.origin.lat, state.origin.lng], { radius: 7, color: "#fff", weight: 3, fillColor: "#2F7BF5", fillOpacity: 1 })
    .bindTooltip("You").addTo(markers);
  pts.push([state.origin.lat, state.origin.lng]);
  setTimeout(() => { map.invalidateSize(); map.fitBounds(pts, { padding: [24, 24], maxZoom: 16 }); }, 0);
}

async function spinPlace() {
  if (placeWheel.spinning || !state.onWheel.length) return;
  $("btnSpinPlace").disabled = true; $("btnSpinPlace").textContent = "Spinning…";
  const slices = placeSlices(state.onWheel, state.mood);
  const i = pickIndex(slices.map((s) => s.weight));
  await placeWheel.spinTo(i);
  vibrate();
  $("btnSpinPlace").disabled = false; $("btnSpinPlace").textContent = "SPIN FOR A PLACE";
  state.chosenPlace = state.onWheel[i];
  store.addVerdict(state.chosenPlace, state.scope);
  showVerdict(state.chosenPlace);
}

function showVerdict(p) {
  const c = cuisineById(state.scope);
  $("vEmoji").textContent = c ? c.emoji : "🎡";
  $("vName").textContent = p.name;
  $("vAddr").textContent = p.address || "";
  $("vTravel").textContent = `📏 ${formatDistance(p.distance)} · ${p.distance <= 2000 ? "🚶" : "🚗"} ${travelText(p.distance)}`;
  $("vDirections").href = isApple ? appleMapsURL(p) : googleMapsURL(p);
  $("vDirections").textContent = isApple ? "🗺️ Directions in Apple Maps" : "🗺️ Directions";
  $("vGoogle").href = googleMapsURL(p);
  $("vGoogle").hidden = !isApple;
  show("stageVerdict"); scrollTo("stageVerdict");
  drawMap();
}

function sharePick() {
  const p = state.chosenPlace;
  if (!p) return;
  const pick = { name: p.name, address: p.address || "", lat: p.lat, lng: p.lng, cuisine: state.scope, from: myName(), reply: null, mapsUrl: null };
  share(pickMessage(pick), pickURL(pick, siteBase));
}

// ---------- a friend's shared pick ----------
function showShared(pick) {
  $("sharedMsg").textContent = pickMessage(pick);
  const c = cuisineById(pick.cuisine);
  $("sharedName").textContent = `${c ? c.emoji + " " : ""}${pick.name}`;
  $("sharedAddr").textContent = pick.address || "";
  const place = { ...pick, distance: 0 };
  $("sharedMaps").href = pick.mapsUrl || (isApple ? appleMapsURL(place) : googleMapsURL(place));
  show("sharedReply", !pick.reply);
  const reply = (answer) => {
    const back = { ...pick, reply: answer, from: myName() };
    share(answer === "in" ? `I'm in for ${pick.name}! 🙌` : `Veto on ${pick.name}. Spinning a counter-pick.`, pickURL(back, siteBase));
    if (answer === "veto") setTimeout(() => scrollTo("stageFood"), 400);
  };
  $("btnIn").onclick = () => reply("in");
  $("btnVeto").onclick = () => reply("veto");
  $("btnOwn").onclick = () => scrollTo("stageFood");
  show("shared");
}

// ---------- app store links ----------
function setupAppLinks() {
  const id = (window.WOD_CONFIG || {}).appStoreId;
  if (!id) return;
  const url = `https://apps.apple.com/app/id${id}?ct=website&mt=8`;
  for (const el of ["getAppTop", "getAppFooter", "getAppPromo"]) { $(el).href = url; $(el).hidden = false; }
  show("appPromo");
}

// ---------- wire up ----------
function init() {
  renderMoods();
  refreshFood();
  for (const d of DIETS) $("diet").append(new Option(d.label, d.id));
  $("diet").value = prefs.diet; $("radius").value = String(prefs.radiusKm);
  if (!$("radius").value) $("radius").value = "5";
  $("radius").onchange = () => store.setPref("radiusKm", Number($("radius").value));
  $("diet").onchange = () => store.setPref("diet", $("diet").value);
  $("townInput").value = prefs.town;

  $("btnSpinFood").onclick = spinFood;
  $("btnAnything").onclick = () => wantPlaces(null);
  $("btnFind").onclick = () => wantPlaces(state.chosenCuisine);
  $("btnVetoFood").onclick = vetoFood;
  $("btnCook").onclick = openCook;

  $("btnLocate").onclick = () => setOrigin(currentPosition);
  $("townForm").onsubmit = (e) => {
    e.preventDefault();
    const t = $("townInput").value.trim();
    if (!t) return;
    store.setPref("town", t);
    setOrigin(() => geocodeTown(t));
  };

  $("btnSpinPlace").onclick = spinPlace;
  $("btnShuffle").onclick = () => { state.chosenPlace = null; rebuildPlaceWheel(); };
  $("btnChangeWhere").onclick = () => { state.origin = null; state.pending = true; show("stagePlaces", false); show("stageWhere"); scrollTo("stageWhere"); };
  $("btnBackFood").onclick = () => { show("stagePlaces", false); show("foodResult", false); show("foodSpinRow"); scrollTo("stageFood"); };

  $("vShare").onclick = sharePick;
  $("vRespin").onclick = () => {
    if (state.chosenPlace) state.excluded.add(state.chosenPlace.id);
    state.chosenPlace = null; show("stageVerdict", false); rebuildPlaceWheel(); scrollTo("stagePlaces");
  };
  $("vRestart").onclick = () => {
    state.vetoed = new Set(); state.chosenCuisine = null; state.chosenPlace = null;
    show("stageVerdict", false); show("stagePlaces", false); show("foodResult", false); show("foodSpinRow");
    refreshFood(); foodWheel.reset(); scrollTo("stageFood");
  };

  const pick = decodePick(new URLSearchParams(location.search).get("pick"));
  if (pick) showShared(pick);
  setupAppLinks();
}

init();
// For tests and debugging.
window.__wod = { state, store };
