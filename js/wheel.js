// The wheel, drawn as a dinner plate: a porcelain rim around food-coloured slices.
// Spinning is a CSS transform on the canvas, so it stays smooth on phones.
import { arcs, targetRotation } from "./engine.js";

export const SPIN_MS = 4200;
const QUICK_MS = 1600;
const FONT = '"Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif';

/** Shared settings (from the Settings page). */
export const wheelSettings = { speed: "normal", sound: false };
const allWheels = new Set();
// Redraw every wheel when the device switches between light and dark mode.
matchMedia("(prefers-color-scheme: dark)").addEventListener?.("change", () => allWheels.forEach((w) => w.draw()));

const cssVar = (name, fallback) => getComputedStyle(document.documentElement).getPropertyValue(name).trim() || fallback;

// A soft tick for each slice that passes the pointer (Web Audio, no files).
let audio;
function tick() {
  try {
    audio ??= new (window.AudioContext || window.webkitAudioContext)();
    const t = audio.currentTime;
    const osc = audio.createOscillator(), gain = audio.createGain();
    osc.type = "triangle"; osc.frequency.setValueAtTime(1400, t);
    gain.gain.setValueAtTime(0.0001, t);
    gain.gain.exponentialRampToValueAtTime(0.18, t + 0.004);
    gain.gain.exponentialRampToValueAtTime(0.0001, t + 0.045);
    osc.connect(gain).connect(audio.destination);
    osc.start(t); osc.stop(t + 0.05);
  } catch { /* no audio: fine */ }
}

export class Wheel {
  constructor(container) {
    this.el = container;
    this.el.classList.add("wheel");
    this.el.innerHTML = `
      <div class="wheel-clip"><canvas class="wheel-disc" role="img"></canvas></div>
      <svg class="wheel-pointer" viewBox="0 0 40 52" aria-hidden="true"><path d="M20 52 C8 34 0 26 0 17 A20 20 0 0 1 40 17 C40 26 32 34 20 52Z"/><circle cx="20" cy="17" r="6.5"/></svg>`;
    this.canvas = this.el.querySelector("canvas");
    this.rotation = 0;
    this.slices = [];
    this.highlight = null;
    this.spinning = false;
    allWheels.add(this);
    new ResizeObserver(() => this.draw()).observe(this.el);
    document.fonts?.ready.then(() => this.draw());
  }

  setSlices(slices, { keepRotation = false } = {}) {
    this.slices = slices;
    this.highlight = null;
    if (!keepRotation) this.reset();
    this.canvas.setAttribute("aria-label", `Wheel with ${slices.length} choices: ${slices.map((s) => s.label).join(", ")}`);
    this.draw();
  }

  /** Fade every slice except `index`, after the wheel lands. */
  setHighlight(index) {
    this.highlight = index;
    this.draw();
  }

  draw() {
    const size = Math.round(this.el.clientWidth);
    if (size < 40) return; // hidden or not laid out yet; ResizeObserver redraws when it appears
    const dpr = window.devicePixelRatio || 1;
    const c = this.canvas;
    c.width = size * dpr; c.height = size * dpr;
    c.style.width = c.style.height = size + "px";
    const g = c.getContext("2d");
    g.setTransform(dpr, 0, 0, dpr, 0, 0);
    g.clearRect(0, 0, size, size);

    const cx = size / 2, cy = size / 2;
    const rOuter = size / 2 - 1;
    const rim = Math.max(8, rOuter * 0.06);
    const r = rOuter - rim;

    const rimColor = cssVar("--plate", "#FFFFFF"), edge = cssVar("--rule", "#D5D9D2");
    const groove = cssVar("--plate-groove", "#E7EAE4"), fade = cssVar("--plate-fade", "rgba(244, 245, 242, 0.72)");
    // Porcelain rim with a hairline edge and a soft inner groove.
    g.fillStyle = rimColor;
    g.beginPath(); g.arc(cx, cy, rOuter, 0, Math.PI * 2); g.fill();
    g.strokeStyle = edge; g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, rOuter - 0.5, 0, Math.PI * 2); g.stroke();
    g.strokeStyle = groove; g.lineWidth = 2;
    g.beginPath(); g.arc(cx, cy, r + rim * 0.45, 0, Math.PI * 2); g.stroke();

    const rad = (deg) => ((deg - 90) * Math.PI) / 180;
    if (!this.slices.length) {
      g.fillStyle = groove; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      return;
    }
    const as = arcs(this.slices);

