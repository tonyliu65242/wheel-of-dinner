// Live group vote screen: the host's page runs the room; guests join with a link.
import { initialRoom, applyMessage, tallies, roomSlices, spinRoom, resetRoom, newRoomId, roomURL, hostRoom, joinRoom } from "../room.js";
import { Wheel } from "../wheel.js";
import { store } from "../store.js";
import { $, show, vibrate, share, siteBase, el, directionsURL, directionsLabel, isPhoneLayout, reduceMotion } from "../util.js";

export function initRoom({ go }) {
  let wheel;
  let role = null;          // "host" | "guest"
  let room = null;          // room state (host's copy, or the latest the host sent)
  let conn = null;
  let myVotes = {};
  let shownResultAt = null;
  let animating = false;

  const ensureWheel = () => (wheel ??= new Wheel($("roomWheel")));
  const setStatus = (t) => { $("roomStatus").textContent = t; };
  const fail = (t) => { $("roomError").textContent = t; };
  const hostName = () => Object.values(room?.members || {}).find((m) => m.host)?.name || "the host";

  function publish() {
    conn?.broadcast({ t: "state", state: room });
    render();
  }

  // ---------- host ----------
  async function start({ candidates, title }) {
    const name = store.prefs.name || (prompt("Your name, so friends know whose vote it is:") || "").trim().slice(0, 24) || "Host";
    if (name !== "Host") store.setPref("name", name);
    role = "host"; myVotes = {}; shownResultAt = null;
    const id = newRoomId();
    room = initialRoom({ room: id, hostName: name, title, candidates });
    history.pushState(null, "", roomURL(siteBase(), id));
    go();
    setStatus("Opening the room…");
    try {
      conn = await hostRoom(id, {
        onReady: () => { setStatus("The room is open. Send the link, then vote."); show("roomInvite"); },
        onMessage: (from, msg) => { room = applyMessage(room, from, msg); publish(); },
        onLeave: (from) => { room = applyMessage(room, from, { t: "leave" }); publish(); },
        onError: fail,
      });
    } catch (e) { fail(e.message); }
    render();
  }

  // ---------- guest ----------
  async function join(id, name) {
    role = "guest"; myVotes = {}; shownResultAt = null;
    store.setPref("name", name);
    show("roomJoin", false); show("roomBody");
    setStatus("Joining…");
    try {
      conn = await joinRoom(id, {
        onOpen: () => { conn.send({ t: "hello", name }); setStatus("You're in. Vote yes or no on each place."); },
        onMessage: (msg) => { if (msg?.t === "state" && msg.state) { room = msg.state; render(); } },
        onClose: () => setStatus("The host closed the room."),
        onError: fail,
      });
    } catch (e) { fail(e.message); }
  }

  function vote(cand, val) {
    if (room?.result) return;
    const next = myVotes[cand] === val ? 0 : val; // tap again to undo
    myVotes[cand] = next;
    if (role === "host") { room = applyMessage(room, "host", { t: "vote", cand, val: next }); publish(); }
    else { conn?.send({ t: "vote", cand, val: next }); render(); }
  }

  // ---------- render ----------
  function render() {
    ensureWheel();
    show("roomBody");
    if (!room) return;
    $("roomHeadline").textContent = room.title || "Vote together.";
    const names = Object.values(room.members).map((m) => (m.host ? `${m.name} (host)` : m.name));
    $("roomMembers").textContent = `In the room: ${names.join(", ")}`;
    const t = tallies(room);
    $("roomList").replaceChildren(...room.candidates.map((c) => {
      const mine = myVotes[c.id] || 0;
      const { yes, no } = t[c.id];
      const tally = yes || no ? `${yes} yes, ${no} no` : "No votes yet";
      return el("li", {},
        el("span", { class: "name" }, c.name),
        el("div", { class: "yn" },
          el("button", { type: "button", class: "yes", "aria-pressed": String(mine === 1), disabled: !!room.result, "aria-label": `Yes to ${c.name}`, onclick: () => vote(c.id, 1) }, "Yes"),
          el("button", { type: "button", class: "no", "aria-pressed": String(mine === -1), disabled: !!room.result, "aria-label": `No to ${c.name}`, onclick: () => vote(c.id, -1) }, "No")),
        el("span", { class: "tally" }, tally));
    }));
    const isHost = role === "host";
    show("roomHostActions", isHost && !room.result);
    show("roomWaiting", !isHost && !room.result);
    $("roomWaiting").textContent = `Waiting for ${hostName()} to spin.`;
    show("roomAgain", isHost);

    if (room.result && room.result.at !== shownResultAt && !animating) {
      shownResultAt = room.result.at;
      animateResult();
    } else if (!room.result && !animating) {
      shownResultAt = null;
      show("roomResult", false);
      wheel.setSlices(roomSlices(room), { keepRotation: true });
      $("roomCaption").textContent = "Each yes makes a place's slice bigger. Mostly-no places shrink.";
    }
  }

  async function animateResult() {
    animating = true;
    const slices = roomSlices(room).map((s, i) => ({ ...s, weight: room.result.weights[i] ?? s.weight }));
    wheel.setSlices(slices);
    show("roomResult", false);
    const scroll = (node, block) => isPhoneLayout() && node.scrollIntoView({ behavior: reduceMotion() ? "auto" : "smooth", block });
    scroll($("roomWheel"), "center"); // on phones, watch the spin
    await wheel.spinTo(room.result.index);
    vibrate();
    const c = room.candidates[room.result.index];
    $("roomResultName").textContent = c.name;
    $("roomResultAddr").textContent = c.address || "";
    $("roomDirections").href = directionsURL(c);
    $("roomDirections").textContent = directionsLabel();
    $("roomCaption").textContent = `The group's plate landed on ${c.name}.`;
    show("roomResult");
    scroll($("roomResult"), "start");
    animating = false;
  }

  $("roomSpin").onclick = () => {
    if (role !== "host" || !room || room.result) return;
    room = spinRoom(room);
    store.addVerdict(room.candidates[room.result.index], null, "group");
    publish();
  };
  $("roomAgain").onclick = () => { if (role === "host") { room = resetRoom(room); myVotes = {}; publish(); } };
  $("roomShare").onclick = () => room && share(`Help pick: ${room.title}. Vote here:`, roomURL(siteBase(), room.room));
  $("roomJoin").onsubmit = (e) => {
    e.preventDefault();
    const id = new URLSearchParams(location.search).get("room");
    const name = $("roomName").value.trim().slice(0, 24);
    if (id && name) join(id, name);
  };

  return {
    start,
    onShow() {
      ensureWheel();
      if (role) { render(); return; }
      const id = new URLSearchParams(location.search).get("room");
      if (!id || !/^[a-z0-9]{6,16}$/.test(id)) { fail("That vote link isn't complete. Ask for it again."); return; }
      $("roomHeadline").textContent = "You're invited to vote.";
      $("roomName").value = store.prefs.name || "";
      show("roomJoin"); show("roomBody", false);
      wheel.setSlices([]);
      $("roomCaption").textContent = "The places appear once you join.";
    },
    get room() { return room; },
  };
}
