// Wheel of Dinner — the router. Views: spin (home), my wheels, favourites, history, settings, group vote.
import { initSpin } from "./views/spin.js";
import { initWheels } from "./views/wheels.js";
import { initFavourites } from "./views/favourites.js";
import { initHistory } from "./views/history.js";
import { initRoom } from "./views/room.js";
import { initSettings } from "./views/settings.js";
import { store } from "./store.js";
import { $ } from "./util.js";

const VIEWS = { spin: "viewSpin", wheels: "viewWheels", favourites: "viewFavourites", history: "viewHistory", settings: "viewSettings", room: "viewRoom" };

function currentView() {
  const q = new URLSearchParams(location.search);
  if (q.get("room")) return "room";
  if (q.get("w")) return "wheels";
  const h = location.hash.slice(1);
  return VIEWS[h] && h !== "room" ? h : "spin";
}

const room = initRoom({ go: () => route() });
const spin = initSpin({ startRoom: (opts) => room.start(opts) });
const controllers = {
  spin,
  settings: initSettings({ onChange: () => spin.refreshSettings() }),
  wheels: initWheels(),
  favourites: initFavourites(),
  history: initHistory(),
  room,
};

function route() {
  const v = currentView();
  for (const [name, id] of Object.entries(VIEWS)) $(id).hidden = name !== v;
  document.querySelectorAll(".site-nav a[data-view]").forEach((a) => {
    if (a.dataset.view === v) a.setAttribute("aria-current", "page"); else a.removeAttribute("aria-current");
  });
  if (v !== "spin") document.body.dataset.step = "other";
  controllers[v].onShow?.();
}

// Nav: change view without reloading (a group vote you're hosting keeps running).
document.querySelectorAll(".site-nav a[data-view]").forEach((a) => {
  a.addEventListener("click", (e) => {
    e.preventDefault();
    const v = a.dataset.view;
    history.pushState(null, "", location.pathname + (v === "spin" ? "" : "#" + v));
    route();
    window.scrollTo({ top: 0 });
  });
});
window.addEventListener("popstate", route);
window.addEventListener("hashchange", route);

// App Store links appear once the app's ID is set in js/config.js
const appId = (window.WOD_CONFIG || {}).appStoreId;
if (appId) {
  const url = `https://apps.apple.com/app/id${appId}?ct=website&mt=8`;
  for (const id of ["getAppTop", "getAppFooter", "getAppPromo"]) { $(id).href = url; $(id).hidden = false; }
  $("appPromo").hidden = false;
}

route();
// For tests and debugging.
window.__wod = { spin: controllers.spin.state, store, room };
