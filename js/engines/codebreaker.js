// Code Breaker (the colour-code guessing game) rules engine. No DOM, no network: runs in the browser and in the room server.
//
// One player (the setter) makes a secret code of coloured pegs; the other (the breaker) guesses it. After each guess the setter's side answers with
// pins: a BLACK pin for each peg that is the right colour in the right place, a WHITE pin for each peg that is a right colour in the wrong place.
// The breaker has a limited number of guesses. Then the players swap. The setter scores one point for each guess the breaker used (and one extra if
// the code was never cracked), so a hard code is worth more. After the rounds are played, the higher total wins.
import { EngineError, ensure } from "./core.js";

export const meta = { id: "codebreaker", title: "Code Breaker", min: 2, max: 2, onlineMin: 2, bots: true };
export const defaults = { pegs: 4, colors: 6, repeats: true, guesses: 10, rounds: 2, youBreakFirst: true };
export function sanitize(o = {}) {
  const pick = (v, list, d) => (list.includes(Number(v)) ? Number(v) : d);
  return {
    pegs: pick(o.pegs, [4, 5], 4), colors: pick(o.colors, [6, 7, 8], 6), repeats: o.repeats !== false, guesses: pick(o.guesses, [8, 10, 12], 10),
    rounds: pick(o.rounds, [2, 4, 6], 2), youBreakFirst: o.youBreakFirst !== false,
  };
}

// The pins for a guess against a code: { black, white }.
export function feedback(code, guess) {
  let black = 0;
  const cc = {}, gc = {};
  for (let i = 0; i < code.length; i++) {
    if (code[i] === guess[i]) black++;
    else { cc[code[i]] = (cc[code[i]] || 0) + 1; gc[guess[i]] = (gc[guess[i]] || 0) + 1; }
  }
  let white = 0;
  for (const c of Object.keys(gc)) white += Math.min(gc[c], cc[c] || 0);
  return { black, white };
}

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);
const validCode = (s, code) => Array.isArray(code) && code.length === s.pegs && code.every((c) => Number.isInteger(c) && c >= 0 && c < s.colors) && (s.repeats || new Set(code).size === code.length);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 2, "Code Breaker is for two players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const s = {
    game: "codebreaker", pegs: o.pegs, colors: o.colors, repeats: o.repeats, maxGuesses: o.guesses, rounds: o.rounds,
    players: players.map((name) => ({ name, bot: bots.includes(name) })),
    scores: [0, 0], round: 0, setter: 1,                // the person who joined first breaks first
    phase: "set", secret: null, guesses: [], results: [], history: [], summary: null, winner: null, seq: 0,
  };
  if (bots.length === 1 && !o.youBreakFirst && bots[0] === players[1]) s.setter = 0;      // the computer breaks first, the person sets
  s.first = s.setter;
  return s;
}

export const actor = (s) => {
  if (s.phase === "set") return s.players[s.setter].name;
  if (s.phase === "guess") return s.players[1 - s.setter].name;
  return null;
};
export const pending = (s) => { const a = actor(s); return a ? [a] : []; };
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export function standings(s) { return s.players.map((p, i) => ({ name: p.name, score: s.scores[i] })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s, me: i };
  const reveal = s.phase === "roundover" || s.phase === "done" || i === s.setter;
  v.secret = reveal ? s.secret : null;
  v.hasSecret = !!s.secret;
  return v;
}

function endRound(s, cracked) {
  const used = s.guesses.length;
  const pts = cracked ? used : s.maxGuesses + 1;
  s.scores[s.setter] += pts;
  s.summary = { round: s.round + 1, setter: s.setter, breaker: 1 - s.setter, cracked, guesses: used, points: pts, secret: s.secret.slice() };
  s.history.push({ ...s.summary });
  s.phase = s.round + 1 >= s.rounds ? "done" : "roundover";
  if (s.phase === "done") s.winner = s.scores[0] === s.scores[1] ? null : s.scores[0] > s.scores[1] ? 0 : 1;
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "code": {
      ensure(s.phase === "set", "The code is already set.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.setter, `It is ${s.players[s.setter].name}'s turn to make the code.`);
      ensure(validCode(s, a.code), s.repeats ? `Pick ${s.pegs} colours.` : `Pick ${s.pegs} different colours.`);
      s.secret = a.code.slice(); s.phase = "guess"; s.guesses = []; s.results = [];
      s.seq++;
      return;
    }
    case "guess": {
      ensure(s.phase === "guess", "There is nothing to guess yet.");
      const i = seatOf(s, ctx.who);
      ensure(i === 1 - s.setter, `It is ${s.players[1 - s.setter].name}'s turn to guess.`);
      ensure(validCode(s, a.guess), s.repeats ? `Pick ${s.pegs} colours.` : `Pick ${s.pegs} different colours.`);
      const f = feedback(s.secret, a.guess);
      s.guesses.push(a.guess.slice()); s.results.push(f);
      if (f.black === s.pegs) endRound(s, true);
      else if (s.guesses.length >= s.maxGuesses) endRound(s, false);
      s.seq++;
      return;
    }
    case "next": {
      ensure(s.phase === "roundover", "Nothing to continue.");
      ensure(ctx.who !== null && seatOf(s, ctx.who) >= 0, "Only players can continue.");
      s.round++; s.setter = 1 - s.setter; s.phase = "set"; s.secret = null; s.guesses = []; s.results = []; s.summary = null;
      s.seq++;
      return;
    }
    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

// ── The computer ────────────────────────────────────────────────────────────────────────────────────────────────
function randomCode(s, rng) {
  const code = [];
  const pool = Array.from({ length: s.colors }, (_, i) => i);
  while (code.length < s.pegs) {
    if (s.repeats) code.push(Math.floor(rng() * s.colors));
    else code.push(pool.splice(Math.floor(rng() * pool.length), 1)[0]);
  }
  return code;
}

function allCodes(s) {
  const out = [];
  const cur = [];
  const rec = () => {
    if (cur.length === s.pegs) { out.push(cur.slice()); return; }
    for (let c = 0; c < s.colors; c++) { if (!s.repeats && cur.includes(c)) continue; cur.push(c); rec(); cur.pop(); }
  };
  rec();
  return out;
}

// A guess that fits everything learnt so far (so it could still be the code), chosen at random among the ones that do.
export function botGuess(s, rng = Math.random) {
  if (!s.guesses.length) {
    // a good first guess: two colours, side by side (e.g. 0 0 1 1)
    const g = []; for (let i = 0; i < s.pegs; i++) g.push(Math.min(s.colors - 1, Math.floor(i / 2)));
    return s.repeats ? g : Array.from({ length: s.pegs }, (_, i) => i);
  }
  const fits = allCodes(s).filter((c) => s.guesses.every((g, k) => { const f = feedback(c, g); return f.black === s.results[k].black && f.white === s.results[k].white; }));
  return fits.length ? fits[Math.floor(rng() * fits.length)] : randomCode(s, rng);
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const i = seatOf(s, who);
  ensure(i >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "set") { ensure(i === s.setter, "Not their turn."); reduce(s, { type: "code", code: randomCode(s, rng) }, c); }
  else if (s.phase === "guess") { ensure(i === 1 - s.setter, "Not their turn."); reduce(s, { type: "guess", guess: botGuess(s, rng) }, c); }
  else if (s.phase === "roundover") reduce(s, { type: "next" }, c);
  else throw new EngineError("Nothing to play.");
}
