// Share links — the SAME format as the iPhone app (ShareLinks.swift):
//   https://<domain>/?pick=<base64url JSON>
// { v, name, address, lat, lng, cuisine, from, reply, mapsUrl }  reply: null | "in" | "veto"

export function encodePick(pick) {
  const bytes = new TextEncoder().encode(JSON.stringify({ v: 1, ...pick }));
  let bin = "";
  bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
}

export function decodePick(raw) {
  if (!raw) return null;
  try {
    const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
    const padded = b64 + "=".repeat((4 - (b64.length % 4)) % 4);
    const bytes = Uint8Array.from(atob(padded), (c) => c.charCodeAt(0));
    const p = JSON.parse(new TextDecoder().decode(bytes));
    if (typeof p.name !== "string" || typeof p.lat !== "number" || typeof p.lng !== "number") return null;
    return { address: "", cuisine: null, from: null, reply: null, mapsUrl: null, ...p };
  } catch {
    return null;
  }
}

export function pickURL(pick, base) {
  const u = new URL(base);
  u.search = "";
  u.hash = "";
  u.searchParams.set("pick", encodePick(pick));
  return u.toString();
}

export function pickMessage(pick) {
  const who = pick.from || "Someone";
  if (pick.reply === "in") return `${who} is in for ${pick.name}! 🙌`;
  if (pick.reply === "veto") return `${who} vetoed ${pick.name}. Spin again?`;
  return `🎡 The wheel picked ${pick.name} for dinner. In or veto?`;
}

// ---------- custom wheels in a link: ?w=<base64url {t: title, o: [options]}> ----------
const b64url = (str) => {
  const bytes = new TextEncoder().encode(str);
  let bin = ""; bytes.forEach((b) => (bin += String.fromCharCode(b)));
  return btoa(bin).replace(/\+/g, "-").replace(/\//g, "_").replace(/=+$/, "");
};
const unb64url = (raw) => {
  const b64 = raw.replace(/-/g, "+").replace(/_/g, "/");
  const bytes = Uint8Array.from(atob(b64 + "=".repeat((4 - (b64.length % 4)) % 4)), (c) => c.charCodeAt(0));
  return new TextDecoder().decode(bytes);
};

export function cleanWheel(title, options) {
  const opts = options.map((o) => String(o).trim().slice(0, 40)).filter(Boolean).slice(0, 20);
  return { title: String(title || "").trim().slice(0, 60) || "My wheel", options: opts };
}

export function wheelURL(wheel, base) {
  const u = new URL(base); u.search = ""; u.hash = "";
  const w = cleanWheel(wheel.title, wheel.options);
  u.searchParams.set("w", b64url(JSON.stringify({ t: w.title, o: w.options })));
  return u.toString();
}

export function decodeWheel(raw) {
  if (!raw) return null;
  try {
    const j = JSON.parse(unb64url(raw));
    if (!Array.isArray(j.o)) return null;
    const w = cleanWheel(j.t, j.o);
    return w.options.length >= 2 ? w : null;
  } catch {
    return null;
  }
}
