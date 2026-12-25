// Checkers (English draughts) rules engine. No DOM, no network: runs in the browser and in the room server.
//
// Two players, twelve pieces each on the dark squares of an 8 by 8 board. Dark moves first, down the board; Light moves up. A piece moves one
// square diagonally forward onto an empty square, and captures by jumping over an enemy piece diagonally onto an empty square beyond it. Captures
// are compulsory, and a piece that can keep jumping must keep jumping (it may not stop partway). A piece that reaches the far row is crowned and
// the move ends; a king moves and jumps both ways. You lose when you cannot move (no pieces left, or all of them blocked). 80 moves in a row with no
// capture and no man moved, or the same position three times, is a draw.
//
// A move is the whole trip: { from, path: [landing, landing, ...] }, so a double jump is one move. Squares are numbered row * 8 + column from the
// top left; the board is a flat array of 64 numbers (0 empty, 1 dark man, 2 dark king, 3 light man, 4 light king).
import { EngineError, ensure } from "./core.js";

export const meta = { id: "checkers", title: "Checkers", min: 2, max: 2, onlineMin: 2, bots: true };
export const defaults = { level: "normal", youFirst: true };
export function sanitize(o = {}) {
  return { level: ["easy", "normal", "hard"].includes(o.level) ? o.level : "normal", youFirst: o.youFirst !== false };
}

export const DARK = 0, LIGHT = 1;
const isDarkPiece = (p) => p === 1 || p === 2;
const isLightPiece = (p) => p === 3 || p === 4;
const isKing = (p) => p === 2 || p === 4;
const owner = (p) => (p === 0 ? -1 : p <= 2 ? DARK : LIGHT);
export const sideOf = owner;
const DRAW_PLIES = 80;

export function startBoard() {
  const b = new Array(64).fill(0);
  for (let r = 0; r < 8; r++) for (let c = 0; c < 8; c++) {
    if ((r + c) % 2 !== 1) continue;
    if (r < 3) b[r * 8 + c] = 1; else if (r > 4) b[r * 8 + c] = 3;
  }
  return b;
}

const KDIRS = [[-1, -1], [-1, 1], [1, -1], [1, 1]];
const dirsFor = (piece) => (isKing(piece) ? KDIRS : isDarkPiece(piece) ? [[1, -1], [1, 1]] : [[-1, -1], [-1, 1]]);
const crownRow = (side) => (side === DARK ? 7 : 0);

// ── move generation ────────────────────────────────────────────────────────────────────────────────────────────
function jumpsFrom(board, origin, sq, piece, path, caps, out) {
  const r = sq >> 3, c = sq & 7;
  const side = owner(piece);
  let any = false;
  for (const [dr, dc] of dirsFor(piece)) {
    const r2 = r + 2 * dr, c2 = c + 2 * dc;
    if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) continue;
    const mid = (r + dr) * 8 + (c + dc);
    const land = r2 * 8 + c2;
    const mp = board[mid];
    if (mp === 0 || owner(mp) === side || caps.includes(mid)) continue;
    if (board[land] !== 0 && land !== origin) continue;
    any = true;
    const p2 = path.concat(land), c2s = caps.concat(mid);
    if (!isKing(piece) && r2 === crownRow(side)) { out.push({ from: origin, path: p2, captures: c2s }); continue; }      // crowned: the move ends
    const before = out.length;
    jumpsFrom(board, origin, land, piece, p2, c2s, out);
    if (out.length === before) out.push({ from: origin, path: p2, captures: c2s });
  }
  return any;
}

export function legalMoves(board, side) {
  const caps = [], simple = [];
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (p === 0 || owner(p) !== side) continue;
    jumpsFrom(board, sq, sq, p, [], [], caps);
    if (caps.length) continue;                      // once any capture exists, plain moves no longer count (and the ones found so far are dropped below)
    const r = sq >> 3, c = sq & 7;
    for (const [dr, dc] of dirsFor(p)) {
      const r2 = r + dr, c2 = c + dc;
      if (r2 < 0 || r2 > 7 || c2 < 0 || c2 > 7) continue;
      if (board[r2 * 8 + c2] === 0) simple.push({ from: sq, path: [r2 * 8 + c2], captures: [] });
    }
  }
  return caps.length ? caps : simple;
}

