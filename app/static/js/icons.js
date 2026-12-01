// Inline SVG icons shared by the landing page, lobby and HUD.
const svg = (body, extra = "") =>
  `<svg viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="2" stroke-linecap="round" stroke-linejoin="round" aria-hidden="true" ${extra}>${body}</svg>`;

const arrow = (rot) =>
  svg(`<g transform="rotate(${rot} 12 12)"><path d="M12 19V5"/><path d="m5 12 7-7 7 7"/></g>`);

export const ACTION_ICONS = {
  N: arrow(0),
  E: arrow(90),
  S: arrow(180),
  W: arrow(270),
  scan: svg(`<circle cx="12" cy="12" r="9" opacity=".45"/><circle cx="12" cy="12" r="5" opacity=".7"/><path d="M12 12 19 5"/><circle cx="12" cy="12" r="1.4" fill="currentColor"/>`),
  conduit: svg(`<circle cx="6" cy="6" r="3"/><circle cx="18" cy="18" r="3"/><path d="M8.5 8.5c3 0 7 3 7 7"/><path d="M15.5 12.5v3h-3" />`),
  warp: svg(`<path d="M12 3a9 9 0 1 0 9 9"/><path d="M12 7a5 5 0 1 0 5 5"/><path d="M12 11a1 1 0 1 0 1 1"/><path d="M21 3l-4 4"/><path d="M21 3h-4M21 3v4"/>`),
};

export const ACTION_LABELS = {
  N: "North", E: "East", S: "South", W: "West",
  scan: "Scan", conduit: "Conduit", warp: "Warp",
};

export const ACTION_KEYS = {
  N: "W", E: "D", S: "S", W: "A", scan: "E", conduit: "Q", warp: "R",
};

export const ACTION_HELP = {
  N: "Move a drone one square north.",
  E: "Move a drone one square east.",
  S: "Move a drone one square south.",
  W: "Move a drone one square west.",
  scan: "From a hatch of the drone's own colour, reveal the next module.",
  conduit: "Ride a conduit to its twin across a sealed wall.",
  warp: "Jump a drone to the warp gate of its own colour (until the alarm).",
};

export const UI_ICONS = {
  crown: svg(`<path d="m3 8 4 4 5-7 5 7 4-4-2 11H5z"/>`),
  copy: svg(`<rect x="9" y="9" width="11" height="11" rx="2"/><path d="M5 15V5a2 2 0 0 1 2-2h10"/>`),
  check: svg(`<path d="m5 12 5 5 9-10"/>`),
  lock: svg(`<rect x="5" y="11" width="14" height="10" rx="2"/><path d="M8 11V7a4 4 0 0 1 8 0v4"/>`),
  radio: svg(`<circle cx="12" cy="12" r="2"/><path d="M16.2 7.8a6 6 0 0 1 0 8.4M7.8 16.2a6 6 0 0 1 0-8.4M19 5a10 10 0 0 1 0 14M5 19A10 10 0 0 1 5 5"/>`),
  bolt: svg(`<path d="M13 2 4 14h7l-1 8 9-12h-7z"/>`),
  bell: svg(`<path d="M6 8a6 6 0 0 1 12 0c0 7 3 9 3 9H3s3-2 3-9"/><path d="M10.3 21a1.9 1.9 0 0 0 3.4 0"/>`),
  target: svg(`<circle cx="12" cy="12" r="9"/><circle cx="12" cy="12" r="4"/><path d="M12 1v4M12 19v4M1 12h4M19 12h4"/>`),
  help: svg(`<circle cx="12" cy="12" r="10"/><path d="M9.1 9a3 3 0 0 1 5.8 1c0 2-3 3-3 3"/><path d="M12 17h.01"/>`),
  send: svg(`<path d="m22 2-7 20-4-9-9-4z"/><path d="M22 2 11 13"/>`),
  users: svg(`<path d="M16 21v-2a4 4 0 0 0-4-4H6a4 4 0 0 0-4 4v2"/><circle cx="9" cy="7" r="4"/><path d="M22 21v-2a4 4 0 0 0-3-3.9M16 3.1a4 4 0 0 1 0 7.8"/>`),
  close: svg(`<path d="M18 6 6 18M6 6l12 12"/>`),
  panel: svg(`<rect x="3" y="3" width="18" height="18" rx="2"/><path d="M15 3v18"/>`),
  door: svg(`<path d="M3 21h18"/><path d="M6 21V4a1 1 0 0 1 1-1h10a1 1 0 0 1 1 1v17"/><path d="M14 12h.01"/>`),
};

export const DRONES = {
  cyan: { name: "Vega", hex: "#35e0ff" },
  magenta: { name: "Rho", hex: "#ff4fd8" },
  lime: { name: "Kite", hex: "#9dff4a" },
  amber: { name: "Ember", hex: "#ffb63d" },
};
export const DRONE_ORDER = ["cyan", "magenta", "lime", "amber"];
