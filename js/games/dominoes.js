// Dominoes: the screen. The rules live in js/engines/dominoes.js (the same file the online server runs, and the computer player uses).
// The line of tiles runs across the middle (scroll it sideways when it gets long); tap a tile in your hand, then the end it should go on.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner, podium } from "../gamekit.js";
import * as D from "../engines/dominoes.js";
import { backStack } from "../pcards.js";
import { changed } from "../fx.js";
import { clickTone } from "../dice_ui.js";

let sel = null;               // the tile picked: [a, b]
let selKey = "";
let seenSeq = -1;

const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];
const half = (n) => el("span", { className: "dm-half" }, Array.from({ length: 9 }, (_, i) => el("i", { className: "dm-pip" + (PIPS[n].includes(i) ? " on" : "") })));
function tile(a, b, cls = "", onTap = null, label = "") {
  return el(onTap ? "button" : "div", { className: `dm-tile ${cls}${a === b ? " dbl" : ""}`, "aria-label": label || `${a} and ${b}`, ...(onTap ? { type: "button", onClick: onTap } : {}) }, [half(a), el("span", { className: "dm-bar" }), half(b)]);
}
const sameTile = (x, y) => x && y && ((x[0] === y[0] && x[1] === y[1]) || (x[0] === y[1] && x[1] === y[0]));

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const key = `${v.handNo}:${v.seq}`;
  if (key !== selKey) { selKey = key; sel = null; }
  if (v.phase === "scoring") return renderScoring(ui);

  const myTurn = v.me >= 0 && v.turn === me && ui.canAct;
  const hand = v.myHand || [];
  const plays = myTurn ? D.legalPlays(hand, v.board, v.must) : [];
  const mustDraw = myTurn && !plays.length && v.variant === "draw" && v.boneCount > 0;
  const selPlay = sel ? plays.find((p) => sameTile(p.tile, sel)) : null;

  let banner;
  if (myTurn) banner = turnBanner(ui.hotseat ? `${v.players[me].name}'s move` : "Your move", true, !v.board.length ? "Start with the highest double" : mustDraw ? "No tile fits: draw from the boneyard" : "");
  else banner = turnBanner(`${v.players[v.turn].name}${v.players[v.turn].bot ? " is thinking" : "'s move"}`, false, lastLine(v));
  const nodes = [banner];
  nodes.push(el("div", { className: "dm-chips" }, v.players.map((p, i) => el("div", { className: "dm-chip" + (v.turn === i ? " active" : "") + (i === me && v.me >= 0 ? " you" : "") }, [
    el("span", { className: "dm-chip-name", text: p.name + (i === v.me ? " (you)" : "") }),
    p.bot ? el("span", { className: "gk-cpu-tag", text: "computer" }) : null,
    el("span", { className: "dm-chip-tiles", "aria-label": `${v.counts[i]} tiles` }, [backTiles(i === me && v.me >= 0 ? 0 : v.counts[i]), i === me && v.me >= 0 ? null : el("b", { text: String(v.counts[i]) })]),
    el("span", { className: "dm-chip-score", text: String(v.scores[i]) }),
  ]))));

  // the line of tiles, with the ends lit when the picked tile can go there
  const chain = el("div", { className: "dm-chain", role: "list" });
  const endBtn = (end) => {
    const ok = selPlay && selPlay.ends.includes(end);
    const open = end === "L" ? D.ends(v.board).L : D.ends(v.board).R;
    return ok ? el("button", { type: "button", className: "dm-endmark " + end, "aria-label": `Play on the ${end === "L" ? "left" : "right"} end, ${open}`, onClick: () => playIt(ui, end) }, [el("span", { text: String(open) })]) : null;
  };
  if (v.board.length) {
    const isNew = (i) => v.last && !v.last.pass && !v.last.draw && ((v.last.end === "L" && i === 0) || (v.last.end === "R" && i === v.board.length - 1) || v.last.end === "first");
    chain.append(...[endBtn("L"), ...v.board.map((t, i) => tile(t.a, t.b, "laid" + (isNew(i) ? " new" : ""))), endBtn("R")].filter(Boolean));
  } else chain.append(el("span", { className: "dm-empty", text: "The first tile goes here" }));
  const bone = el("button", { type: "button", className: "dm-bone" + (mustDraw ? " live" : ""), disabled: !mustDraw, "aria-label": `Boneyard, ${v.boneCount} tiles`, onClick: () => ui.act({ type: "draw" }) }, [
    v.variant === "draw" ? backTiles(Math.min(4, v.boneCount), "stack") : null,
    el("span", { className: "dm-cap", text: v.variant === "draw" ? `Boneyard ${v.boneCount}${mustDraw ? " · draw" : ""}` : "Block game" }),
  ]);
  nodes.push(el("div", { className: "dm-table" }, [chain, bone]));

  if (v.me >= 0) {
    if (sel && !hand.some((t) => sameTile(t, sel))) sel = null;
    const playable = new Set(plays.map((p) => `${p.tile[0]}${p.tile[1]}`));
    nodes.push(el("div", { className: "dm-hand" }, hand.map((t) => tile(t[0], t[1], "v" + (sameTile(sel, t) ? " sel" : "") + (myTurn && !playable.has(`${t[0]}${t[1]}`) ? " dim" : ""), myTurn ? () => pick(ui, v, t, plays) : null))));
    if (myTurn) {
      const btns = [];
      if (selPlay) for (const end of selPlay.ends) { if (!v.board.length) { btns.push(el("button", { className: "btn", type: "button", text: "Play it", onClick: () => playIt(ui, "L") })); break; } const open = end === "L" ? D.ends(v.board).L : D.ends(v.board).R; btns.push(el("button", { className: "btn" + (selPlay.ends.length > 1 && btns.length ? " ghost" : ""), type: "button", text: selPlay.ends.length > 1 ? `${end === "L" ? "Left" : "Right"} end (${open})` : "Play it", onClick: () => playIt(ui, end) })); }
      nodes.push(el("div", { className: "eu-bid-row dm-actions" + (btns.length === 1 ? " one" : "") }, btns.length ? btns : [el("button", { className: "btn", type: "button", disabled: true, text: mustDraw ? "Tap the boneyard to draw" : "Tap a tile to play it" })]));
    } else nodes.push(el("div", { className: "ct-actions quiet" }));
  } else nodes.push(el("p", { className: "muted center", text: "You are watching this table." }));

  if (v.seq !== seenSeq) {
    const first = seenSeq === -1; seenSeq = v.seq;
    setTimeout(() => { const c = document.querySelector(".dm-chain"); if (c) { const n = c.querySelector(".dm-tile.new"); if (n) n.scrollIntoView({ inline: "center", block: "nearest", behavior: first ? "auto" : "smooth" }); else c.scrollLeft = (c.scrollWidth - c.clientWidth) / 2; } }, 30);
    if (!first && v.last && !v.last.pass) { try { clickTone(v.last.draw ? 200 : 300, 0.05, 0.06, "triangle"); } catch (_) { /* sound is optional */ } }
  }
  return nodes;
}

