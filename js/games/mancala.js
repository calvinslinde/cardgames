// Mancala (Kalah): the screen. The rules live in js/engines/mancala.js (the same file the online server runs, and the computer player uses).
// A wooden board with glass stones. Your row is along the bottom with your store on the right, as if the board lay in front of you.
import { el } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner } from "../gamekit.js";
import * as M from "../engines/mancala.js";
import { reduced } from "../fx.js";
import { clickTone } from "../dice_ui.js";

let seenSeq = -1;
const COLORS = ["#3fa3a8", "#f0a25a", "#e0614a", "#f4e7c4", "#9b6bb3", "#7fb069", "#d9b44a"];

// pseudo-random but fixed positions for stone j of a pit, so a pit does not reshuffle every time the screen is redrawn
function spot(i, j) {
  const r = (a, b) => { let x = Math.sin((i + 1) * 12.9898 + (j + 1) * 78.233 + a * 3.7) * 43758.5453; x -= Math.floor(x); return b * x; };
  const ang = r(1, Math.PI * 2), rad = 0.12 + Math.sqrt(r(2, 1)) * 0.3;
  return { x: 50 + Math.cos(ang) * rad * 100, y: 50 + Math.sin(ang) * rad * 100, c: COLORS[Math.floor(r(3, COLORS.length))], s: 0.82 + r(4, 0.3) };
}

function pit(v, i, opts) {
  const n = v.pits[i];
  const isStore = i === 6 || i === 13;
  const shown = Math.min(n, isStore ? 26 : 12);
  const stones = [];
  for (let j = 0; j < shown; j++) {
    const p = spot(i, j);
    stones.push(el("span", { className: "mk-stone", style: `left:${p.x}%; top:${p.y}%; background:${p.c}; --s:${p.s};` }));
  }
  const cls = `mk-cell ${isStore ? "store" : "pit"}${opts.live ? " live" : ""}${opts.mine ? " mine" : " theirs"}${opts.last ? " lastpit" : ""}`;
  const label = `${isStore ? "Store" : "Pit"}, ${n} stone${n === 1 ? "" : "s"}`;
  const node = el(opts.live ? "button" : "div", { className: cls, "data-i": String(i), "aria-label": label, style: opts.style, ...(opts.live ? { type: "button", onClick: opts.onTap } : {}) }, [
    el("span", { className: "mk-well" }, stones),
    el("span", { className: "mk-n", text: String(n) }),
  ]);
  return node;
}

function renderBar(v, seat, you) {
  const p = v.players[seat];
  return el("div", { className: "ck-bar" + (v.turn === seat && !v.result ? " active" : "") }, [
    el("span", { className: "ck-bar-name", text: p.name + (you ? " (you)" : "") }),
    p.bot ? el("span", { className: "gk-cpu-tag", text: "computer" }) : null,
    el("span", { className: "ck-bar-count", text: `Store ${v.pits[M.store(seat)]}` }),
  ]);
}

