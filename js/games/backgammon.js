// Backgammon: the screen. The rules live in js/engines/backgammon.js (the same file the online server runs, and the computer player uses).
// You always see the board from your own side: your home board is the bottom right, your checkers move from the top right round to it.
// Tap a checker that can move (they are ringed), then tap a lit point (or the tray to bear off). Undo takes back a move you have not finished the turn with.
import { el, toast } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner } from "../gamekit.js";
import * as G from "../engines/backgammon.js";
import { reduced } from "../fx.js";
import { clickTone } from "../dice_ui.js";

let sel = null;                 // the point (or "bar") of the checker picked up
let selKey = "";
let seenSeq = -1;
const PIPS = [[], [4], [0, 8], [0, 4, 8], [0, 2, 6, 8], [0, 2, 4, 6, 8], [0, 2, 3, 5, 6, 8]];

const rel = (abs, me) => (me === 0 ? abs : 25 - abs);          // a point as the player at the bottom numbers it
const absOf = (q, me) => (me === 0 ? q : 25 - q);
function cellOf(q) {
  if (q >= 13) return { row: 1, col: q <= 18 ? q - 12 : q - 11 };
  return { row: 3, col: q >= 7 ? 13 - q : 14 - q };
}

function die(n, used) {
  return el("span", { className: "bg-die" + (used ? " used" : ""), "aria-label": `die showing ${n}` }, Array.from({ length: 9 }, (_, i) => el("i", { className: PIPS[n].includes(i) ? "on" : "" })));
}

function checkers(n, side, top) {
  const shown = Math.min(n, 5);
  const out = [];
  for (let i = 0; i < shown; i++) out.push(el("span", { className: `bg-ck ${side === 0 ? "w" : "b"}` }));
  if (n > 5) out[out.length - 1].appendChild(el("b", { text: String(n) }));
  return out;
}

