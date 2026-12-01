import { Board, paintLegend } from "./board.js";
import { ACTION_HELP, ACTION_ICONS, ACTION_KEYS, ACTION_LABELS, DRONES, DRONE_ORDER, UI_ICONS } from "./icons.js";
import { getName, getPid, setName } from "./identity.js";

const CODE = window.ROOM_CODE;
const ACTIONS = ["N", "E", "S", "W", "scan", "conduit", "warp"];
const AVATAR_COLORS = ["#8fb0ff", "#c3a6ff", "#7ee0c3", "#ffc48f", "#ff9fb2", "#9fd8ff", "#e3f08f", "#f5a6ff"];
const KEYMAP = {
  w: "N", arrowup: "N", d: "E", arrowright: "E", s: "S", arrowdown: "S", a: "W", arrowleft: "W",
  e: "scan", q: "conduit", r: "warp",
};

const $ = (s) => document.querySelector(s);
const esc = (s) => String(s ?? "").replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]);
const fmt = (ms) => {
  const s = Math.max(0, Math.ceil(ms / 1000));
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`;
};
const hash = (s) => [...s].reduce((h, c) => (h * 31 + c.charCodeAt(0)) >>> 0, 7);
const avatarColor = (pid) => AVATAR_COLORS[hash(pid) % AVATAR_COLORS.length];

const pid = getPid();
const S = {
  room: null,
  view: null,
  selected: "cyan",
  lastEvent: null, // null until the first game state, so we don't toast history
  lastChat: 0,
  power: { ms: 0, at: 0, peak: 1 },
  comms: { ms: 0, at: 0 },
  endDismissed: false,
  gameKey: null,
};

// static icons
document.querySelectorAll("[data-ui]").forEach((el) => (el.innerHTML = UI_ICONS[el.dataset.ui]));

// ------------------------------------------------------------------ socket
const socket = io({ transports: ["websocket", "polling"] });

function send(event, data = {}) {
  return new Promise((resolve) => {
    socket.timeout(5000).emit(event, data, (err, ack) => {
      if (err) return resolve({ ok: false, error: "The server didn't answer. Check your connection." });
      resolve(ack || { ok: true });
    });
  });
}

async function join() {
  const ack = await send("join", { code: CODE, pid, name: getName() });
  if (!ack.ok) {
    $("#fatal-msg").textContent = ack.error;
    $("#fatal-overlay").hidden = false;
    return;
  }
  apply(ack.state);
}

socket.on("connect", () => {
  $("#connection").hidden = true;
  if (getName()) join();
});
socket.on("disconnect", () => {
  $("#connection").hidden = false;
});
socket.on("state", apply);
socket.on("fx", onFx);

if (!getName()) {
  $("#name-overlay").hidden = false;
  $("#name-input").focus();
}
$("#name-form").addEventListener("submit", (e) => {
  e.preventDefault();
  const name = $("#name-input").value.trim();
  if (!name) return;
  setName(name);
  $("#name-overlay").hidden = true;
  if (socket.connected) join();
});

// ------------------------------------------------------------------ board
const board = new Board($("#board"), {
  onSelect: (color) => select(color),
  onAction: (action, color) => act(action, color),
  onPing: (x, y) => send("ping", { x, y }),
});

function layoutInsets() {
  const top = $("#hud-top").getBoundingClientRect().bottom + 8;
  const dock = $("#dock").getBoundingClientRect();
  const bottom = window.innerHeight - dock.top + 8;
  const side = $("#side");
  const wide = window.innerWidth > 820;
  const right = wide && !side.classList.contains("collapsed") ? side.offsetWidth + 24 : 0;
  board.setInsets({ top, bottom, right, left: 0 });
}
window.addEventListener("resize", layoutInsets);

// ------------------------------------------------------------------ state
function me() {
  return S.room?.players.find((p) => p.pid === pid) || S.room?.spectators.find((p) => p.pid === pid);
}
function isPlayer() {
  return !!S.room?.players.find((p) => p.pid === pid);
}
function isHost() {
  return S.room?.host === pid;
}
function playerName(id) {
  const p = S.room?.players.find((x) => x.pid === id) || S.room?.spectators.find((x) => x.pid === id);
  return p ? p.name : "Someone";
}
function allowedActions() {
  const g = S.room?.game;
  if (!g || !isPlayer()) return new Set();
  return new Set([...(g.roles[pid] || []), ...g.shared]);
}

function apply(room) {
  if (!room) return;
  S.room = room;
  const view = room.game ? "game" : "lobby";
  if (view !== S.view) switchView(view);
  renderChat();
  if (view === "lobby") renderLobby();
  else renderGame();
}

function switchView(view) {
  S.view = view;
  $("#lobby-view").hidden = view !== "lobby";
  $("#game-view").hidden = view !== "game";
  document.body.classList.toggle("in-game", view === "game");
  const chat = $("#chat");
  (view === "lobby" ? $("#lobby-chat-slot") : $("#game-chat-slot")).appendChild(chat);
  if (view === "lobby") {
    $("#end-overlay").hidden = true;
    S.lastEvent = null;
    S.gameKey = null;
  } else {
    requestAnimationFrame(layoutInsets);
  }
}

// ------------------------------------------------------------------ lobby
function avatar(p) {
  return `<span class="avatar" style="background:${avatarColor(p.pid)}">${esc(p.name.slice(0, 1).toUpperCase())}<span class="status ${p.online ? "on" : ""}"></span></span>`;
}

const DIFFICULTY = ["", "Easy", "Normal", "Hard", "Expert"];

function renderLobby() {
  const r = S.room;
  const host = isHost();
  const online = r.players.filter((p) => p.online).length;
  $("#crew-count").textContent = `${r.players.length} of 8`;
  const chips = r.players.map((p) => `
    <li class="crew-chip ${p.pid === pid ? "me" : ""} ${p.online ? "" : "away"}">
      ${avatar(p)}
      <span class="crew-name">${esc(p.name)}</span>
      ${p.pid === r.host ? `<span class="tag host" title="Host">${UI_ICONS.crown}host</span>` : ""}
      ${p.pid === pid ? `<button class="tag you" data-rename type="button" title="Change your name">you ✎</button>` : ""}
    </li>`);
  for (const sp of r.spectators) {
    chips.push(`<li class="crew-chip away">${avatar(sp)}<span class="crew-name">${esc(sp.name)}</span><span class="tag">watching</span></li>`);
  }
  if (r.players.length < 8) {
    chips.push(`<li><button class="crew-chip invite" data-invite type="button">+ Invite</button></li>`);
  }
  $("#crew-list").innerHTML = chips.join("");
  $("#crew-list").querySelector("[data-rename]")?.addEventListener("click", rename);
  $("#crew-list").querySelector("[data-invite]")?.addEventListener("click", copyInvite);

  $("#missions").innerHTML = r.missions.map((m) => {
    const on = m.id === r.mission_id;
    const twist = m.comms === "open" ? "Talking allowed" : m.fog ? "Silent · Fog" : m.rotate_roles ? "Silent · Rotating controls" : "Silent";
    return `
    <button class="mission-row ${on ? "selected" : ""}" data-mission="${m.id}" ${host ? "" : "disabled"} type="button" aria-pressed="${on}">
      <span class="radio"></span>
      <span class="mr-main">
        <span class="mr-title"><b>${esc(m.name)}</b><span class="diff d${m.difficulty}">${DIFFICULTY[m.difficulty]}</span></span>
        <span class="mr-sub">${esc(on ? m.briefing : m.tagline)}</span>
      </span>
      <span class="mr-meta"><span class="mono">${fmt(m.power_s * 1000)}</span><small>${twist}</small></span>
    </button>`;
  }).join("");
  if (host) {
    $("#missions").querySelectorAll("[data-mission]").forEach((b) =>
      b.addEventListener("click", () => send("mission", { id: b.dataset.mission })));
  }
  $("#mission-hint").textContent = host ? "You pick" : "Host picks";

  const sel = r.missions.find((m) => m.id === r.mission_id);
  const start = $("#start");
  const hint = $("#start-hint");
  start.hidden = !host;
  if (!isPlayer()) {
    hint.textContent = "You're watching this run. You'll join the crew for the next one.";
  } else if (!host) {
    hint.textContent = `Waiting for ${playerName(r.host)} to launch…`;
  } else if (online < sel.min_players) {
    start.disabled = true;
    hint.textContent = `${sel.name} needs at least ${sel.min_players} players. Invite someone or pick another mission.`;
  } else {
    start.disabled = false;
    hint.textContent = online === 1 ? "Playing solo: you'll control every action." : `${online} players. Controls get split between you.`;
  }
}

async function rename() {
  const name = prompt("New callsign", me()?.name || "");
  if (!name || !name.trim()) return;
  setName(name.trim());
  await send("rename", { name: name.trim() });
}

$("#start").addEventListener("click", async () => {
  const ack = await send("start");
  if (!ack.ok) toast(ack.error, "error");
});

async function copyInvite() {
  const url = `${location.origin}/r/${CODE}`;
  try {
    await navigator.clipboard.writeText(url);
  } catch {
    prompt("Copy this link", url);
    return;
  }
  const btn = $("#copy-link");
  btn.innerHTML = `${UI_ICONS.check}<span>Link copied</span>`;
  toast("Invite link copied", "good");
  setTimeout(() => (btn.innerHTML = `${UI_ICONS.copy}<span>Copy invite link</span>`), 1600);
}
$("#copy-link").addEventListener("click", copyInvite);

// ------------------------------------------------------------------ chat
function renderChat() {
  const log = $("#chat-log");
  const atBottom = log.scrollHeight - log.scrollTop - log.clientHeight < 40;
  const fresh = S.room.chat.filter((m) => m.id > S.lastChat);
  if (S.lastChat === 0) log.innerHTML = "";
  for (const m of fresh) {
    const div = document.createElement("div");
    if (m.pid) {
      div.className = "msg";
      div.innerHTML = `<b style="color:${avatarColor(m.pid)}">${esc(m.name)}</b>${esc(m.text)}`;
    } else {
      div.className = "msg sys";
      div.textContent = m.text;
    }
    log.appendChild(div);
  }
  if (fresh.length) S.lastChat = fresh[fresh.length - 1].id;
  while (log.children.length > 120) log.firstChild.remove();
  if (atBottom || fresh.some((m) => m.pid === pid)) log.scrollTop = log.scrollHeight;
  updateChatLock();
}

function updateChatLock() {
  const g = S.room?.game;
  const silent = g && g.status === "running" && g.mission.comms !== "open" && isPlayer();
  const commsLeft = S.comms.ms - (performance.now() - S.comms.at);
  const locked = silent && commsLeft <= 0;
  $("#chat-lock").hidden = !locked;
  $("#chat-form").hidden = locked;
  const banner = $("#chat-banner");
  banner.hidden = !(silent && !locked);
  if (!banner.hidden) banner.innerHTML = `<span>Comms open</span><b class="mono">${fmt(commsLeft)}</b>`;
  if (locked && document.activeElement === $("#chat-input")) $("#chat-input").blur();
}

$("#chat-form").addEventListener("submit", async (e) => {
  e.preventDefault();
  const input = $("#chat-input");
  const text = input.value.trim();
  if (!text) return;
  input.value = "";
  const ack = await send("chat", { text });
  if (!ack.ok) {
    toast(ack.error, "error");
    input.value = text;
  }
});

// ------------------------------------------------------------------ game
function renderGame() {
  const g = S.room.game;
  const now = performance.now();
  const key = g.id;
  if (S.gameKey !== key) {
    // a fresh mission
    S.gameKey = key;
    S.endDismissed = false;
    S.power.peak = g.mission.power_s * 1000;
    S.selected = "cyan";
  }
  S.power = { ms: g.power_ms, at: now, peak: Math.max(S.power.peak, g.power_ms) };
  S.comms = { ms: g.comms_ms, at: now };

  const drone = g.drones.find((d) => d.color === S.selected);
  if (!drone || drone.boarded) S.selected = g.drones.find((d) => !d.boarded)?.color || null;

  board.setGame(g);
  board.setAllowed(allowedActions());
  board.setSelected(S.selected);

  $("#hud-mission").textContent = g.mission.name;
  $("#hud-deck").textContent = g.deck_left ? `${g.deck_left} module${g.deck_left === 1 ? "" : "s"} unscanned` : "station fully mapped";

  // objective
  const escape = g.phase === "escape";
  document.body.classList.toggle("alarm", escape && g.status === "running");
  const done = g.drones.filter((d) => (escape ? d.boarded : d.core)).length;
  $("#obj-label").textContent = escape ? `Evacuate · ${done}/4 aboard` : `Recover cores · ${done}/4`;
  $("#obj-icons").innerHTML = DRONE_ORDER.map((c) => {
    const d = g.drones.find((x) => x.color === c);
    const ok = escape ? d.boarded : d.core;
    const icon = escape ? UI_ICONS.door : `<svg viewBox="0 0 24 24" fill="currentColor"><path d="M12 3l8 4.5v9L12 21l-8-4.5v-9z"/></svg>`;
    return `<span class="obj ${ok ? "done" : ""}" style="color:${DRONES[c].hex}" title="${DRONES[c].name}">${icon}</span>`;
  }).join("");

  renderControls(g);
  renderDronePicker(g);
  renderGameCrew(g);
  renderEvents(g);
  renderEnd(g);
  requestAnimationFrame(layoutInsets);
}

function renderControls(g) {
  const el = $("#controls");
  if (!isPlayer()) {
    el.innerHTML = `<div class="none">Spectating. You'll join the crew on the next run.</div>`;
    return;
  }
  const mine = new Set(g.roles[pid] || []);
  const allowed = allowedActions();
  const buttons = ACTIONS.filter((a) => allowed.has(a)).map((a) => `
    <button class="act ${mine.has(a) ? "" : "shared"}" data-act="${a}" type="button" title="${esc(ACTION_HELP[a])}" ${g.status === "running" ? "" : "disabled"}>
      ${ACTION_ICONS[a]}<span class="act-name">${ACTION_LABELS[a]}</span><span class="kbd">${ACTION_KEYS[a]}</span>
    </button>`);
  el.innerHTML = `<span class="label">Your controls</span>${buttons.join("")}`;
  el.querySelectorAll("[data-act]").forEach((b) => b.addEventListener("click", () => act(b.dataset.act)));
}

