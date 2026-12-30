// Favourites: places you saved, and a wheel of just those.
import { equalSlices } from "../engine.js";
import { Wheel } from "../wheel.js";
import { store } from "../store.js";
import { $, show, vibrate, el, directionsURL, directionsLabel } from "../util.js";

export function initFavourites() {
  let wheel;
  let favs = [];

  function render() {
    favs = store.favourites;
    show("favEmpty", favs.length === 0);
    show("favReady", favs.length > 0);
    wheel ??= new Wheel($("favWheel"));
    wheel.setSlices(equalSlices(favs.map((p) => p.name)));
    $("favCaption").textContent = favs.length ? `${favs.length} saved place${favs.length === 1 ? "" : "s"}.` : "";
    $("favSpin").disabled = favs.length < 2;
    $("favList").replaceChildren(...favs.map((p) => el("li", {},
      el("div", { class: "grow" }, el("span", { class: "name" }, p.name), el("span", { class: "meta" }, p.address || "")),
      el("a", { href: directionsURL(p), target: "_blank", rel: "noopener" }, "Directions"),
      el("button", { type: "button", class: "link danger", onclick: () => { store.removeFavourite(p.id); show("favResult", false); render(); } }, "Remove"))));
  }

  $("favSpin").onclick = async () => {
    if (wheel.spinning || favs.length < 2) return;
    show("favResult", false);
    const i = Math.floor(Math.random() * favs.length);
    await wheel.spinTo(i);
    vibrate();
    const p = favs[i];
    $("favResultName").textContent = p.name;
    $("favResultAddr").textContent = p.address || "";
    $("favDirections").href = directionsURL(p);
    $("favDirections").textContent = directionsLabel();
    store.addVerdict(p, null, "favourites");
    show("favResult");
  };

  return { onShow: render };
}