export function applyMove(board, m) {
  const b = board.slice();
  let piece = b[m.from];
  b[m.from] = 0;
  for (const c of m.captures) b[c] = 0;
  const to = m.path[m.path.length - 1];
  if (!isKing(piece) && (to >> 3) === crownRow(owner(piece))) piece = piece + 1;
  b[to] = piece;
  return b;
}

const sameMove = (m, from, path) => m.from === from && m.path.length === path.length && m.path.every((x, i) => x === path[i]);
const boardKey = (board, turn) => board.join("") + turn;

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 2, "Checkers is for two players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  let order = players.slice();
  // one person against the computer: by default the person moves first (plays Dark); otherwise the computer does
  if (bots.length === 1 && !o.youFirst && bots[0] === order[1]) order = [order[1], order[0]];
  const s = {
    game: "checkers", level: o.level,
    players: order.map((name) => ({ name, bot: bots.includes(name) })),
    board: startBoard(), turn: DARK, ply: 0, noProgress: 0, reps: {}, last: null, result: null, seq: 0,
  };
  s.reps[boardKey(s.board, s.turn)] = 1;
  return s;
}

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);
export const actor = (s) => (s.result ? null : s.players[s.turn].name);
export const pending = (s) => (s.result ? [] : [s.players[s.turn].name]);
export const isDone = (s) => !!s.result;
export const deadline = () => null;

export function standings(s) {
  const r = s.result;
  const rows = s.players.map((p, i) => ({ name: p.name, score: r ? (r.winner === null ? 0.5 : r.winner === i ? 1 : 0) : 0 }));
  return rows.sort((a, b) => b.score - a.score);
}

export function view(s, who) {
  const v = { ...s };
  delete v.reps;
  v.me = seatOf(s, who);
  return v;
}

function finish(s, winner, why) { s.result = { winner, why }; }

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "move": {
      ensure(!s.result, "The game is over.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const path = Array.isArray(a.path) ? a.path : [];
      ensure(Number.isInteger(a.from) && path.length > 0 && path.every(Number.isInteger), "That is not a move.");
      const moves = legalMoves(s.board, s.turn);
      const m = moves.find((x) => sameMove(x, a.from, path));
      if (!m) {
        const mustCapture = moves.length && moves[0].captures.length;
        if (mustCapture) throw new EngineError("You must jump: captures are compulsory, and a jump has to be finished.");
        throw new EngineError("That piece can't move there.");
      }
      const piece = s.board[m.from];
      s.board = applyMove(s.board, m);
      s.last = { from: m.from, path: m.path.slice(), captures: m.captures.slice(), by: s.turn };
      s.ply++;
      s.noProgress = m.captures.length || !isKing(piece) ? 0 : s.noProgress + 1;
      s.turn = 1 - s.turn;
      const key = boardKey(s.board, s.turn);
      s.reps[key] = (s.reps[key] || 0) + 1;
      if (m.captures.length) s.reps = { [key]: 1 };                      // a capture can never repeat an earlier position
      if (legalMoves(s.board, s.turn).length === 0) finish(s, 1 - s.turn, s.board.some((p) => p !== 0 && owner(p) === s.turn) ? "blocked" : "no pieces");
      else if (s.reps[key] >= 3) finish(s, null, "repeat");
      else if (s.noProgress >= DRAW_PLIES) finish(s, null, "fortymoves");
      s.seq++;
      return;
    }

    case "resign": {
      ensure(!s.result, "The game is over.");
      const i = seatOf(s, ctx.who);
      ensure(i >= 0, "Only the players can resign.");
      finish(s, 1 - i, "resign");
      s.seq++;
      return;
    }

    case "timeout":
      return;

    default:
      throw new EngineError("Unknown action.");
  }
}