function renderDronePicker(g) {
  $("#drone-picker").innerHTML = DRONE_ORDER.map((c, i) => {
    const d = g.drones.find((x) => x.color === c);
    return `<button class="drone-btn ${c === S.selected ? "selected" : ""} ${d.boarded ? "boarded" : ""}" style="color:${DRONES[c].hex}" data-drone="${c}" type="button" ${d.boarded ? "disabled" : ""}>
      <span class="orb ${d.core ? "core" : ""}"></span><span class="name">${DRONES[c].name}</span><span class="kbd">${i + 1}</span></button>`;
  }).join("");
  $("#drone-picker").querySelectorAll("[data-drone]").forEach((b) => b.addEventListener("click", () => select(b.dataset.drone)));
}

function renderGameCrew(g) {
  const shared = new Set(g.shared);
  $("#game-crew").innerHTML = S.room.players.map((p) => {
    const roles = (g.roles[p.pid] || []).map((a) =>
      `<span class="mini-role ${shared.has(a) && !p.online ? "shared" : ""}" title="${ACTION_LABELS[a]}">${ACTION_ICONS[a]}</span>`).join("");
    const nudge = p.pid !== pid && isPlayer() && g.status === "running"
      ? `<button class="btn btn-ghost btn-icon nudge" data-nudge="${p.pid}" title="Nudge ${esc(p.name)}" type="button">${UI_ICONS.bell}</button>` : "";
    return `<li class="${p.pid === pid ? "me" : ""}">${avatar(p)}
      <div class="who"><b>${esc(p.name)}${p.pid === pid ? " (you)" : ""}</b>
      ${p.online ? "" : `<small>Offline, controls shared</small>`}<div class="roles">${roles}</div></div>${nudge}</li>`;
  }).join("");
  $("#game-crew").querySelectorAll("[data-nudge]").forEach((b) =>
    b.addEventListener("click", async () => {
      const ack = await send("nudge", { pid: b.dataset.nudge });
      if (ack.ok) toast(`Nudged ${playerName(b.dataset.nudge)}`);
    }));
}

