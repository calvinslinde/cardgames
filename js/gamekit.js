// The shared frame for every game that runs on a rules engine (js/engines): the setup screen, pass-and-play, the online
// lobby, reconnecting, the "waiting on someone" bar and the end-of-game buttons. A game supplies its rules (an engine) and
// one function that draws the table; everything else behaves the same in every game.
//
//   export const start = makeGame({ id, engine, title, icon, blurb, rules, options, localNames, render, handoff });
//
// render(ui) returns the nodes for the table. `ui` has: view, me, actor, canAct, local, isHost, players, act(action),
// confirm(message, label), done, footer(), redraw().
import { el, mount, mountKeep, toast, store } from "./ui.js";
import { icons } from "./icons.js";
import { RoomClient, listRooms } from "./net2.js";
import { LocalGame } from "./local.js";
import { cleanName, sameName, botNames } from "./engines/core.js";
import { clickTone } from "./dice_ui.js";
import { nav } from "./registry.js";

let current = null;

// Which button was just pressed, so an online move can show it was sent while the server's answer is on its way.
let lastPress = null, lastPressAt = 0;
// A finger that is down on a button when the screen is redrawn loses its tap: the button it touched is replaced before the finger lifts, so the
// tap never happens. A redraw therefore waits for the finger to come up (never longer than a moment), then draws whatever is newest.
let pressedAt = 0;
const down = new Set();                 // the fingers (or the mouse button) that are down on a button right now
const afterFinger = new Set();
const fingerDown = () => down.size > 0 && Date.now() - pressedAt < 1200;
const flushAfterFinger = () => { const fns = [...afterFinger]; afterFinger.clear(); fns.forEach((f) => f()); };
function fingerUp(e) {
  down.delete(e.pointerId);
  if (down.size) return;                                         // another finger is still pressing
  pressedAt = 0;
  if (afterFinger.size) setTimeout(flushAfterFinger, 40);      // the tap's own click runs first
}
if (typeof document !== "undefined") {
  document.addEventListener("pointerdown", (e) => {
    lastPress = e.target && e.target.closest ? e.target.closest("button") : null; lastPressAt = Date.now();
    if (Date.now() - pressedAt > 1200) down.clear();             // an "up" that never came must not hold the screen for good
    if (lastPress) { down.add(e.pointerId); pressedAt = lastPressAt; }
  }, true);
  document.addEventListener("pointerup", fingerUp, true);
  document.addEventListener("pointercancel", fingerUp, true);
}

export function makeGame(cfg) {
  return function start(home) {
    if (current) current.dispose();
    current = new GameApp(cfg, home);
    current.begin();
  };
}

const myName = () => cleanName(localStorage.getItem("lakehouse.playerName") || "");
// A long name in the top bar loses its "Cabin"/"Zesty" prefix (the tile on the home screen already said which), then shrinks.
const barTitle = (t) => { const s = t.length > 16 ? t.replace(/^(Cabin|Zesty) /, "") : t; return s; };
// Labels in a choice row stay plain text: emoji render differently on every phone and crowd the row.
const plainLabel = (t) => String(t).replace(/[\p{Extended_Pictographic}\uFE0F\u200D]+/gu, "").replace(/\s+/g, " ").trim();

function readPendingJoin(id) {
  try {
    const pj = JSON.parse(sessionStorage.getItem("lakehouse.pendingJoin") || "null");
    if (pj && pj.game === id && pj.code && Date.now() - pj.ts < 20000) { sessionStorage.removeItem("lakehouse.pendingJoin"); return pj; }
  } catch (_) {}
  return null;
}

// ── Small building blocks (also exported for the games) ──────────────────────────────────────────────────────────
let lastBanner = "";
export function turnBanner(text, mine = false, sub = "") {
  // a new message (a new turn) gives the banner one gentle pop; redraws of the same message stay still
  const key = text + "|" + mine;
  const pop = lastBanner !== "" && lastBanner !== key;
  lastBanner = key;
  return el("div", { className: "turn-banner" + (mine ? " mine" : "") + (pop ? " pop" : ""), role: "status" }, [
    el("div", { className: "tb-main", text }),
    sub ? el("div", { className: "tb-sub", text: sub }) : null,
  ]);
}

export function podium(rows, unit = "pts") {
  return el("div", { className: "podium-container" }, rows.map((r, i) =>
    el("div", { className: "podium-row" + (i === 0 ? " winner-row" : ""), style: `--i:${i}` }, [
      el("div", { style: "display:flex; align-items:center; gap:12px;" }, [
        el("span", { className: "podium-rank", text: String(i + 1) }),
        el("span", { style: "font-weight:700; font-size:1.05rem;", text: (i === 0 ? "👑 " : "") + r.name }),
      ]),
      el("span", { style: "font-weight:800; font-size:1.1rem; color:var(--sunset-soft);", text: unit ? `${r.score} ${unit}` : String(r.score) }),
    ])));
}

// The "?" sheet: how to play, plus anything extra the game wants to show (a scoring reference).
export function showHelpSheet(title, rules, extra) {
  const close = () => overlay.remove();
  const overlay = el("div", { className: "sheet-overlay", onClick: (e) => { if (e.target === overlay) close(); } }, [
    el("div", { className: "sheet help", role: "dialog", "aria-modal": "true", "aria-label": `How to play ${title}` }, [
      el("h3", { text: `How to play ${title}` }),
      el("ul", {}, (rules || []).map((r) => el("li", { text: r }))),
      extra ? extra() : null,
      el("button", { className: "btn", type: "button", style: "margin-top:14px;", text: "Got it", onClick: close }),
    ]),
  ]);
  document.body.appendChild(overlay);
}

