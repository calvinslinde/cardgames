// Tiny DOM + utility helpers shared across the app.

export const app = () => document.getElementById("app");

// Create an element. `attrs` supports className, html, text, dataset, on{Event}, and plain attrs.
export function el(tag, attrs = {}, children = []) {
  const node = document.createElement(tag);
  for (const [k, v] of Object.entries(attrs)) {
    if (v == null || v === false) continue;
    if (k === "className") node.className = v;
    else if (k === "html") node.innerHTML = v;
    else if (k === "text") node.textContent = v;
    else if (k === "dataset") Object.assign(node.dataset, v);
    else if (k.startsWith("on") && typeof v === "function") {
      node.addEventListener(k.slice(2).toLowerCase(), v);
    } else node.setAttribute(k, v);
  }
  for (const c of [].concat(children)) {
    if (c == null) continue;
    node.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
  }
  return node;
}

// Replace the app contents with the given node(s).
//
// Every interaction in this app re-mounts the whole screen, so this function
// decides whether that feels like navigation or like a glitch. Two fixes here:
//
//  1. The scroll reset used to run in a setTimeout(…, 20), so the new content
//     painted at your old offset and then yanked to the top a frame later.
//     It is synchronous now, so there is no visible jump.
//  2. Re-rendering the SAME screen (selecting a card, casting a vote, toggling
//     an option) no longer replays the entrance animation or scrolls to the
//     top — it keeps you exactly where you were. Only real navigation animates.
let lastScreenSig = "";

// Which kind of screen this is, from what is on it, so the stylesheet can lay it out differently when the phone is held sideways
// (the table on one side, the controls or scores on the other). Set as data-screen on the page container.
function tagScreen(wrap) {
  const kids = [...wrap.children];
  const has = (c) => kids.some((k) => k.classList && k.classList.contains(c));
  const inside = (sel) => kids.some((k) => k.querySelector && (k.matches(sel) || k.querySelector(sel)));
  let kind = "";
  if (has("brand")) kind = "home";
  else if (has("yz-card-wrap")) kind = "yahtzee";
  else if (has("fk-standings")) kind = "farkle";
  else if (has("ld-players")) kind = "liars";
  else if (has("ct-scores") || has("ct") || has("ct-teams")) kind = "cardtable";
  else if (has("ck-wrap") || has("cb-wrap") || has("mk-wrap") || has("cbk-board") || has("sb-wrap") || has("dm-table") || has("bg-wrap") || has("db-wrap")) kind = "boardgame";
  else if (has("hand")) kind = "cards";
  else if (has("deck-card")) kind = "deck";
  else if (has("chain-entries")) kind = "reveal";
  else if (has("draw-stage")) kind = "draw";
  else if (has("sb-page") || kids.some((k) => k.classList && k.classList.contains("panel") && k.classList.contains("sb-page"))) kind = "page";
  else if (kids.some((k) => k.querySelector && k.querySelector(":scope > .pad-picture"))) kind = "look";
  else if (inside(".sb-field")) kind = "words";
  else if (inside(".cp-play")) kind = "catchphrase";
  else if (inside(".lobby-code, .gk-setup")) kind = "lobby";
  else if (has("play-card") && inside(".prompt")) kind = "prompt";
  else if (has("menu") && has("panel")) kind = "vote";
  if (kind) wrap.dataset.screen = kind; else delete wrap.dataset.screen;
  return wrap;
}

export function mount(...nodes) {
  const root = app();
  if (!root) return;
  const prevY = window.scrollY || document.documentElement.scrollTop || 0;

  const wrap = tagScreen(el("div", {}, nodes));
  root.replaceChildren(wrap);

  // Cheap screen identity: the topbar title plus the node count. Games all
  // render a `.topbar .title`, so a repaint of the same screen matches.
  const titleEl = root.querySelector(".topbar .title");
  const sig = (titleEl ? titleEl.textContent : "") + "|" + nodes.length;
  const sameScreen = lastScreenSig !== "" && sig === lastScreenSig;
  lastScreenSig = sig;

  if (sameScreen) {
    window.scrollTo(0, prevY);
    return;
  }
  wrap.className = "fade-in";
  window.scrollTo(0, 0);
  document.documentElement.scrollTop = 0;
  document.body.scrollTop = 0;
}