function renderEvents(g) {
  $("#events").innerHTML = g.events.slice().reverse().slice(0, 14).map((e) =>
    `<li class="${e.kind}"><span class="dot" style="background:${e.color ? DRONES[e.color].hex : "var(--faint)"}"></span>${esc(e.text)}</li>`).join("");
  const last = g.events[g.events.length - 1]?.id ?? 0;
  if (S.lastEvent !== null) {
    for (const e of g.events.filter((x) => x.id > S.lastEvent)) {
      if (e.kind === "alarm") toast(e.text, "alarm");
      else if (["core", "board", "pylon", "rotate"].includes(e.kind)) toast(e.text, "good");
      else if (e.kind === "scan" && e.text !== "New module scanned.") toast(e.text);
    }
  }
  S.lastEvent = last;
}

function renderEnd(g) {
  const over = g.status !== "running";
  if (!over) {
    $("#end-overlay").hidden = true;
    return;
  }
  $("#end-overlay").hidden = S.endDismissed;
  const won = g.status === "won";
  const title = $("#end-title");
  title.textContent = won ? "Mission accomplished" : "Power failure";
  title.className = `end-title ${won ? "won" : "lost"}`;
  const cores = g.drones.filter((d) => d.core).length;
  const aboard = g.drones.filter((d) => d.boarded).length;
  $("#end-sub").textContent = won
    ? `All four drones made it out with ${fmt(g.power_ms)} of power to spare.`
    : `The station went dark with ${cores}/4 cores recovered and ${aboard}/4 drones aboard.`;
  $("#end-stats").innerHTML = [
    [fmt(g.elapsed_ms), "Time"],
    [g.modules.length, "Modules"],
    [g.stats.moves, "Moves"],
    [g.stats.pylons, "Pylons"],
  ].map(([v, l]) => `<div class="stat"><b>${v}</b><span>${l}</span></div>`).join("");
  const lobbyBtn = $("#end-lobby");
  lobbyBtn.disabled = !isHost();
  lobbyBtn.textContent = isHost() ? "Back to lobby" : "Waiting for host…";
}

