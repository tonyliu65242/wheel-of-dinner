// Settings: spin speed, tick sound, your name, remembered town, hidden places, delete everything.
import { store } from "../store.js";
import { $, el, toast } from "../util.js";

export function initSettings({ onChange }) {
  const SPEEDS = [{ id: "normal", label: "Normal" }, { id: "quick", label: "Quick" }];

  function renderSpeed() {
    const cur = store.prefs.spinSpeed;
    $("setSpeed").replaceChildren(...SPEEDS.map((s) => {
      const b = el("button", { type: "button", role: "radio", "aria-checked": String(s.id === cur) }, s.label);
      b.onclick = () => { store.setPref("spinSpeed", s.id); renderSpeed(); onChange(); };
      return b;
    }));
  }

  function renderHidden() {
    const list = store.blocked;
    $("setHiddenEmpty").hidden = list.length > 0;
    $("setHiddenList").replaceChildren(...list.map((b) => {
      const btn = el("button", { class: "link", type: "button" }, "Show again");
      btn.setAttribute("aria-label", `Show ${b.name} again`);
      btn.onclick = () => { store.unblock(b.id); renderHidden(); onChange(); toast(`${b.name} can come up again.`); };
      return el("li", {}, el("span", {}, b.name), btn);
    }));
  }

  function renderLastPlace() {
    const last = store.lastPlace;
    $("setLastPlace").replaceChildren();
    if (!last || !store.prefs.rememberTown) return;
    const forget = el("button", { class: "link", type: "button" }, "Forget it");
    forget.onclick = () => { store.setLastPlace(null); renderLastPlace(); onChange(); };
    $("setLastPlace").append(`Remembered: ${last.label}. `, forget);
  }

  function render() {
    const p = store.prefs;
    renderSpeed();
    $("setSound").checked = !!p.sound;
    $("setName").value = p.name || "";
    $("setRemember").checked = p.rememberTown !== false;
    renderLastPlace();
    renderHidden();
  }

  $("setSound").onchange = () => { store.setPref("sound", $("setSound").checked); onChange(); };
  $("setName").onchange = () => store.setPref("name", $("setName").value.trim().slice(0, 24));
  $("setRemember").onchange = () => {
    const on = $("setRemember").checked;
    store.setPref("rememberTown", on);
    if (!on) store.setLastPlace(null);
    renderLastPlace(); onChange();
  };
  $("setClear").onclick = () => {
    if (!confirm("Delete your favourites, history, wheels, hidden places and settings from this browser? This can't be undone.")) return;
    store.clearAll();
    location.replace(location.pathname);
  };

  return { onShow: render };
}
