// History: the last 100 places the plate picked, on this device only.
import { kindById, modeById } from "../data.js";
import { store } from "../store.js";
import { $, show, el, directionsURL } from "../util.js";

export function initHistory() {
  function render() {
    const items = store.history;
    show("histEmpty", items.length === 0);
    show("histClear", items.length > 0);
    $("histList").replaceChildren(...items.map((h) => {
      const what = h.cuisine ? kindById(h.cuisine)?.name : h.mode === "favourites" ? "From favourites" : modeById(h.mode || "dinner").label;
      const when = new Date(h.date).toLocaleDateString(undefined, { weekday: "short", day: "numeric", month: "short" });
      const p = h.place;
      return el("li", {},
        el("span", { class: "when" }, when),
        el("div", { class: "grow" }, el("span", { class: "name" }, p.name), el("span", { class: "meta" }, [what, p.address].filter(Boolean).join(", "))),
        p.lat != null ? el("a", { href: directionsURL(p), target: "_blank", rel: "noopener" }, "Directions") : null);
    }));
  }
  $("histClear").onclick = () => {
    if (!confirm("Clear your history? The wheel will also forget what you've eaten this week.")) return;
    store.clearHistory(); render();
  };
  return { onShow: render };
}
