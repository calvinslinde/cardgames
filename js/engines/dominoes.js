// Dominoes rules engine (the double-six set, two to four players). No DOM, no network: runs in the browser and in the room server.
//
// 28 tiles, each with two ends of 0 to 6 pips. Everyone is dealt a hand; the rest is the boneyard. The player with the highest double starts (later
// rounds: whoever won the last one starts with any tile). Players take turns adding a tile to either end of the line so that touching ends match. If
// you cannot play you must draw from the boneyard until you can (in the Draw game), and if the boneyard is empty you pass (in the Block game you
// pass at once). The round ends when someone plays their last tile ("domino!") or when nobody can play any more (blocked).
// Scoring: whoever goes out scores the pips left in everyone else's hands. When the game is blocked the lowest hand wins the round and scores the
// difference. The first player to the target score wins the game.
import { EngineError, ensure, shuffle } from "./core.js";

export const meta = { id: "dominoes", title: "Dominoes", min: 2, max: 4, onlineMin: 2, bots: true };
export const NEXT_MS = 45000;
export const defaults = { variant: "draw", target: 100 };
export function sanitize(o = {}) { const t = Number(o.target); return { variant: o.variant === "block" ? "block" : "draw", target: [50, 100, 150].includes(t) ? t : 100 }; }

export const HAND_SIZE = { 2: 7, 3: 6, 4: 5 };
export const pips = (t) => t[0] + t[1];
const key = (t) => `${t[0]}${t[1]}`;
const same = (a, b) => a[0] === b[0] && a[1] === b[1];
export const fullSet = () => { const out = []; for (let a = 0; a <= 6; a++) for (let b = a; b <= 6; b++) out.push([a, b]); return out; };

export const ends = (board) => (board.length ? { L: board[0].a, R: board[board.length - 1].b } : null);

// Which tiles in this hand can be played, and at which end(s).
export function legalPlays(hand, board, must = null) {
  if (!board.length) {
    if (must) return hand.filter((t) => same(t, must)).map((t) => ({ tile: t, ends: ["L"] }));
    return hand.map((t) => ({ tile: t, ends: ["L"] }));
  }
  const e = ends(board);
  const out = [];
  for (const t of hand) {
    const where = [];
    if (t[0] === e.L || t[1] === e.L) where.push("L");
    if (t[0] === e.R || t[1] === e.R) where.push("R");
    if (where.length) out.push({ tile: t, ends: where });
  }
  return out;
}

// The tile as laid in the line, turned so that it matches its neighbour.
export function laid(tile, end, board) {
  if (!board.length) return { a: tile[0], b: tile[1] };
  const e = ends(board);
  if (end === "L") return tile[1] === e.L ? { a: tile[0], b: tile[1] } : { a: tile[1], b: tile[0] };
  return tile[0] === e.R ? { a: tile[0], b: tile[1] } : { a: tile[1], b: tile[0] };
}

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= 2 && players.length <= 4, "Dominoes is for two to four players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const s = {
    game: "dominoes", variant: o.variant, target: o.target,
    players: players.map((name) => ({ name, bot: bots.includes(name) })),
    scores: players.map(() => 0), handNo: 0, lastWinner: null, phase: "play",
    hands: [], boneyard: [], board: [], turn: 0, passes: 0, must: null, last: null, summary: null, deadline: null, winner: null, seq: 0,
  };
  deal(s, ctx.rng || Math.random);
  return s;
}

function deal(s, rng) {
  const n = s.players.length;
  const tiles = shuffle(fullSet(), rng);
  s.hands = s.players.map((_, i) => tiles.slice(i * HAND_SIZE[n], (i + 1) * HAND_SIZE[n]).sort((a, b) => pips(b) - pips(a) || b[0] - a[0]));
  s.boneyard = tiles.slice(n * HAND_SIZE[n]);
  s.board = []; s.passes = 0; s.last = null; s.summary = null; s.deadline = null; s.phase = "play";
  if (s.lastWinner !== null && s.lastWinner !== undefined) { s.turn = s.lastWinner; s.must = null; }
  else {
    // the highest double leads, or with no double the heaviest tile
    let best = null, who = 0;
    s.hands.forEach((h, i) => h.forEach((t) => { const sc = t[0] === t[1] ? 100 + t[0] : pips(t); if (!best || sc > best.sc) { best = { sc, t }; who = i; } }));
    s.turn = who; s.must = best.t;
  }
  s.seq++;
}

export const actor = (s) => (s.phase === "play" ? s.players[s.turn].name : null);
export const pending = (s) => (s.phase === "play" ? [s.players[s.turn].name] : []);
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "scoring" ? s.deadline : null);
export function standings(s) { return s.players.map((p, i) => ({ name: p.name, score: s.scores[i] })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s, me: i };
  v.counts = s.hands.map((h) => h.length);
  v.boneCount = s.boneyard.length;
  v.myHand = i >= 0 ? s.hands[i].map((t) => t.slice()) : null;
  const reveal = s.phase === "scoring" || s.phase === "done";
  v.hands = reveal ? s.hands : null;            // when a round is over, everyone's leftover tiles are laid face up
  delete v.boneyard;
  return v;
}

