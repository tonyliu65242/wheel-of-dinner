// A weighted wheel drawn on a <canvas>. Spinning is a CSS transform, so it's smooth on phones.
import { arcs, targetRotation } from "./engine.js";

export const SPIN_MS = 4200;

export class Wheel {
  constructor(container) {
    this.el = container;
    this.el.classList.add("wheel");
    this.el.innerHTML = `<div class="wheel-pointer" aria-hidden="true"></div>
      <canvas class="wheel-disc" role="img"></canvas><div class="wheel-hub" aria-hidden="true"></div>`;
    this.canvas = this.el.querySelector("canvas");
    this.rotation = 0;
    this.slices = [];
    this.spinning = false;
    new ResizeObserver(() => this.draw()).observe(this.el);
  }

  setSlices(slices) {
    this.slices = slices;
    this.canvas.setAttribute("aria-label", `Wheel with ${slices.length} choices: ${slices.map((s) => s.label).join(", ")}`);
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
    const r = size / 2 - 2, cx = size / 2, cy = size / 2;
    if (!this.slices.length) {
      g.fillStyle = "#eee"; g.beginPath(); g.arc(cx, cy, r, 0, Math.PI * 2); g.fill();
      return;
    }
    const rad = (deg) => ((deg - 90) * Math.PI) / 180;
    const as = arcs(this.slices);
    this.slices.forEach((s, i) => {
      const a = as[i];
      const grad = g.createRadialGradient(cx, cy, r * 0.2, cx, cy, r);
      grad.addColorStop(0, shade(s.color, 0.12)); grad.addColorStop(1, s.color);
      g.fillStyle = grad;
      g.beginPath(); g.moveTo(cx, cy); g.arc(cx, cy, r, rad(a.start), rad(a.end)); g.closePath(); g.fill();
      g.strokeStyle = "rgba(255,255,255,0.9)"; g.lineWidth = 2; g.stroke();
    });
    // Labels: along the radius, flipped on the left half so they never read upside down.
    const font = Math.max(10, Math.min(16, size / 24));
    g.font = `600 ${font}px ui-rounded, system-ui, -apple-system, "Segoe UI", sans-serif`;
    g.fillStyle = "#fff"; g.textBaseline = "middle"; g.shadowColor = "rgba(0,0,0,0.35)"; g.shadowBlur = 2;
    this.slices.forEach((s, i) => {
      const a = as[i];
      if (a.end - a.start < 9) return; // no label on hairline slices
      const mid = (a.start + a.end) / 2;
      const flip = mid > 180;
      g.save();
      g.translate(cx, cy);
      g.rotate(rad(mid));
      const maxW = r * 0.62;
      let text = s.label;
      while (g.measureText(text).width > maxW && text.length > 3) text = text.slice(0, -2) + "…";
      if (flip) { g.rotate(Math.PI); g.textAlign = "left"; g.fillText(text, -r * 0.92, 0); }
      else { g.textAlign = "right"; g.fillText(text, r * 0.92, 0); }
      g.restore();
    });
    g.shadowBlur = 0;
  }

  /** Spins to slice `index`. Resolves when the wheel stops. */
  spinTo(index) {
    if (this.spinning || !this.slices.length) return Promise.resolve();
    this.spinning = true;
    this.rotation = targetRotation(this.rotation, index, this.slices);
    const reduce = window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    const ms = reduce ? 600 : SPIN_MS;
    this.canvas.style.transition = `transform ${ms}ms cubic-bezier(0.12, 0.8, 0.2, 1)`;
    this.canvas.style.transform = `rotate(${this.rotation}deg)`;
    return new Promise((resolve) => setTimeout(() => { this.spinning = false; resolve(); }, ms + 80));
  }

  reset() {
    this.rotation = 0;
    this.canvas.style.transition = "none";
    this.canvas.style.transform = "rotate(0deg)";
  }
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const ch = (v) => Math.min(255, Math.round(v + (255 - v) * amt));
  return `rgb(${ch(n >> 16)}, ${ch((n >> 8) & 255)}, ${ch(n & 255)})`;
}
