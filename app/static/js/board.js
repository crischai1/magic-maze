// Canvas renderer + pointer input for the station map. World units are cells.
import { DRONES, DRONE_ORDER } from "./icons.js";

export const SIZE = 4;
export const DIRS = { N: [0, -1], E: [1, 0], S: [0, 1], W: [-1, 0] };
export const OPP = { N: "S", S: "N", E: "W", W: "E" };
export const DOOR_SLOTS = { N: [1, 0], S: [1, 3], E: [3, 2], W: [0, 2] };

const C = {
  floor: "#101a34",
  floorAlt: "#13203f",
  floorStart: "#132450",
  floorBay: "#0f2a33",
  grid: "rgba(140,170,255,0.06)",
  wallShadow: "rgba(0,0,0,0.55)",
  wall: "#2b3c6c",
  wallTop: "#6f88d2",
  fog: "#0a1022",
  conduit: "#b9a6ff",
  pylon: "#ffe27a",
  exit: "#5dffa8",
  muted: "#4a5578",
};

const key = (x, y) => `${x},${y}`;
const mod = (n, m) => ((n % m) + m) % m;

// ---------------------------------------------------------------- glyphs
function hexPath(ctx, cx, cy, r) {
  ctx.beginPath();
  for (let i = 0; i < 6; i++) {
    const a = Math.PI / 6 + (i * Math.PI) / 3;
    ctx.lineTo(cx + r * Math.cos(a), cy + r * Math.sin(a));
  }
  ctx.closePath();
}

function boltPath(ctx, cx, cy, s) {
  ctx.beginPath();
  ctx.moveTo(cx + 0.06 * s, cy - 0.3 * s);
  ctx.lineTo(cx - 0.14 * s, cy + 0.04 * s);
  ctx.lineTo(cx + 0.0 * s, cy + 0.04 * s);
  ctx.lineTo(cx - 0.06 * s, cy + 0.3 * s);
  ctx.lineTo(cx + 0.14 * s, cy - 0.04 * s);
  ctx.lineTo(cx + 0.0 * s, cy - 0.04 * s);
  ctx.closePath();
}

function roundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.arcTo(x + w, y, x + w, y + h, r);
  ctx.arcTo(x + w, y + h, x, y + h, r);
  ctx.arcTo(x, y + h, x, y, r);
  ctx.arcTo(x, y, x + w, y, r);
  ctx.closePath();
}

/** Draw a cell feature centred in the unit square at (x, y). `glow` is a px blur factor. */
export function drawFeature(ctx, cell, x, y, t, opts) {
  const { glow = 10, escape = false } = opts || {};
  const cx = x + 0.5, cy = y + 0.5;
  const hex = cell.c ? DRONES[cell.c].hex : "#fff";
  ctx.save();
  switch (cell.f) {
    case "start": {
      ctx.strokeStyle = hex;
      ctx.globalAlpha = 0.35;
      ctx.lineWidth = 0.035;
      ctx.setLineDash([0.08, 0.06]);
      roundRect(ctx, x + 0.12, y + 0.12, 0.76, 0.76, 0.14);
      ctx.stroke();
      break;
    }
    case "core": {
      if (cell.u) {
        ctx.strokeStyle = hex;
        ctx.globalAlpha = 0.3;
        ctx.lineWidth = 0.035;
        hexPath(ctx, cx, cy, 0.22);
        ctx.stroke();
        break;
      }
      const bob = Math.sin(t * 2.4 + x) * 0.025;
      ctx.shadowColor = hex;
      ctx.shadowBlur = glow * 1.6;
      const g = ctx.createLinearGradient(cx, cy - 0.3, cx, cy + 0.3);
      g.addColorStop(0, "#ffffff");
      g.addColorStop(0.45, hex);
      g.addColorStop(1, hex);
      ctx.fillStyle = g;
      hexPath(ctx, cx, cy + bob, 0.25);
      ctx.fill();
      ctx.shadowBlur = 0;
      ctx.strokeStyle = "rgba(255,255,255,0.7)";
      ctx.lineWidth = 0.025;
      hexPath(ctx, cx, cy + bob, 0.13);
      ctx.stroke();
      break;
    }
    case "gate": {
      const on = !escape;
      ctx.strokeStyle = on ? hex : C.muted;
      ctx.lineWidth = 0.055;
      if (on) { ctx.shadowColor = hex; ctx.shadowBlur = glow; }
      ctx.beginPath();
      ctx.arc(cx, cy, 0.3, 0, Math.PI * 2);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.lineWidth = 0.04;
      ctx.setLineDash([0.12, 0.09]);
      ctx.lineDashOffset = on ? -t * 0.4 : 0;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.19, 0, Math.PI * 2);
      ctx.stroke();
      if (on) {
        ctx.globalAlpha = 0.25;
        ctx.fillStyle = hex;
        ctx.beginPath();
        ctx.arc(cx, cy, 0.3, 0, Math.PI * 2);
        ctx.fill();
      }
      break;
    }
    case "pylon": {
      const used = !!cell.u;
      ctx.fillStyle = used ? "#1a2442" : "rgba(255,226,122,0.12)";
      ctx.strokeStyle = used ? C.muted : "rgba(255,226,122,0.6)";
      ctx.lineWidth = 0.03;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.3, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      if (!used) { ctx.shadowColor = C.pylon; ctx.shadowBlur = glow * (1 + 0.4 * Math.sin(t * 4)); }
      ctx.fillStyle = used ? C.muted : C.pylon;
      boltPath(ctx, cx, cy, 1);
      ctx.fill();
      break;
    }
    case "conduit": {
      ctx.fillStyle = "#1b2550";
      ctx.strokeStyle = C.conduit;
      ctx.lineWidth = 0.045;
      ctx.shadowColor = C.conduit;
      ctx.shadowBlur = glow * 0.6;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.24, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.fillStyle = C.conduit;
      const p = (t * 0.8) % 1;
      ctx.globalAlpha = 1 - p;
      ctx.beginPath();
      ctx.arc(cx, cy, 0.05 + p * 0.16, 0, Math.PI * 2);
      ctx.fill();
      break;
    }
    case "exit": {
      const col = escape ? C.exit : C.muted;
      if (escape) { ctx.shadowColor = C.exit; ctx.shadowBlur = glow * (1.2 + 0.6 * Math.sin(t * 5)); }
      ctx.strokeStyle = col;
      ctx.lineWidth = 0.05;
      roundRect(ctx, x + 0.14, y + 0.14, 0.72, 0.72, 0.12);
      ctx.stroke();
      ctx.shadowBlur = 0;
      ctx.save();
      roundRect(ctx, x + 0.14, y + 0.14, 0.72, 0.72, 0.12);
      ctx.clip();
      ctx.globalAlpha = escape ? 0.28 : 0.14;
      ctx.fillStyle = col;
      for (let i = -2; i < 4; i++) {
        ctx.beginPath();
        ctx.moveTo(x + i * 0.24, y + 0.86);
        ctx.lineTo(x + i * 0.24 + 0.12, y + 0.86);
        ctx.lineTo(x + i * 0.24 + 0.84, y + 0.14);
        ctx.lineTo(x + i * 0.24 + 0.72, y + 0.14);
        ctx.fill();
      }
      ctx.restore();
      ctx.strokeStyle = col;
      ctx.lineWidth = 0.06;
      ctx.lineCap = "round";
      ctx.lineJoin = "round";
      const lift = escape ? Math.sin(t * 5) * 0.03 : 0;
      ctx.beginPath();
      ctx.moveTo(cx - 0.14, cy + 0.06 - lift);
      ctx.lineTo(cx, cy - 0.1 - lift);
      ctx.lineTo(cx + 0.14, cy + 0.06 - lift);
      ctx.stroke();
      break;
    }
  }
  ctx.restore();
}

