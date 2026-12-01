// Player identity. The id lives in sessionStorage, so each tab is its own player and
// a refresh keeps your seat. The callsign is remembered across tabs in localStorage.
function safe(fn, fallback) {
  try {
    return fn();
  } catch {
    return fallback;
  }
}

export function getPid() {
  let pid = safe(() => sessionStorage.getItem("hp.pid"), null);
  if (!pid) {
    pid = (crypto.randomUUID ? crypto.randomUUID() : String(Math.random()).slice(2) + Date.now()).replace(/-/g, "");
    safe(() => sessionStorage.setItem("hp.pid", pid));
  }
  return pid;
}

export function getName() {
  return safe(() => localStorage.getItem("hp.name"), "") || "";
}

export function setName(name) {
  safe(() => localStorage.setItem("hp.name", name));
}