$("#end-view").addEventListener("click", () => {
  S.endDismissed = true;
  $("#end-overlay").hidden = true;
  toast("Press Esc to bring the results back.");
});
$("#end-lobby").addEventListener("click", async () => {
  const ack = await send("lobby");
  if (!ack.ok) toast(ack.error, "error");
});

// ------------------------------------------------------------------ actions
function select(color) {
  const d = S.room?.game?.drones.find((x) => x.color === color);
  if (!d || d.boarded) return;
  S.selected = color;
  board.setSelected(color);
  if (S.room?.game) renderDronePicker(S.room.game);
}

async function act(action, color = S.selected) {
  const g = S.room?.game;
  if (!g || g.status !== "running" || !color) return;
  const btn = document.querySelector(`[data-act="${action}"]`);
  if (!allowedActions().has(action)) {
    return toast(`${ACTION_LABELS[action]} belongs to someone else. Ping or nudge them.`, "error");
  }
  if (btn) {
    btn.classList.add("flash");
    setTimeout(() => btn.classList.remove("flash"), 120);
  }
  const ack = await send("act", { action, drone: color });
  if (!ack.ok) {
    toast(ack.error, "error");
    if (btn) {
      btn.classList.remove("shake");
      void btn.offsetWidth;
      btn.classList.add("shake");
    }
  }
}