export function drawDrone(ctx, color, cx, cy, t, opts) {
  const { glow = 10, core = false, selected = false, alpha = 1 } = opts || {};
  const hex = DRONES[color].hex;
  const bob = Math.sin(t * 3 + DRONE_ORDER.indexOf(color) * 1.7) * 0.03;
  ctx.save();
  ctx.globalAlpha = alpha;
  // shadow
  ctx.fillStyle = "rgba(0,0,0,0.45)";
  ctx.beginPath();
  ctx.ellipse(cx, cy + 0.27, 0.24 - bob, 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  const y = cy - 0.04 + bob;
  if (selected) {
    ctx.strokeStyle = hex;
    ctx.lineWidth = 0.04;
    ctx.setLineDash([0.14, 0.1]);
    ctx.lineDashOffset = -t * 0.5;
    ctx.beginPath();
    ctx.arc(cx, y, 0.42, 0, Math.PI * 2);
    ctx.stroke();
    ctx.setLineDash([]);
  }
  ctx.shadowColor = hex;
  ctx.shadowBlur = glow * 1.4;
  const g = ctx.createRadialGradient(cx - 0.09, y - 0.1, 0.02, cx, y, 0.32);
  g.addColorStop(0, "#ffffff");
  g.addColorStop(0.35, hex);
  g.addColorStop(1, shade(hex, -0.45));
  ctx.fillStyle = g;
  ctx.beginPath();
  ctx.arc(cx, y, 0.29, 0, Math.PI * 2);
  ctx.fill();
  ctx.shadowBlur = 0;
  // visor band
  ctx.fillStyle = "rgba(5,10,25,0.75)";
  ctx.beginPath();
  ctx.ellipse(cx, y + 0.02, 0.2, 0.08, 0, 0, Math.PI * 2);
  ctx.fill();
  ctx.fillStyle = "#fff";
  const look = Math.sin(t * 0.9 + cx) * 0.08;
  ctx.beginPath();
  ctx.arc(cx + look, y + 0.02, 0.035, 0, Math.PI * 2);
  ctx.fill();
  if (core) {
    const a = t * 2.2;
    const ox = cx + Math.cos(a) * 0.36, oy = y + Math.sin(a) * 0.16 - 0.05;
    ctx.shadowColor = hex;
    ctx.shadowBlur = glow;
    ctx.fillStyle = "#fff";
    ctx.beginPath();
    ctx.moveTo(ox, oy - 0.08);
    ctx.lineTo(ox + 0.06, oy);
    ctx.lineTo(ox, oy + 0.08);
    ctx.lineTo(ox - 0.06, oy);
    ctx.closePath();
    ctx.fill();
  }
  ctx.restore();
}

function shade(hex, amt) {
  const n = parseInt(hex.slice(1), 16);
  const f = (v) => Math.max(0, Math.min(255, Math.round(v + (amt < 0 ? v * amt : (255 - v) * amt))));
  return `rgb(${f(n >> 16)},${f((n >> 8) & 255)},${f(n & 255)})`;
}

/** Render a single legend tile into a small canvas (used on landing + help). */
export function paintLegend(canvas, kind, color) {
  const dpr = window.devicePixelRatio || 1;
  const px = canvas.clientWidth || 48;
  canvas.width = px * dpr;
  canvas.height = px * dpr;
  const ctx = canvas.getContext("2d");
  const s = px * dpr;
  const draw = (t) => {
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, s, s);
    ctx.setTransform(s, 0, 0, s, 0, 0);
    ctx.fillStyle = C.floorAlt;
    ctx.fillRect(0, 0, 1, 1);
    if (kind === "drone") drawDrone(ctx, color, 0.5, 0.52, t, { glow: 8 * dpr, core: true });
    else if (kind === "hatch") drawHatchGlyph(ctx, 0.5, 0.5, t, 1, color ? DRONES[color].hex : undefined);
    else drawFeature(ctx, { f: kind, c: color }, 0, 0, t, { glow: 8 * dpr, escape: kind === "exit" });
  };
  const loop = (ms) => {
    draw(ms / 1000);
    if (canvas.isConnected) requestAnimationFrame(loop);
  };
  requestAnimationFrame(loop);
}

