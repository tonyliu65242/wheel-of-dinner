// A picture of the result for stories and group chats (1080 × 1350).
// Draws the live wheel canvas (as it landed) plus the name, address and the site address.
const FONT = '"Bricolage Grotesque", ui-sans-serif, system-ui, sans-serif';

function wrap(g, text, maxW, maxLines) {
  const words = text.split(/\s+/);
  const lines = [];
  let line = "";
  for (const w of words) {
    const next = line ? line + " " + w : w;
    if (g.measureText(next).width > maxW && line) { lines.push(line); line = w; } else line = next;
  }
  if (line) lines.push(line);
  if (lines.length > maxLines) { lines.length = maxLines; lines[maxLines - 1] = lines[maxLines - 1].replace(/\s*\S*$/, "…"); }
  return lines;
}

/** wheelCanvas: the on-page wheel canvas; rotation in degrees. Returns a PNG Blob. */
export async function makeCard({ wheelCanvas, rotation = 0, kicker, title, subtitle }) {
  await document.fonts?.ready;
  const W = 1080, H = 1350;
  const c = document.createElement("canvas");
  c.width = W; c.height = H;
  const g = c.getContext("2d");
  g.fillStyle = "#F4F5F2"; g.fillRect(0, 0, W, H);

  // The plate, as it landed
  const size = 640, cx = W / 2, cy = 130 + size / 2;
  g.save();
  g.shadowColor = "rgba(30,36,32,0.25)"; g.shadowBlur = 50; g.shadowOffsetY = 24;
  g.beginPath(); g.arc(cx, cy, size / 2 - 2, 0, Math.PI * 2); g.fillStyle = "#fff"; g.fill();
  g.restore();
  g.save();
  g.translate(cx, cy); g.rotate((rotation * Math.PI) / 180);
  g.drawImage(wheelCanvas, -size / 2, -size / 2, size, size);
  g.restore();
  // Pointer
  g.fillStyle = "#E2513A";
  const top = cy - size / 2;
  g.beginPath();
  g.moveTo(cx, top + 34);
  g.bezierCurveTo(cx - 12, top + 14, cx - 22, top + 6, cx - 22, top - 8);
  g.arc(cx, top - 8, 22, Math.PI, 0);
  g.bezierCurveTo(cx + 22, top + 6, cx + 12, top + 14, cx, top + 34);
  g.fill();
  g.fillStyle = "#fff"; g.beginPath(); g.arc(cx, top - 8, 7.5, 0, Math.PI * 2); g.fill();

  // Text
  g.textAlign = "center"; g.textBaseline = "alphabetic";
  let y = cy + size / 2 + 110;
  g.fillStyle = "#5E665F"; g.font = `500 40px ${FONT}`;
  g.fillText(kicker, cx, y);
  g.fillStyle = "#1E2420"; g.font = `720 92px ${FONT}`;
  for (const line of wrap(g, title, W - 140, 2)) { y += 100; g.fillText(line, cx, y); }
  if (subtitle) { g.fillStyle = "#5E665F"; g.font = `400 38px ${FONT}`; y += 64; g.fillText(wrap(g, subtitle, W - 160, 1)[0], cx, y); }
  g.fillStyle = "#2F6B4F"; g.font = `600 36px ${FONT}`;
  g.fillText("wheelofdinner.com", cx, H - 70);

  return new Promise((resolve) => c.toBlob(resolve, "image/png"));
}

/** Share the image with the phone's share sheet, or download it on desktop. */
export async function shareCard(blob, filename, text) {
  const file = new File([blob], filename, { type: "image/png" });
  if (navigator.canShare?.({ files: [file] })) {
    try { await navigator.share({ files: [file], text }); return "shared"; }
    catch (e) { if (e.name === "AbortError") return "cancelled"; }
  }
  const a = document.createElement("a");
  a.href = URL.createObjectURL(blob); a.download = filename;
  document.body.append(a); a.click(); a.remove();
  setTimeout(() => URL.revokeObjectURL(a.href), 4000);
  return "downloaded";
}