    this.slices.forEach((s, i) => {
      const a = as[i];
      g.fillStyle = s.color;
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, rad(a.start), rad(a.end)); g.closePath(); g.fill();
    });

    // Fade the losers once the wheel has landed.
    if (this.highlight !== null) {
      this.slices.forEach((s, i) => {
        if (i === this.highlight) return;
        const a = as[i];
        g.fillStyle = fade;
        g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, rad(a.start), rad(a.end)); g.closePath(); g.fill();
      });
    }

    // Slice dividers
    g.strokeStyle = rimColor; g.lineWidth = Math.max(1.5, size / 320);
    as.forEach((a) => {
      if (as.length < 2) return;
      g.beginPath(); g.moveTo(cx, cy);
      g.lineTo(cx + Math.cos(rad(a.start)) * r, cy + Math.sin(rad(a.start)) * r); g.stroke();
    });

    // Labels along the radius, flipped on the left half so they never read upside down.
    const fontSize = Math.max(11, Math.min(17, size / 30));
    g.textBaseline = "middle";
    this.slices.forEach((s, i) => {
      const a = as[i];
      if (a.end - a.start < 8) return; // no label on hairline slices
      const faded = this.highlight !== null && i !== this.highlight;
      g.font = `${i === this.highlight ? 700 : 560} ${fontSize}px ${FONT}`;
      g.fillStyle = faded ? cssVar("--plate-faded-text", "rgba(30, 36, 32, 0.45)") : labelColor(s.color);
      const mid = (a.start + a.end) / 2;
      const flip = mid > 180;
      const maxW = r * 0.66;
      let text = s.label;
      while (g.measureText(text).width > maxW && text.length > 3) text = text.slice(0, -2) + "…";
      g.save();
      g.translate(cx, cy);
      g.rotate(rad(mid));
      if (flip) { g.rotate(Math.PI); g.textAlign = "left"; g.fillText(text, -r * 0.9, 0); }
      else { g.textAlign = "right"; g.fillText(text, r * 0.9, 0); }
      g.restore();
    });

    // Hub
    const hub = r * 0.15;
    g.fillStyle = rimColor;
    g.beginPath(); g.arc(cx, cy, hub, 0, Math.PI * 2); g.fill();
    g.strokeStyle = edge; g.lineWidth = 1;
    g.beginPath(); g.arc(cx, cy, hub, 0, Math.PI * 2); g.stroke();
    g.fillStyle = "#2F6B4F";
    g.beginPath(); g.arc(cx, cy, hub * 0.28, 0, Math.PI * 2); g.fill();
  }

  /** Spins to slice `index`. Resolves when the wheel stops. */
  spinTo(index) {
    if (this.spinning || !this.slices.length) return Promise.resolve();
    this.spinning = true;
    this.highlight = null;
    this.draw();
    this.rotation = targetRotation(this.rotation, index, this.slices);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = reduce ? 500 : wheelSettings.speed === "quick" ? QUICK_MS : SPIN_MS;
    this.canvas.style.transition = `transform ${ms}ms cubic-bezier(0.12, 0.8, 0.2, 1)`;
    this.canvas.style.transform = `rotate(${this.rotation}deg)`;
    if (wheelSettings.sound && !reduce) this.#tickWhileSpinning(ms);
    return new Promise((resolve) => setTimeout(() => {
      this.spinning = false;
      this.setHighlight(index);
      resolve();
    }, ms + 80));
  }

  /** Reads the live rotation each frame and ticks when a new slice reaches the pointer. */
  #tickWhileSpinning(ms) {
    const as = arcs(this.slices);
    const at = () => {
      const m = getComputedStyle(this.canvas).transform;
      if (!m || m === "none") return 0;
      const [a, b] = m.slice(m.indexOf("(") + 1, -1).split(",").map(Number);
      return (Math.atan2(b, a) * 180) / Math.PI;
    };
    const sliceUnder = (deg) => { const ang = (((-deg) % 360) + 360) % 360; return as.findIndex((x) => ang >= x.start && ang < x.end); };
    let last = sliceUnder(at());
    const end = performance.now() + ms;
    const frame = () => {
      const now = sliceUnder(at());
      if (now !== last) { tick(); last = now; }
      if (performance.now() < end) requestAnimationFrame(frame);
    };
    requestAnimationFrame(frame);
  }

  reset() {
    this.rotation = 0;
    this.highlight = null;
    this.canvas.style.transition = "none";
    this.canvas.style.transform = "rotate(0deg)";
  }
}

/** Dark or white label, whichever reads better on the slice colour. */
function labelColor(hex) {
  const n = parseInt(hex.slice(1), 16);
  const lin = (v) => { v /= 255; return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4; };
  const L = 0.2126 * lin(n >> 16) + 0.7152 * lin((n >> 8) & 255) + 0.0722 * lin(n & 255);
  const contrastWhite = 1.05 / (L + 0.05);
  const contrastInk = (L + 0.05) / (0.0185 + 0.05); // ink ≈ #1E2420
  return contrastWhite >= contrastInk ? "#FFFFFF" : "#1E2420";
}