// A small sheet with a text box (for writing your own card). Resolves with the text, or null if cancelled.
export function askText(title, placeholder = "", max = 120) {
  return new Promise((resolve) => {
    const close = (v) => { overlay.remove(); resolve(v); };
    const input = el("input", { type: "text", maxlength: String(max), placeholder, "aria-label": title, "data-keep": "ask-text", enterkeyhint: "done", style: "font-size:1.05rem; margin:10px 0 12px;" });
    input.addEventListener("keydown", (e) => { if (e.key === "Enter" && input.value.trim()) close(input.value.trim()); });
    const overlay = el("div", { className: "sheet-overlay", onClick: (e) => { if (e.target === overlay) close(null); } }, [
      el("div", { className: "sheet", role: "dialog", "aria-modal": "true" }, [
        el("h3", { text: title, style: "margin:0;" }),
        input,
        el("button", { className: "btn", type: "button", text: "Use this", onClick: () => { if (input.value.trim()) close(input.value.trim()); } }),
        el("button", { className: "btn ghost", type: "button", style: "margin-top:8px;", text: "Cancel", onClick: () => close(null) }),
      ]),
    ]);
    document.body.appendChild(overlay);
    setTimeout(() => input.focus(), 50);
  });
}

export function helpButton(onClick) {
  return el("button", { className: "help-btn", type: "button", "aria-label": "How to play", text: "?", onClick });
}

function sheet(message, okLabel, cancelLabel) {
  return new Promise((resolve) => {
    const close = (v) => { overlay.remove(); resolve(v); };
    const overlay = el("div", { className: "sheet-overlay", onClick: (e) => { if (e.target === overlay) close(false); } }, [
      el("div", { className: "sheet", role: "dialog", "aria-modal": "true" }, [
        el("p", { className: "sheet-msg", text: message }),
        el("button", { className: "btn", text: okLabel || "OK", onClick: () => close(true) }),
        cancelLabel === null ? null : el("button", { className: "btn ghost", style: "margin-top:8px;", text: cancelLabel || "Cancel", onClick: () => close(false) }),
      ]),
    ]);
    document.body.appendChild(overlay);
  });
}

// ── The app instance for one play session of one game ────────────────────────────────────────────────────────────
class GameApp {
  constructor(cfg, home) {
    this.cfg = cfg;
    this.home = home;
    this.engine = cfg.engine;
    this.mode = "setup";
    this.client = null;
    this.local = null;
    this.snap = null;
    this.screenKey = null;
    this.timers = new Set();
    this.cleanups = new Set();
    this.disposed = false;
    this.coverKey = null;
    this.lastRev = -1;
    this.lastChange = Date.now();
    this.localKey = `lakehouse.local.${cfg.id}`;
    this.tab = store.get(`lakehouse.tab.${cfg.id}`, "local");
    this.redrawAfterFinger = () => { if (this.disposed) return; if (this.mode === "local") this.drawLocal(); else if (this.mode === "online") this.redrawOnline(); };
    window.__lh = this;   // handy for tests and for debugging on a phone
  }

  // True when a redraw has to wait because a finger is still down on a button (it is redrawn as soon as the finger is up).
  holdForFinger() {
    if (!fingerDown()) return false;
    afterFinger.add(this.redrawAfterFinger);
    setTimeout(flushAfterFinger, 1250);      // (a finger that never reports lifting must not freeze the table)
    return true;
  }

  dispose() {
    this.disposed = true;
    if (this.cfg.theme) document.body.classList.remove(this.cfg.theme);
    for (const t of this.timers) { clearInterval(t); clearTimeout(t); }
    this.timers.clear();
    for (const f of this.cleanups) { try { f(); } catch (_) {} }
    this.cleanups.clear();
    this.ephHandler = null;
    if (this.client) { this.client.close(); this.client = null; }
    if (this.local) this.local.dispose();
  }
  every(fn, ms) { const t = setInterval(() => { if (!this.disposed) fn(); }, ms); this.timers.add(t); return t; }
  after(fn, ms) { const t = setTimeout(() => { this.timers.delete(t); if (!this.disposed) fn(); }, ms); this.timers.add(t); return t; }
  stop(t) { clearInterval(t); clearTimeout(t); this.timers.delete(t); }

  show(key, nodes) {
    if (this.disposed) return;
    if (this.screenKey !== key) { this.screenKey = key; mount(...nodes); }
    else mountKeep(...nodes);
  }

  begin() {
    if (this.cfg.theme) document.body.classList.add(this.cfg.theme);
    const pj = readPendingJoin(this.cfg.id);
    if (pj && (pj.watch || myName())) { this.joinOnline({ code: pj.code, watch: !!pj.watch }); return; }
    const saved = LocalGame.resume(this.engine, this.localKey);
    if (saved) { this.renderResume(saved); return; }
    this.renderSetup();
  }

