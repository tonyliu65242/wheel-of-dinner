// Live group vote.
// The host's page holds the room state and sends it to everyone; guests send "hello" and votes.
// Votes resize the wheel's slices live; the host spins and everyone sees the same result.
//
// Connection: PeerJS (free public signalling, then phone-to-phone WebRTC). It's swappable:
// set WOD_CONFIG.roomTransport = "local" to use a same-browser BroadcastChannel (tests/demo).
import { PALETTE } from "./data.js";
import { pickIndex } from "./engine.js";

export const MAX_CANDIDATES = 8;
const PEERJS_URL = "https://cdn.jsdelivr.net/npm/peerjs@1.5.5/dist/peerjs.min.js";

// ---------- pure room logic (unit-tested) ----------

export function newRoomId() {
  const abc = "abcdefghijkmnpqrstuvwxyz23456789";
  const bytes = crypto.getRandomValues(new Uint8Array(10));
  return Array.from(bytes, (b) => abc[b % abc.length]).join("");
}

const clean = (s, n = 24) => String(s ?? "").replace(/[\u0000-\u001f]/g, "").trim().slice(0, n);

export function initialRoom({ room, hostName, title, candidates }) {
  return {
    v: 1, room, title: clean(title, 80),
    candidates: candidates.slice(0, MAX_CANDIDATES).map((p) => ({
      id: String(p.id), name: clean(p.name, 60), address: clean(p.address, 80), lat: p.lat, lng: p.lng,
    })),
    members: { host: { name: clean(hostName) || "Host", host: true } },
    votes: {}, result: null,
  };
}

/** Apply one message from a guest (or "host") to the state. Returns a new state. */
export function applyMessage(state, from, msg) {
  if (!msg || typeof msg !== "object") return state;
  const s = structuredClone(state);
  if (msg.t === "hello") {
    s.members[from] = { ...(s.members[from] || {}), name: clean(msg.name) || "Guest" };
  } else if (msg.t === "vote" && !s.result && s.members[from]) {
    if (!s.candidates.some((c) => c.id === msg.cand)) return state;
    const val = msg.val === 1 || msg.val === -1 ? msg.val : 0;
    s.votes[from] = { ...(s.votes[from] || {}) };
    if (val) s.votes[from][msg.cand] = val; else delete s.votes[from][msg.cand];
  } else if (msg.t === "leave" && from !== "host") {
    delete s.members[from];
    delete s.votes[from];
  } else {
    return state;
  }
  return s;
}

export function tallies(state) {
  const t = Object.fromEntries(state.candidates.map((c) => [c.id, { yes: 0, no: 0 }]));
  for (const v of Object.values(state.votes)) {
    for (const [cand, val] of Object.entries(v)) {
      if (!t[cand]) continue;
      if (val === 1) t[cand].yes++; else if (val === -1) t[cand].no++;
    }
  }
  return t;
}

/** Each yes makes a slice bigger; a place most people vetoed shrinks to a sliver. */
export function roomSlices(state) {
  const t = tallies(state);
  return state.candidates.map((c, i) => {
    const { yes, no } = t[c.id];
    const weight = no > yes ? 0.15 : 1 + yes;
    return { id: c.id, label: c.name, color: PALETTE[i % PALETTE.length], weight };
  });
}

/** Host only: pick the winner with the current votes. */
export function spinRoom(state, rand = Math.random) {
  const slices = roomSlices(state);
  const index = pickIndex(slices.map((s) => s.weight), rand);
  return { ...structuredClone(state), result: { index, weights: slices.map((s) => s.weight), at: Date.now() } };
}

export function resetRoom(state) {
  return { ...structuredClone(state), result: null };
}

export function roomURL(base, roomId) {
  const u = new URL(base); u.search = ""; u.hash = ""; u.searchParams.set("room", roomId);
  return u.toString();
}

// ---------- connections ----------

