// Checkers: the screen. The rules live in js/engines/checkers.js (the same file the online server runs, and the computer player uses).
// Tap a piece, then tap where it goes. When a jump is compulsory only the pieces that can jump light up; a chain of jumps is tapped
// landing by landing (or in one tap when there is only one way to finish it).
import { el } from "../ui.js";
import { icons } from "../icons.js";
import { makeGame, turnBanner } from "../gamekit.js";
import * as C from "../engines/checkers.js";
import { changed, reduced, forget } from "../fx.js";
import { clickTone } from "../dice_ui.js";

let selSq = null;               // the piece picked up
let path = [];                  // landings chosen so far on a multiple jump
let selKey = "";
let prevBoard = null;           // the board before the last redraw, to show what was just captured
let animSeq = -1;

const SIDE = ["Red", "White"];
const count = (board, side) => board.filter((p) => p !== 0 && C.sideOf(p) === side).length;
const startsWith = (full, part) => part.every((x, i) => full[i] === x);

const CROWN = '<svg viewBox="0 0 24 24" aria-hidden="true"><path d="M3 18h18l1.2-9.2-4.6 3.7L12 5 6.4 12.5 1.8 8.8z"/><rect x="3.2" y="19.2" width="17.6" height="2.2" rx="1"/></svg>';

function piece(p, extra = "") {
  const king = p === 2 || p === 4;
  return el("div", { className: `ck-pc ${p <= 2 ? "red" : "white"}${king ? " king" : ""}${extra ? " " + extra : ""}` }, king ? [el("span", { className: "ck-crown", html: CROWN })] : []);
}

function renderBar(v, seat, you) {
  const p = v.players[seat];
  const n = count(v.board, seat);
  return el("div", { className: "ck-bar" + (v.turn === seat && !v.result ? " active" : "") }, [
    el("span", { className: `ck-chip ${seat === 0 ? "red" : "white"}`, "aria-hidden": "true" }),
    el("span", { className: "ck-bar-name", text: p.name + (you ? " (you)" : "") }),
    p.bot ? el("span", { className: "gk-cpu-tag", text: "computer" }) : null,
    el("span", { className: "ck-bar-count", text: `${SIDE[seat]} · ${n} piece${n === 1 ? "" : "s"}` }),
  ]);
}

function render(ui) {
  const v = ui.view;
  if (String(v.seq) !== selKey) { selKey = String(v.seq); selSq = null; path = []; }
  const me = v.me >= 0 ? v.me : 0;
  const flip = me === 1 && !ui.hotseat;
  const myTurn = ui.canAct && !v.result && v.me >= 0 && v.turn === v.me;
  const moves = myTurn ? C.legalMoves(v.board, v.turn) : [];
  const mustJump = moves.length > 0 && moves[0].captures.length > 0;
  const movable = new Set(moves.map((m) => m.from));
  const cands = selSq !== null ? moves.filter((m) => m.from === selSq && startsWith(m.path, path)) : [];
  const dests = new Set(cands.filter((m) => m.path.length > path.length).map((m) => m.path[path.length]));
  const lastSqs = new Set(v.last ? [v.last.from, v.last.path[v.last.path.length - 1]] : []);

  // ── what to say ──
  let banner;
  if (v.result) {
    const r = v.result;
    const why = { resign: "resigned", blocked: "has no move left", "no pieces": "has no pieces left", repeat: "The same position came up three times", fortymoves: "No captures or men moved for 80 moves" }[r.why] || "";
    if (r.winner === null) banner = turnBanner("A draw", false, why);
    else banner = turnBanner(`${v.players[r.winner].name} wins`, r.winner === v.me, r.why === "resign" ? `${v.players[1 - r.winner].name} resigned` : r.why === "blocked" ? `${v.players[1 - r.winner].name} has no move left` : "");
  } else if (myTurn) {
    banner = turnBanner(ui.hotseat ? `${v.players[v.turn].name}'s move` : "Your move", true, mustJump ? "You must jump" : "");
  } else banner = turnBanner(`${v.players[v.turn].name}${v.players[v.turn].bot ? " is thinking" : "'s move"}`, false);

  // ── the board ──
  const cells = [];
  for (let vr = 0; vr < 8; vr++) for (let vc = 0; vc < 8; vc++) {
    const r = flip ? 7 - vr : vr, c = flip ? 7 - vc : vc;
    const sq = r * 8 + c;
    const dark = (r + c) % 2 === 1;
    if (!dark) { cells.push(el("div", { className: "ck-sq lt", "aria-hidden": "true" })); continue; }
    const p = v.board[sq];
    const cls = ["ck-sq", "dk"];
    if (selSq === sq) cls.push("sel");
    if (dests.has(sq)) cls.push("dest");
    if (path.includes(sq)) cls.push("via");
    if (lastSqs.has(sq)) cls.push("last");
    const canPick = myTurn && movable.has(sq);
    if (canPick && selSq === null) cls.push("movable" + (mustJump ? " jump" : ""));
    const label = `${p ? `${p <= 2 ? "red" : "white"} ${p === 2 || p === 4 ? "king" : "man"}, ` : ""}row ${8 - r}, column ${c + 1}`;
    cells.push(el("button", { type: "button", className: cls.join(" "), "data-sq": String(sq), "aria-label": label, onClick: () => tapSquare(ui, v, sq, moves) }, p ? [piece(p, selSq === sq ? "lift" : "")] : []));
  }
  const board = el("div", { className: "ck-board" }, [el("div", { className: "ck-grid" }, cells)]);

  const nodes = [
    el("div", { className: "ck-wrap" }, [
      el("div", { className: "ck-banner" }, [banner]),
      el("div", { className: "ck-top" }, [renderBar(v, 1 - me, false)]),
      el("div", { className: "ck-boardwrap" }, [board]),
      el("div", { className: "ck-bottom" }, [renderBar(v, me, !ui.hotseat && v.me >= 0)]),
      el("div", { className: "ck-actions" }, [
        !v.result && v.me >= 0 ? el("button", { className: "btn ghost small", type: "button", text: "Resign", onClick: async () => { if (await ui.confirm("Resign this game?", "Resign", "Keep playing")) ui.act({ type: "resign" }); } }) : null,
        v.result ? ui.footer() : null,
      ]),
    ]),
  ];

  // after the screen is drawn, show what just happened: the mover slides along its path, captured pieces fade out
  const was = prevBoard;
  prevBoard = v.board.slice();
  if (v.last && v.seq !== animSeq) {
    const first = animSeq === -1;
    animSeq = v.seq;
    if (!first) setTimeout(() => animate(v, was, flip), 0);
  }
  return nodes;
}

