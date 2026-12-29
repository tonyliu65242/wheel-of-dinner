// Wheel of Dinner — page logic. Same flow as the iPhone app:
// food wheel → (where are you?) → restaurant wheel → verdict → ask friends.
// One plate-wheel on the page; it shows food first, then places.
import { MOODS, DIETS, cuisineById, recipeURL } from "./data.js";
import { cuisineSlices, placeSlices, chooseForWheel, pickIndex, formatDistance, travelText, MAX_PLACE_SLICES } from "./engine.js";
import { Wheel } from "./wheel.js";
import { findPlaces, geocodeTown, currentPosition, googleMapsURL, appleMapsURL } from "./places.js";
import { decodePick, pickURL, pickMessage } from "./share.js";
import { store } from "./store.js";

const $ = (id) => document.getElementById(id);
const prefs = store.prefs;
const state = {
  mood: prefs.mood, vetoed: new Set(), chosenCuisine: null, scope: null,
  origin: null, all: [], excluded: new Set(), onWheel: [], chosenPlace: null,
  pending: false, wheelMode: "food", res: null, skipped: 0,
};

const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
const siteBase = new URL("./", location.href).toString();
const PROPER = new Set(["thai", "indian", "chinese", "korean"]);
const foodWord = (c) => (PROPER.has(c.id) ? c.name : c.name.toLowerCase());

// ---------- helpers ----------
const PANELS = ["pFood", "pWhere", "pPlaces", "pVerdict"];
function showPanel(id) { for (const p of PANELS) $(p).hidden = p !== id; }
function show(id, on = true) { $(id).hidden = !on; }
const smooth = () => (matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth");
function focusPanel(id) {
  // On phones the panel is below the plate, so bring it into view after a step changes.
  if (matchMedia("(max-width: 939px)").matches) $(id).scrollIntoView({ behavior: smooth(), block: "start" });
}
let toastTimer;
function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2600);
}
function vibrate() { try { navigator.vibrate?.(20); } catch {} }

function setStep(step) {
  const order = ["food", "place", "go"];
  const at = order.indexOf(step);
  document.body.dataset.step = step;
  document.querySelectorAll(".steps li").forEach((li, i) => {
    li.dataset.state = i < at ? "done" : i === at ? "current" : "todo";
    if (i === at) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
  });
}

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

// ---------- the plate ----------
const wheel = new Wheel($("wheel"));
let foodSlices = [];

function showFoodWheel() {
  state.wheelMode = "food";
  foodSlices = cuisineSlices({ mood: state.mood, recent: store.recent, vetoed: state.vetoed });
  wheel.setSlices(foodSlices);
  const n = foodSlices.length;
  $("wheelCaption").textContent = `${n} kinds of food. Your mood and what you've eaten lately change the slice sizes.`;
}

function showPlaceWheel({ keepRotation = false } = {}) {
  state.wheelMode = "places";
  wheel.setSlices(placeSlices(state.onWheel, state.mood), { keepRotation });
  $("wheelCaption").textContent = "Real places nearby. Closer ones get bigger slices.";
}

// ---------- step 1: food ----------
function renderMoods() {
  const box = $("moods");
  box.innerHTML = "";
  for (const m of MOODS) {
    const b = document.createElement("button");
    b.type = "button";
    b.setAttribute("role", "radio");
    b.setAttribute("aria-checked", String(m.id === state.mood));
    b.textContent = m.label;
    b.onclick = () => {
      if (wheel.spinning) return;
      state.mood = m.id; store.setPref("mood", m.id); renderMoods();
      if (state.wheelMode === "food") { showFoodWheel(); resetFoodResult(); }
    };
    box.append(b);
  }
}

function resetFoodResult() {
  state.chosenCuisine = null;
  show("foodResult", false); show("foodSpinRow");
}