function toast(text, kind = "") {
  const box = $("#toasts");
  if ([...box.children].some((t) => t.textContent === text)) return;
  const el = document.createElement("div");
  el.className = `toast ${kind}`;
  el.textContent = text;
  box.appendChild(el);
  while (box.children.length > 4) box.firstChild.remove();
  setTimeout(() => el.remove(), kind === "error" ? 2000 : 3300);
}

function onFx(fx) {
  if (fx.kind === "ping") {
    board.ping(fx.x, fx.y, fx.drone);
  } else if (fx.kind === "nudge" && fx.to === pid) {
    const flash = document.createElement("div");
    flash.className = "nudge-flash";
    flash.innerHTML = `<span>${esc(playerName(fx.from))} thinks it's your move</span>`;
    document.body.appendChild(flash);
    setTimeout(() => flash.remove(), 1500);
    if (navigator.vibrate) navigator.vibrate([60, 40, 60]);
  }
}

// ------------------------------------------------------------------ keyboard
document.addEventListener("keydown", (e) => {
  const typing = ["INPUT", "TEXTAREA"].includes(document.activeElement?.tagName);
  if (e.key === "Escape") {
    if (typing) return document.activeElement.blur();
    if (!$("#help-overlay").hidden) return ($("#help-overlay").hidden = true);
    const g = S.room?.game;
    if (g && g.status !== "running") {
      S.endDismissed = !S.endDismissed;
      $("#end-overlay").hidden = S.endDismissed;
    }
    return;
  }
  if (typing || e.metaKey || e.ctrlKey || e.altKey || S.view !== "game") return;
  const k = e.key.toLowerCase();
  if (KEYMAP[k]) {
    e.preventDefault();
    if (!e.repeat || KEYMAP[k].length === 1) act(KEYMAP[k]);
  } else if (/^[1-4]$/.test(k)) {
    select(DRONE_ORDER[Number(k) - 1]);
  } else if (k === "tab") {
    e.preventDefault();
    const live = S.room.game.drones.filter((d) => !d.boarded).map((d) => d.color);
    if (live.length) select(live[(live.indexOf(S.selected) + (e.shiftKey ? live.length - 1 : 1)) % live.length]);
  } else if (k === " ") {
    e.preventDefault();
    const d = S.room.game.drones.find((x) => x.color === S.selected);
    if (d && !d.boarded) send("ping", { x: d.x, y: d.y, drone: d.color });
  } else if (k === "c") {
    board.recenter();
  } else if (k === "h" || k === "?") {
    openHelp();
  } else if (k === "enter") {
    if (!$("#chat-form").hidden) {
      e.preventDefault();
      $("#side").classList.remove("collapsed");
      $("#chat-input").focus();
    }
  }
});

