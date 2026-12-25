// Sea Battle: the screen. The rules live in js/engines/seabattle.js (the same file the online server runs, and the computer player uses).
// First you place your fleet (tap a ship, tap a square; Rotate turns it, Shuffle places it for you), then you call shots at the other grid.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner } from "../gamekit.js";
import * as B from "../engines/seabattle.js";
import { changed, reduced } from "../fx.js";
import { clickTone } from "../dice_ui.js";

const SIZE = B.SIZE;
const LETTERS = "ABCDEFGHIJ";
let placed = {};                 // my fleet while it is being placed: id -> { id, r, c, dir }
let selShip = "carrier";
let dir = "h";
let aim = null;                  // the square picked to fire at
let key = "";
let seenSeq = -1;

const def = (id) => B.FLEET.find((f) => f.id === id);
const cellsOfPlaced = (sh) => B.cellsOf({ ...sh, len: def(sh.id).len });

function shipDiv(sh, cls = "") {
  const len = def(sh.id).len;
  const horiz = sh.dir === "h";
  return el("div", { className: `sb-ship ${horiz ? "h" : "v"} ${cls}`, "data-ship": sh.id, style: `left:${sh.c * 10}%; top:${sh.r * 10}%; width:${(horiz ? len : 1) * 10}%; height:${(horiz ? 1 : len) * 10}%; --n:${len};` }, [el("span", { className: "sb-hull" })]);
}

function grid(kind, cells, ships, opts = {}) {
  // `cells(i)` returns { cls, label, onTap } for square i
  const g = el("div", { className: `sb-grid ${kind}` });
  const labels = el("div", { className: "sb-cols", "aria-hidden": "true" }, Array.from({ length: SIZE }, (_, c) => el("span", { text: LETTERS[c] })));
  const rows = el("div", { className: "sb-rows", "aria-hidden": "true" }, Array.from({ length: SIZE }, (_, r) => el("span", { text: String(r + 1) })));
  const board = el("div", { className: "sb-board" });
  const sq = el("div", { className: "sb-squares" });
  for (let i = 0; i < SIZE * SIZE; i++) {
    const c = cells(i);
    const node = el(c.onTap ? "button" : "div", { className: "sb-sq " + (c.cls || ""), "data-i": String(i), "aria-label": `${LETTERS[i % SIZE]}${Math.floor(i / SIZE) + 1}${c.label ? ", " + c.label : ""}`, ...(c.onTap ? { type: "button", onClick: c.onTap } : {}) });
    sq.appendChild(node);
  }
  board.appendChild(sq);
  const layer = el("div", { className: "sb-ships" }, (ships || []).map((s) => shipDiv(s.ship, s.cls)));
  board.appendChild(layer);
  g.append(labels, rows, board);
  return el("div", { className: "sb-gridwrap " + (opts.big ? "big" : "small") }, [g]);
}

const sunkOf = (v, seat) => v.sunk[seat] || [];

function render(ui) {
  const v = ui.view;
  const me = v.me >= 0 ? v.me : 0;
  const k = `${v.phase}:${v.round || 0}:${v.me}`;
  if (k !== key) { key = k; placed = {}; selShip = "carrier"; dir = "h"; aim = null; }
  if (v.phase === "place") return renderPlace(ui);
  if (v.seq !== seenSeq) { const first = seenSeq === -1; seenSeq = v.seq; if (!first && v.last && !v.last.resign) setTimeout(() => sound(v), 0); aim = null; }
  return renderBattle(ui);
}

function sound(v) {
  try { clickTone(v.last.result === "miss" ? 240 : v.last.result === "hit" ? 160 : 110, v.last.result === "sunk" ? 0.25 : 0.1, 0.08, v.last.result === "miss" ? "sine" : "square"); } catch (_) { /* sound is optional */ }
}

