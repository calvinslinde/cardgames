// Backgammon rules engine. No DOM, no network: runs in the browser and in the room server.
//
// Two players, fifteen checkers each, 24 points. White moves from point 24 down to point 1 and bears off from its home board (points 1 to 6);
// Black moves from 1 up to 24 and bears off from 19 to 24. Each turn you roll two dice and play each number with one checker (doubles play four
// times). You may land on an empty point, your own, or a point with a single enemy checker (a "blot"), which you hit: it goes to the bar and has to
// enter again in your home board before its owner can move anything else. A point with two or more enemy checkers is blocked. You must play as many
// dice as you can (both if there is any way to), and the bigger one if only one can be played. Once all your checkers are home you bear them off.
// The first to bear off all fifteen wins the game: 1 point, 2 for a gammon (the loser has borne off nothing), 3 for a backgammon (and still has a checker
// on the bar or in the winner's home board). Play to a target number of points.
//
// Points are numbered 1 to 24 as White sees them; `pts[p]` is positive for White checkers and negative for Black. The bar is 25 for White and 0 for Black.
import { EngineError, ensure } from "./core.js";

export const meta = { id: "backgammon", title: "Backgammon", min: 2, max: 2, onlineMin: 2, bots: true };
export const defaults = { target: 3, level: "normal", youFirst: true };
export function sanitize(o = {}) {
  const t = Number(o.target);
  return { target: [1, 3, 5, 7].includes(t) ? t : 3, level: ["easy", "normal"].includes(o.level) ? o.level : "normal", youFirst: o.youFirst !== false };
}

export const WHITE = 0, BLACK = 1;
const sign = (side) => (side === WHITE ? 1 : -1);

export function startPoints() {
  const p = new Array(25).fill(0);
  p[24] = 2; p[13] = 5; p[8] = 3; p[6] = 5;
  p[1] = -2; p[12] = -5; p[17] = -3; p[19] = -5;
  return p;
}

// ── moves ──────────────────────────────────────────────────────────────────────────────────────────────────────
const barPoint = (side) => (side === WHITE ? 25 : 0);
const dist = (side, p) => (side === WHITE ? p : 25 - p);           // pips from the point to bearing off

function allHome(st, side) {
  if (st.bar[side] > 0) return false;
  for (let p = 1; p <= 24; p++) { const n = st.pts[p] * sign(side); if (n > 0 && dist(side, p) > 6) return false; }
  return true;
}
function farthest(st, side) {
  let far = 0;
  for (let p = 1; p <= 24; p++) if (st.pts[p] * sign(side) > 0) far = Math.max(far, dist(side, p));
  return far;
}

// Every single move one die allows, ignoring the "play as many dice as you can" rule.
export function movesForDie(st, side, die) {
  const out = [];
  const sg = sign(side);
  const open = (p) => st.pts[p] * -sg < 2;                         // fewer than two enemy checkers
  if (st.bar[side] > 0) {
    const to = side === WHITE ? 25 - die : die;
    if (open(to)) out.push({ from: barPoint(side), to, die });
    return out;
  }
  const canOff = allHome(st, side);
  const far = canOff ? farthest(st, side) : 0;
  for (let p = 1; p <= 24; p++) {
    if (st.pts[p] * sg <= 0) continue;
    const to = side === WHITE ? p - die : p + die;
    if (to >= 1 && to <= 24) { if (open(to)) out.push({ from: p, to, die }); }
    else if (canOff) {
      const d = dist(side, p);
      if (die === d || (die > d && d === far)) out.push({ from: p, to: "off", die });
    }
  }
  return out;
}

export function applyMove(st, side, m) {
  const n = { pts: st.pts.slice(), bar: st.bar.slice(), off: st.off.slice() };
  const sg = sign(side);
  let hit = false;
  if (m.from === barPoint(side) && st.bar[side] > 0) n.bar[side]--; else n.pts[m.from] -= sg;
  if (m.to === "off") n.off[side]++;
  else {
    if (n.pts[m.to] === -sg) { n.pts[m.to] = 0; n.bar[1 - side]++; hit = true; }
    n.pts[m.to] += sg;
  }
  return { st: n, hit };
}