function render(ui) {
  const v = ui.view;
  if (v.phase === "done") return renderDone(ui);
  const me = v.me >= 0 ? v.me : 0;
  const you = ui.hotseat ? v.turn : me;                           // the board is turned to face whoever is playing
  const opp = 1 - you;
  const key = `${v.gameNo}:${v.seq}`;
  if (key !== selKey) { selKey = key; sel = null; }
  const myTurn = ui.canAct && v.me >= 0 && v.turn === v.me && (v.phase === "roll" || v.phase === "move");
  const st = { pts: v.pts, bar: v.bar, off: v.off };
  const legal = myTurn && v.phase === "move" ? G.legalMoves(st, v.turn, v.remaining) : [];
  const barPt = v.turn === 0 ? 25 : 0;
  const sources = new Set(legal.map((m) => m.from));
  const dests = new Set(sel === null ? [] : legal.filter((m) => m.from === sel).map((m) => m.to));
  const sg = you === 0 ? 1 : -1;
  const lastTo = new Set((v.lastTurn && v.lastTurn.moves ? v.lastTurn.moves : []).map((m) => m.to));
  const moved = new Set(v.moves.map((m) => m.to));

  let banner;
  const sub = lastLine(v, you);
  if (v.phase === "scoring") banner = turnBanner(`${v.players[v.summary.winner].name} wins the game`, v.summary.winner === v.me, `${v.summary.kind === "game" ? "" : v.summary.kind + " · "}${v.summary.points} point${v.summary.points === 1 ? "" : "s"}`);
  else if (myTurn && v.phase === "roll") banner = turnBanner(ui.hotseat ? `${v.players[v.turn].name}: roll` : "Your roll", true, sub);
  else if (myTurn) banner = turnBanner(ui.hotseat ? `${v.players[v.turn].name}'s move` : "Your move", true, `${v.remaining.length} move${v.remaining.length === 1 ? "" : "s"} to play${v.bar[v.turn] ? " · bring your checker in from the bar" : ""}`);
  else banner = turnBanner(`${v.players[v.turn].name}${v.players[v.turn].bot ? " is thinking" : v.phase === "roll" ? " is about to roll" : "'s move"}`, false, sub);

  const cells = [];
  for (let q = 1; q <= 24; q++) {
    const abs = absOf(q, you);
    const n = v.pts[abs] * sg;                                     // positive: mine
    const side = n > 0 ? you : opp;
    const count = Math.abs(v.pts[abs]);
    const { row, col } = cellOf(q);
    const isSrc = sources.has(abs) && sel === null;
    const isSel = sel === abs;
    const isDest = dests.has(abs);
    const cls = `bg-pt ${row === 1 ? "top" : "bot"} ${q % 2 ? "odd" : "even"}${isSrc ? " src" : ""}${isSel ? " sel" : ""}${isDest ? " dest" : ""}${lastTo.has(abs) || moved.has(abs) ? " last" : ""}`;
    const tap = myTurn && v.phase === "move" && (isSrc || isDest || sources.has(abs) || sel !== null) ? () => tapPoint(ui, v, abs, legal) : null;
    cells.push(el(tap ? "button" : "div", { className: cls, style: `grid-row:${row}; grid-column:${col};`, "data-q": String(q), "data-abs": String(abs), "aria-label": `Point ${q}${count ? `, ${count} ${side === you ? "yours" : "theirs"}` : ""}`, ...(tap ? { type: "button", onClick: tap } : {}) }, [
      el("span", { className: "bg-tri" }),
      el("span", { className: "bg-stack" }, count ? checkers(count, side, row === 1) : []),
      el("span", { className: "bg-num", "aria-hidden": "true", text: String(q) }),
    ]));
  }
  // the bar: their checkers on the top half, yours on the bottom half
  const myBar = v.bar[you], theirBar = v.bar[opp];
  cells.push(el("div", { className: "bg-bar top", style: "grid-row:1; grid-column:7;" }, checkers(theirBar, opp, true)));
  const barTap = myTurn && v.phase === "move" && sources.has(barPt) ? () => { sel = sel === barPt ? null : barPt; ui.redraw(); } : null;
  cells.push(el(barTap ? "button" : "div", { className: "bg-bar bot" + (barTap ? " src" + (sel === barPt ? " sel" : "") : ""), style: "grid-row:3; grid-column:7;", "aria-label": `Your bar, ${myBar} checker${myBar === 1 ? "" : "s"}`, ...(barTap ? { type: "button", onClick: barTap } : {}) }, checkers(myBar, you, false)));
  // the middle strip: the dice, or the Roll button
  cells.push(el("div", { className: "bg-mid", style: "grid-row:2; grid-column:1 / span 13;" }, midContent(ui, v, myTurn)));
  // the trays where checkers are borne off
  const offOk = dests.has("off");
  cells.push(el("div", { className: "bg-tray top", style: "grid-row:1; grid-column:14;", "aria-label": `Their tray, ${v.off[opp]} off` }, Array.from({ length: v.off[opp] }, () => el("i", { className: `bg-flat ${opp === 0 ? "w" : "b"}` }))));
  cells.push(el(offOk ? "button" : "div", { className: "bg-tray bot" + (offOk ? " dest" : ""), style: "grid-row:3; grid-column:14;", "aria-label": `Your tray, ${v.off[you]} off`, ...(offOk ? { type: "button", onClick: () => tapOff(ui, v, legal) } : {}) }, Array.from({ length: v.off[you] }, () => el("i", { className: `bg-flat ${you === 0 ? "w" : "b"}` }))));

  const bar = (seat, who) => el("div", { className: "ck-bar" + (v.turn === seat && (v.phase === "roll" || v.phase === "move") ? " active" : "") }, [
    el("span", { className: `ck-chip ${seat === 0 ? "white" : "dark"}`, "aria-hidden": "true" }),
    el("span", { className: "ck-bar-name", text: v.players[seat].name + (who ? " (you)" : "") }),
    v.players[seat].bot ? el("span", { className: "gk-cpu-tag", text: "computer" }) : null,
    el("span", { className: "ck-bar-count", text: `${v.scores[seat]} of ${v.target} · ${G.pipCount(st, seat)} pips` }),
  ]);
  if (v.seq !== seenSeq) {
    const first = seenSeq === -1; seenSeq = v.seq;
    if (!first) { try { if (v.phase === "move" && v.moves.length === 0) clickTone(420, 0.06, 0.07, "square"); else if (v.moves.length) clickTone(v.moves[v.moves.length - 1].hit ? 150 : 280, 0.05, 0.07, "triangle"); } catch (_) { /* sound is optional */ } }
  }
  const actions = [];
  if (myTurn && v.phase === "move" && v.snaps.length) actions.push(el("button", { className: "btn ghost small", type: "button", text: "Undo", onClick: () => ui.act({ type: "undo" }) }));
  if (v.phase === "scoring") actions.push(el("button", { className: "btn", type: "button", text: "Next game", onClick: () => ui.act({ type: "next" }) }));
  if (v.phase !== "scoring" && v.me >= 0) actions.push(el("button", { className: "btn ghost small", type: "button", text: "Resign", onClick: async () => { if (await ui.confirm("Resign the whole match?", "Resign", "Keep playing")) ui.act({ type: "resign" }); } }));
  return [el("div", { className: "bg-wrap" }, [
    el("div", { className: "ck-banner" }, [banner]),
    el("div", { className: "ck-top" }, [bar(opp, false)]),
    el("div", { className: "bg-boardwrap" }, [el("div", { className: "bg-board" }, cells)]),
    el("div", { className: "ck-bottom" }, [bar(you, !ui.hotseat && v.me >= 0)]),
    el("div", { className: "bg-actions" }, actions),
  ])];
}

