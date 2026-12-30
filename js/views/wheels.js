// "My wheels": make a wheel for anything, spin it, send it as a link.
import { equalSlices, pickIndex } from "../engine.js";
import { Wheel } from "../wheel.js";
import { wheelURL, decodeWheel, cleanWheel } from "../share.js";
import { store } from "../store.js";
import { $, show, vibrate, share, siteBase, el, bringIntoView } from "../util.js";

export function initWheels() {
  let wheel;
  let active = null;     // { id?, title, options }
  let shared = null;     // a wheel from a link, not saved yet
  let editingId = null;

  const ensureWheel = () => (wheel ??= new Wheel($("cwWheel")));

  function renderList() {
    const tabs = store.wheels.map((w) =>
      el("button", { type: "button", role: "listitem", "aria-current": String(active?.id === w.id), onclick: () => select(w) }, w.title));
    $("cwList").replaceChildren(...tabs);
  }

  function select(w) {
    active = w;
    ensureWheel().setSlices(equalSlices(w.options));
    $("cwTitle").textContent = w.title;
    $("cwCount").textContent = `${w.options.length} options`;
    $("cwCaption").textContent = w.options.join(", ");
    show("cwResult", false); show("cwActive");
    show("cwEdit", !!w.id); show("cwDelete", !!w.id);
    renderList();
  }

  async function spin() {
    if (!active || wheel.spinning) return;
    $("cwSpin").disabled = true; $("cwSpin").textContent = "Spinning…";
    const i = pickIndex(active.options.map(() => 1));
    show("cwResult", false);
    await wheel.spinTo(i);
    vibrate();
    $("cwResultText").textContent = active.options[i];
    $("cwCaption").textContent = `The wheel landed on ${active.options[i]}.`;
    show("cwResult");
    $("cwSpin").disabled = false; $("cwSpin").textContent = "Spin again";
  }

  function openForm(w) {
    editingId = w?.id ?? null;
    $("cwFormTitle").textContent = w ? "Edit wheel" : "New wheel";
    $("cwName").value = w?.title ?? "";
    $("cwOptions").value = (w?.options ?? []).join("\n");
    $("cwError").textContent = "";
    show("cwBrowse", false); show("cwShared", false); show("cwForm");
    $("cwName").focus();
  }
  function closeForm() { show("cwForm", false); show("cwBrowse"); show("cwShared", !!shared && active === shared); }

  $("cwSpin").onclick = spin;
  $("cwNew").onclick = () => openForm(null);
  $("cwEdit").onclick = () => active?.id && openForm(active);
  $("cwCancel").onclick = closeForm;
  $("cwDelete").onclick = () => {
    if (!active?.id || !confirm(`Delete "${active.title}"?`)) return;
    store.deleteWheel(active.id);
    active = null; show("cwActive", false); renderList();
    if (store.wheels[0]) select(store.wheels[0]);
  };
  $("cwShare").onclick = () => active && share(`Spin my "${active.title}" wheel:`, wheelURL(active, siteBase()));
  $("cwSaveShared").onclick = () => {
    if (!shared) return;
    const w = { id: "w-" + Date.now().toString(36), ...shared };
    store.saveWheel(w); shared = null; show("cwShared", false); select(w);
  };
  $("cwForm").onsubmit = (e) => {
    e.preventDefault();
    const w = cleanWheel($("cwName").value, $("cwOptions").value.split("\n"));
    if (w.options.length < 2) { $("cwError").textContent = "Add at least two options, one per line."; return; }
    const saved = { id: editingId || "w-" + Date.now().toString(36), ...w };
    store.saveWheel(saved);
    closeForm(); select(saved);
    bringIntoView("viewWheels");
  };

  return {
    onShow() {
      ensureWheel();
      const fromLink = decodeWheel(new URLSearchParams(location.search).get("w"));
      if (fromLink && !shared && !active) { shared = fromLink; select(shared); show("cwShared"); return; }
      if (!active) select(store.wheels[0] || { title: "Yes or no", options: ["Yes", "No"] });
      renderList();
    },
  };
}