function tapSquare(ui, v, sq, moves) {
  if (!moves.length) return;
  const piece = v.board[sq];
  if (selSq !== null) {
    const cands = moves.filter((m) => m.from === selSq && startsWith(m.path, path));
    const next = cands.filter((m) => m.path.length > path.length && m.path[path.length] === sq);
    if (next.length) {
      const np = path.concat(sq);
      const all = cands.filter((m) => startsWith(m.path, np));
      // one way to finish: send the whole move now; more than one: wait for the next landing
      if (all.length === 1) { const m = all[0]; selSq = null; path = []; ui.act({ type: "move", from: m.from, path: m.path }); return; }
      path = np; ui.redraw(); return;
    }
  }
  if (piece !== 0 && moves.some((m) => m.from === sq)) { selSq = selSq === sq && !path.length ? null : sq; path = []; ui.redraw(); return; }
  if (selSq !== null) { selSq = null; path = []; ui.redraw(); }
}

// ── motion ──
function centre(sq) {
  const node = document.querySelector(`.ck-sq[data-sq="${sq}"]`);
  if (!node) return null;
  const r = node.getBoundingClientRect();
  return { x: r.left + r.width / 2, y: r.top + r.height / 2, w: r.width };
}

function animate(v, was, flip) {
  const last = v.last;
  const to = last.path[last.path.length - 1];
  const node = document.querySelector(`.ck-sq[data-sq="${to}"] .ck-pc`);
  const capture = last.captures.length > 0;
  try { clickTone(capture ? 150 : 260, capture ? 0.1 : 0.05, 0.07, capture ? "square" : "triangle"); } catch (_) { /* sound is optional */ }
  if (reduced() || !node || !node.animate) return;
  // the captured pieces fade out where they stood
  if (was) for (const sq of last.captures) {
    const at = centre(sq);
    if (!at || !was[sq]) continue;
    const ghost = piece(was[sq], "ghost");
    ghost.style.cssText = `position:fixed; z-index:40; pointer-events:none; width:${at.w * 0.8}px; height:${at.w * 0.8}px; left:${at.x - at.w * 0.4}px; top:${at.y - at.w * 0.4}px;`;
    document.body.appendChild(ghost);
    const idx = last.captures.indexOf(sq);
    const a = ghost.animate([{ opacity: 1, transform: "scale(1)" }, { opacity: 1, transform: "scale(1)", offset: 0.55 }, { opacity: 0, transform: "scale(0.6)" }], { duration: 260 * (last.path.length) + 220, delay: 0, easing: "ease-in", fill: "forwards" });
    a.onfinish = () => ghost.remove();
    setTimeout(() => ghost.remove(), 260 * last.path.length + 600 + idx);
  }
  // the mover slides leg by leg
  const stops = [last.from].concat(last.path).map(centre);
  const end = stops[stops.length - 1];
  if (stops.some((s) => !s)) return;
  const frames = stops.map((s, i) => ({ transform: `translate(${s.x - end.x}px, ${s.y - end.y}px)`, offset: stops.length === 1 ? 0 : i / (stops.length - 1) }));
  node.animate(frames, { duration: 260 * (stops.length - 1) + 40, easing: "ease-in-out" });
}

export const start = makeGame({
  id: "checkers",
  engine: C,
  title: "Checkers",
  icon: () => icons.checkers(),
  blurb: "The classic game on a wooden board. Jump to capture, crown your kings. Play a friend online, on one phone, or against the computer.",
  localNames: [""],
  localMin: 1,
  options: [
    { key: "level", label: "Computer skill", choices: [["easy", "Easy"], ["normal", "Normal"], ["hard", "Hard"]] },
    { key: "youFirst", label: "Who starts", toggle: true, hint: "You play Red and move first (against the computer)" },
  ],
  rules: [
    "Two players, twelve pieces each, on the dark squares. Red moves first, then you take turns.",
    "A piece moves one square diagonally forward onto an empty square. Tap a piece, then tap where it goes.",
    "You capture by jumping diagonally over an enemy piece onto the empty square behind it. Jumps are compulsory: if you can jump, you have to. When a piece can keep jumping, it must keep going in the same turn.",
    "A piece that reaches the far row is crowned a king and the turn ends. A king moves and jumps both forwards and backwards.",
    "You win when your opponent can't move: no pieces left, or all of them blocked.",
    "A draw: 80 moves in a row with no capture and no man moved, or the same position three times.",
    "When several jumps are possible, tap the landing squares one by one. If there is only one way to finish, a single tap does it.",
    "Pass and play: two people share the phone and take turns on the same board. Against the computer, pick its skill on the start screen.",
  ],
  render,
});