  // ── Top bar ─────────────────────────────────────────────────────────────────────────────────────────────────────
  topbar(title, onBack, backLabel = "Back", help = true) {
    // On the right: a house button that goes straight to the main menu from anywhere in a game, and the ? with the rules.
    const right = [
      el("button", { className: "home-btn", type: "button", "aria-label": "Main menu", title: "Main menu", onClick: () => this.mainMenu() }, [
        el("span", { style: "width:18px; height:18px; display:inline-block;" }, [icons.house()]),
      ]),
    ];
    if (help && this.cfg.rules && this.cfg.rules.length) right.push(helpButton(() => this.showHelp()));
    return el("div", { className: "topbar" }, [
      el("button", { className: "back", type: "button", onClick: onBack }, [
        el("span", { style: "width:16px; height:16px; display:inline-block;" }, [icons.back()]),
        el("span", { text: backLabel }),
      ]),
      el("div", { className: "title" + (barTitle(title).length > 17 ? " long" : ""), text: barTitle(title) }),
      el("div", { className: "topbar-right" }, right),
    ]);
  }

  // Every instruction lives here, one tap away, so the table itself stays clean.
  showHelp() { showHelpSheet(this.cfg.title, this.cfg.rules, this.cfg.helpExtra); }

  exit() { this.dispose(); this.home(); }

  // The main menu, straight from anywhere in a game. (The button on the left goes back one step, to the game list.)
  async mainMenu() {
    const go = () => { this.dispose(); (nav.main || this.home)(); };
    if (this.mode === "online" && this.client) {
      const ok = await sheet("Leave this table and go to the main menu? Your seat will be played for you, and you can rejoin with the same name.", "Main menu", "Stay");
      if (ok) { this.client.leave(); go(); }
    } else if (this.mode === "local" && this.local && !this.local.done) {
      const ok = await sheet("Go to the main menu? Your game is saved, and you can pick it up again from this game's start screen.", "Main menu", "Stay");
      if (ok) go();
    } else go();
  }

  // Back to wherever the player was (the setup screen, or the online lobby), e.g. after a side screen.
  back() { if (this.mode === "online" && this.snap) this.redrawOnline(); else this.renderSetup(); }

  async askLeave() {
    if (this.mode === "online" && this.client) {
      const ok = await sheet("Leave this table? Your seat will be played for you, and you can rejoin with the same name.", "Leave table", "Stay");
      if (ok) { this.client.leave(); this.exit(); }
    } else if (this.mode === "local" && this.local && !this.local.done) {
      const ok = await sheet("Go home? Your game is saved, and you can pick it up again from this game's start screen.", "Go home", "Stay");
      if (ok) this.exit();
    } else this.exit();
  }

  // ── Setup ───────────────────────────────────────────────────────────────────────────────────────────────────────
  optionsBlock(values, onChange, readOnly = false, local = false) {
    const wrap = el("div", { className: "gk-options" });
    for (const o of this.optionList()) {
      if (local && o.onlineOnly) continue;                     // e.g. shared clocks mean nothing when one phone is passed around
      const row = el("div", { className: "gk-opt" });
      row.appendChild(el("div", { className: "gk-label", text: o.label }));
      if (o.toggle) {
        const on = !!values[o.key];
        row.appendChild(el("button", {
          type: "button", className: "gk-toggle" + (on ? " on" : ""), disabled: readOnly, "aria-pressed": on ? "true" : "false",
          onClick: () => onChange(o.key, !on),
        }, [el("span", { className: "gk-knob" }), el("span", { className: "gk-toggle-text", text: o.hint || (on ? "On" : "Off") })]));
      } else {
        const roomy = o.choices.length > 3 && o.choices.some(([, l]) => plainLabel(l).length > 9);
        const seg = el("div", { className: "gk-seg" + (roomy ? " grid" : ""), role: "group" });
        const current = values[o.key] === undefined || values[o.key] === "" ? o.choices[0][0] : values[o.key];
        for (const [val, label] of o.choices) {
          seg.appendChild(el("button", {
            type: "button", className: current === val ? "on" : "", disabled: readOnly, text: plainLabel(label),
            "aria-pressed": current === val ? "true" : "false",
            onClick: () => onChange(o.key, val),
          }));
        }
        row.appendChild(seg);
      }
      wrap.appendChild(row);
    }
    return wrap;
  }

  optionList() { const o = this.cfg.options; return (typeof o === "function" ? o() : o) || []; }

  savedOptions() { return this.engine.sanitize({ ...(this.engine.defaults || {}), ...store.get(`lakehouse.opts.${this.cfg.id}`, {}) }); }

  renderResume(saved) {
    this.show("resume", [
      this.topbar(this.cfg.title, () => this.exit(), "Back", false),
      el("div", { className: "panel center" }, [
        el("h2", { text: "Game in progress" }),
        el("p", { className: "muted", text: saved.players.join(", ") }),
        el("button", { className: "btn", text: "Resume game", onClick: () => { this.local = saved; this.local.onChange(() => this.drawLocal()); this.mode = "local"; this.coverKey = null; this.drawLocal(); } }),
        el("button", { className: "btn ghost", style: "margin-top:8px;", text: "Start a new game", onClick: () => { store.del(this.localKey); this.renderSetup(); } }),
      ]),
    ]);
  }