function midContent(ui, v, myTurn) {
  if (v.phase === "roll" && myTurn) return [el("button", { className: "btn bg-roll", type: "button", text: "Roll the dice", onClick: () => ui.act({ type: "roll" }) })];
  if (v.phase === "scoring") return [el("span", { className: "bg-msg", text: v.summary.kind === "game" ? "Game over" : v.summary.kind })];
  if (!v.dice) return [el("span", { className: "bg-msg", text: v.lastTurn && v.lastTurn.noMove ? "no legal move" : "" })];
  const doubles = v.dice[0] === v.dice[1];
  const dice = doubles ? [v.dice[0], v.dice[0], v.dice[0], v.dice[0]] : v.dice;
  const left = v.remaining.slice();
  return dice.map((d) => { const k = left.indexOf(d); const used = k < 0; if (!used) left.splice(k, 1); return die(d, used); });
}

function lastLine(v, you) {
  const l = v.lastTurn;
  if (!l || !l.dice) return "";
  const who = l.seat === you ? "You" : v.players[l.seat].name;
  const hits = (l.moves || []).filter((m) => m.hit).length;
  if (l.noMove) return `${who} rolled ${l.dice[0]}-${l.dice[1]} and had no legal move`;
  return `${who} rolled ${l.dice[0]}-${l.dice[1]}${hits ? ` and hit ${hits === 1 ? "a checker" : hits + " checkers"}` : ""}`;
}

function tapPoint(ui, v, abs, legal) {
  const barPt = v.turn === 0 ? 25 : 0;
  if (sel !== null) {
    const m = legal.find((x) => x.from === sel && x.to === abs);
    if (m) { const from = sel === barPt ? "bar" : sel; sel = null; ui.act({ type: "move", from, to: abs }); return; }
  }
  if (legal.some((x) => x.from === abs)) { sel = sel === abs ? null : abs; ui.redraw(); return; }
  if (sel !== null) { sel = null; ui.redraw(); }
}

function tapOff(ui, v, legal) {
  const barPt = v.turn === 0 ? 25 : 0;
  if (sel === null) return;
  if (legal.some((x) => x.from === sel && x.to === "off")) { const from = sel === barPt ? "bar" : sel; sel = null; ui.act({ type: "move", from, to: "off" }); }
}

function renderDone(ui) {
  const v = ui.view;
  const rows = G.standings(v);
  return [
    el("div", { className: "panel center" }, [
      el("h2", { text: `${v.players[v.winner].name} wins the match!` }),
      el("p", { className: "muted", text: v.summary && v.summary.kind !== "resign" ? `The last game was ${v.summary.kind === "game" ? "a win" : "a " + v.summary.kind} for ${v.players[v.summary.winner].name}.` : "" }),
      el("div", { className: "hx-rows" }, rows.map((r, i) => el("div", { className: "hx-row" + (i === 0 ? " lead" : "") }, [el("span", { className: "hx-rname", text: r.name }), el("span", { className: "hx-gain" }), el("span", { className: "hx-total", text: String(r.score) })]))),
    ]),
    ui.footer(),
  ];
}

export const start = makeGame({
  id: "backgammon",
  engine: G,
  title: "Backgammon",
  icon: () => icons.dice(),
  blurb: "Race your checkers home, hit blots, bear off first. A friend online, on one phone, or the computer.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "target", label: "Match to (points)", choices: [[1, "1"], [3, "3"], [5, "5"], [7, "7"]] },
    { key: "level", label: "Computer skill", choices: [["easy", "Easy"], ["normal", "Normal"]] },
    { key: "youFirst", label: "Who starts", toggle: true, hint: "You are White (against the computer)" },
  ],
  rules: [
    "Two players, fifteen checkers each. Your checkers travel all the way round the board to your home board (the bottom right as you see it), and then you bear them off. First to bear off all fifteen wins the game.",
    "Each turn, roll two dice (the Roll button). Play each number with one checker, moving it that many points. Doubles count four times. You can move onto an empty point, a point of your own, or a point with just one enemy checker, which you hit. Two or more enemy checkers block a point.",
    "A hit checker goes on the bar in the middle. Its owner must bring it in on their next roll (into the enemy home board) before moving anything else.",
    "You must play both dice if you can, and if only one die can be played, the bigger one. If nothing can be played, the turn passes by itself.",
    "To move: tap a checker that has a ring (the ones that can move), then tap a lit point. Tap the lit tray at the right to bear off. Undo takes back a move before your turn is over.",
    "Once all your checkers are in your home board you may bear them off, with an exact number or, if there is nothing on a higher point, a larger one.",
    "A win scores 1 point. A gammon (the loser has borne off nothing) scores 2, and a backgammon (they also still have a checker on the bar or in your home board) scores 3. The match goes to the chosen number of points.",
    "Pass and play: two people share the phone and the board turns to face whoever's move it is. Against the computer, choose its skill on the start screen.",
  ],
  render,
});
