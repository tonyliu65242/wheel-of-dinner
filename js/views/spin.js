// The main flow: meal → kind of food → (where?) → real place → verdict.
import { MOODS, MODES, DIETS, modeById, kindsFor, customKind, recipeURL } from "../data.js";
import { kindSlices, placeSlices, chooseForWheel, pickIndex, formatDistance, travelText, MAX_PLACE_SLICES } from "../engine.js";
import { Wheel, wheelSettings } from "../wheel.js";
import { applyFilters, droppedText, filtersSummary, MUSTS, PRICE_LABELS, PRICE_NAMES } from "../filters.js";
import { findPlaces, geocodeTown, currentPosition, googleMapsURL } from "../places.js";
import { decodePick, pickURL, pickMessage } from "../share.js";
import { openStatus, hoursText } from "../hours.js";
import { makeCard, shareCard } from "../card.js";
import { store } from "../store.js";
import { $, show, toast, vibrate, share, myName, directionsURL, directionsLabel, siteBase, bringIntoView, isApple, el } from "../util.js";

const PROPER = new Set(["thai", "indian", "chinese", "korean"]);

export function initSpin({ startRoom }) {
  const prefs = store.prefs;
  const state = {
    mode: modeById(prefs.mode), mood: prefs.mood, vetoed: new Set(), kinds: [], chosenKind: null, scope: null,
    origin: null, all: [], excluded: new Set(), onWheel: [], chosenPlace: null,
    pending: false, wheelMode: "food", res: null, raw: [], dropped: null, searched: null,
  };
  const wheel = new Wheel($("wheel"));
  let kindSliceList = [];

  const word = (k) => (k.custom || PROPER.has(k.id) ? k.name : k.name.charAt(0).toLowerCase() + k.name.slice(1));
  const scopeName = () => (state.scope ? `${word(state.scope)} places` : state.mode.placeNoun === "places" ? "places" : state.mode.placeNoun);

  // ---------- panels + steps ----------
  const PANELS = ["pFood", "pWhere", "pPlaces", "pVerdict"];
  const showPanel = (id) => { for (const p of PANELS) $(p).hidden = p !== id; };
  function setStep(step) {
    const order = ["food", "place", "go"];
    const at = order.indexOf(step);
    document.body.dataset.step = step;
    document.querySelectorAll("#viewSpin .steps li").forEach((li, i) => {
      li.dataset.state = i < at ? "done" : i === at ? "current" : "todo";
      if (i === at) li.setAttribute("aria-current", "step"); else li.removeAttribute("aria-current");
    });
  }

  // ---------- wheel contents ----------
  function showKindWheel() {
    state.wheelMode = "food";
    state.kinds = kindsFor(state.mode, store.kindEdits(state.mode.id));
    kindSliceList = kindSlices({
      kinds: state.kinds, mood: state.mood, recent: store.recent, vetoed: state.vetoed,
      useMoods: !!state.mode.moods, useLateNight: !!state.mode.lateNight,
    });
    wheel.setSlices(kindSliceList);
    $("wheelCaption").textContent = state.mode.moods
      ? `${kindSliceList.length} kinds of food. Your mood and what you've had lately change the slice sizes.`
      : `${kindSliceList.length} options. What you've had lately gets a thinner slice.`;
  }
  function showPlaceWheel() {
    state.wheelMode = "places";
    wheel.setSlices(placeSlices(state.onWheel, state.mood));
    $("wheelCaption").textContent = "Real places nearby. Closer ones get bigger slices.";
  }

  // ---------- meal type + mood ----------
  function renderSegmented(boxId, items, current, onPick) {
    const box = $(boxId);
    box.innerHTML = "";
    for (const it of items) {
      box.append(el("button", { type: "button", role: "radio", "aria-checked": String(it.id === current), onclick: () => { if (!wheel.spinning) onPick(it.id); } }, it.label));
    }
  }
  function renderModes() {
    renderSegmented("modes", MODES, state.mode.id, (id) => {
      state.mode = modeById(id); store.setPref("mode", id);
      state.vetoed = new Set();
      applyMode(); backToFood();
    });
  }
  function renderMoods() {
    renderSegmented("moods", MOODS, state.mood, (id) => {
      state.mood = id; store.setPref("mood", id); renderMoods();
      if (state.wheelMode === "food") { showKindWheel(); resetKindResult(); }
    });
  }
  function applyMode() {
    renderModes();
    show("moodBox", !!state.mode.moods);
    $("btnAnything").textContent = state.mode.anyLabel;
    const headline = {
      dinner: "Can't decide dinner? Let the plate choose.", breakfast: "Can't decide breakfast? Let the plate choose.",
      coffee: "Where's coffee? Let the plate choose.", dessert: "Something sweet? Let the plate choose.",
      drinks: "Where to for a drink? Let the plate choose.",
    }[state.mode.id];
    $("spinHeadline").textContent = headline;
  }

  // ---------- step 1 ----------
  function resetKindResult() { state.chosenKind = null; show("foodResult", false); show("foodSpinRow"); }

  async function spinKinds() {
    if (wheel.spinning) return;
    if (state.wheelMode !== "food") showKindWheel();
    if (!kindSliceList.length) return;
    show("foodResult", false); show("foodSpinRow");
    $("btnSpinFood").disabled = true; $("btnSpinFood").textContent = "Spinning…";
    const i = pickIndex(kindSliceList.map((s) => s.weight));
    await wheel.spinTo(i);
    vibrate();
    state.chosenKind = state.kinds.find((k) => k.id === kindSliceList[i].id);
    $("foodResultText").textContent = state.chosenKind.name;
    $("btnFind").textContent = `Find ${word(state.chosenKind)} near me`;
    $("wheelCaption").textContent = `The plate landed on ${state.chosenKind.name}.`;
    updateVeto();
    show("btnCook", !!state.mode.cook && !!state.chosenKind.home);
    $("btnSpinFood").disabled = false; $("btnSpinFood").textContent = "Spin the plate";
    show("foodSpinRow", false); show("foodResult");
    bringIntoView("pFood");
  }
  function updateVeto() {
    const left = store.vetoesLeft;
    $("btnVetoFood").textContent = left ? `Not that (${left} left)` : "No vetoes left tonight";
    $("btnVetoFood").disabled = left === 0 || kindSliceList.length <= 1;
  }
  async function veto() {
    if (store.vetoesLeft === 0 || !state.chosenKind || wheel.spinning) return;
    store.useVeto();
    state.vetoed.add(state.chosenKind.id);
    state.chosenKind = null;
    showKindWheel();
    await spinKinds();
  }

  function openCook() {
    const k = state.chosenKind;
    if (!k?.home) return;
    store.recordMeal(k.id);
    $("cookTitle").textContent = `Cook ${word(k)} at home`;
    const pickDish = (avoid) => {
      const options = k.home.filter((d) => d !== avoid);
      const dish = options[Math.floor(Math.random() * options.length)];
      $("cookPick").replaceChildren(el("a", { href: recipeURL(dish), target: "_blank", rel: "noopener" }, dish));
      return dish;
    };
    let current = pickDish();
    $("cookRepick").onclick = () => { current = pickDish(current); };
    $("cookList").replaceChildren(...k.home.map((d) => el("li", {}, el("a", { href: recipeURL(d), target: "_blank", rel: "noopener" }, d))));
    $("cookDialog").showModal();
  }

  // ---------- edit the wheel ----------
  function openKindsEditor() {
    const mode = state.mode;
    let edits = structuredClone(store.kindEdits(mode.id));
    $("kindsTitle").textContent = `Edit the ${mode.label.toLowerCase()} wheel`;
    $("kindsError").textContent = "";
    const render = () => {
      const items = [];
      for (const k of mode.kinds) {
        const id = "kind-" + k.id;
        const cb = el("input", { type: "checkbox", id });
        cb.checked = !edits.hidden.includes(k.id);
        cb.onchange = () => {
          edits.hidden = cb.checked ? edits.hidden.filter((x) => x !== k.id) : [...edits.hidden, k.id];
        };
        items.push(el("li", {}, cb, el("label", { for: id }, k.name)));
      }
      edits.custom.forEach((name, idx) => {
        items.push(el("li", {}, el("span", {}, name),
          el("button", { type: "button", class: "link remove", onclick: () => { edits.custom.splice(idx, 1); render(); } }, "Remove")));
      });
      $("kindsList").replaceChildren(...items);
    };
    const add = () => {
      const name = $("kindsAdd").value.trim();
      if (!name) return;
      const k = customKind(name, mode);
      if (edits.custom.some((c) => customKind(c, mode).id === k.id) || mode.kinds.some((x) => x.name.toLowerCase() === name.toLowerCase())) {
        $("kindsError").textContent = `${name} is already on the wheel.`; return;
      }
      if (edits.custom.length >= 12) { $("kindsError").textContent = "That's plenty. Remove one to add another."; return; }
      edits.custom.push(k.name); $("kindsAdd").value = ""; $("kindsError").textContent = ""; render();
    };
    $("kindsAddBtn").onclick = add;
    $("kindsAdd").onkeydown = (e) => { if (e.key === "Enter") { e.preventDefault(); add(); } };
    $("kindsReset").onclick = () => { edits = { hidden: [], custom: [] }; render(); };
    $("kindsForm").onsubmit = (e) => {
      const count = mode.kinds.length - edits.hidden.length + edits.custom.length;
      if (count < 2) { e.preventDefault(); $("kindsError").textContent = "Keep at least two on the wheel."; return; }
      store.setKindEdits(mode.id, edits);
      state.vetoed = new Set();
      backToFood();
    };
    render();
    $("kindsDialog").showModal();
  }

  // ---------- where ----------
  function wantPlaces(kind) {
    state.scope = kind;
    if (state.origin) return runSearch();
    state.pending = true;
    showPanel("pWhere"); setStep("place");
    bringIntoView("pWhere");
  }
  async function setOrigin(getter) {
    $("whereError").textContent = "";
    $("btnLocate").disabled = true;
    try {
      state.origin = await getter();
      if (state.pending) { state.pending = false; await runSearch(); }
    } catch (e) {
      $("whereError").textContent = e.message || String(e);
    } finally {
      $("btnLocate").disabled = false;
    }
  }

  // ---------- step 2 ----------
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
    bringIntoView("pPlaces");
    try {
      const f = store.filters;
      const selectors = state.scope ? state.scope.selectors : state.mode.any;
      // Walking distance means walking distance: don't widen to 15 km.
      const res = await findPlaces({ selectors, origin: state.origin, radiusKm: f.radiusKm, diet: f.diet, widen: f.radiusKm > 1.5 });
      state.raw = res.places.map((p) => ({ ...p, status: openStatus(p.hours) }));
      Object.assign(state, { res, excluded: new Set(), chosenPlace: null, searched: { radiusKm: f.radiusKm, diet: f.diet } });
      show("placesLoading", false);
      refilter();
    } catch (e) {
      console.warn(e);
      show("placesLoading", false); show("placesReady", false);
      showEmpty("Couldn't reach the restaurant search", "The free map service is busy or offline. Try again in a moment.");
    }
  }

  /** Apply the filters to the last search, in the browser. No new search needed. */
  function refilter() {
    const { places, dropped } = applyFilters(state.raw, store.filters, { blocked: store.blockedIds, recent: store.recentPlaceIds });
    const keep = places.some((p) => p.id === state.chosenPlace?.id) ? state.chosenPlace : null;
    Object.assign(state, { all: places, dropped, chosenPlace: keep });
    state.excluded = new Set([...state.excluded].filter((id) => places.some((p) => p.id === id)));
    updateFilterButtons();
    if (!places.length) {
      show("placesReady", false);
      const km = state.res?.radiusKm ?? store.filters.radiusKm;
      showEmpty("Nothing matches", state.raw.length
        ? `${state.raw.length} ${scopeName()} within ${km} km, but none fit your filters. ${droppedText(dropped)} Loosen a filter, or spin the food again.`
        : `No matching places within ${km} km. Try a wider distance, no diet filter, or another spin.`);
      return;
    }
    show("placesEmpty", false);
    show("placesReady");
    rebuildPlaceWheel();
  }

  function updateFilterButtons() {
    const text = filtersSummary(store.filters);
    for (const id of ["btnFiltersWhere", "btnFiltersPlaces"]) $(id).textContent = text;
  }

  function rebuildPlaceWheel() {
    const available = state.all.filter((p) => !state.excluded.has(p.id));
    state.onWheel = chooseForWheel(available, state.mood);
    showPlaceWheel();
    const r = state.res;
    const n = state.all.length, noun = scopeName();
    $("placesTitle").textContent = `${n} ${n === 1 ? noun.replace(/s$/, "") : noun} nearby`;
    let s = r.radiusKm <= 1.5 ? "Within walking distance (1.5 km)." : `Within ${r.radiusKm} km${r.widened ? ", after widening the search" : ""}.`;
    if (available.length > MAX_PLACE_SLICES) s += ` ${MAX_PLACE_SLICES} are on the plate; shuffle for a different ${MAX_PLACE_SLICES}.`;
    const left = state.dropped ? droppedText(state.dropped) : "";
    if (left) s += " " + left;
    $("placesSummary").textContent = s;
    $("btnShuffle").disabled = available.length <= MAX_PLACE_SLICES;
    $("btnVoteFriends").disabled = state.onWheel.length < 2;
    renderPlaceList();
    drawMap();
  }

  function renderPlaceList() {
    const onWheel = new Set(state.onWheel.map((p) => p.id));
    $("placeListSummary").textContent = `All ${state.all.length} places (untick any you don't want)`;
    $("placeList").replaceChildren(...state.all.map((p) => {
      const id = "pl-" + p.id.replace(/[^a-z0-9]/gi, "");
      const cb = el("input", { type: "checkbox", id });
      cb.checked = !state.excluded.has(p.id);
      cb.onchange = () => { if (cb.checked) state.excluded.delete(p.id); else state.excluded.add(p.id); rebuildPlaceWheel(); };
      const meta = [formatDistance(p.distance), PRICE_LABELS[p.price], p.address, p.status ? hoursText(p.status) : null].filter(Boolean).join(", ");
      return el("li", {}, cb,
        el("label", { for: id }, p.name, el("span", { class: "meta" }, meta)),
        onWheel.has(p.id) ? el("span", { class: "on-wheel" }, "On the plate") : null);
    }));
  }

  let map, markers;
  function drawMap() {
    if (!window.L) return; // the map is an extra; the wheel works without it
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
      L.circleMarker([p.lat, p.lng], { radius: hit ? 9 : 6, color: "#fff", weight: 2, fillColor: hit ? "#E2513A" : "#2F6B4F", fillOpacity: 1 })
        .bindTooltip(p.name).addTo(markers);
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
    store.addVerdict(state.chosenPlace, state.scope?.id, state.mode.id);
    showVerdict(state.chosenPlace);
  }

  function voteWithFriends() {
    const cands = state.onWheel.slice().sort((a, b) => a.distance - b.distance).slice(0, 8);
    const where = state.origin.label === "Near you" ? "nearby" : `near ${state.origin.label}`;
    startRoom({ candidates: cands, title: `${cands.length} ${scopeName()} ${where}` });
  }

  // ---------- step 3 ----------
  function detailItems(p) {
    const items = [];
    if (p.phone) items.push(el("li", {}, el("a", { href: "tel:" + p.phone.replace(/[^\d+]/g, "") }, p.phone)));
    if (p.website) {
      let url = p.website; if (!/^https?:\/\//i.test(url)) url = "https://" + url;
      items.push(el("li", {}, el("a", { href: url, target: "_blank", rel: "noopener" }, "Website")));
    }
    if (p.takeaway) items.push(el("li", {}, "Takeaway"));
    if (p.delivery) items.push(el("li", {}, "Delivery"));
    if (p.outdoor) items.push(el("li", {}, "Outdoor seating"));
    if (p.wheelchair === "yes") items.push(el("li", {}, "Wheelchair accessible"));
    else if (p.wheelchair === "limited") items.push(el("li", {}, "Partly wheelchair accessible"));
    return items;
  }

  function updateSave(p) {
    const saved = store.isFavourite(p.id);
    $("vSave").textContent = saved ? "Saved" : "Save";
    $("vSave").setAttribute("aria-pressed", String(saved));
  }

  function showVerdict(p) {
    $("vKicker").textContent = state.scope ? `The plate says ${word(state.scope)} at` : "The plate says";
    $("vName").textContent = p.name;
    $("vAddr").textContent = p.address || ""; $("vAddr").hidden = !p.address;
    $("vTravel").textContent = `${formatDistance(p.distance)} away, ${travelText(p.distance)}.`;
    $("vPrice").textContent = p.price
      ? `${PRICE_LABELS[p.price]} ${PRICE_NAMES[p.price].toLowerCase()}${p.priceListed ? "" : " (estimated from the type of place)"}`
      : "";
    $("vPrice").hidden = !p.price;
    const status = p.status ?? openStatus(p.hours);
    $("vHours").textContent = hoursText(status);
    $("vHours").className = "status " + (status ? (status.open ? "open" : "closed") : "");
    $("vDetails").replaceChildren(...detailItems(p));
    $("vDirections").href = directionsURL(p);
    $("vDirections").textContent = directionsLabel();
    $("vGoogle").href = googleMapsURL(p); $("vGoogle").hidden = !isApple;
    updateSave(p);
    $("wheelCaption").textContent = `The plate landed on ${p.name}.`;
    showPanel("pVerdict"); setStep("go");
    bringIntoView("pVerdict");
  }

  async function sharePicture() {
    const p = state.chosenPlace;
    if (!p) return;
    $("vPicture").disabled = true;
    try {
      const blob = await makeCard({
        wheelCanvas: wheel.canvas, rotation: wheel.rotation,
        kicker: state.scope ? `Tonight it's ${word(state.scope)} at` : "The plate says",
        title: p.name, subtitle: p.address,
      });
      const how = await shareCard(blob, "wheel-of-dinner.png", `The plate says ${p.name}!`);
      if (how === "downloaded") toast("Picture saved to your downloads.");
    } finally {
      $("vPicture").disabled = false;
    }
  }

  function sharePick() {
    const p = state.chosenPlace;
    if (!p) return;
    const pick = { name: p.name, address: p.address || "", lat: p.lat, lng: p.lng, cuisine: state.scope?.id ?? null, from: myName(), reply: null, mapsUrl: null };
    share(pickMessage(pick), pickURL(pick, siteBase()));
  }

  // ---------- a friend's shared pick ----------
  function showShared(pick) {
    $("sharedMsg").textContent = pick.reply ? pickMessage(pick) : `${pick.from || "A friend"} spun the plate and got:`;
    $("sharedName").textContent = pick.name;
    $("sharedAddr").textContent = pick.address || "";
    $("sharedMaps").href = pick.mapsUrl || directionsURL({ ...pick, distance: 0 });
    show("sharedReply", !pick.reply);
    const reply = (answer) => {
      const back = { ...pick, reply: answer, from: myName() };
      share(answer === "in" ? `I'm in for ${pick.name}!` : `Veto on ${pick.name}. Spinning a counter-pick.`, pickURL(back, siteBase()));
    };
    $("btnIn").onclick = () => reply("in");
    $("btnVeto").onclick = () => reply("veto");
    $("btnOwn").onclick = () => { show("shared", false); $("btnSpinFood").focus(); };
    show("shared");
  }

  // ---------- wire up ----------
  function backToFood() {
    showPanel("pFood"); setStep("food");
    resetKindResult();
    showKindWheel();
  }

  document.querySelectorAll("#viewSpin .steps li").forEach((li, i) => li.insertAdjacentHTML("afterbegin", `<i aria-hidden="true">${i + 1}</i>`));
  applyMode();
  renderMoods();
  showKindWheel();
  setStep("food");
  // ---------- filters dialog ----------
  for (const d of DIETS) $("diet").append(new Option(d.label, d.id));
  const chip = (name, value, label) => el("label", {}, el("input", { type: "checkbox", name, value }), el("span", {}, label));
  $("fPrices").replaceChildren(...[1, 2, 3].map((n) => chip("price", n, `${PRICE_LABELS[n]} ${PRICE_NAMES[n]}`)));
  $("fMusts").replaceChildren(...MUSTS.map((m) => chip("must", m.id, m.label)));
  const checked = (name) => [...document.querySelectorAll(`#filtersForm input[name="${name}"]:checked`)].map((i) => i.value);
  function fillFilters(f) {
    $("radius").value = String(f.radiusKm);
    if (!$("radius").value) $("radius").value = "5";
    $("diet").value = f.diet;
    $("openNow").checked = f.openNow !== false;
    $("fChains").checked = !!f.hideChains;
    document.querySelectorAll('#filtersForm input[name="price"]').forEach((i) => { i.checked = f.prices.includes(Number(i.value)); });
    document.querySelectorAll('#filtersForm input[name="must"]').forEach((i) => { i.checked = f.musts.includes(i.value); });
  }
  function openFilters() { fillFilters(store.filters); $("filtersDialog").showModal(); }
  $("filtersReset").onclick = () => fillFilters({ radiusKm: 5, diet: "none", openNow: true, prices: [], musts: [], hideChains: false });
  $("filtersForm").onsubmit = (e) => {
    e.preventDefault();
    const f = {
      radiusKm: Number($("radius").value), diet: $("diet").value, openNow: $("openNow").checked,
      prices: checked("price").map(Number), musts: checked("must"), hideChains: $("fChains").checked,
    };
    store.setFilters(f);
    $("filtersDialog").close();
    updateFilterButtons();
    if (!state.origin || !state.searched) return;
    // Distance or diet changes what the map search returns; everything else filters what we already have.
    if (f.radiusKm !== state.searched.radiusKm || f.diet !== state.searched.diet) runSearch();
    else refilter();
  };
  for (const id of ["btnFiltersWhere", "btnFiltersPlaces", "btnFiltersEmpty"]) $(id).onclick = openFilters;
  updateFilterButtons();

  // ---------- remembered town ----------
  function updateLastPlace() {
    const last = store.prefs.rememberTown ? store.lastPlace : null;
    $("btnLastPlace").hidden = !last;
    if (last) $("btnLastPlace").textContent = `Use ${last.label} again`;
  }
  $("btnLastPlace").onclick = () => { const last = store.lastPlace; if (last) setOrigin(async () => ({ ...last })); };
  updateLastPlace();
  $("townInput").value = prefs.town;
  Object.assign(wheelSettings, { speed: prefs.spinSpeed, sound: prefs.sound });

  $("btnSpinFood").onclick = spinKinds;
  $("btnAnything").onclick = () => wantPlaces(null);
  $("btnEditKinds").onclick = openKindsEditor;
  $("btnFind").onclick = () => wantPlaces(state.chosenKind);
  $("btnVetoFood").onclick = veto;
  $("btnCook").onclick = openCook;

  $("btnLocate").onclick = () => setOrigin(currentPosition);
  $("townForm").onsubmit = (e) => {
    e.preventDefault();
    const t = $("townInput").value.trim();
    if (!t) return;
    store.setPref("town", t);
    setOrigin(async () => {
      const place = await geocodeTown(t);
      if (store.prefs.rememberTown) { store.setLastPlace(place); updateLastPlace(); }
      return place;
    });
  };
  $("btnWhereBack").onclick = () => {
    state.pending = false;
    if (state.all.length && state.origin) { showPanel("pPlaces"); setStep("place"); showPlaceWheel(); }
    else backToFood();
  };

  $("btnSpinPlace").onclick = spinPlace;
  $("btnVoteFriends").onclick = voteWithFriends;
  $("btnShuffle").onclick = () => { state.chosenPlace = null; rebuildPlaceWheel(); };
  $("btnChangeWhere").onclick = () => { state.pending = true; showPanel("pWhere"); setStep("place"); bringIntoView("pWhere"); };
  $("btnBackFood").onclick = backToFood;

  $("vShare").onclick = sharePick;
  $("vSave").onclick = () => {
    if (!state.chosenPlace) return;
    const saved = store.toggleFavourite(state.chosenPlace);
    updateSave(state.chosenPlace);
    toast(saved ? "Saved to your favourites." : "Removed from your favourites.");
  };
  $("vPicture").onclick = sharePicture;
  $("vRespin").onclick = () => {
    if (state.chosenPlace) state.excluded.add(state.chosenPlace.id);
    state.chosenPlace = null;
    showPanel("pPlaces"); setStep("place");
    rebuildPlaceWheel();
    bringIntoView("pPlaces");
  };
  $("vBlock").onclick = () => {
    const p = state.chosenPlace;
    if (!p) return;
    store.block(p);
    state.chosenPlace = null;
    toast(`${p.name} won't come up again. Bring it back in Settings.`);
    showPanel("pPlaces"); setStep("place");
    refilter();
    bringIntoView("pPlaces");
  };
  $("vRestart").onclick = () => {
    Object.assign(state, { vetoed: new Set(), chosenKind: null, chosenPlace: null });
    backToFood();
    window.scrollTo({ top: 0 });
  };

  const pick = decodePick(new URLSearchParams(location.search).get("pick"));
  if (pick) showShared(pick);

  // Space bar spins whichever wheel is showing (when you're not typing or on a button).
  document.addEventListener("keydown", (e) => {
    if (e.key !== " " || e.repeat || e.ctrlKey || e.metaKey || e.altKey) return;
    if ($("viewSpin").hidden || document.querySelector("dialog[open]")) return;
    if (e.target.closest?.("input, select, textarea, button, a, summary, [contenteditable]")) return;
    let action = null;
    if (!$("pFood").hidden && !$("foodSpinRow").hidden) action = spinKinds;
    else if (!$("pPlaces").hidden && !$("placesReady").hidden) action = spinPlace;
    if (!action) return;
    e.preventDefault();
    action();
  });

  return {
    state,
    refreshSettings() {
      const p = store.prefs;
      Object.assign(wheelSettings, { speed: p.spinSpeed, sound: p.sound });
      updateLastPlace(); updateFilterButtons();
      if (state.raw.length) refilter();
    },
    onShow() { document.body.dataset.step = document.querySelector("#viewSpin .steps li[aria-current]")?.dataset.step || "food"; },
  };
}