const stKey = (st, dice) => st.pts.join() + "|" + st.bar.join() + "|" + st.off.join() + "|" + dice.join();

// The most dice that can be played in any order from here.
function maxDepth(st, side, dice, memo) {
  if (!dice.length) return 0;
  const k = stKey(st, dice) + side;
  if (memo.has(k)) return memo.get(k);
  let best = 0;
  for (const d of new Set(dice)) {
    const rest = dice.slice(); rest.splice(rest.indexOf(d), 1);
    for (const m of movesForDie(st, side, d)) {
      const r = 1 + maxDepth(applyMove(st, side, m).st, side, rest, memo);
      if (r > best) best = r;
      if (best === dice.length) { memo.set(k, best); return best; }
    }
  }
  memo.set(k, best);
  return best;
}

// The moves allowed right now (the rule about playing as many dice as possible is built in).
export function legalMoves(st, side, remaining) {
  const memo = new Map();
  const cands = [];
  for (const d of new Set(remaining)) for (const m of movesForDie(st, side, d)) cands.push(m);
  if (!cands.length) return [];
  let best = 0;
  const depth = cands.map((m) => { const rest = remaining.slice(); rest.splice(rest.indexOf(m.die), 1); const r = 1 + maxDepth(applyMove(st, side, m).st, side, rest, memo); if (r > best) best = r; return r; });
  let out = cands.filter((_, i) => depth[i] === best);
  if (best === 1 && remaining.length === 2 && remaining[0] !== remaining[1]) {            // only one die can be played: it has to be the bigger one if possible
    const big = Math.max(...remaining);
    if (out.some((m) => m.die === big)) out = out.filter((m) => m.die === big);
  }
  return out;
}

// ── the game ───────────────────────────────────────────────────────────────────────────────────────────────────
const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);
const die = (rng) => 1 + Math.floor(rng() * 6);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 2, "Backgammon is for two players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  let order = players.slice();
  if (bots.length === 1 && !o.youFirst && bots[0] === order[1]) order = [order[1], order[0]];
  const s = {
    game: "backgammon", target: o.target, level: o.level,
    players: order.map((name) => ({ name, bot: bots.includes(name) })),
    scores: [0, 0], gameNo: 0, phase: "roll", pts: startPoints(), bar: [0, 0], off: [0, 0], turn: 0,
    dice: null, remaining: [], moves: [], snaps: [], lastTurn: null, summary: null, winner: null, seq: 0,
  };
  newGame(s, ctx.rng || Math.random);
  return s;
}

function newGame(s, rng) {
  s.pts = startPoints(); s.bar = [0, 0]; s.off = [0, 0]; s.moves = []; s.snaps = []; s.summary = null; s.lastTurn = null;
  let a, b;
  do { a = die(rng); b = die(rng); } while (a === b);              // the opening roll: the higher die starts, playing both numbers
  s.opening = [a, b];
  s.turn = a > b ? WHITE : BLACK;
  s.dice = [a, b]; s.remaining = [a, b]; s.phase = "move";
  afterRoll(s);
  s.seq++;
}

export const actor = (s) => (s.phase === "roll" || s.phase === "move" ? s.players[s.turn].name : null);
export const pending = (s) => { const a = actor(s); return a ? [a] : []; };
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export function standings(s) { return s.players.map((p, i) => ({ name: p.name, score: s.scores[i] })).sort((a, b) => b.score - a.score); }
export function view(s, who) { return { ...s, me: seatOf(s, who) }; }

const state = (s) => ({ pts: s.pts, bar: s.bar, off: s.off });

// If nothing can be played the turn is over at once.
function afterRoll(s) {
  if (!legalMoves(state(s), s.turn, s.remaining).length) endTurn(s, true);
}

function endTurn(s, noMove) {
  s.lastTurn = { seat: s.turn, dice: s.dice ? s.dice.slice() : null, moves: s.moves.slice(), noMove: !!noMove };
  s.turn = 1 - s.turn; s.phase = "roll"; s.dice = null; s.remaining = []; s.moves = []; s.snaps = [];
}