function backTiles(n, cls = "") {
  return el("span", { className: "dm-backs " + cls }, Array.from({ length: Math.min(n, 8) }, () => el("i", { className: "dm-back" })));
}

function lastLine(v) {
  const l = v.last;
  if (!l) return "";
  const name = v.players[l.seat].name;
  if (l.pass) return `${name} had no tile to play`;
  if (l.draw) return `${name} drew a tile`;
  return `${name} played ${l.tile[0]}-${l.tile[1]}`;
}

function pick(ui, v, t, plays) {
  const p = plays.find((x) => sameTile(x.tile, t));
  if (!p) { toast(v.board.length ? "That tile doesn't match either end." : "The highest double starts the game."); return; }
  if (sameTile(sel, t) && p.ends.length === 1) { playIt(ui, p.ends[0]); return; }
  sel = t; ui.redraw();
}

function playIt(ui, end) {
  const t = sel; sel = null;
  if (t) ui.act({ type: "play", tile: t, end });
}

function renderScoring(ui) {
  const v = ui.view;
  const sm = v.summary;
  const rows = v.players.map((p, i) => ({ i, name: p.name, left: v.hands[i], total: sm.totals[i] })).sort((a, b) => a.total - b.total);
  return [
    turnBanner(sm.winner === null ? "Nobody wins the round" : `${v.players[sm.winner].name} wins the round`, sm.winner === v.me, sm.blocked ? "The game was blocked: the lowest hand wins" : "Out of tiles: domino!"),
    el("div", { className: "panel center hx-sum" }, [
      sm.winner !== null ? el("p", { className: "hx-moon", text: `${v.players[sm.winner].name} scores ${sm.gain}.` }) : el("p", { className: "hx-moon", text: "The lowest hands were level: no score." }),
      el("div", { className: "dm-left" }, rows.map((r) => el("div", { className: "dm-left-row" + (r.i === sm.winner ? " win" : "") }, [
        el("span", { className: "dm-left-name", text: r.name + (r.i === v.me ? " (you)" : "") }),
        el("span", { className: "dm-left-tiles" }, r.left.length ? r.left.map((t) => tile(t[0], t[1], "small")) : [el("em", { text: "out" })]),
        el("b", { text: String(r.total) }),
      ]))),
      el("div", { className: "hx-rows", style: "margin-top:12px;" }, v.players.map((p, i) => el("div", { className: "hx-row" + (i === v.me ? " you" : "") }, [
        el("span", { className: "hx-rname", text: p.name }),
        el("span", { className: "hx-gain" + (sm.winner === i ? " good" : ""), text: sm.winner === i ? `+${sm.gain}` : "0" }),
        el("span", { className: "hx-total", text: String(sm.scores[i]) }),
      ]))),
      el("p", { className: "muted", style: "margin:10px 0 0; font-size:0.85rem;", text: `First to ${v.target} wins the game.` }),
      el("button", { className: "btn", type: "button", style: "margin-top:12px;", text: "Next round", onClick: () => ui.act({ type: "next" }) }),
    ]),
  ];
}