async function spinFood() {
  if (wheel.spinning) return;
  if (state.wheelMode !== "food") showFoodWheel();
  if (!foodSlices.length) return;
  show("foodResult", false); show("foodSpinRow");
  $("btnSpinFood").disabled = true; $("btnSpinFood").textContent = "Spinning…";
  const i = pickIndex(foodSlices.map((s) => s.weight));
  await wheel.spinTo(i);
  vibrate();
  state.chosenCuisine = foodSlices[i].id;
  const c = cuisineById(state.chosenCuisine);
  $("foodResultText").textContent = c.name;
  $("btnFind").textContent = `Find ${foodWord(c)} near me`;
  $("wheelCaption").textContent = `The plate landed on ${c.name}.`;
  updateVetoButton();
  $("btnSpinFood").disabled = false; $("btnSpinFood").textContent = "Spin the plate";
  show("foodSpinRow", false); show("foodResult");
  focusPanel("pFood");
}

function updateVetoButton() {
  const left = store.vetoesLeft;
  $("btnVetoFood").textContent = left ? `Not that (${left} left)` : "No vetoes left tonight";
  $("btnVetoFood").disabled = left === 0 || foodSlices.length <= 1;
}

async function vetoFood() {
  if (store.vetoesLeft === 0 || !state.chosenCuisine || wheel.spinning) return;
  store.useVeto();
  state.vetoed.add(state.chosenCuisine);
  state.chosenCuisine = null;
  showFoodWheel();
  await spinFood();
}

