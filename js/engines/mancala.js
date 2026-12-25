// Mancala (Kalah) rules engine. No DOM, no network: runs in the browser and in the room server.
//
// Two rows of six pits and a store at each end, four stones in every pit. On your turn pick up all the stones in one of your pits and sow them one
// at a time, going round the board (past your own store, skipping your opponent's). If the last stone lands in your store you move again. If it
// lands in an empty pit of yours and the pit across from it has stones, you capture those stones and your last one into your store. When one
// side has no stones left in its pits, the other player keeps what is left on their side, and whoever has more in the store wins.
//
// The board is 14 numbers: 0-5 the first player's pits (left to right as they see it), 6 their store, 7-12 the second player's pits, 13 their store.
import { EngineError, ensure } from "./core.js";

export const meta = { id: "mancala", title: "Mancala", min: 2, max: 2, onlineMin: 2, bots: true };
export const defaults = { stones: 4, level: "normal", youFirst: true };
export function sanitize(o = {}) {
  const n = Number(o.stones);
  return { stones: [3, 4, 6].includes(n) ? n : 4, level: ["easy", "normal", "hard"].includes(o.level) ? o.level : "normal", youFirst: o.youFirst !== false };
}

export const store = (side) => (side === 0 ? 6 : 13);
export const pitIndex = (side, k) => (side === 0 ? k : 7 + k);
const opposite = (i) => 12 - i;

export function startPits(stones) {
  const p = new Array(14).fill(stones);
  p[6] = 0; p[13] = 0;
  return p;
}

// Sow from pit `k` (0 to 5, counted from the mover's left). Returns the new board and what happened; does not check whose turn it is.
export function sow(pits, side, k) {
  const b = pits.slice();
  let i = pitIndex(side, k);
  let n = b[i];
  b[i] = 0;
  const path = [];
  const skip = store(1 - side);
  while (n > 0) {
    i = (i + 1) % 14;
    if (i === skip) continue;
    b[i]++; n--; path.push(i);
  }
  const mine = (j) => (side === 0 ? j >= 0 && j <= 5 : j >= 7 && j <= 12);
  let capture = null;
  const extra = i === store(side);
  if (!extra && mine(i) && b[i] === 1 && b[opposite(i)] > 0) {
    const got = b[opposite(i)] + 1;
    capture = { pit: i, across: opposite(i), stones: got };
    b[store(side)] += got; b[i] = 0; b[opposite(i)] = 0;
  }
  return { board: b, path, extra, capture, last: i };
}

const sideEmpty = (b, side) => { for (let k = 0; k < 6; k++) if (b[pitIndex(side, k)] > 0) return false; return true; };

function sweep(b) {
  for (const side of [0, 1]) for (let k = 0; k < 6; k++) { const i = pitIndex(side, k); b[store(side)] += b[i]; b[i] = 0; }
}