// ── The computer player ─────────────────────────────────────────────────────────────────────────────────────────
// Alpha-beta search with a count of positions looked at instead of a clock (so it plays the same on a phone and in the room server).

const LEVELS = { easy: { depth: 2, nodes: 2000, slip: 0.3 }, normal: { depth: 6, nodes: 25000, slip: 0 }, hard: { depth: 10, nodes: 70000, slip: 0 } };
const CENTER = [0, 0, 0, 0, 0, 0, 0, 0, 0, 0, 1, 0, 1, 0, 0, 0, 0, 0, 0, 2, 0, 2, 0, 0, 0, 0, 2, 0, 2, 0, 0, 0];

// How good the board is for Dark (positive) or Light (negative).
export function evaluate(board) {
  let v = 0, dm = 0, lm = 0;
  for (let sq = 0; sq < 64; sq++) {
    const p = board[sq];
    if (p === 0) continue;
    const r = sq >> 3, c = sq & 7;
    const centre = (c >= 2 && c <= 5 ? 1 : 0) + (r >= 2 && r <= 5 ? 1 : 0);
    if (p === 1) { v += 100 + r * 5 + centre * 3 + (r === 0 ? 6 : 0); dm++; }
    else if (p === 2) { v += 175 + centre * 4; dm++; }
    else if (p === 3) { v -= 100 + (7 - r) * 5 + centre * 3 + (r === 7 ? 6 : 0); lm++; }
    else { v -= 175 + centre * 4; lm++; }
  }
  // with the material level, the side with more pieces left should trade down
  if (dm + lm <= 8 && dm !== lm) v += (dm - lm) * 14;
  return v;
}

function search(board, side, depth, alpha, beta, budget, ply) {
  const moves = legalMoves(board, side);
  if (!moves.length) return -(10000 - ply);               // the side to move has lost
  if (depth <= 0 && !(moves[0].captures.length && depth > -3)) return side === DARK ? evaluate(board) : -evaluate(board);
  if (budget.n-- <= 0) return side === DARK ? evaluate(board) : -evaluate(board);
  let best = -Infinity;
  for (const m of orderMoves(moves)) {
    const val = -search(applyMove(board, m), 1 - side, depth - 1, -beta, -alpha, budget, ply + 1);
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}
function orderMoves(moves) {
  return moves.slice().sort((a, b) => b.captures.length - a.captures.length);
}

export function bestMove(board, side, level = "normal", rng = Math.random) {
  const moves = legalMoves(board, side);
  if (moves.length <= 1) return moves[0] || null;
  const L = LEVELS[level] || LEVELS.normal;
  if (L.slip && rng() < L.slip) return moves[Math.floor(rng() * moves.length)];
  const budget = { n: L.nodes };
  let chosen = moves[0];
  // iterative deepening: keep the answer of the deepest search that finished inside the budget
  for (let depth = 1; depth <= L.depth; depth++) {
    const startBudget = budget.n;
    let alpha = -Infinity, bestHere = null, bestVal = -Infinity, scored = [];
    for (const m of orderMoves(moves)) {
      const val = -search(applyMove(board, m), 1 - side, depth - 1, -Infinity, -alpha, budget, 1) + (rng() - 0.5) * 0.6;
      scored.push([m, val]);
      if (val > bestVal) { bestVal = val; bestHere = m; }
      if (val > alpha) alpha = val;
      if (budget.n <= 0) break;
    }
    if (budget.n <= 0 && depth > 1) break;                 // ran out partway through this depth: keep the last complete one
    chosen = bestHere;
    if (Math.abs(bestVal) > 9000) break;                   // a forced win or loss is already in sight
    if (startBudget - budget.n < 1) break;
  }
  return chosen;
}

export function autoplay(s, who, ctx = {}) {
  ensure(!s.result, "The game is over.");
  const i = seatOf(s, who);
  ensure(i === s.turn, "Not their turn.");
  const m = bestMove(s.board, s.turn, s.level, ctx.rng || Math.random);
  reduce(s, { type: "move", from: m.from, path: m.path }, { who, rng: ctx.rng, now: ctx.now, local: ctx.local });
}
