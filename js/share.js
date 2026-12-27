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