function finishGame(s, winner) {
  const loser = 1 - winner;
  let points = 1, kind = "game";
  if (s.off[loser] === 0) {
    points = 2; kind = "gammon";
    const homeOf = (side) => (side === WHITE ? [1, 6] : [19, 24]);
    const [lo, hi] = homeOf(winner);
    let stuck = s.bar[loser] > 0;
    for (let p = lo; p <= hi; p++) if (s.pts[p] * sign(loser) > 0) stuck = true;
    if (stuck) { points = 3; kind = "backgammon"; }
  }
  s.scores[winner] += points;
  s.summary = { game: s.gameNo + 1, winner, points, kind, scores: s.scores.slice() };
  s.gameNo++;
  if (s.scores[winner] >= s.target) { s.phase = "done"; s.winner = winner; }
  else s.phase = "scoring";
  s.dice = null; s.remaining = []; s.moves = []; s.snaps = [];
}

export function reduce(s, a, ctx) {
  const rng = ctx.rng || Math.random;
  switch (a && a.type) {
    case "roll": {
      ensure(s.phase === "roll", "It is not time to roll.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const x = die(rng), y = die(rng);
      s.dice = [x, y]; s.remaining = x === y ? [x, x, x, x] : [x, y]; s.moves = []; s.snaps = []; s.phase = "move";
      afterRoll(s);
      s.seq++;
      return;
    }
    case "move": {
      ensure(s.phase === "move", "Roll the dice first.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const legal = legalMoves(state(s), s.turn, s.remaining);
      const from = a.from === "bar" ? barPoint(s.turn) : a.from;
      const matches = legal.filter((m) => m.from === from && m.to === a.to).sort((m, n) => m.die - n.die);
      if (!matches.length) {
        const any = legal.some((m) => m.from === from);
        throw new EngineError(s.bar[s.turn] > 0 && from !== barPoint(s.turn) ? "You have a checker on the bar: bring it in first." : any ? "That checker can't go there with the dice you have." : "That checker can't move.");
      }
      const m = matches[0];
      s.snaps.push({ pts: s.pts.slice(), bar: s.bar.slice(), off: s.off.slice(), remaining: s.remaining.slice() });
      const r = applyMove(state(s), s.turn, m);
      s.pts = r.st.pts; s.bar = r.st.bar; s.off = r.st.off;
      s.remaining.splice(s.remaining.indexOf(m.die), 1);
      s.moves.push({ from: m.from, to: m.to, die: m.die, hit: r.hit });
      if (s.off[s.turn] === 15) { const w = s.turn; s.lastTurn = { seat: w, dice: s.dice.slice(), moves: s.moves.slice() }; finishGame(s, w); s.seq++; return; }
      if (!s.remaining.length || !legalMoves(state(s), s.turn, s.remaining).length) endTurn(s, false);
      s.seq++;
      return;
    }
    case "undo": {
      ensure(s.phase === "move" && s.snaps.length, "Nothing to take back.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const sn = s.snaps.pop();
      s.pts = sn.pts; s.bar = sn.bar; s.off = sn.off; s.remaining = sn.remaining; s.moves.pop();
      s.seq++;
      return;
    }
    case "next": {
      ensure(s.phase === "scoring", "Nothing to continue.");
      ensure(ctx.who !== null && seatOf(s, ctx.who) >= 0, "Only players can continue.");
      newGame(s, rng);
      return;
    }
    case "resign": {
      ensure(s.phase !== "done", "The game is over.");
      const i = seatOf(s, ctx.who);
      ensure(i >= 0, "Only the players can resign.");
      s.scores[1 - i] = Math.max(s.target, s.scores[1 - i]);
      s.phase = "done"; s.winner = 1 - i; s.dice = null; s.remaining = []; s.summary = { game: s.gameNo + 1, winner: 1 - i, points: 0, kind: "resign", scores: s.scores.slice() };
      s.seq++;
      return;
    }
    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

// ── The computer ────────────────────────────────────────────────────────────────────────────────────────────────
const SHOT = [0, 11, 12, 14, 15, 15, 17, 6, 6, 5, 3, 2, 3, 0, 0, 1, 1, 1, 1, 0, 0, 0, 0, 0, 1];     // ways (out of 36) to hit a checker this many pips away

export function pipCount(st, side) {
  let n = st.bar[side] * 25;
  for (let p = 1; p <= 24; p++) { const c = st.pts[p] * sign(side); if (c > 0) n += c * dist(side, p); }
  return n;
}

// How good a position is for `side` (a bigger number is better).
export function evaluate(st, side) {
  const sg = sign(side);
  let v = pipCount(st, 1 - side) - pipCount(st, side);
  v += (st.off[side] - st.off[1 - side]) * 3;
  v -= st.bar[side] * 10; v += st.bar[1 - side] * 10;
  // contact: are there still checkers that can pass each other?
  const contact = contactExists(st, side);
  if (contact) {
    let blots = 0, points = 0, homePoints = 0, prime = 0, run = 0;
    for (let p = 1; p <= 24; p++) {
      const c = st.pts[p] * sg;
      const rel = dist(side, p);
      if (c === 1) {
        // how many enemy checkers could hit it: those behind it (farther along their route) at a hitting distance
        let exposure = 0;
        for (let q = 1; q <= 24; q++) {
          const e = st.pts[q] * -sg;
          if (e <= 0) continue;
          const d = side === WHITE ? p - q : q - p;                  // enemy White moves down: it reaches p from q > p, so for me=White the enemy is Black and moves up
          if (d >= 1 && d <= 24) exposure = Math.max(exposure, SHOT[Math.min(d, 24)] / 36);
        }
        if (st.bar[1 - side] > 0) exposure = Math.max(exposure, 0.3);
        blots += exposure * (rel + 8);
      } else if (c >= 2) { points++; if (rel <= 6) homePoints++; run++; prime = Math.max(prime, run); } else run = 0;
    }
    v -= blots * 1.6;
    v += points * 1.2 + homePoints * 2.2 + prime * prime * 0.8;
  }
  return v;
}

function contactExists(st, side) {
  // any White checker on a lower point than a Black checker means they still have to pass each other
  let whiteLow = 99, blackHigh = -1;
  for (let p = 1; p <= 24; p++) { if (st.pts[p] > 0) whiteLow = Math.min(whiteLow, p); if (st.pts[p] < 0) blackHigh = Math.max(blackHigh, p); }
  if (st.bar[WHITE] > 0 || st.bar[BLACK] > 0) return true;
  let whiteMax = 0, blackMin = 99;
  for (let p = 1; p <= 24; p++) { if (st.pts[p] > 0) whiteMax = Math.max(whiteMax, p); if (st.pts[p] < 0) blackMin = Math.min(blackMin, p); }
  return whiteMax > blackMin;
}

// Every complete way to play this roll, as lists of moves.
export function sequences(st, side, remaining, limit = 400) {
  const out = [];
  const seen = new Set();
  const walk = (cur, rem, moves) => {
    if (out.length >= limit) return;
    const legal = legalMoves(cur, side, rem);
    if (!legal.length || !rem.length) {
      const k = cur.pts.join() + cur.bar.join() + cur.off.join();
      if (!seen.has(k)) { seen.add(k); out.push({ moves, st: cur }); }
      return;
    }
    for (const m of legal) {
      const rest = rem.slice(); rest.splice(rest.indexOf(m.die), 1);
      walk(applyMove(cur, side, m).st, rest, moves.concat(m));
    }
  };
  walk(st, remaining, []);
  return out;
}

export function botNextMove(s, rng = Math.random) {
  const side = s.turn;
  const seqs = sequences(state(s), side, s.remaining);
  if (!seqs.length) return null;
  let best = null;
  const easy = s.level === "easy";
  for (const q of seqs) {
    const v = easy ? rng() * 10 : evaluate(q.st, side) + (rng() - 0.5) * 0.4;
    if (!best || v > best.v) best = { v, q };
  }
  return best.q.moves[0];
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const i = seatOf(s, who);
  ensure(i >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "scoring") { reduce(s, { type: "next" }, c); return; }
  ensure((s.phase === "roll" || s.phase === "move") && i === s.turn, "Not their turn.");
  if (s.phase === "roll") { reduce(s, { type: "roll" }, c); return; }
  const m = botNextMove(s, rng);
  reduce(s, { type: "move", from: m.from === barPoint(s.turn) ? "bar" : m.from, to: m.to }, c);
}
