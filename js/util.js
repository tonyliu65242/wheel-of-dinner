// Small helpers shared by every view.
import { googleMapsURL, appleMapsURL } from "./places.js";
import { store } from "./store.js";

export const $ = (id) => document.getElementById(id);
export function show(id, on = true) { $(id).hidden = !on; }
export const isApple = /iPhone|iPad|Macintosh/.test(navigator.userAgent);
export const siteBase = () => new URL("./", location.href.split("?")[0].split("#")[0]).toString();
export const reduceMotion = () => matchMedia("(prefers-reduced-motion: reduce)").matches;
export const isPhoneLayout = () => matchMedia("(max-width: 939px)").matches;

export function bringIntoView(id) {
  if (isPhoneLayout()) $(id).scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block: "start" });
}

let toastTimer;
export function toast(msg) {
  const t = $("toast"); t.textContent = msg; t.classList.add("show");
  clearTimeout(toastTimer); toastTimer = setTimeout(() => t.classList.remove("show"), 2800);
}

export function vibrate() { try { navigator.vibrate?.(20); } catch {} }

export async function share(text, url) {
  if (navigator.share) {
    try { await navigator.share({ title: "Wheel of Dinner", text, url }); return; }
    catch (e) { if (e.name === "AbortError") return; }
  }
  try { await navigator.clipboard.writeText(`${text} ${url}`); toast("Link copied. Paste it to your friends."); }
  catch { prompt("Copy this link:", url); }
}

/** The name shown to friends. Asks once, then remembers it on this device. */
export function myName() {
  const prefs = store.prefs;
  if (prefs.name) return prefs.name;
  const n = (prompt("Your name, so friends know who's asking (optional):") || "").trim().slice(0, 24);
  if (n) store.setPref("name", n);
  return n || null;
}

export function directionsURL(p) { return isApple ? appleMapsURL(p) : googleMapsURL(p); }
export const directionsLabel = () => (isApple ? "Directions in Apple Maps" : "Get directions");

export function el(tag, props = {}, ...children) {
  const e = document.createElement(tag);
  for (const [k, v] of Object.entries(props)) {
    if (k === "class") e.className = v;
    else if (k.startsWith("on")) e.addEventListener(k.slice(2), v);
    else if (v !== undefined && v !== null && v !== false) e.setAttribute(k, v === true ? "" : v);
  }
  for (const c of children) if (c !== null && c !== undefined) e.append(c);
  return e;
}
