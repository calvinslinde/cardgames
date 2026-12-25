// Dots and Boxes rules engine. No DOM, no network: runs in the browser and in the room server.
//
// A grid of dots. On your turn you draw one line between two neighbouring dots. A line that completes the fourth side of a box wins you that box
// and another turn. When every line is drawn, whoever has the most boxes wins. (Two to four players; the computer can fill seats.)
//
// Lines: `h[r][c]` is the line to the right of dot (r, c), and `v[r][c]` the line below it. A box (r, c) has its top h[r][c], bottom h[r+1][c],
// left v[r][c] and right v[r][c+1].
import { EngineError, ensure } from "./core.js";

export const meta = { id: "dotsboxes", title: "Dots and Boxes", min: 2, max: 4, onlineMin: 2, bots: true };
export const defaults = { size: 4, level: "normal", youFirst: true };
export function sanitize(o = {}) {
  const n = Number(o.size);
  return { size: [3, 4, 5, 6].includes(n) ? n : 4, level: ["easy", "normal", "hard"].includes(o.level) ? o.level : "normal", youFirst: o.youFirst !== false };
}

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= 2 && players.length <= 4, "Dots and Boxes is for two to four players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  let order = players.slice();
  if (bots.length === 1 && players.length === 2 && !o.youFirst && bots[0] === order[1]) order = [order[1], order[0]];
  const n = o.size;
  return {
    game: "dotsboxes", size: n, level: o.level,
    players: order.map((name) => ({ name, bot: bots.includes(name) })),
    h: Array.from({ length: n + 1 }, () => new Array(n).fill(-1)),         // -1 not drawn, else the seat that drew it
    v: Array.from({ length: n }, () => new Array(n + 1).fill(-1)),
    owner: Array.from({ length: n }, () => new Array(n).fill(-1)),
    scores: order.map(() => 0), turn: 0, drawn: 0, total: 2 * n * (n + 1), last: null, result: null, seq: 0,
  };
}

export const actor = (s) => (s.result ? null : s.players[s.turn].name);
export const pending = (s) => (s.result ? [] : [s.players[s.turn].name]);
export const isDone = (s) => !!s.result;
export const deadline = () => null;
export function standings(s) { return s.players.map((p, i) => ({ name: p.name, score: s.scores[i] })).sort((a, b) => b.score - a.score); }
export function view(s, who) { return { ...s, me: seatOf(s, who) }; }

export const sidesOf = (s, r, c) => (s.h[r][c] >= 0 ? 1 : 0) + (s.h[r + 1][c] >= 0 ? 1 : 0) + (s.v[r][c] >= 0 ? 1 : 0) + (s.v[r][c + 1] >= 0 ? 1 : 0);

// The boxes a line touches (one or two).
export function boxesOf(s, kind, r, c) {
  const out = [];
  const n = s.size;
  if (kind === "h") { if (r > 0) out.push([r - 1, c]); if (r < n) out.push([r, c]); }
  else { if (c > 0) out.push([r, c - 1]); if (c < n) out.push([r, c]); }
  return out;
}

export function freeLines(s) {
  const out = [];
  const n = s.size;
  for (let r = 0; r <= n; r++) for (let c = 0; c < n; c++) if (s.h[r][c] < 0) out.push({ kind: "h", r, c });
  for (let r = 0; r < n; r++) for (let c = 0; c <= n; c++) if (s.v[r][c] < 0) out.push({ kind: "v", r, c });
  return out;
}