// Forget the remembered screen so the next mount animates as fresh navigation.
export function resetScreenSig() { lastScreenSig = ""; }

// Redraw the current screen in place, as a game update arrives: no fade, no jump back to the top of the page,
// and a text box the player is typing in keeps its focus (mark it with data-keep="some-name").
export function mountKeep(...nodes) {
  const root = app();
  const y = window.scrollY;
  const a = document.activeElement;
  const key = a && a.dataset ? a.dataset.keep : null;
  const sel = key && typeof a.selectionStart === "number" ? [a.selectionStart, a.selectionEnd] : null;
  root.replaceChildren(tagScreen(el("div", { className: "stay" }, nodes)));
  window.scrollTo(0, y);
  if (key) {
    const again = root.querySelector(`[data-keep="${key}"]`);
    if (again) { again.focus(); if (sel && again.setSelectionRange) try { again.setSelectionRange(sel[0], sel[1]); } catch (_) {} }
  }
}

export function shuffle(arr) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

let toastTimer = null;
export function toast(msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.classList.add("show");
  clearTimeout(toastTimer);
  toastTimer = setTimeout(() => t.classList.remove("show"), 2200);
}

export const store = {
  get(key, fallback) {
    try {
      const v = localStorage.getItem(key);
      return v == null ? fallback : JSON.parse(v);
    } catch { return fallback; }
  },
  set(key, val) {
    try { localStorage.setItem(key, JSON.stringify(val)); } catch { /* ignore */ }
  },
  del(key) {
    try { localStorage.removeItem(key); } catch { /* ignore */ }
  },
};

// Render prompt text with the chosen blanks filled in (or shown as underlines).
export function fillPrompt(text, blank, fills = []) {
  const parts = text.split(blank);
  const frag = el("span");
  // a question with no blank to fill: show the answer(s) under it
  if (parts.length === 1) {
    frag.appendChild(document.createTextNode(text));
    for (const f of fills) { frag.appendChild(el("br")); frag.appendChild(el("span", { className: "blank-fill", text: stripPeriod(f) })); }
    return frag;
  }
  parts.forEach((part, i) => {
    frag.appendChild(document.createTextNode(part));
    if (i < parts.length - 1) {
      const fill = fills[i];
      if (fill) {
        frag.appendChild(el("span", { className: "blank-fill", text: stripPeriod(fill) }));
      } else {
        frag.appendChild(el("span", { className: "blank-fill", text: "_______" }));
      }
    }
  });
  return frag;
}

function stripPeriod(s) {
  return s.replace(/\.$/, "");
}

// Where the relay lives. A test or local copy can point at its own relay with
// ?server=127.0.0.1:8787 (local addresses only, remembered for the tab).
const SERVER_HOST = (() => {
  const DEFAULT = "lakehouse-cardgames-sync.gameassassin777.workers.dev";
  try {
    const asked = new URLSearchParams(window.location.search).get("server");
    if (asked && /^(localhost|127\.0\.0\.1|192\.168\.\d+\.\d+|10\.\d+\.\d+\.\d+)(:\d+)?$/.test(asked)) {
      sessionStorage.setItem("lakehouse.server", asked);
    }
    return sessionStorage.getItem("lakehouse.server") || DEFAULT;
  } catch (_) { return DEFAULT; }
})();
const SERVER_LOCAL = /^(localhost|127\.|192\.168\.|10\.)/.test(SERVER_HOST);
export const HTTP_BASE = `${SERVER_LOCAL ? "http" : "https"}://${SERVER_HOST}`;
export const WS_BASE = `${SERVER_LOCAL ? "ws" : "wss"}://${SERVER_HOST}`;