function openCook() {
  const c = cuisineById(state.chosenCuisine);
  if (!c) return;
  store.recordMeal(c.id);
  $("cookTitle").textContent = `Cook ${foodWord(c)} at home`;
  const pickDish = (avoid) => {
    const options = c.home.filter((d) => d !== avoid);
    const dish = options[Math.floor(Math.random() * options.length)];
    $("cookPick").innerHTML = "";
    const a = document.createElement("a");
    a.href = recipeURL(dish); a.target = "_blank"; a.rel = "noopener"; a.textContent = dish;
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
  showPanel("pWhere"); setStep("place");
  focusPanel("pWhere");
}

async function setOrigin(getter) {
  $("whereError").textContent = "";
  const btn = $("btnLocate");
  btn.disabled = true;
  try {
    state.origin = await getter();
    if (state.pending) { state.pending = false; await runSearch(); }
  } catch (e) {
    $("whereError").textContent = e.message || String(e);
  } finally {
    btn.disabled = false;
  }
}

// ---------- step 2: place ----------
let map, markers;

function scopeName() {
  const c = cuisineById(state.scope);
  return c ? `${foodWord(c)} places` : "restaurants";
}

function showEmpty(title, text) {
  $("placesEmpty").querySelector("h2").textContent = title;
  $("placesEmpty").querySelector("p").textContent = text;
  show("placesEmpty");
}

async function runSearch() {
  showPanel("pPlaces"); setStep("place");
  show("placesReady", false); show("placesEmpty", false); show("placesLoading");
  const where = state.origin.label === "Near you" ? "you" : state.origin.label;
  $("loadingText").textContent = `Finding ${scopeName()} near ${where}…`;
  focusPanel("pPlaces");
  try {
    const radiusKm = Number($("radius").value), diet = $("diet").value;
    const res = await findPlaces({ cuisineId: state.scope, origin: state.origin, radiusKm, diet });
    let places = res.places, skipped = 0;
    const recentIds = store.recentPlaceIds;
    const fresh = places.filter((p) => !recentIds.has(p.id));
    if (fresh.length && fresh.length < places.length) { skipped = places.length - fresh.length; places = fresh; }
    Object.assign(state, { all: places, excluded: new Set(), res, skipped, chosenPlace: null });
    show("placesLoading", false);
    if (!places.length) {
      showEmpty("Nothing found nearby", "No matching places within 15 km. Try a wider search, no diet filter, another spin, or cooking at home.");
      return;
    }
    show("placesReady"); // visible first, so the map can measure itself
    rebuildPlaceWheel();
  } catch (e) {
    console.warn(e);
    show("placesLoading", false); show("placesReady", false);
    showEmpty("Couldn't reach the restaurant search", "The free map service is busy or offline. Try again in a moment.");
  }
}

function rebuildPlaceWheel() {
  const available = state.all.filter((p) => !state.excluded.has(p.id));
  state.onWheel = chooseForWheel(available, state.mood);
  showPlaceWheel();
  const r = state.res;
  const n = state.all.length;
  $("placesTitle").textContent = `${n} ${scopeName()} nearby`;
  let s = `Within ${r.radiusKm} km${r.widened ? ", after widening the search" : ""}.`;
  if (available.length > MAX_PLACE_SLICES) s += ` ${MAX_PLACE_SLICES} are on the plate; shuffle for a different ${MAX_PLACE_SLICES}.`;
  if (state.skipped) s += ` Left out ${state.skipped} you've had in the last two weeks.`;
  $("placesSummary").textContent = s;
  $("btnShuffle").disabled = available.length <= MAX_PLACE_SLICES;
  renderPlaceList();
  drawMap();
}

function renderPlaceList() {
  const ul = $("placeList");
  ul.innerHTML = "";
  const onWheel = new Set(state.onWheel.map((p) => p.id));
  $("placeListSummary").textContent = `All ${state.all.length} places (untick any you don't want)`;
  for (const p of state.all) {
    const li = document.createElement("li");
    const id = "pl-" + p.id.replace(/[^a-z0-9]/gi, "");
    const cb = document.createElement("input");
    cb.type = "checkbox"; cb.id = id; cb.checked = !state.excluded.has(p.id);
    cb.onchange = () => {
      if (cb.checked) state.excluded.delete(p.id); else state.excluded.add(p.id);
      rebuildPlaceWheel();
    };
    const label = document.createElement("label");
    label.htmlFor = id;
    label.textContent = p.name;
    const meta = document.createElement("span");
    meta.className = "meta";
    meta.textContent = [formatDistance(p.distance), p.address].filter(Boolean).join(", ");
    label.append(meta);
    li.append(cb, label);
    if (onWheel.has(p.id)) {
      const tag = document.createElement("span"); tag.className = "on-wheel"; tag.textContent = "On the plate";
      li.append(tag);
    }
    ul.append(li);
  }
}

function drawMap() {
  if (!window.L) return; // the map is a nice extra; the wheel works without it
  if (!map) {
    map = L.map("map", { scrollWheelZoom: false, zoomControl: false });
    L.tileLayer("https://tile.openstreetmap.org/{z}/{x}/{y}.png", {
      maxZoom: 19, attribution: '© <a href="https://www.openstreetmap.org/copyright">OpenStreetMap</a>',
    }).addTo(map);
    markers = L.layerGroup().addTo(map);
  }
  markers.clearLayers();
  const pts = [];
  for (const p of state.onWheel) {
    const hit = state.chosenPlace?.id === p.id;
    L.circleMarker([p.lat, p.lng], {
      radius: hit ? 9 : 6, color: "#fff", weight: 2, fillColor: hit ? "#E2513A" : "#2F6B4F", fillOpacity: 1,
    }).bindTooltip(p.name).addTo(markers);
    pts.push([p.lat, p.lng]);
  }
  L.circleMarker([state.origin.lat, state.origin.lng], { radius: 7, color: "#fff", weight: 3, fillColor: "#1E2420", fillOpacity: 1 })
    .bindTooltip("You").addTo(markers);
  pts.push([state.origin.lat, state.origin.lng]);
  setTimeout(() => { map.invalidateSize(); map.fitBounds(pts, { padding: [24, 24], maxZoom: 16 }); }, 0);
}

async function spinPlace() {
  if (wheel.spinning || !state.onWheel.length) return;
  if (state.wheelMode !== "places") showPlaceWheel();
  $("btnSpinPlace").disabled = true; $("btnSpinPlace").textContent = "Spinning…";
  const slices = placeSlices(state.onWheel, state.mood);
  const i = pickIndex(slices.map((s) => s.weight));
  await wheel.spinTo(i);
  vibrate();
  $("btnSpinPlace").disabled = false; $("btnSpinPlace").textContent = "Spin for a place";
  state.chosenPlace = state.onWheel[i];
  store.addVerdict(state.chosenPlace, state.scope);
  showVerdict(state.chosenPlace);
}

// ---------- step 3: go ----------
function showVerdict(p) {
  const c = cuisineById(state.scope);
  $("vKicker").textContent = c ? `The plate says ${foodWord(c)} at` : "The plate says";
  $("vName").textContent = p.name;
  $("vAddr").textContent = p.address || "";
  $("vAddr").hidden = !p.address;
  $("vTravel").textContent = `${formatDistance(p.distance)} away, ${travelText(p.distance)}.`;
  $("vDirections").href = isApple ? appleMapsURL(p) : googleMapsURL(p);
  $("vDirections").textContent = isApple ? "Directions in Apple Maps" : "Get directions";
  $("vGoogle").href = googleMapsURL(p);
  $("vGoogle").hidden = !isApple;
  $("wheelCaption").textContent = `The plate landed on ${p.name}.`;
  showPanel("pVerdict"); setStep("go");
  focusPanel("pVerdict");
}

function sharePick() {
  const p = state.chosenPlace;
  if (!p) return;
  const pick = { name: p.name, address: p.address || "", lat: p.lat, lng: p.lng, cuisine: state.scope, from: myName(), reply: null, mapsUrl: null };
  share(pickMessage(pick), pickURL(pick, siteBase));
}

// ---------- a friend's shared pick ----------
function showShared(pick) {
  $("sharedMsg").textContent = pick.reply ? pickMessage(pick) : `${pick.from || "A friend"} spun the plate and got:`;
  $("sharedName").textContent = pick.name;
  $("sharedAddr").textContent = pick.address || "";
  const place = { ...pick, distance: 0 };
  $("sharedMaps").href = pick.mapsUrl || (isApple ? appleMapsURL(place) : googleMapsURL(place));
  show("sharedReply", !pick.reply);
  const reply = (answer) => {
    const back = { ...pick, reply: answer, from: myName() };
    share(answer === "in" ? `I'm in for ${pick.name}!` : `Veto on ${pick.name}. Spinning a counter-pick.`, pickURL(back, siteBase));
  };
  $("btnIn").onclick = () => reply("in");
  $("btnVeto").onclick = () => reply("veto");
  $("btnOwn").onclick = () => { show("shared", false); $("btnSpinFood").focus(); };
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
function backToFood() {
  showPanel("pFood"); setStep("food");
  resetFoodResult();
  showFoodWheel();
}

function init() {
  document.querySelectorAll(".steps li").forEach((li, i) => li.insertAdjacentHTML("afterbegin", `<i aria-hidden="true">${i + 1}</i>`));
  renderMoods();
  showFoodWheel();
  setStep("food");
  for (const d of DIETS) $("diet").append(new Option(d.label, d.id));
  $("diet").value = prefs.diet;
  $("radius").value = String(prefs.radiusKm);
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
  $("btnWhereBack").onclick = () => {
    state.pending = false;
    if (state.all.length && state.origin) { showPanel("pPlaces"); setStep("place"); showPlaceWheel(); }
    else backToFood();
  };

  $("btnSpinPlace").onclick = spinPlace;
  $("btnShuffle").onclick = () => { state.chosenPlace = null; rebuildPlaceWheel(); };
  $("btnChangeWhere").onclick = () => { state.pending = true; showPanel("pWhere"); setStep("place"); focusPanel("pWhere"); };
  $("btnBackFood").onclick = backToFood;

  $("vShare").onclick = sharePick;
  $("vRespin").onclick = () => {
    if (state.chosenPlace) state.excluded.add(state.chosenPlace.id);
    state.chosenPlace = null;
    showPanel("pPlaces"); setStep("place");
    rebuildPlaceWheel();
    focusPanel("pPlaces");
  };
  $("vRestart").onclick = () => {
    Object.assign(state, { vetoed: new Set(), chosenCuisine: null, chosenPlace: null });
    backToFood();
    window.scrollTo({ top: 0, behavior: smooth() });
  };

  const pick = decodePick(new URLSearchParams(location.search).get("pick"));
  if (pick) showShared(pick);
  setupAppLinks();
}

init();
// For tests and debugging.
window.__wod = { state, store };