let peerLib;
async function loadPeer() {
  if (window.Peer) return window.Peer;
  if (!peerLib) {
    peerLib = new Promise((resolve, reject) => {
      const s = document.createElement("script");
      s.src = PEERJS_URL; s.crossOrigin = "anonymous";
      s.onload = () => resolve(window.Peer);
      s.onerror = () => reject(new Error("Couldn't load the group-vote connection. Check your internet and try again."));
      document.head.append(s);
    });
  }
  return peerLib;
}

const peerId = (room) => "wheelofdinner-" + room;

function friendlyError(e) {
  const type = e?.type || "";
  if (type === "peer-unavailable") return "That room isn't open any more. Ask your friend to start a new vote.";
  if (type === "unavailable-id") return "That room name is taken. Try again.";
  if (type === "browser-incompatible") return "This browser can't join live votes. Try Chrome or Safari.";
  if (type === "network" || type === "server-error" || type === "socket-error" || type === "socket-closed")
    return "Couldn't reach the group-vote service. Check your connection and try again.";
  return e?.message || "Something went wrong with the group vote.";
}

/** Host: accept guests. handlers: onMessage(from, msg), onLeave(from), onReady(), onError(text) */
export async function hostRoom(roomId, handlers) {
  if ((window.WOD_CONFIG || {}).roomTransport === "local") return localHost(roomId, handlers);
  const Peer = await loadPeer();
  const peer = new Peer(peerId(roomId), { debug: 0 });
  const conns = new Map();
  peer.on("open", () => handlers.onReady?.());
  peer.on("error", (e) => handlers.onError?.(friendlyError(e)));
  peer.on("connection", (conn) => {
    conn.on("open", () => conns.set(conn.peer, conn));
    conn.on("data", (msg) => handlers.onMessage?.(conn.peer, msg));
    conn.on("close", () => { conns.delete(conn.peer); handlers.onLeave?.(conn.peer); });
  });
  return {
    broadcast(msg) { for (const c of conns.values()) if (c.open) c.send(msg); },
    close() { try { peer.destroy(); } catch {} },
  };
}

/** Guest: join a room. handlers: onOpen(), onMessage(msg), onClose(), onError(text) */
export async function joinRoom(roomId, handlers) {
  if ((window.WOD_CONFIG || {}).roomTransport === "local") return localGuest(roomId, handlers);
  const Peer = await loadPeer();
  const peer = new Peer({ debug: 0 });
  let conn;
  const timer = setTimeout(() => { if (!conn?.open) handlers.onError?.("Couldn't connect to the room. The host may have left, or this network blocks live votes."); }, 15000);
  peer.on("error", (e) => { clearTimeout(timer); handlers.onError?.(friendlyError(e)); });
  peer.on("open", () => {
    conn = peer.connect(peerId(roomId), { reliable: true });
    conn.on("open", () => { clearTimeout(timer); handlers.onOpen?.(); });
    conn.on("data", (msg) => handlers.onMessage?.(msg));
    conn.on("close", () => handlers.onClose?.());
  });
  return {
    send(msg) { if (conn?.open) conn.send(msg); },
    close() { try { peer.destroy(); } catch {} },
  };
}

// Same-browser transport (tests, and trying it out in two tabs)
function localHost(roomId, h) {
  const ch = new BroadcastChannel("wod-room-" + roomId);
  ch.onmessage = (e) => { if (e.data?.to === "host") h.onMessage?.(e.data.from, e.data.msg); };
  setTimeout(() => h.onReady?.(), 0);
  return { broadcast(msg) { ch.postMessage({ to: "all", msg }); }, close() { ch.close(); } };
}
function localGuest(roomId, h) {
  const ch = new BroadcastChannel("wod-room-" + roomId);
  const me = "g-" + Math.random().toString(36).slice(2, 9);
  ch.onmessage = (e) => { if (e.data?.to === "all") h.onMessage?.(e.data.msg); };
  setTimeout(() => h.onOpen?.(), 0);
  return { send(msg) { ch.postMessage({ to: "host", from: me, msg }); }, close() { ch.postMessage({ to: "host", from: me, msg: { t: "leave" } }); ch.close(); } };
}