// Is it this player's move with no tile to play and nothing to draw? They pass without being asked.
function skipStuck(s) {
  let guard = 0;
  while (s.phase === "play" && guard++ < 8) {
    const hand = s.hands[s.turn];
    if (legalPlays(hand, s.board, s.must).length) return;
    if (s.variant === "draw" && s.boneyard.length) return;           // they have to draw
    s.passes++;
    s.last = { seat: s.turn, pass: true };
    if (s.passes >= s.players.length) { endRound(s, null, true); return; }
    s.turn = (s.turn + 1) % s.players.length;
  }
}

function endRound(s, winner, blocked) {
  const totals = s.hands.map((h) => h.reduce((a, t) => a + pips(t), 0));
  let win = winner, gain = 0;
  if (blocked) {
    const low = Math.min(...totals);
    const lows = totals.map((t, i) => (t === low ? i : -1)).filter((i) => i >= 0);
    win = lows.length === 1 ? lows[0] : null;
    if (win !== null) gain = totals.reduce((a, t, i) => (i === win ? a : a + t), 0) - low * 0;
  } else gain = totals.reduce((a, t, i) => (i === winner ? a : a + t), 0);
  if (win !== null) { s.scores[win] += gain; s.lastWinner = win; }
  s.summary = { hand: s.handNo + 1, winner: win, blocked: !!blocked, gain, totals, scores: s.scores.slice() };
  s.handNo++;
  const top = Math.max(...s.scores);
  const leaders = s.scores.filter((x) => x === top).length;
  if (top >= s.target && leaders === 1) { s.phase = "done"; s.winner = s.scores.indexOf(top); s.deadline = null; }
  else { s.phase = "scoring"; s.deadline = null; }
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "play": {
      ensure(s.phase === "play", "No tile can be played right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const t = a.tile;
      ensure(Array.isArray(t) && t.length === 2, "Pick a tile.");
      const mine = s.hands[i].find((x) => same(x, t) || (x[0] === t[1] && x[1] === t[0]));
      ensure(mine, "That tile is not in your hand.");
      const opts = legalPlays(s.hands[i], s.board, s.must).find((p) => same(p.tile, mine));
      ensure(opts, s.board.length ? "That tile does not match either end." : "The highest double starts the game.");
      const end = s.board.length ? (opts.ends.includes(a.end) ? a.end : null) : "L";
      ensure(end, "That tile does not match that end.");
      const placed = laid(mine, end, s.board);
      if (end === "L") s.board.unshift(placed); else s.board.push(placed);
      s.hands[i] = s.hands[i].filter((x) => x !== mine);
      s.must = null; s.passes = 0;
      s.last = { seat: i, tile: [placed.a, placed.b], end: s.board.length === 1 ? "first" : end };
      if (!s.hands[i].length) { endRound(s, i, false); s.seq++; return; }
      s.turn = (i + 1) % s.players.length;
      skipStuck(s);
      s.seq++;
      return;
    }
    case "draw": {
      ensure(s.phase === "play", "Nothing to draw for.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      ensure(s.variant === "draw", "There is no drawing in the Block game.");
      ensure(s.boneyard.length > 0, "The boneyard is empty.");
      ensure(!legalPlays(s.hands[i], s.board, s.must).length, "You have a tile you can play.");
      s.hands[i].push(s.boneyard.pop());
      s.last = { seat: i, draw: true };
      skipStuck(s);
      s.seq++;
      return;
    }
    case "next": {
      ensure(s.phase === "scoring", "Nothing to continue.");
      ensure(ctx.who !== null && seatOf(s, ctx.who) >= 0, "Only players can continue.");
      deal(s, ctx.rng || Math.random);
      return;
    }
    case "timeout": {
      if (s.phase === "scoring" && s.deadline && ctx.now >= s.deadline) deal(s, ctx.rng || Math.random);
      return;
    }
    default: throw new EngineError("Unknown action.");
  }
}

// ── The computer ────────────────────────────────────────────────────────────────────────────────────────────────
export function botMove(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const plays = legalPlays(hand, s.board, s.must);
  if (!plays.length) return { type: "draw" };
  const count = {};
  for (const t of hand) { count[t[0]] = (count[t[0]] || 0) + 1; if (t[1] !== t[0]) count[t[1]] = (count[t[1]] || 0) + 1; }
  let best = null;
  for (const p of plays) for (const end of p.ends) {
    const t = p.tile;
    const placed = s.board.length ? laid(t, end, s.board) : { a: t[0], b: t[1] };
    const open = end === "L" ? placed.a : placed.b;                              // the number this leaves showing at that end
    const otherEnd = s.board.length ? (end === "L" ? ends(s.board).R : ends(s.board).L) : placed.b;
    let v = pips(t) * 0.6 + (t[0] === t[1] ? 2.5 : 0);                           // get rid of heavy tiles and doubles early
    v += (count[open] || 0) * 0.9;                                               // leave an end I can follow up on
    v += (count[otherEnd] || 0) * 0.3;
    v += (rng() - 0.5) * 0.2;
    if (!best || v > best.v) best = { v, tile: t, end };
  }
  return { type: "play", tile: best.tile, end: best.end };
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const seat = seatOf(s, who);
  ensure(seat >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "scoring") { reduce(s, { type: "next" }, c); return; }
  ensure(s.phase === "play" && seat === s.turn, "Not their turn.");
  reduce(s, botMove(s, seat, rng), c);
}