function render(ui) {
  const v = ui.view;
  const me = v.me >= 0 ? v.me : 0;
  const you = ui.hotseat ? v.turn : me;               // on one shared phone the player to move sits at the bottom
  const opp = 1 - you;
  const myTurn = ui.canAct && !v.result && v.me >= 0 && v.turn === v.me;
  const legal = new Set(myTurn ? M.legalPits(v.pits, v.turn) : []);
  const lastPits = new Set(v.last ? v.last.path : []);

  let banner;
  if (v.result) {
    const r = v.result;
    banner = r.winner === null ? turnBanner("A draw", false, `${r.scores[0]} each`) : turnBanner(`${v.players[r.winner].name} wins`, r.winner === v.me, `${r.scores[r.winner]} to ${r.scores[1 - r.winner]}${r.resigned ? ` (${v.players[1 - r.winner].name} resigned)` : ""}`);
  } else if (myTurn) banner = turnBanner(ui.hotseat ? `${v.players[v.turn].name}'s move` : "Your move", true, v.last && v.last.by === v.turn && v.last.extra ? "Your last stone landed in your store: go again" : "");
  else banner = turnBanner(`${v.players[v.turn].name}${v.players[v.turn].bot ? " is thinking" : "'s move"}`, false, v.last && v.last.by === v.turn && v.last.extra ? "Landed in the store: going again" : "");

  const cells = [];
  // On its side (landscape) the board lies in front of you: your pits along the bottom left to right, theirs along the top right to left, your store on
  // the right and theirs on the left. Held upright (portrait) the same board is turned a quarter: your pits down the left, your store at the bottom, theirs up
  // the right and their store at the top, so the pits are big enough for a thumb.
  for (let k = 0; k < 6; k++) {
    const mi = M.pitIndex(you, k), oi = M.pitIndex(opp, k);
    cells.push(pit(v, mi, { mine: true, live: legal.has(k) && v.turn === you, last: lastPits.has(mi), onTap: () => ui.act({ type: "sow", pit: k }), style: `--r:2; --c:${2 + k}; --pr:${2 + k}; --pc:1;` }));
    cells.push(pit(v, oi, { mine: false, live: false, last: lastPits.has(oi), style: `--r:1; --c:${7 - k}; --pr:${7 - k}; --pc:2;` }));
  }
  cells.push(pit(v, M.store(you), { mine: true, last: lastPits.has(M.store(you)), style: "--r:1 / span 2; --c:8; --pr:8; --pc:1 / span 2;" }));
  cells.push(pit(v, M.store(opp), { mine: false, last: lastPits.has(M.store(opp)), style: "--r:1 / span 2; --c:1; --pr:1; --pc:1 / span 2;" }));

  if (v.seq !== seenSeq) {
    const first = seenSeq === -1;
    seenSeq = v.seq;
    if (!first && v.last) setTimeout(() => animate(v), 0);
  }
  return [
    el("div", { className: "mk-wrap" }, [
      el("div", { className: "ck-banner" }, [banner]),
      el("div", { className: "ck-top" }, [renderBar(v, opp, false)]),
      el("div", { className: "mk-boardwrap" }, [el("div", { className: "mk-board" }, cells)]),
      el("div", { className: "ck-bottom" }, [renderBar(v, you, !ui.hotseat && v.me >= 0)]),
      el("div", { className: "ck-actions" }, [
        !v.result && v.me >= 0 ? el("button", { className: "btn ghost small", type: "button", text: "Resign", onClick: async () => { if (await ui.confirm("Resign this game?", "Resign", "Keep playing")) ui.act({ type: "resign" }); } }) : null,
        v.result ? ui.footer() : null,
      ]),
    ]),
  ];
}

// the stones run round the board: each pit it lands in lights up in turn
function animate(v) {
  const path = v.last.path;
  const quiet = reduced();
  path.forEach((i, j) => {
    setTimeout(() => {
      const node = document.querySelector(`.mk-cell[data-i="${i}"]`);
      if (node && node.animate && !quiet) node.animate([{ transform: "scale(1)", filter: "brightness(1)" }, { transform: "scale(1.07)", filter: "brightness(1.35)" }, { transform: "scale(1)", filter: "brightness(1)" }], { duration: 260 });
      try { clickTone(360 + j * 22, 0.035, 0.05, "triangle"); } catch (_) { /* sound is optional */ }
    }, j * 95);
  });
  if (v.last.capture) setTimeout(() => {
    for (const i of [v.last.capture.pit, v.last.capture.across]) { const n = document.querySelector(`.mk-cell[data-i="${i}"]`); if (n && n.animate && !quiet) n.animate([{ boxShadow: "0 0 0 0 rgba(246,189,106,0.9)" }, { boxShadow: "0 0 0 14px rgba(246,189,106,0)" }], { duration: 700 }); }
    try { clickTone(180, 0.12, 0.08, "square"); } catch (_) { /* sound is optional */ }
  }, path.length * 95 + 60);
}

export const start = makeGame({
  id: "mancala",
  engine: M,
  title: "Mancala",
  icon: () => icons.gem(),
  blurb: "Sow the stones round the board, win extra turns and capture. A friend online, on one phone, or the computer.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "stones", label: "Stones in each pit", choices: [[3, "3"], [4, "4"], [6, "6"]] },
    { key: "level", label: "Computer skill", choices: [["easy", "Easy"], ["normal", "Normal"], ["hard", "Hard"]] },
    { key: "youFirst", label: "Who starts", toggle: true, hint: "You move first (against the computer)" },
  ],
  rules: [
    "Two players. Each has six pits in a row and a store (yours is the long pit at the bottom when the phone is upright, on the right when it is on its side). Every pit starts with the same number of stones.",
    "On your turn, tap one of your pits. Its stones are picked up and dropped one at a time into the pits that follow, going round the board (your store counts, your opponent's store is skipped).",
    "If your last stone lands in your store, you move again.",
    "If your last stone lands in an empty pit on your side, and the pit across from it has stones, you capture those stones and your own last stone into your store.",
    "The game ends when one player's pits are all empty. The other player keeps the stones left on their side, and whoever has more in their store wins.",
    "Pass and play: two people take turns on one phone, and the board turns to face whoever's move it is. Against the computer, pick its skill on the start screen.",
  ],
  render,
});