export function legalPits(pits, side) {
  const out = [];
  for (let k = 0; k < 6; k++) if (pits[pitIndex(side, k)] > 0) out.push(k);
  return out;
}

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 2, "Mancala is for two players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  let order = players.slice();
  if (bots.length === 1 && !o.youFirst && bots[0] === order[1]) order = [order[1], order[0]];
  return {
    game: "mancala", level: o.level, stones: o.stones,
    players: order.map((name) => ({ name, bot: bots.includes(name) })),
    pits: startPits(o.stones), turn: 0, last: null, result: null, ply: 0, seq: 0,
  };
}

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);
export const actor = (s) => (s.result ? null : s.players[s.turn].name);
export const pending = (s) => (s.result ? [] : [s.players[s.turn].name]);
export const isDone = (s) => !!s.result;
export const deadline = () => null;
export function standings(s) {
  const rows = s.players.map((p, i) => ({ name: p.name, score: s.pits[store(i)] }));
  return rows.sort((a, b) => b.score - a.score);
}
export function view(s, who) { return { ...s, me: seatOf(s, who) }; }

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "sow": {
      ensure(!s.result, "The game is over.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      ensure(Number.isInteger(a.pit) && a.pit >= 0 && a.pit <= 5, "Pick one of your six pits.");
      ensure(s.pits[pitIndex(i, a.pit)] > 0, "That pit is empty.");
      const r = sow(s.pits, i, a.pit);
      s.pits = r.board;
      s.last = { by: i, pit: pitIndex(i, a.pit), path: r.path, extra: r.extra, capture: r.capture };
      s.ply++;
      if (sideEmpty(s.pits, 0) || sideEmpty(s.pits, 1)) {
        sweep(s.pits);
        const [x, y] = [s.pits[6], s.pits[13]];
        s.result = { winner: x === y ? null : x > y ? 0 : 1, scores: [x, y] };
      } else if (!r.extra) s.turn = 1 - s.turn;
      s.seq++;
      return;
    }
    case "resign": {
      ensure(!s.result, "The game is over.");
      const i = seatOf(s, ctx.who);
      ensure(i >= 0, "Only the players can resign.");
      s.result = { winner: 1 - i, scores: [s.pits[6], s.pits[13]], resigned: true };
      s.seq++;
      return;
    }
    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

// ── The computer player ─────────────────────────────────────────────────────────────────────────────────────────
const LEVELS = { easy: { depth: 2, nodes: 1500, slip: 0.35 }, normal: { depth: 8, nodes: 20000, slip: 0 }, hard: { depth: 14, nodes: 80000, slip: 0 } };

function evaluate(b, side) {
  const mine = b[store(side)] - b[store(1 - side)];
  let onMine = 0, onTheirs = 0;
  for (let k = 0; k < 6; k++) { onMine += b[pitIndex(side, k)]; onTheirs += b[pitIndex(1 - side, k)]; }
  return mine * 10 + (onMine - onTheirs) * 1.2;
}

// Value of the position for `side`, who is to move (negamax: moves that give another turn keep the same sign).
function search(b, side, depth, alpha, beta, budget) {
  const legal = legalPits(b, side);
  if (!legal.length) { const c = b.slice(); sweep(c); return (c[store(side)] - c[store(1 - side)]) * 100; }
  if (depth <= 0 || budget.n-- <= 0) return evaluate(b, side);
  let best = -Infinity;
  const order = legal.slice().sort((x, y) => (sow(b, side, y).extra ? 1 : 0) - (sow(b, side, x).extra ? 1 : 0) || y - x);
  for (const k of order) {
    const r = sow(b, side, k);
    const done = sideEmpty(r.board, 0) || sideEmpty(r.board, 1);
    let val;
    if (done) { const c = r.board.slice(); sweep(c); val = (c[store(side)] - c[store(1 - side)]) * 100; }
    else val = r.extra ? search(r.board, side, depth - 1, alpha, beta, budget) : -search(r.board, 1 - side, depth - 1, -beta, -alpha, budget);
    if (val > best) best = val;
    if (best > alpha) alpha = best;
    if (alpha >= beta) break;
  }
  return best;
}

export function bestPit(pits, side, level = "normal", rng = Math.random) {
  const legal = legalPits(pits, side);
  if (legal.length <= 1) return legal[0];
  const L = LEVELS[level] || LEVELS.normal;
  if (L.slip && rng() < L.slip) return legal[Math.floor(rng() * legal.length)];
  const budget = { n: L.nodes };
  let chosen = legal[0];
  for (let depth = 1; depth <= L.depth; depth++) {
    let best = -Infinity, bestK = null, alpha = -Infinity;
    for (const k of legal) {
      const r = sow(pits, side, k);
      const done = sideEmpty(r.board, 0) || sideEmpty(r.board, 1);
      let val;
      if (done) { const c = r.board.slice(); sweep(c); val = (c[store(side)] - c[store(1 - side)]) * 100; }
      else val = r.extra ? search(r.board, side, depth - 1, alpha, Infinity, budget) : -search(r.board, 1 - side, depth - 1, -Infinity, -alpha, budget);
      val += (rng() - 0.5) * 0.4;
      if (val > best) { best = val; bestK = k; }
      if (val > alpha) alpha = val;
      if (budget.n <= 0) break;
    }
    if (budget.n <= 0 && depth > 1) break;
    chosen = bestK;
  }
  return chosen;
}

export function autoplay(s, who, ctx = {}) {
  ensure(!s.result, "The game is over.");
  const i = seatOf(s, who);
  ensure(i === s.turn, "Not their turn.");
  reduce(s, { type: "sow", pit: bestPit(s.pits, s.turn, s.level, ctx.rng || Math.random) }, { who, rng: ctx.rng, now: ctx.now, local: ctx.local });
}