function renderPlace(ui) {
  const v = ui.view;
  const iAmReady = v.me >= 0 && v.ready[v.me];
  const ships = Object.values(placed);
  const full = ships.length === B.FLEET.length;
  const occupied = new Map();
  for (const sh of ships) for (const c of cellsOfPlaced(sh)) occupied.set(c, sh.id);
  let banner;
  if (iAmReady) banner = turnBanner("Fleet ready", false, v.ready.every(Boolean) ? "" : `Waiting for ${v.players[1 - v.me].name} to place theirs`);
  else banner = turnBanner(ui.hotseat ? `${v.players[v.me].name}: place your fleet` : "Place your fleet", true, "Tap a ship, then a square. Tap a ship on the grid to pick it up.");
  const cells = (i) => {
    const id = occupied.get(i);
    return { cls: id ? "occ" : "", label: id ? def(id).name : "", onTap: iAmReady ? null : () => tapPlace(ui, v, i) };
  };
  const mine = iAmReady ? (v.mine || []) : ships;
  const chips = el("div", { className: "sb-tray" }, B.FLEET.map((f) => {
    const on = !!placed[f.id];
    return el("button", { type: "button", className: "sb-chip" + (selShip === f.id ? " sel" : "") + (on ? " done" : ""), disabled: iAmReady, "aria-pressed": selShip === f.id ? "true" : "false", onClick: () => { if (on) { delete placed[f.id]; } selShip = f.id; ui.redraw(); } }, [
      el("span", { className: "sb-chip-name", text: f.name }),
      el("span", { className: "sb-chip-len" }, Array.from({ length: f.len }, () => el("i"))),
    ]);
  }));
  const nodes = [banner, el("div", { className: "sb-wrap" }, [
    el("div", { className: "sb-main" }, [grid("mine place", cells, mine.map((sh) => ({ ship: sh, cls: "mine" })), { big: true })]),
    el("div", { className: "sb-side" }, [
      iAmReady ? null : chips,
      iAmReady ? null : el("div", { className: "sb-ctrl" }, [
        el("button", { className: "btn ghost small", type: "button", text: dir === "h" ? "Rotate: across" : "Rotate: down", onClick: () => { dir = dir === "h" ? "v" : "h"; ui.redraw(); } }),
        el("button", { className: "btn ghost small", type: "button", text: "Shuffle", onClick: () => { const f = B.randomFleet(Math.random); placed = {}; for (const s of f) placed[s.id] = s; ui.redraw(); } }),
        el("button", { className: "btn ghost small", type: "button", text: "Clear", disabled: !ships.length, onClick: () => { placed = {}; selShip = "carrier"; ui.redraw(); } }),
      ]),
      iAmReady ? null : el("button", { className: "btn", type: "button", disabled: !full, text: full ? "Ready for battle" : `Place ${B.FLEET.length - ships.length} more`, onClick: () => { const fleet = ships.map((s) => ({ id: s.id, r: s.r, c: s.c, dir: s.dir })); ui.act({ type: "place", ships: fleet }); } }),
    ]),
  ])];
  return nodes;
}

function tapPlace(ui, v, i) {
  const r = Math.floor(i / SIZE), c = i % SIZE;
  // a tap on a placed ship picks it up
  for (const sh of Object.values(placed)) if (cellsOfPlaced(sh).includes(i)) { delete placed[sh.id]; selShip = sh.id; dir = sh.dir; ui.redraw(); return; }
  if (!selShip || placed[selShip]) { const next = B.FLEET.find((f) => !placed[f.id]); if (!next) return; selShip = next.id; }
  const cand = { id: selShip, r, c, dir };
  const others = Object.values(placed).filter((s) => s.id !== selShip);
  // check only this ship: inside the grid and not on another ship
  const len = def(selShip).len;
  const end = dir === "v" ? r + len - 1 : c + len - 1;
  if (end >= SIZE) { toast(`The ${def(selShip).name} doesn't fit there. Try another square or rotate it.`); return; }
  const used = new Set(); for (const o of others) for (const x of cellsOfPlaced(o)) used.add(x);
  if (B.cellsOf({ ...cand, len }).some((x) => used.has(x))) { toast("Ships can't overlap."); return; }
  placed[selShip] = cand;
  const next = B.FLEET.find((f) => !placed[f.id]);
  selShip = next ? next.id : selShip;
  ui.redraw();
}