// ------------------------------------------------------------------ chrome
$("#recenter").addEventListener("click", () => board.recenter());
$("#toggle-side").addEventListener("click", () => {
  $("#side").classList.toggle("collapsed");
  layoutInsets();
});
if (window.innerWidth <= 820) $("#side").classList.add("collapsed");

let helpPainted = false;
function openHelp() {
  $("#help-overlay").hidden = false;
  if (helpPainted) return;
  helpPainted = true;
  const items = [
    ["drone", "cyan", "Drone: select it, then use your controls"],
    ["core", "magenta", "Data core: matching drone picks it up"],
    ["hatch", "amber", "Hatch: only the drone of its colour can Scan it"],
    ["pylon", null, "Pylon: +power, opens comms briefly"],
    ["gate", "lime", "Warp gate: Warp brings its drone here"],
    ["conduit", null, "Conduit: hop across a split module"],
    ["exit", null, "Shuttle airlock: board after the alarm"],
  ];
  $("#help-grid").innerHTML = items.map(([k, c, t]) => `<div><canvas data-kind="${k}" data-color="${c || ""}"></canvas><span>${t}</span></div>`).join("");
  $("#help-grid").querySelectorAll("canvas").forEach((cv) => paintLegend(cv, cv.dataset.kind, cv.dataset.color || undefined));
}
document.querySelectorAll("[data-open-help]").forEach((b) => b.addEventListener("click", openHelp));
document.querySelectorAll("[data-close-help]").forEach((b) => b.addEventListener("click", () => ($("#help-overlay").hidden = true)));

// ------------------------------------------------------------------ clocks
function tickClocks() {
  requestAnimationFrame(tickClocks);
  const g = S.room?.game;
  if (S.view !== "game" || !g) return;
  const running = g.status === "running";
  const left = running ? S.power.ms - (performance.now() - S.power.at) : g.power_ms;
  const time = fmt(left);
  const el = $("#power-time");
  if (el.textContent !== time) el.textContent = time;
  $("#power-bar").style.width = `${Math.max(0, Math.min(100, (left / S.power.peak) * 100))}%`;
  const power = $("#power");
  power.classList.toggle("low", running && left < 30000);
  power.classList.toggle("mid", running && left >= 30000 && left < 60000);
  const comms = $("#comms");
  const commsLeft = S.comms.ms - (performance.now() - S.comms.at);
  let html;
  if (g.mission.comms === "open") html = `${UI_ICONS.radio}Comms open all mission`;
  else if (running && commsLeft > 0) html = `${UI_ICONS.radio}Comms open · ${fmt(commsLeft)}`;
  else html = `${UI_ICONS.lock}Comms jammed`;
  if (comms.dataset.html !== html) {
    comms.dataset.html = html;
    comms.innerHTML = html;
    comms.classList.toggle("open", g.mission.comms === "open" || (running && commsLeft > 0));
    updateChatLock();
  }
}
requestAnimationFrame(tickClocks);