  renderSetup() {
    this.mode = "setup";
    if (this.roomsTimer) { this.stop(this.roomsTimer); this.roomsTimer = null; }
    const cfg = this.cfg;
    const opts = this.savedOptions();
    const minLocal = cfg.localMin || this.engine.meta.min;
    const maxLocal = cfg.localMax || this.engine.meta.max;
    const who = cfg.localLabel || "Players";
    const holder = (i) => (cfg.namePlaceholder ? cfg.namePlaceholder(i) : `Player ${i + 1}`);
    const defaults = cfg.localNames || ["", ""];
    let names = store.get(`lakehouse.names.${cfg.id}`, defaults).slice(0, maxLocal);
    while (names.length < minLocal) names.push("");
    const body = el("div", { className: "gk-body" });

    const saveOpt = (k, v) => { opts[k] = v; store.set(`lakehouse.opts.${cfg.id}`, opts); this.renderSetup(); };

    const tabs = el("div", { className: "gk-seg gk-tabs", role: "tablist" }, [
      el("button", { type: "button", className: this.tab === "local" ? "on" : "", text: "Pass & Play", onClick: () => { this.tab = "local"; store.set(`lakehouse.tab.${cfg.id}`, "local"); this.renderSetup(); } }),
      el("button", { type: "button", className: this.tab === "online" ? "on" : "", text: "Online Room", onClick: () => { this.tab = "online"; store.set(`lakehouse.tab.${cfg.id}`, "online"); this.renderSetup(); } }),
    ]);

    if (this.tab === "local" && cfg.noNames) {
      // decks with no turns to track: nothing to set up but a Start button
      body.append(...[
        this.optionsBlock(opts, saveOpt, false, true),
        cfg.setupExtra ? cfg.setupExtra(this) : null,
        el("button", { className: "btn gk-start", type: "button", style: "margin-top:6px;", text: "Start", onClick: () => this.startLocal(["Players"], opts) }),
      ].filter(Boolean));
    } else if (this.tab === "local" && this.engine.meta.bots) {
      this.setupWithComputers(body, opts, saveOpt);
    } else if (this.tab === "local") {
      const list = el("div", { className: "gk-names" });
      const drawNames = () => {
        list.replaceChildren(...names.map((nm, i) => el("div", { className: "gk-name-row" }, [
          el("input", {
            type: "text", value: nm, maxlength: "14", placeholder: holder(i), "aria-label": `${holder(i)} name`,
            onInput: (e) => { names[i] = e.target.value; store.set(`lakehouse.names.${cfg.id}`, names); },
          }),
          names.length > minLocal ? el("button", { type: "button", className: "icon-btn", "aria-label": `Remove player ${i + 1}`, text: "✕", onClick: () => { names.splice(i, 1); drawNames(); addBtn.disabled = false; } }) : null,
        ])));
      };
      const addBtn = el("button", {
        type: "button", className: "btn ghost small", text: "+ Add player", style: "width:100%; margin-top:4px;",
        onClick: () => { if (names.length >= maxLocal) { toast(`Up to ${maxLocal} players.`); return; } names.push(""); drawNames(); addBtn.disabled = names.length >= maxLocal; },
      });
      drawNames();
      body.append(...[
        el("div", { className: "gk-label", text: who }), list, maxLocal > minLocal ? addBtn : null,
        this.optionsBlock(opts, saveOpt, false, true),
        cfg.setupExtra ? cfg.setupExtra(this) : null,
        el("button", {
          className: "btn gk-start", type: "button", style: "margin-top:14px;", text: "Start game",
          onClick: () => {
            const cleaned = names.map((n, i) => cleanName(n) || holder(i));
            store.set(`lakehouse.names.${cfg.id}`, cleaned);
            this.startLocal(cleaned, opts);
          },
        }),
      ].filter(Boolean));
    } else {
      const nameInput = el("input", {
        type: "text", value: myName(), maxlength: "14", placeholder: "Your name", id: "gk-name", "data-keep": "gk-name", "aria-label": "Your name",
        style: "text-align:center; font-size:1.05rem;",
        onInput: (e) => localStorage.setItem("lakehouse.playerName", cleanName(e.target.value)),
      });
      const codeInput = el("input", {
        type: "text", maxlength: "4", placeholder: "ROOM CODE", id: "gk-code", "data-keep": "gk-code", "aria-label": "Room code", autocapitalize: "characters", autocomplete: "off",
        style: "text-align:center; letter-spacing:6px; text-transform:uppercase; font-size:1.2rem; flex:1; min-width:0;",
        onInput: (e) => { e.target.value = e.target.value.toUpperCase().replace(/[^A-Z]/g, ""); },
      });
      const needName = () => { const n = cleanName(nameInput.value); if (!n) { toast("Enter your name first."); nameInput.focus(); return null; } localStorage.setItem("lakehouse.playerName", n); return n; };
      const rooms = el("div", { className: "gk-rooms" }, [el("p", { className: "muted center", style: "margin:8px 0;", text: "Looking for open rooms…" })]);
      const loadRooms = async () => {
        try {
          const list = await listRooms(cfg.id);
          if (this.tab !== "online" || this.mode !== "setup" || this.disposed) return;
          rooms.replaceChildren(...(list.length ? list.map((r) => el("div", { className: "room-row" }, [
            el("div", { style: "text-align:left; min-width:0;" }, [
              el("div", { style: "font-weight:700;", text: `${r.host}'s table` }),
              el("div", { className: "muted", style: "font-size:0.78rem;", text: `Room ${r.code} · ${r.playerCount} player${r.playerCount === 1 ? "" : "s"}` }),
            ]),
            el("button", { type: "button", className: "btn small", style: "margin:0;", text: "Join", onClick: () => { if (needName()) this.joinOnline({ code: r.code }); } }),
          ])) : [el("p", { className: "muted center", style: "margin:8px 0;", text: "No open rooms right now. Create one!" })]));
        } catch (_) {
          rooms.replaceChildren(el("p", { className: "muted center", style: "margin:8px 0;", text: "Couldn't load rooms." }));
        }
      };
      body.append(
        el("div", { className: "gk-label", text: "Your name" }), nameInput,
        el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: "Create room", onClick: () => { if (needName()) this.joinOnline({ create: true }); } }),
        el("div", { className: "gk-or", text: "or join a friend" }),
        el("div", { style: "display:flex; gap:8px;" }, [
          codeInput,
          el("button", { className: "btn ghost", type: "button", style: "width:auto; margin:0;", text: "Join", onClick: () => {
            const code = codeInput.value.trim().toUpperCase();
            if (code.length !== 4) { toast("Room codes are 4 letters."); return; }
            if (needName()) this.joinOnline({ code });
          } }),
        ]),
        el("div", { className: "gk-label", style: "margin-top:16px;", text: "Open rooms" }), rooms,
      );
      loadRooms();
      this.roomsTimer = this.every(loadRooms, 4000);
    }

    this.show("setup:" + this.tab, [
      this.topbar(`${cfg.title}`, () => this.exit(), "Back"),
      el("div", { className: "panel center gk-setup" }, [tabs, body]),
    ]);
  }

  // Setup for a game that can seat computer players. People are listed first, then the computers. A game with a fixed number of seats
  // (meta.fill, e.g. 4 for Hearts) has the computers fill whatever seats the people leave empty; the others have an "Add computer" button.
  setupWithComputers(body, opts, saveOpt) {
    const cfg = this.cfg, meta = this.engine.meta;
    const fill = meta.fill || 0;
    const maxSeats = meta.max, minSeats = meta.min;
    const holder = (i) => (cfg.namePlaceholder ? cfg.namePlaceholder(i) : `Player ${i + 1}`);
    let names = store.get(`lakehouse.names.${cfg.id}`, cfg.localNames || [""]).slice(0, fill || maxSeats);
    if (!names.length) names = [""];
    const cpuKey = `lakehouse.cpu.${cfg.id}`;
    let cpu = fill ? fill - names.length : Number(store.get(cpuKey, cfg.defaultComputers === undefined ? 1 : cfg.defaultComputers)) || 0;
    const fix = () => {
      if (fill) cpu = Math.max(0, fill - names.length);
      cpu = Math.max(0, Math.min(cpu, maxSeats - names.length));
      if (names.length + cpu < minSeats) cpu = minSeats - names.length;
      store.set(cpuKey, cpu);
    };
    fix();
    const list = el("div", { className: "gk-names" });
    const cpuRow = el("div", { className: "gk-cpus" });
    const addPerson = el("button", { type: "button", className: "btn ghost small", text: "+ Add player", style: "flex:1; margin:0;" });
    const addCpu = el("button", { type: "button", className: "btn ghost small", text: "+ Add computer", style: "flex:1; margin:0;" });
    const draw = () => {
      fix();
      list.replaceChildren(...names.map((nm, i) => el("div", { className: "gk-name-row" }, [
        el("input", {
          type: "text", value: nm, maxlength: "14", placeholder: holder(i), "aria-label": `${holder(i)} name`,
          onInput: (e) => { names[i] = e.target.value; store.set(`lakehouse.names.${cfg.id}`, names); },
        }),
        names.length > 1 ? el("button", { type: "button", className: "icon-btn", "aria-label": `Remove player ${i + 1}`, text: "✕", onClick: () => { names.splice(i, 1); draw(); } }) : null,
      ])));
      const cpuNames = botNames(cpu, names.map((n, i) => cleanName(n) || holder(i)));
      cpuRow.replaceChildren(...cpuNames.map((n) => el("div", { className: "gk-cpu" }, [
        el("span", { className: "gk-cpu-name", text: n }),
        el("span", { className: "gk-cpu-tag", text: "computer" }),
        !fill && names.length + cpu > minSeats ? el("button", { type: "button", className: "icon-btn", "aria-label": `Remove ${n}`, text: "✕", onClick: () => { cpu--; draw(); } }) : null,
      ])));
      if (!cpuNames.length) cpuRow.replaceChildren(el("p", { className: "muted", style: "margin:0; font-size:0.85rem;", text: "No computer players." }));
      addPerson.disabled = fill ? names.length >= fill : names.length + cpu >= maxSeats && cpu === 0;
      addCpu.disabled = names.length + cpu >= maxSeats;
      addCpu.style.display = fill ? "none" : "";
    };
    addPerson.onclick = () => {
      if (names.length + (fill ? 0 : cpu) >= (fill || maxSeats)) { if (!fill && cpu > 0) { cpu--; } else { toast(`Up to ${fill || maxSeats} players.`); return; } }
      names.push(""); draw();
    };
    addCpu.onclick = () => { if (names.length + cpu >= maxSeats) { toast(`Up to ${maxSeats} at the table.`); return; } cpu++; draw(); };
    draw();
    body.append(...[
      el("div", { className: "gk-label", text: cfg.localLabel || "Players" }), list,
      el("div", { className: "gk-addrow" }, [addPerson, addCpu]),
      el("div", { className: "gk-label", style: "margin-top:12px;", text: fill ? "Computers fill the empty seats" : "Computers" }), cpuRow,
      this.optionsBlock(opts, saveOpt, false, true),
      cfg.setupExtra ? cfg.setupExtra(this) : null,
      el("button", {
        className: "btn gk-start", type: "button", style: "margin-top:14px;", text: "Start game",
        onClick: () => {
          const humans = names.map((n, i) => cleanName(n) || holder(i));
          store.set(`lakehouse.names.${cfg.id}`, humans);
          const cpus = botNames(cpu, humans);
          this.startLocal([...humans, ...cpus], opts, cpus);
        },
      }),
    ].filter(Boolean));
  }

  // ── Pass and play ───────────────────────────────────────────────────────────────────────────────────────────────
  startLocal(names, options, bots = []) {
    const lower = names.map((n) => n.toLowerCase());
    if (new Set(lower).size !== lower.length) { toast("Each player needs a different name."); return; }
    try {
      const opts = this.engine.sanitize(options);
      this.local = new LocalGame(this.engine, names, opts, this.localKey, this.cfg.payload ? this.cfg.payload(opts) : undefined, bots);
    }
    catch (e) { toast(e.message); return; }
    this.local.onChange(() => this.drawLocal());
    this.mode = "local";
    this.coverKey = null;
    this.screenKey = null;
    this.drawLocal();
  }

  drawLocal() {
    if (this.disposed || !this.local) return;
    if (this.holdForFinger()) return;
    const g = this.local;
    const actor = g.actor;
    // With computers at the table the phone shows the person holding it (their hand stays up while a computer plays); a cover is only
    // needed when more than one person shares the phone, and never for a computer's turn.
    const withBots = g.bots.length > 0;
    const botActing = withBots && !!actor && g.isBot(actor);
    const solo = withBots && g.humans.length === 1;            // one person and the computers: their hand is always the one on screen
    // (several people on one phone: while a computer is playing nobody's hand is shown, so the next person to pick the phone up sees nothing)
    const me = withBots ? (solo ? g.viewer : (botActing || !actor ? null : actor)) : actor;
    const view = withBots ? g.view(me) : g.view();
    const needCover = !withBots || (g.humans.length > 1 && !botActing);
    const hand = needCover && this.cfg.handoff && !g.done ? this.cfg.handoff(view, g.state) : null;
    if (hand && this.coverKey !== hand.key) { this.drawCover(hand); return; }
    const ui = this.makeUI({ local: true, me, view, snap: null });
    this.draw(ui, "game", `${this.cfg.title}`, () => this.askLeave(), "Back");
  }

  // "Pass the phone to X": hides secret information between turns.
  drawCover(hand) {
    this.show("cover", [
      this.topbar(this.cfg.title, () => this.askLeave(), "Back", false),
      el("div", { className: "panel center cover" }, [
        el("div", { className: "cover-emoji", text: "🤫" }),
        el("h2", { text: "Pass the phone" }),
        el("p", { className: "cover-who", text: hand.who }),
        el("button", { className: "btn", type: "button", text: `I'm ${hand.who}`, onClick: () => { this.coverKey = hand.key; this.drawLocal(); } }),
      ]),
    ]);
  }

  // ── Online ──────────────────────────────────────────────────────────────────────────────────────────────────────
  joinOnline({ code = "", create = false, watch = false }) {
    const name = myName();
    if (!name && !watch) { toast("Enter your name first."); this.renderSetup(); return; }
    this.stopAllTimers();
    if (this.client) this.client.close();
    this.mode = "online";
    this.snap = null;
    this.lastRev = -1;
    const c = new RoomClient({ game: this.cfg.id, name: name || "Watcher", code, create, role: watch ? "watch" : "play" });
    this.client = c;
    c.on("room", (s) => { if (this.client === c) this.onSnap(s); })
      .on("status", () => { if (this.client === c && this.snap) this.redrawOnline(); })
      .on("fatal", (m) => { if (this.client === c) this.onFatal(m, { code, create, watch }); })
      .on("eph", (m) => { if (this.client === c && this.ephHandler) this.ephHandler(m); })
      .on("err", (m) => { if (m.code !== "stale") toast(m.msg); });      // (a repeat of a move that already happened is not worth a message)
    this.show("connecting", [
      this.topbar(this.cfg.title, () => { c.close(); this.renderSetup(); }, "Cancel", false),
      el("div", { className: "panel center" }, [
        el("div", { className: "spin-indicator", style: "font-size:2rem; margin-bottom:12px;", text: "🛶" }),
        el("p", { text: create ? "Setting up your table…" : `Joining ${code}…` }),
      ]),
    ]);
    c.connect();
  }

  stopAllTimers() { for (const t of this.timers) { clearInterval(t); clearTimeout(t); } this.timers.clear(); }

  onSnap(s) {
    const first = !this.snap;
    this.snap = s;
    this.snapAt = Date.now();
    if (s.rev !== this.lastRev) { this.lastRev = s.rev; this.lastChange = Date.now(); }
    this.redrawOnline(first);
  }

  redrawOnline() {
    const s = this.snap;
    if (!s || this.disposed) return;
    if (this.holdForFinger()) return;
    if (s.phase === "lobby") this.drawLobby(s);
    else this.drawOnlineGame(s);
  }

  onFatal(m, ctx) {
    const c = this.client;
    this.client = null;
    const lines = {
      no_room: ["Room not found", "Check the 4 letters and try again."],
      wrong_game: ["That's a different game", "This room is playing something else."],
      name_taken: ["That name is already at the table", "Pick a different name, or wait a few seconds if that's you coming back."],
      in_progress: ["That game has already started", "You can watch, or wait for the next one."],
      full: ["That table is full", ""],
      kicked: ["You were removed", "The host removed you from the table."],
      replaced: ["Opened on another device", "You joined this table somewhere else."],
      offline: ["Can't reach the server", m.msg],
    };
    const [title, sub] = lines[m.code] || ["Couldn't join", m.msg || ""];
    const buttons = [];
    if (m.code === "in_progress" && m.canWatch) buttons.push(el("button", { className: "btn", type: "button", text: "Watch the game", onClick: () => this.joinOnline({ code: ctx.code || (c && c.code) || "", watch: true }) }));
    if (m.code === "replaced") buttons.push(el("button", { className: "btn", type: "button", text: "Play here instead", onClick: () => this.joinOnline({ code: (c && c.code) || ctx.code }) }));
    buttons.push(el("button", { className: "btn ghost", type: "button", style: "margin-top:8px;", text: "Back", onClick: () => this.renderSetup() }));
    this.show("fatal", [
      this.topbar(this.cfg.title, () => this.renderSetup(), "Back", false),
      el("div", { className: "panel center" }, [el("h2", { text: title }), sub ? el("p", { className: "muted", text: sub }) : null, el("div", { className: "spacer" }), ...buttons]),
    ]);
  }

  netBanner() {
    if (this.mode !== "online" || !this.client || this.client.status === "open") return null;
    return el("div", { className: "net-banner", role: "status" }, [el("span", { className: "spin-indicator", text: "↻" }), el("span", { text: "Reconnecting… your seat is saved" })]);
  }

  // ── Lobby ───────────────────────────────────────────────────────────────────────────────────────────────────────
  drawLobby(s) {
    const cfg = this.cfg;
    const me = s.you;
    const isHost = s.host === me;
    const connected = s.roster.filter((r) => r.connected).length;
    const need = Math.max(0, s.min - connected);

    const meta = this.engine.meta;
    const roster = el("div", { className: "roster" }, s.roster.map((r) => el("div", { className: "roster-row" + (r.bot ? " bot" : "") }, [
      el("span", { className: "dot " + (r.connected ? "on" : "off"), title: r.bot ? "computer" : r.connected ? "here" : "away" }),
      el("span", { className: "rname", text: r.name + (r.name === me ? " (you)" : "") }),
      r.bot ? el("span", { className: "gk-cpu-tag", text: "computer" }) : null,
      r.name === s.host ? el("span", { className: "badge-host", text: "👑 Host" }) : null,
      isHost && r.name !== me ? el("button", { type: "button", className: "icon-btn", "aria-label": `Remove ${r.name}`, text: "✕", onClick: () => this.client.kick(r.name) }) : null,
    ])));

    const codeBox = el("button", {
      type: "button", className: "lobby-code", "aria-label": `Room code ${s.code}. Tap to copy.`,
      onClick: async () => { try { await navigator.clipboard.writeText(s.code); toast("Code copied"); } catch (_) { toast("Tell your friends: " + s.code); } },
    }, [el("div", { className: "lc-label", text: "ROOM CODE" }), el("div", { className: "lc-code", text: s.code })]);

    const nodes = [
      this.topbar(cfg.title, () => this.askLeave(), "Leave"),
    ];
    const banner = this.netBanner(); if (banner) nodes.push(banner);
    nodes.push(
      el("div", { className: "panel center" }, [
        codeBox,
        el("div", { className: "gk-label", style: "margin-top:16px; text-align:left;", text: `At the table (${s.roster.length}/${s.max})` }),
        roster,
        isHost && meta.bots && !meta.fill && s.roster.length < s.max
          ? el("button", { type: "button", className: "btn ghost small", style: "width:100%; margin-top:6px;", text: "+ Add computer", onClick: () => this.client.addBot() })
          : null,
        meta.fill ? el("p", { className: "muted", style: "margin:8px 0 0; font-size:0.85rem;", text: s.roster.length >= meta.fill ? "The table is full." : `Empty seats are played by the computer (${s.roster.length} of ${meta.fill} filled).` }) : null,
        cfg.lobbyExtra ? cfg.lobbyExtra(this, s, isHost) : null,
        this.optionList().length ? this.optionsBlock(s.options, (k, v) => this.client.setOptions({ [k]: v }), !isHost) : null,
        isHost && cfg.setupExtra ? cfg.setupExtra(this) : null,
        isHost
          ? el("button", { className: "btn gk-start", type: "button", style: "margin-top:14px;", disabled: need > 0, text: need > 0 ? `Waiting for ${need} more player${need === 1 ? "" : "s"}` : "Start game", onClick: () => this.client.start(cfg.payload ? cfg.payload(s.options) : undefined) })
          : el("p", { className: "muted center anim-pulse", style: "margin:14px 0 0;", text: `Waiting for ${s.host} to start…` }),
      ]),
    );
    this.show("lobby", nodes);
  }

  // ── The table ───────────────────────────────────────────────────────────────────────────────────────────────────
  drawOnlineGame(s) {
    const ui = this.makeUI({ local: false, me: s.you, view: s.view, snap: s });
    // a soft chime when the turn comes round to you, so you don't have to keep watching the screen
    const mine = !!ui.canAct && !ui.watching;
    if (this.wasMine === false && mine && document.visibilityState === "visible") {
      clickTone(660, 0.14, 0.05);
      setTimeout(() => clickTone(990, 0.2, 0.05), 120);
      try { if (navigator.vibrate) navigator.vibrate(25); } catch (_) { /* optional */ }
    }
    this.wasMine = mine;
    this.draw(ui, "game", this.cfg.title, () => this.askLeave(), "Leave");
  }

  makeUI({ local, me, view, snap }) {
    const app = this;
    const actor = local ? this.local.actor : snap.actor;
    const roster = snap ? snap.roster : null;
    const botActing = local && this.local.bots.length > 0 && !!actor && this.local.isBot(actor);
    const ui = {
      cfg: this.cfg,
      local, me, view, snap, actor, roster,
      players: local ? this.local.players : snap.roster.map((r) => r.name),
      bots: local ? this.local.bots : snap.roster.filter((r) => r.bot).map((r) => r.name),
      humans: local ? this.local.humans : snap.roster.filter((r) => !r.bot).map((r) => r.name),
      hotseat: local && this.local.humans.length > 1,
      isHost: local ? true : snap.host === me,
      watching: !local && !me,
      canAct: local ? !botActing : !!me && snap.actor === me,
      mePending: local ? !botActing : !!me && (snap.pending || []).includes(me),
      done: this.engine.isDone(view),
      status: local ? "open" : this.client.status,
      act(action) { return app.act(action); },
      confirm: sheet,
      // the current time on the game's clock: the server's, when online
      now: () => (local || !app.snap || !app.snap.now ? Date.now() : Date.now() + (app.snap.now - app.snapAt)),
      // things a game starts (timers, sensors) that must stop when the player leaves
      onDispose(fn) { app.cleanups.add(fn); },
      // short-lived messages between phones that are not part of the game's rules (a drawing, as it is being made)
      eph(data) { if (app.client) app.client.eph(data); },
      onEph(fn) { app.ephHandler = fn; },
      redraw() { local ? app.drawLocal() : app.redrawOnline(); },
      footer() { return app.doneBar(ui); },
    };
    return ui;
  }

  act(action) {
    if (this.mode === "local") {
      const err = this.local.act(action);
      if (err) { toast(err); return false; }
      return true;
    }
    if (!this.client || !this.client.act(action)) { toast("Reconnecting… try again in a moment."); return false; }
    // the button just pressed dims for a moment: the move is on its way (and a second tap would only repeat it)
    if (lastPress && lastPress.isConnected && Date.now() - lastPressAt < 700) {
      const b = lastPress;
      b.classList.add("sending");
      setTimeout(() => b.classList.remove("sending"), 700);
    }
    return true;
  }

  draw(ui, key, title, onBack, backLabel) {
    const nodes = [this.topbar(title, onBack, backLabel)];
    const banner = this.netBanner(); if (banner) nodes.push(banner);
    let body;
    try { body = [].concat(this.cfg.render(ui)); }
    catch (e) { console.error(e); body = [el("div", { className: "panel center" }, [el("p", { text: "Something went wrong drawing this screen." }), el("button", { className: "btn", text: "Reload", onClick: () => location.reload() })])]; }
    nodes.push(...body.filter(Boolean));
    const wait = this.waitingBar(ui);
    if (wait) nodes.push(wait);
    this.show(key, nodes);
  }

  // Who the table is waiting on, with a way past someone who has dropped or gone quiet.
  waitingBar(ui) {
    if (ui.local || ui.done || !ui.snap || !this.client || ui.watching) return null;
    const s = ui.snap;
    const pending = (s.pending || []).filter((n) => n !== ui.me);
    if (!pending.length) return null;
    const away = pending.filter((n) => { const r = s.roster.find((x) => x.name === n); return !r || !r.connected; });
    const waited = Date.now() - this.lastChange;
    const skipAfter = ui.isHost ? 30000 : 46000;
    const skip = (names) => names.forEach((n) => this.client.skip(n));
    if (away.length) {
      return el("div", { className: "wait-bar" }, [
        el("span", { text: `${away.join(", ")} dropped off. Their turn is played for them in a moment.` }),
        ui.isHost || waited > 46000 ? el("button", { type: "button", className: "btn ghost small", text: "Skip now", onClick: () => skip(away) }) : null,
      ]);
    }
    if (waited >= skipAfter) {
      return el("div", { className: "wait-bar" }, [
        el("span", { text: `Still waiting on ${pending[0]}.` }),
        el("button", { type: "button", className: "btn ghost small", text: `Skip ${pending[0]}`, onClick: () => skip([pending[0]]) }),
      ]);
    }
    // Not yet: come back and draw the button once the wait is long enough.
    if (this.skipTimer) this.stop(this.skipTimer);
    this.skipTimer = this.after(() => { this.skipTimer = null; if (this.mode === "online" && this.snap) this.redrawOnline(); }, skipAfter - waited + 200);
    return null;
  }

  // The buttons at the end of a game.
  doneBar(ui) {
    if (ui.local) {
      return el("div", { className: "done-bar" }, [
        el("button", { className: "btn", type: "button", text: "Play again", onClick: () => this.startLocal(this.local.players, this.local.options) }),
        el("button", { className: "btn ghost", type: "button", text: "Main menu", onClick: () => { this.local.clear(); this.dispose(); (nav.main || this.home)(); } }),
      ]);
    }
    return el("div", { className: "done-bar" }, [
      ui.isHost
        ? el("button", { className: "btn", type: "button", text: "Play again", onClick: () => this.client.again() })
        : el("p", { className: "muted center anim-pulse", style: "margin:0 0 8px;", text: `Waiting for ${ui.snap.host} to start another game…` }),
      el("button", { className: "btn ghost", type: "button", text: "Leave table", onClick: () => { this.client.leave(); this.exit(); } }),
    ]);
  }
}
