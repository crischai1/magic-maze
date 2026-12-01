import { paintLegend } from "./board.js";
import { ACTION_ICONS, UI_ICONS } from "./icons.js";
import { getName, setName } from "./identity.js";

const $ = (s) => document.querySelector(s);
const nameInput = $("#name");
const codeInput = $("#code");
const errorBox = $("#entry-error");

nameInput.value = getName();
document.querySelectorAll("canvas[data-kind]").forEach((c) => paintLegend(c, c.dataset.kind, c.dataset.color));
document.querySelectorAll("[data-icon]").forEach((el) => (el.innerHTML = ACTION_ICONS[el.dataset.icon]));
document.querySelectorAll("[data-ui]").forEach((el) => (el.innerHTML = UI_ICONS[el.dataset.ui]));

const params = new URLSearchParams(location.search);
if (params.get("code")) codeInput.value = params.get("code").toUpperCase();

function showError(msg) {
  errorBox.textContent = msg;
  errorBox.hidden = !msg;
}

function requireName() {
  const name = nameInput.value.trim();
  if (!name) {
    nameInput.focus();
    showError("Pick a callsign first.");
    return null;
  }
  setName(name);
  return name;
}

codeInput.addEventListener("input", () => {
  codeInput.value = codeInput.value.toUpperCase().replace(/[^A-Z0-9]/g, "");
});
codeInput.addEventListener("keydown", (e) => {
  if (e.key === "Enter") {
    e.preventDefault();
    join();
  }
});

$("#entry").addEventListener("submit", async (e) => {
  e.preventDefault();
  if (!requireName()) return;
  const btn = $("#create");
  btn.disabled = true;
  try {
    const res = await fetch("/api/rooms", { method: "POST" });
    const { code } = await res.json();
    location.href = `/r/${code}`;
  } catch {
    showError("Couldn't reach the server. Try again.");
    btn.disabled = false;
  }
});

async function join() {
  if (!requireName()) return;
  const code = codeInput.value.trim().toUpperCase();
  if (code.length !== 4) {
    codeInput.focus();
    return showError("Room codes are 4 characters.");
  }
  const res = await fetch(`/api/rooms/${code}`);
  if (!res.ok) return showError(`No room called ${code}. Check the code with your host.`);
  location.href = `/r/${code}`;
}
$("#join").addEventListener("click", join);