function drawHatchGlyph(ctx, cx, cy, t, s, hex = "#8fb0ff") {
  ctx.save();
  ctx.strokeStyle = hex;
  ctx.lineWidth = 0.06 * s;
  ctx.lineCap = "round";
  ctx.lineJoin = "round";
  for (let i = 0; i < 3; i++) {
    const p = (t * 1.2 + i / 3) % 1;
    ctx.globalAlpha = Math.sin(p * Math.PI);
    const yy = cy + (0.25 - p * 0.5) * s;
    ctx.beginPath();
    ctx.moveTo(cx - 0.18 * s, yy + 0.09 * s);
    ctx.lineTo(cx, yy - 0.06 * s);
    ctx.lineTo(cx + 0.18 * s, yy + 0.09 * s);
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------- board
export class Board {
  constructor(canvas, handlers) {
    this.canvas = canvas;
    this.ctx = canvas.getContext("2d");
    this.h = handlers; // { onSelect(color), onAction(action, color), onPing(x, y) }
    this.game = null;
    this.selected = null;
    this.allowed = new Set();
    this.cam = { x: 2, y: 2, s: 60 };
    this.target = { x: 2, y: 2, s: 60 };
    this.autoFit = true;
    this.insets = { top: 90, right: 0, bottom: 200, left: 0 };
    this.render = new Map(); // color -> {x, y}
    this.pings = [];
    this.bursts = [];
    this.targets = new Map(); // "x,y" -> action
    this.hover = null;
    this.stars = Array.from({ length: 160 }, () => ({
      x: Math.random(), y: Math.random(), r: Math.random() * 1.2 + 0.2, a: Math.random() * 0.6 + 0.15,
    }));
    this._bindInput();
    this._frame = this._frame.bind(this);
    this._last = performance.now();
    requestAnimationFrame(this._frame);
  }

  // ------------------------------------------------------------ data
  setGame(game) {
    const firstTime = !this.game;
    const grew = !this.game || this.game.modules.length !== game.modules.length;
    this.game = game;
    this.cells = new Map();
    this.modules = new Map();
    for (const m of game.modules) {
      this.modules.set(key(m.mx, m.my), m);
      for (let r = 0; r < SIZE; r++)
        for (let c = 0; c < SIZE; c++) this.cells.set(key(m.mx * SIZE + c, m.my * SIZE + r), m.cells[r][c]);
    }
    for (const d of game.drones) {
      const prev = this.render.get(d.color);
      if (!prev || firstTime) {
        this.render.set(d.color, { x: d.x, y: d.y, a: d.boarded ? 0 : 1 });
      } else if (Math.abs(prev.x - d.x) + Math.abs(prev.y - d.y) > 1.5) {
        // warp / conduit: burst at both ends and snap
        this.bursts.push({ x: prev.x + 0.5, y: prev.y + 0.5, t0: performance.now(), color: d.color });
        this.bursts.push({ x: d.x + 0.5, y: d.y + 0.5, t0: performance.now(), color: d.color });
        prev.x = d.x;
        prev.y = d.y;
      }
    }
    if (grew) this.autoFit = true;
    this._computeTargets();
  }

  setSelected(color) {
    this.selected = color;
    this._computeTargets();
  }

  setAllowed(set) {
    this.allowed = set;
    this._computeTargets();
  }

  setInsets(insets) {
    Object.assign(this.insets, insets);
  }

  recenter() {
    this.autoFit = true;
  }

  ping(x, y, color) {
    this.pings.push({ x: x + 0.5, y: y + 0.5, t0: performance.now(), color });
  }

  cell(x, y) {
    return this.cells?.get(key(x, y));
  }

  droneAt(x, y) {
    return this.game?.drones.find((d) => !d.boarded && d.x === x && d.y === y);
  }

  canStep(x, y, side) {
    const a = this.cell(x, y);
    if (!a || !a.o.includes(side)) return false;
    const [dx, dy] = DIRS[side];
    const b = this.cell(x + dx, y + dy);
    return !!b && b.o.includes(OPP[side]);
  }

  hatchColor(x, y) {
    const side = this.hatchSide(x, y);
    const m = this.modules?.get(key(Math.floor(x / SIZE), Math.floor(y / SIZE)));
    return side && m ? m.dc?.[side] : null;
  }

  hatchSide(x, y) {
    const m = this.modules?.get(key(Math.floor(x / SIZE), Math.floor(y / SIZE)));
    if (!m) return null;
    for (const side of m.doors) {
      const [c, r] = DOOR_SLOTS[side];
      if (c === mod(x, SIZE) && r === mod(y, SIZE)) {
        const [dx, dy] = DIRS[side];
        if (!this.modules.has(key(m.mx + dx, m.my + dy))) return side;
      }
    }
    return null;
  }

  hatches() {
    const out = [];
    for (const m of this.game?.modules || []) {
      for (const side of m.doors) {
        const [dx, dy] = DIRS[side];
        if (!this.modules.has(key(m.mx + dx, m.my + dy))) {
          const [c, r] = DOOR_SLOTS[side];
          out.push({ x: m.mx * SIZE + c, y: m.my * SIZE + r, side, color: m.dc?.[side], slot: [m.mx + dx, m.my + dy] });
        }
      }
    }
    return out;
  }

  findFeature(f, color) {
    for (const [k, cell] of this.cells || []) {
      if (cell.f === f && (!color || cell.c === color)) return k.split(",").map(Number);
    }
    return null;
  }

  visibleModules() {
    if (!this.game?.mission.fog || this.game.status !== "running") return null;
    const vis = new Set();
    for (const d of this.game.drones) {
      if (d.boarded) continue;
      const mx = Math.floor(d.x / SIZE), my = Math.floor(d.y / SIZE);
      vis.add(key(mx, my));
      for (const [dx, dy] of Object.values(DIRS)) vis.add(key(mx + dx, my + dy));
    }
    return vis;
  }

  /** Work out which cells are one click away for the selected drone. */
  _computeTargets() {
    this.targets = new Map();
    this.scanSlot = null;
    this.lockedSlot = null;
    const g = this.game;
    if (!g || g.status !== "running" || !this.selected) return;
    const d = g.drones.find((x) => x.color === this.selected);
    if (!d || d.boarded) return;
    for (const side of ["N", "E", "S", "W"]) {
      if (!this.allowed.has(side) || !this.canStep(d.x, d.y, side)) continue;
      const [dx, dy] = DIRS[side];
      if (this.droneAt(d.x + dx, d.y + dy)) continue;
      this.targets.set(key(d.x + dx, d.y + dy), side);
    }
    const here = this.cell(d.x, d.y);
    if (this.allowed.has("conduit") && here?.f === "conduit") {
      const mx = Math.floor(d.x / SIZE), my = Math.floor(d.y / SIZE);
      const tx = mx * SIZE + here.l[0], ty = my * SIZE + here.l[1];
      if (!this.droneAt(tx, ty)) this.targets.set(key(tx, ty), "conduit");
    }
    if (this.allowed.has("warp") && g.phase === "salvage") {
      const gate = this.findFeature("gate", d.color);
      if (gate && !(gate[0] === d.x && gate[1] === d.y) && !this.droneAt(...gate)) {
        this.targets.set(key(...gate), "warp");
      }
    }
    this.lockedSlot = null;
    if (this.allowed.has("scan") && g.deck_left > 0) {
      const side = this.hatchSide(d.x, d.y);
      const keyed = this.hatchColor(d.x, d.y);
      if (side && keyed !== d.color) {
        const [dx, dy] = DIRS[side];
        this.lockedSlot = { slot: [Math.floor(d.x / SIZE) + dx, Math.floor(d.y / SIZE) + dy], color: keyed };
      } else if (side) {
        const [dx, dy] = DIRS[side];
        this.scanSlot = [Math.floor(d.x / SIZE) + dx, Math.floor(d.y / SIZE) + dy];
      }
    }
  }

  // ------------------------------------------------------------ input
  _toWorld(px, py) {
    const rect = this.canvas.getBoundingClientRect();
    const sx = px - rect.left, sy = py - rect.top;
    return {
      x: (sx - rect.width / 2) / this.cam.s + this.cam.x,
      y: (sy - rect.height / 2) / this.cam.s + this.cam.y,
    };
  }

  _bindInput() {
    const cv = this.canvas;
    const pointers = new Map();
    let drag = null;
    let pinch = null;
    let longPress = null;

    cv.addEventListener("contextmenu", (e) => {
      e.preventDefault();
      const w = this._toWorld(e.clientX, e.clientY);
      this.h.onPing?.(Math.floor(w.x), Math.floor(w.y));
    });

    cv.addEventListener("pointerdown", (e) => {
      if (e.button === 2) return;
      cv.setPointerCapture(e.pointerId);
      pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pointers.size === 1) {
        drag = { x: e.clientX, y: e.clientY, cx: this.cam.x, cy: this.cam.y, moved: false };
        if (e.pointerType === "touch") {
          longPress = setTimeout(() => {
            const w = this._toWorld(e.clientX, e.clientY);
            this.h.onPing?.(Math.floor(w.x), Math.floor(w.y));
            drag = null;
            if (navigator.vibrate) navigator.vibrate(20);
          }, 550);
        }
      } else if (pointers.size === 2) {
        clearTimeout(longPress);
        const [a, b] = [...pointers.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: this.cam.s };
        drag = null;
      }
    });

    cv.addEventListener("pointermove", (e) => {
      if (pointers.has(e.pointerId)) pointers.set(e.pointerId, { x: e.clientX, y: e.clientY });
      if (pinch && pointers.size === 2) {
        const [a, b] = [...pointers.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        this._zoomTo(pinch.s * (d / pinch.d), (a.x + b.x) / 2, (a.y + b.y) / 2);
        return;
      }
      if (drag) {
        const dx = e.clientX - drag.x, dy = e.clientY - drag.y;
        if (!drag.moved && Math.hypot(dx, dy) > 6) {
          drag.moved = true;
          clearTimeout(longPress);
          cv.classList.add("dragging");
          this.autoFit = false;
        }
        if (drag.moved) {
          this.cam.x = this.target.x = drag.cx - dx / this.cam.s;
          this.cam.y = this.target.y = drag.cy - dy / this.cam.s;
        }
        return;
      }
      const w = this._toWorld(e.clientX, e.clientY);
      this.hover = [Math.floor(w.x), Math.floor(w.y)];
      cv.classList.toggle("pointer", this._clickable(...this.hover));
    });

    const end = (e) => {
      clearTimeout(longPress);
      const wasDrag = drag?.moved;
      const wasTap = drag && !drag.moved && pointers.size === 1;
      pointers.delete(e.pointerId);
      if (pointers.size < 2) pinch = null;
      cv.classList.remove("dragging");
      if (wasTap && e.type === "pointerup") {
        const w = this._toWorld(e.clientX, e.clientY);
        this._click(Math.floor(w.x), Math.floor(w.y));
      }
      if (pointers.size === 0 || wasDrag) drag = null;
    };
    cv.addEventListener("pointerup", end);
    cv.addEventListener("pointercancel", end);
    cv.addEventListener("pointerleave", () => { this.hover = null; });

    cv.addEventListener("wheel", (e) => {
      e.preventDefault();
      const factor = Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015));
      this._zoomTo(this.cam.s * factor, e.clientX, e.clientY);
    }, { passive: false });
  }

  _zoomTo(s, px, py) {
    s = Math.max(14, Math.min(140, s));
    const before = this._toWorld(px, py);
    this.cam.s = this.target.s = s;
    const after = this._toWorld(px, py);
    this.cam.x = this.target.x = this.cam.x + before.x - after.x;
    this.cam.y = this.target.y = this.cam.y + before.y - after.y;
    this.autoFit = false;
  }

  _clickable(x, y) {
    if (this.droneAt(x, y)) return true;
    if (this.targets.has(key(x, y))) return true;
    if (this.scanSlot && Math.floor(x / SIZE) === this.scanSlot[0] && Math.floor(y / SIZE) === this.scanSlot[1]) return true;
    return false;
  }

  _click(x, y) {
    if (!this.game) return;
    const action = this.targets.get(key(x, y));
    if (action) return this.h.onAction?.(action, this.selected);
    const d = this.droneAt(x, y);
    if (d) return this.h.onSelect?.(d.color);
    if (this.scanSlot && Math.floor(x / SIZE) === this.scanSlot[0] && Math.floor(y / SIZE) === this.scanSlot[1]) {
      return this.h.onAction?.("scan", this.selected);
    }
  }

  // ------------------------------------------------------------ camera
  _fit(w, h) {
    const ms = this.game?.modules || [];
    if (!ms.length) return;
    let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
    for (const m of ms) {
      x0 = Math.min(x0, m.mx * SIZE); y0 = Math.min(y0, m.my * SIZE);
      x1 = Math.max(x1, m.mx * SIZE + SIZE); y1 = Math.max(y1, m.my * SIZE + SIZE);
    }
    const pad = 1.2;
    x0 -= pad; y0 -= pad; x1 += pad; y1 += pad;
    const { top, right, bottom, left } = this.insets;
    const vw = Math.max(120, w - left - right), vh = Math.max(120, h - top - bottom);
    const s = Math.max(16, Math.min(84, Math.min(vw / (x1 - x0), vh / (y1 - y0))));
    // centre the bounds inside the inset viewport
    const cx = (x0 + x1) / 2 - (left - right) / 2 / s;
    const cy = (y0 + y1) / 2 - (top - bottom) / 2 / s;
    this.target = { x: cx, y: cy, s };
  }

  // ------------------------------------------------------------ frame
  _frame(now) {
    requestAnimationFrame(this._frame);
    const dt = Math.min(0.05, (now - this._last) / 1000);
    this._last = now;
    const t = now / 1000;
    const cv = this.canvas;
    const dpr = window.devicePixelRatio || 1;
    const w = cv.clientWidth, h = cv.clientHeight;
    if (!w || !h) return;
    if (cv.width !== Math.round(w * dpr) || cv.height !== Math.round(h * dpr)) {
      cv.width = Math.round(w * dpr);
      cv.height = Math.round(h * dpr);
    }
    if (this.autoFit) this._fit(w, h);
    const k = 1 - Math.exp(-dt * 6);
    this.cam.x += (this.target.x - this.cam.x) * k;
    this.cam.y += (this.target.y - this.cam.y) * k;
    this.cam.s += (this.target.s - this.cam.s) * k;

    const ctx = this.ctx;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    this._drawBackdrop(ctx, w, h);
    if (!this.game) return;

    const s = this.cam.s;
    ctx.setTransform(dpr * s, 0, 0, dpr * s, dpr * (w / 2 - this.cam.x * s), dpr * (h / 2 - this.cam.y * s));
    const glow = 0.22 * s * dpr; // shadowBlur is in device px, unaffected by the transform
    const g = this.game;
    const escape = g.phase === "escape";
    const vis = this.visibleModules();

    this._drawSlots(ctx, t);
    for (const m of g.modules) {
      const hidden = vis && !vis.has(key(m.mx, m.my));
      this._drawModule(ctx, m, t, glow, escape, hidden);
    }
    this._drawHatches(ctx, t, vis);
    this._drawConduitLinks(ctx, t, vis);
    this._drawTargets(ctx, t);

    for (const d of g.drones) {
      const r = this.render.get(d.color);
      if (!r) continue;
      const kk = 1 - Math.exp(-dt * 22);
      r.x += (d.x - r.x) * kk;
      r.y += (d.y - r.y) * kk;
      r.a += ((d.boarded ? 0 : 1) - r.a) * (1 - Math.exp(-dt * 5));
      if (r.a < 0.02) continue;
      drawDrone(ctx, d.color, r.x + 0.5, r.y + 0.5, t, {
        glow, core: d.core, selected: d.color === this.selected && !d.boarded, alpha: r.a,
      });
    }
    this._drawHatchLabel(ctx);
    this._drawFx(ctx, now);
  }

  _drawBackdrop(ctx, w, h) {
    const g = ctx.createRadialGradient(w * 0.5, h * 0.4, 0, w * 0.5, h * 0.5, Math.max(w, h) * 0.8);
    g.addColorStop(0, "#0d1630");
    g.addColorStop(1, "#05080f");
    ctx.fillStyle = g;
    ctx.fillRect(0, 0, w, h);
    const px = this.cam.x * 2, py = this.cam.y * 2;
    for (const st of this.stars) {
      const x = mod(st.x * w - px, w), y = mod(st.y * h - py, h);
      ctx.globalAlpha = st.a;
      ctx.fillStyle = "#cfd9ff";
      ctx.fillRect(x, y, st.r, st.r);
    }
    ctx.globalAlpha = 1;
  }

  _drawSlots(ctx, t) {
    if (!this.game || this.game.deck_left <= 0 || this.game.status !== "running") return;
    const seen = new Set();
    for (const hch of this.hatches()) {
      const k2 = key(...hch.slot);
      if (seen.has(k2)) continue;
      seen.add(k2);
      const [mx, my] = hch.slot;
      const active = this.scanSlot && this.scanSlot[0] === mx && this.scanSlot[1] === my;
      ctx.save();
      ctx.strokeStyle = active ? "#8fb0ff" : "rgba(143,176,255,0.18)";
      ctx.lineWidth = active ? 0.06 : 0.04;
      ctx.setLineDash([0.25, 0.2]);
      ctx.lineDashOffset = active ? -t * 0.8 : 0;
      roundRect(ctx, mx * SIZE + 0.15, my * SIZE + 0.15, SIZE - 0.3, SIZE - 0.3, 0.3);
      ctx.stroke();
      if (active) {
        ctx.fillStyle = `rgba(125,155,255,${0.08 + 0.05 * Math.sin(t * 4)})`;
        ctx.fill();
      }
      ctx.restore();
    }
  }

  _drawModule(ctx, m, t, glow, escape, hidden) {
    const ox = m.mx * SIZE, oy = m.my * SIZE;
    ctx.save();
    // drop shadow / depth
    ctx.fillStyle = "rgba(0,0,0,0.5)";
    roundRect(ctx, ox + 0.06, oy + 0.18, SIZE - 0.12, SIZE - 0.08, 0.22);
    ctx.fill();
    if (hidden) {
      ctx.fillStyle = C.fog;
      roundRect(ctx, ox + 0.04, oy + 0.04, SIZE - 0.08, SIZE - 0.08, 0.22);
      ctx.fill();
      ctx.strokeStyle = "rgba(140,170,255,0.1)";
      ctx.lineWidth = 0.04;
      ctx.stroke();
      ctx.fillStyle = "rgba(140,170,255,0.18)";
      ctx.font = "700 1.2px 'Space Grotesk', sans-serif";
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText("?", ox + SIZE / 2, oy + SIZE / 2);
      ctx.restore();
      return;
    }
    const base = m.kind === "start" ? C.floorStart : m.kind === "bay" ? C.floorBay : C.floor;
    ctx.fillStyle = base;
    roundRect(ctx, ox + 0.04, oy + 0.04, SIZE - 0.08, SIZE - 0.08, 0.22);
    ctx.fill();
    ctx.save();
    ctx.clip();
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        if ((r + c) % 2) {
          ctx.fillStyle = "rgba(255,255,255,0.025)";
          ctx.fillRect(ox + c, oy + r, 1, 1);
        }
      }
    ctx.strokeStyle = C.grid;
    ctx.lineWidth = 0.02;
    ctx.beginPath();
    for (let i = 1; i < SIZE; i++) {
      ctx.moveTo(ox + i, oy); ctx.lineTo(ox + i, oy + SIZE);
      ctx.moveTo(ox, oy + i); ctx.lineTo(ox + SIZE, oy + i);
    }
    ctx.stroke();
    // hover highlight
    if (this.hover) {
      const [hx, hy] = this.hover;
      if (hx >= ox && hx < ox + SIZE && hy >= oy && hy < oy + SIZE) {
        ctx.fillStyle = "rgba(255,255,255,0.05)";
        ctx.fillRect(hx, hy, 1, 1);
      }
    }
    ctx.restore();
    const edge = m.kind === "start" ? "rgba(125,155,255,0.45)" : m.kind === "bay" ? "rgba(93,255,168,0.4)" : "rgba(140,170,255,0.16)";
    ctx.strokeStyle = edge;
    ctx.lineWidth = 0.04;
    roundRect(ctx, ox + 0.04, oy + 0.04, SIZE - 0.08, SIZE - 0.08, 0.22);
    ctx.stroke();

    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        const cell = m.cells[r][c];
        if (cell.f) drawFeature(ctx, cell, ox + c, oy + r, t, { glow, escape });
      }

    // walls: collect segments once, then draw in three passes for a bevelled look
    const segs = [];
    for (let r = 0; r < SIZE; r++)
      for (let c = 0; c < SIZE; c++) {
        const o = m.cells[r][c].o;
        const x = ox + c, y = oy + r;
        if (!o.includes("N")) segs.push([x, y, x + 1, y]);
        if (!o.includes("W")) segs.push([x, y, x, y + 1]);
        if (c === SIZE - 1 && !o.includes("E")) segs.push([x + 1, y, x + 1, y + 1]);
        if (r === SIZE - 1 && !o.includes("S")) segs.push([x, y + 1, x + 1, y + 1]);
      }
    const pass = (style, width, dy) => {
      ctx.strokeStyle = style;
      ctx.lineWidth = width;
      ctx.lineCap = "round";
      ctx.beginPath();
      for (const [x0, y0, x1, y1] of segs) {
        ctx.moveTo(x0, y0 + dy);
        ctx.lineTo(x1, y1 + dy);
      }
      ctx.stroke();
    };
    pass(C.wallShadow, 0.2, 0.09);
    pass(C.wall, 0.16, 0.02);
    pass(C.wallTop, 0.06, -0.03);
    ctx.restore();
  }

  _drawHatches(ctx, t, vis) {
    const sealed = !this.game || this.game.deck_left <= 0;
    for (const hch of this.hatches()) {
      const mx = Math.floor(hch.x / SIZE), my = Math.floor(hch.y / SIZE);
      if (vis && !vis.has(key(mx, my))) continue;
      const [dx, dy] = DIRS[hch.side];
      const cx = hch.x + 0.5 + dx * 0.5, cy = hch.y + 0.5 + dy * 0.5;
      ctx.save();
      ctx.translate(cx, cy);
      ctx.rotate(Math.atan2(dy, dx) + Math.PI / 2);
      if (sealed) {
        ctx.strokeStyle = C.muted;
        ctx.lineWidth = 0.14;
        ctx.lineCap = "round";
        ctx.beginPath();
        ctx.moveTo(-0.4, 0);
        ctx.lineTo(0.4, 0);
        ctx.stroke();
      } else {
        const hex = hch.color ? DRONES[hch.color].hex : "#8fb0ff";
        ctx.fillStyle = hex;
        ctx.globalAlpha = 0.85;
        ctx.shadowColor = hex;
        ctx.shadowBlur = 0.25 * this.cam.s * (window.devicePixelRatio || 1);
        ctx.fillRect(-0.42, -0.07, 0.84, 0.14);
        ctx.shadowBlur = 0;
        ctx.globalAlpha = 1;
        drawHatchGlyph(ctx, 0, -0.45, t, 0.9, hex);
      }
      ctx.restore();
    }
  }

  _drawHatchLabel(ctx) {
    const d = this.game?.drones.find((x) => x.color === this.selected);
    if (!d || d.boarded || (!this.scanSlot && !this.lockedSlot)) return;
    const side = this.hatchSide(d.x, d.y);
    if (!side) return;
    const [dx, dy] = DIRS[side];
    const text = this.scanSlot ? "Click to scan" : `Only ${DRONES[this.lockedSlot.color].name} can scan`;
    const hex = this.scanSlot ? "#dfe6ff" : DRONES[this.lockedSlot.color].hex;
    // place it just outside the hatch, then draw in screen pixels so text measures correctly
    const wx = d.x + 0.5 + dx * 1.6, wy = d.y + 0.5 + dy * 1.6 - (dy === 0 ? 0.6 : 0);
    const dpr = window.devicePixelRatio || 1;
    const cw = this.canvas.clientWidth, ch = this.canvas.clientHeight;
    const sx = (wx - this.cam.x) * this.cam.s + cw / 2, sy = (wy - this.cam.y) * this.cam.s + ch / 2;
    ctx.save();
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.font = "600 12px 'Space Grotesk', sans-serif";
    ctx.textAlign = "center";
    ctx.textBaseline = "middle";
    const w = ctx.measureText(text).width + 20;
    ctx.fillStyle = "rgba(8,12,26,0.9)";
    roundRect(ctx, sx - w / 2, sy - 13, w, 26, 8);
    ctx.fill();
    ctx.strokeStyle = hex;
    ctx.lineWidth = 1;
    ctx.stroke();
    ctx.fillStyle = hex;
    ctx.fillText(text, sx, sy + 1);
    ctx.restore();
  }

  _drawConduitLinks(ctx, t, vis) {
    ctx.save();
    ctx.strokeStyle = "rgba(185,166,255,0.45)";
    ctx.lineWidth = 0.05;
    ctx.setLineDash([0.1, 0.12]);
    ctx.lineDashOffset = -t * 0.5;
    for (const m of this.game.modules) {
      if (vis && !vis.has(key(m.mx, m.my))) continue;
      for (let r = 0; r < SIZE; r++)
        for (let c = 0; c < SIZE; c++) {
          const cell = m.cells[r][c];
          if (cell.f !== "conduit") continue;
          const [lc, lr] = cell.l;
          if (lr * SIZE + lc < r * SIZE + c) continue; // draw each pair once
          const x0 = m.mx * SIZE + c + 0.5, y0 = m.my * SIZE + r + 0.5;
          const x1 = m.mx * SIZE + lc + 0.5, y1 = m.my * SIZE + lr + 0.5;
          const mxp = (x0 + x1) / 2 + (y1 - y0) * 0.25, myp = (y0 + y1) / 2 - (x1 - x0) * 0.25;
          ctx.beginPath();
          ctx.moveTo(x0, y0);
          ctx.quadraticCurveTo(mxp, myp, x1, y1);
          ctx.stroke();
        }
    }
    ctx.restore();
  }

  _drawTargets(ctx, t) {
    if (!this.selected || !this.targets.size) return;
    const hex = DRONES[this.selected].hex;
    const d = this.game.drones.find((x) => x.color === this.selected);
    ctx.save();
    for (const [k, action] of this.targets) {
      const [x, y] = k.split(",").map(Number);
      const hov = this.hover && this.hover[0] === x && this.hover[1] === y;
      ctx.globalAlpha = hov ? 0.4 : 0.16 + 0.06 * Math.sin(t * 5);
      ctx.fillStyle = hex;
      roundRect(ctx, x + 0.08, y + 0.08, 0.84, 0.84, 0.16);
      ctx.fill();
      ctx.globalAlpha = 0.9;
      ctx.strokeStyle = hex;
      ctx.lineWidth = 0.035;
      ctx.stroke();
      if (action === "warp" || action === "conduit") {
        ctx.setLineDash([0.12, 0.12]);
        ctx.lineDashOffset = -t;
        ctx.globalAlpha = 0.5;
        ctx.beginPath();
        ctx.moveTo(d.x + 0.5, d.y + 0.5);
        ctx.lineTo(x + 0.5, y + 0.5);
        ctx.stroke();
        ctx.setLineDash([]);
        ctx.globalAlpha = 1;
        ctx.fillStyle = "#fff";
        ctx.font = "700 0.22px 'Space Grotesk', sans-serif";
        ctx.textAlign = "center";
        ctx.fillText(action.toUpperCase(), x + 0.5, y + 0.2);
      }
    }
    ctx.restore();
  }

  _drawFx(ctx, now) {
    this.pings = this.pings.filter((p) => now - p.t0 < 2200);
    for (const p of this.pings) {
      const age = (now - p.t0) / 1000;
      const hex = p.color ? DRONES[p.color].hex : "#ffffff";
      ctx.save();
      for (let i = 0; i < 3; i++) {
        const a = age - i * 0.25;
        if (a < 0 || a > 1.2) continue;
        ctx.globalAlpha = 1 - a / 1.2;
        ctx.strokeStyle = hex;
        ctx.lineWidth = 0.06;
        ctx.beginPath();
        ctx.arc(p.x, p.y, 0.2 + a * 1.1, 0, Math.PI * 2);
        ctx.stroke();
      }
      // pin
      ctx.globalAlpha = Math.min(1, (2.2 - age) * 2);
      const bounce = Math.abs(Math.sin(age * 6)) * 0.15 * Math.max(0, 1 - age);
      ctx.fillStyle = hex;
      ctx.beginPath();
      ctx.moveTo(p.x, p.y - bounce);
      ctx.arc(p.x, p.y - 0.55 - bounce, 0.2, Math.PI * 0.8, Math.PI * 0.2);
      ctx.closePath();
      ctx.fill();
      ctx.fillStyle = "#0a0f1f";
      ctx.beginPath();
      ctx.arc(p.x, p.y - 0.55 - bounce, 0.08, 0, Math.PI * 2);
      ctx.fill();
      ctx.restore();
    }
    this.bursts = this.bursts.filter((b) => now - b.t0 < 600);
    for (const b of this.bursts) {
      const a = (now - b.t0) / 600;
      ctx.save();
      ctx.globalAlpha = 1 - a;
      ctx.strokeStyle = DRONES[b.color].hex;
      ctx.lineWidth = 0.08 * (1 - a);
      ctx.beginPath();
      ctx.arc(b.x, b.y, 0.2 + a * 0.7, 0, Math.PI * 2);
      ctx.stroke();
      ctx.restore();
    }
  }
}