function renderBattle(ui) {
  const v = ui.view;
  const me = v.me >= 0 ? v.me : 0;
  const you = ui.hotseat ? v.turn : me;
  const opp = 1 - you;
  const myTurn = ui.canAct && v.phase === "battle" && v.me >= 0 && v.turn === v.me;
  const view = ui.hotseat ? ui.view : v;
  const out = v.out, inc = v.inc;
  const theirShips = (v.theirs || []).map((sh) => ({ ship: sh, cls: "sunk" }));

  let banner;
  const lastLine = lastText(v, you);
  if (v.phase === "done") banner = turnBanner(v.winner === v.me ? "Victory!" : `${v.players[v.winner].name} wins`, v.winner === v.me, v.last && v.last.resign ? `${v.players[1 - v.winner].name} resigned` : "Every ship has been sunk");
  else if (myTurn) banner = turnBanner(ui.hotseat ? `${v.players[v.turn].name}: fire!` : "Your shot", true, lastLine);
  else banner = turnBanner(`${v.players[v.turn].name}${v.players[v.turn].bot ? " is aiming" : "'s shot"}`, false, lastLine);

  const tcell = (i) => {
    const s = out[i];
    const cls = s === 1 ? "miss" : s === 2 ? "hit" : "";
    const fresh = v.last && v.last.by === you && v.last.r * SIZE + v.last.c === i;
    return { cls: `${cls}${aim === i ? " aim" : ""}${fresh ? " fresh" : ""}`, label: s === 1 ? "miss" : s === 2 ? "hit" : "", onTap: myTurn && s === 0 ? () => { aim = aim === i ? null : i; ui.redraw(); } : null };
  };
  const mcell = (i) => {
    const s = inc[i];
    const fresh = v.last && v.last.by === opp && v.last.r * SIZE + v.last.c === i;
    return { cls: `${s === 1 ? "miss" : s === 2 ? "hit" : ""}${fresh ? " fresh" : ""}`, label: s === 1 ? "miss" : s === 2 ? "hit" : "" };
  };
  const fleetLeft = (seat) => B.FLEET.filter((f) => !sunkOf(v, seat).includes(f.id));
  const roster = (seat, title) => el("div", { className: "sb-fleet" }, [
    el("span", { className: "sb-fleet-title", text: title }),
    ...B.FLEET.map((f) => el("span", { className: "sb-fl" + (sunkOf(v, seat).includes(f.id) ? " down" : ""), title: f.name, text: f.name[0] + f.len })),
  ]);
  const fire = myTurn ? el("button", { className: "btn", type: "button", disabled: aim === null, text: aim === null ? "Tap a square to aim" : `Fire at ${LETTERS[aim % SIZE]}${Math.floor(aim / SIZE) + 1}`, onClick: () => { const i = aim; aim = null; ui.act({ type: "fire", r: Math.floor(i / SIZE), c: i % SIZE }); } }) : null;
  return [banner, el("div", { className: "sb-wrap battle" }, [
    el("div", { className: "sb-main" }, [
      el("div", { className: "sb-title", text: `${v.players[opp].name}'s waters` }),
      grid("target", tcell, theirShips, { big: true }),
      roster(opp, "Their fleet"),
    ]),
    el("div", { className: "sb-side" }, [
      fire,
      el("div", { className: "sb-title", text: ui.hotseat ? `${v.players[you].name}'s fleet` : "Your fleet" }),
      grid("mine", mcell, (v.mine || []).map((sh) => ({ ship: sh, cls: "mine" + (sunkOf(v, you).includes(sh.id) ? " sunk" : "") })), { big: false }),
      roster(you, "Your fleet"),
      v.phase === "battle" && v.me >= 0 ? el("button", { className: "btn ghost small", type: "button", text: "Resign", onClick: async () => { if (await ui.confirm("Resign this game?", "Resign", "Keep playing")) ui.act({ type: "resign" }); } }) : null,
      v.phase === "done" ? ui.footer() : null,
    ]),
  ])];
}

function lastText(v, you) {
  const l = v.last;
  if (!l || l.resign) return "";
  const who = l.by === you ? "You" : v.players[l.by].name;
  const sq = `${LETTERS[l.c]}${l.r + 1}`;
  if (l.result === "miss") return `${who} fired at ${sq}: a miss`;
  if (l.result === "hit") return `${who} fired at ${sq}: a hit!`;
  return `${who} sank ${l.by === you ? "their" : "your"} ${def(l.ship).name}!`;
}

export const start = makeGame({
  id: "seabattle",
  engine: B,
  title: "Sea Battle",
  icon: () => icons.gem(),
  blurb: "Hide your fleet, then hunt theirs on a grid. A friend online, on one phone, or the computer.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "level", label: "Computer skill", choices: [["easy", "Easy"], ["normal", "Normal"], ["hard", "Hard"]] },
    { key: "again", label: "House rule", toggle: true, hint: "A hit earns another shot" },
    { key: "youFirst", label: "Who starts", toggle: true, hint: "You shoot first (against the computer)" },
  ],
  rules: [
    "Each player secretly places five ships on their own 10 by 10 grid: a carrier (5 squares), battleship (4), cruiser (3), submarine (3) and destroyer (2). Ships lie across or down, and can't overlap.",
    "To place a ship, tap it in the list, then tap the square where it should start. Rotate turns it, Shuffle places the whole fleet for you, and tapping a ship on your grid picks it up again.",
    "Then take turns firing at one square of the other player's grid. Tap a square to aim and press Fire. You are told whether it was a miss or a hit, and when a ship goes down, which one.",
    "Sink all five of the other fleet's ships to win. With the house rule on, a hit earns another shot.",
    "Pass and play: each person places their fleet behind a cover, and the phone is handed over before every shot. Against the computer, pick its skill on the start screen.",
  ],
  handoff: (v) => (v.phase === "place" && v.me >= 0 && !v.ready[v.me] ? { who: v.players[v.me].name, key: `p${v.me}` } : v.phase === "battle" ? { who: v.players[v.turn].name, key: `b${v.seq}` } : null),
  render,
});