// Draw a line for `seat` (no turn checks). Returns how many boxes it completed.
export function draw(s, seat, kind, r, c) {
  (kind === "h" ? s.h : s.v)[r][c] = seat;
  let got = 0;
  for (const [br, bc] of boxesOf(s, kind, r, c)) if (sidesOf(s, br, bc) === 4 && s.owner[br][bc] < 0) { s.owner[br][bc] = seat; got++; }
  s.drawn++;
  return got;
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "line": {
      ensure(!s.result, "The game is over.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const n = s.size;
      ensure((a.kind === "h" || a.kind === "v") && Number.isInteger(a.r) && Number.isInteger(a.c), "Pick a line.");
      const okRange = a.kind === "h" ? a.r >= 0 && a.r <= n && a.c >= 0 && a.c < n : a.r >= 0 && a.r < n && a.c >= 0 && a.c <= n;
      ensure(okRange, "That is not a line on the board.");
      ensure((a.kind === "h" ? s.h : s.v)[a.r][a.c] < 0, "That line is already drawn.");
      const got = draw(s, i, a.kind, a.r, a.c);
      s.scores[i] += got;
      s.last = { by: i, kind: a.kind, r: a.r, c: a.c, boxes: got };
      if (s.drawn === s.total) {
        const top = Math.max(...s.scores);
        const winners = s.scores.map((x, k) => (x === top ? k : -1)).filter((k) => k >= 0);
        s.result = { winner: winners.length === 1 ? winners[0] : null, scores: s.scores.slice() };
      } else if (!got) s.turn = (s.turn + 1) % s.players.length;
      s.seq++;
      return;
    }
    case "resign": {
      ensure(!s.result, "The game is over.");
      const i = seatOf(s, ctx.who);
      ensure(i >= 0, "Only the players can resign.");
      // the player who resigns hands every undrawn box to the others: the best of them wins
      const best = s.scores.map((x, k) => (k === i ? -1 : x)); const w = best.indexOf(Math.max(...best));
      s.result = { winner: w, scores: s.scores.slice(), resigned: i };
      s.seq++;
      return;
    }
    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

// ── The computer ────────────────────────────────────────────────────────────────────────────────────────────────
const clone = (s) => ({ ...s, h: s.h.map((r) => r.slice()), v: s.v.map((r) => r.slice()), owner: s.owner.map((r) => r.slice()), scores: s.scores.slice() });

function givesBox(s, line) {                                          // would drawing this line leave a box with three sides?
  for (const [br, bc] of boxesOf(s, line.kind, line.r, line.c)) if (sidesOf(s, br, bc) === 2) return true;
  return false;
}
function completes(s, line) {
  for (const [br, bc] of boxesOf(s, line.kind, line.r, line.c)) if (sidesOf(s, br, bc) === 3) return true;
  return false;
}

// Boxes the next player could take in a row if they grab everything on offer (greedy).
function greedyTake(s, seat) {
  const t = clone(s);
  let total = 0, moved = true;
  while (moved) {
    moved = false;
    for (const line of freeLines(t)) if (completes(t, line)) { total += draw(t, seat, line.kind, line.r, line.c); moved = true; break; }
  }
  return total;
}

// A very small exact search for the end of the game: the best final difference (mover minus the others) from here.
function solve(s, seat, memo, deadlineN) {
  const key = s.h.map((r) => r.map((x) => (x >= 0 ? 1 : 0)).join("")).join("") + s.v.map((r) => r.map((x) => (x >= 0 ? 1 : 0)).join("")).join("") + seat;
  if (memo.has(key)) return memo.get(key);
  const lines = freeLines(s);
  if (!lines.length) return 0;
  if (deadlineN.n-- <= 0) return 0;
  let best = -Infinity;
  for (const line of lines) {
    const t = clone(s);
    const got = draw(t, seat, line.kind, line.r, line.c);
    const val = got ? got + solve(t, seat, memo, deadlineN) : -solve(t, 1 - seat, memo, deadlineN);
    if (val > best) best = val;
  }
  memo.set(key, best);
  return best;
}

export function botLine(s, rng = Math.random) {
  const seat = s.turn;
  const lines = freeLines(s);
  const level = s.level;
  const grabs = lines.filter((l) => completes(s, l));
  const safe = lines.filter((l) => !givesBox(s, l) && !completes(s, l));
  const pick = (arr) => arr[Math.floor(rng() * arr.length)];
  if (level === "easy") { if (grabs.length && rng() < 0.8) return pick(grabs); const ok = lines.filter((l) => !givesBox(s, l)); return pick(ok.length && rng() < 0.7 ? ok : lines); }
  const two = s.players.length === 2;
  // the very end of a small game: look it all the way through
  if (level === "hard" && two && lines.length <= 11) {
    const memo = new Map();
    let best = null;
    for (const line of lines) {
      const t = clone(s);
      const got = draw(t, seat, line.kind, line.r, line.c);
      const val = got ? got + solve(t, seat, memo, { n: 60000 }) : -solve(t, 1 - seat, memo, { n: 60000 });
      if (!best || val > best.val + 1e-9 || (Math.abs(val - best.val) <= 1e-9 && rng() < 0.3)) best = { val, line };
    }
    return best.line;
  }
  if (grabs.length) {
    // take the box, unless it's the end of a chain and declining the last two boxes hands over control in a close game (normal: always take)
    return pick(grabs);
  }
  if (safe.length) return pick(safe);
  // every move gives something away: give away as little as possible
  let best = null;
  for (const line of lines) {
    const t = clone(s);
    draw(t, seat, line.kind, line.r, line.c);
    const cost = greedyTake(t, (seat + 1) % s.players.length);       // what the next player could take (any number of players)
    if (!best || cost < best.cost) best = { cost, lines: [line] }; else if (cost === best.cost) best.lines.push(line);
  }
  return pick(best.lines);
}

export function autoplay(s, who, ctx = {}) {
  ensure(!s.result, "The game is over.");
  const i = seatOf(s, who);
  ensure(i === s.turn, "Not their turn.");
  const l = botLine(s, ctx.rng || Math.random);
  reduce(s, { type: "line", kind: l.kind, r: l.r, c: l.c }, { who, rng: ctx.rng, now: ctx.now, local: ctx.local });
}