function renderDone(ui) {
  const v = ui.view;
  const rows = D.standings(v).map((r) => ({ name: r.name, score: r.score }));
  return [el("div", { className: "panel center" }, [el("h2", { text: `${v.players[v.winner].name} wins!` }), podium(rows, "pts")]), ui.footer()];
}

export const start = makeGame({
  id: "dominoes",
  engine: D,
  title: "Dominoes",
  icon: () => icons.dominoes(),
  blurb: "Match the ends and be first out. Two to four players, online, on one phone, or against the computer.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "variant", label: "Game", choices: [["draw", "Draw"], ["block", "Block"]] },
    { key: "target", label: "Play to", choices: [[50, "50"], [100, "100"], [150, "150"]] },
  ],
  rules: [
    "Two to four players use the 28 tiles of a double-six set. Everyone gets a hand and the rest wait in the boneyard.",
    "The player with the highest double starts (later rounds: whoever won the last one starts with any tile).",
    "On your turn, add one tile to either end of the line so the touching halves match (a 4 against a 4). Tap a tile, then tap the end it should go on (or the button). Tiles that don't fit are dimmed.",
    "If you can't play: in the Draw game you take tiles from the boneyard until you can play one; in the Block game you pass. If the boneyard is empty you pass too.",
    "The round ends when someone plays their last tile (domino!) or when nobody can play (blocked).",
    "Scoring: whoever goes out scores all the pips left in everyone else's hands. In a blocked game the lowest hand wins and scores the difference.",
    "The first player to the target score wins the game.",
    "Pass and play: when more than one person shares the phone, it asks you to hand it over before each turn. Against the computer there is no handing over.",
  ],
  handoff: (v) => (v.phase === "play" ? { who: v.players[v.turn].name, key: `t${v.handNo}:${v.seq}` } : null),
  render,
});
