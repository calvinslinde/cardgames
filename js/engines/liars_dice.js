// Liar's Dice rules engine. No DOM, no network: runs in the browser and in the room server.
//
// Everyone starts with 5 dice in a private cup. On your turn raise the bid (more dice, or the same number of a higher
// face) or call "Liar!" on the bid before yours. Everyone's cups are revealed: if the bid was true the challenger loses a
// die, otherwise the bidder does. The player who lost the die opens the next round. Lose all your dice and you're out;
// the last player standing wins. Ones are wild by default (they count as any face, and you bid on 2s to 6s).
import { EngineError, ensure, rollDie } from "./core.js";

export const meta = { id: "liars_dice", title: "Liar's Dice", min: 2, max: 8, onlineMin: 2 };
export const START_DICE = 5;
export const REVEAL_MS = 45000;

export const defaults = { wild: true };
export function sanitize(o = {}) { return { wild: o.wild !== false }; }

const rollCup = (n, rng) => Array.from({ length: n }, () => rollDie(rng)).sort((a, b) => a - b);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `Liar's Dice is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const s = {
    game: "liars_dice",
    wild: options.wild !== false,
    players: players.map((name) => ({ name, dice: START_DICE })),
    cups: [],
    turn: 0,
    round: 1,
    bid: null,
    phase: "bid",
    reveal: null,
    revealUntil: null,
    out: [],            // names in the order they were eliminated
    winner: null,
    seq: 0,
  };
  s.cups = s.players.map((p) => rollCup(p.dice, rng));
  return s;
}

export const actor = (s) => (s.phase === "bid" ? s.players[s.turn].name : null);
export const pending = (s) => (s.phase === "bid" ? [s.players[s.turn].name] : []);
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "reveal" ? s.revealUntil : null);

export const faces = (s) => (s.wild ? [2, 3, 4, 5, 6] : [1, 2, 3, 4, 5, 6]);
export const diceInPlay = (s) => s.players.reduce((a, p) => a + p.dice, 0);
const alive = (s) => s.players.filter((p) => p.dice > 0).length;

function nextAlive(s, from) {
  for (let step = 1; step <= s.players.length; step++) {
    const i = (from + step) % s.players.length;
    if (s.players[i].dice > 0) return i;
  }
  return from;
}

// How many dice in `cups` count towards a bid on `face` (ones count too when they are wild).
export function countFace(s, cups, face) {
  let n = 0;
  for (const cup of cups) for (const d of cup) if (d === face || (s.wild && face !== 1 && d === 1)) n++;
  return n;
}

export function bidIsHigher(bid, count, face) {
  if (!bid) return true;
  return count > bid.count || (count === bid.count && face > bid.face);
}

export function view(s, who) {
  const v = { ...s, cups: undefined };
  const i = s.players.findIndex((p) => p.name === who);
  v.myCup = i >= 0 && s.phase === "bid" ? s.cups[i] : null;
  delete v.cups;
  return v;
}

export function standings(s) {
  const order = [];
  if (s.winner) order.push(s.winner);
  for (let i = s.out.length - 1; i >= 0; i--) order.push(s.out[i]);
  for (const p of s.players) if (!order.includes(p.name)) order.push(p.name);
  return order.map((name) => ({ name, score: s.players.find((p) => p.name === name).dice }));
}

function newRound(s, ctx, starter) {
  const rng = ctx.rng || Math.random;
  s.round++;
  s.cups = s.players.map((p) => rollCup(p.dice, rng));
  s.bid = null;
  s.reveal = null;
  s.revealUntil = null;
  s.phase = "bid";
  s.turn = s.players[starter].dice > 0 ? starter : nextAlive(s, starter);
  s.seq++;
}

function advanceFromReveal(s, ctx) {
  if (alive(s) <= 1) {
    s.phase = "done";
    s.winner = (s.players.find((p) => p.dice > 0) || s.players[0]).name;
    s.reveal = { ...s.reveal, final: true };
    s.revealUntil = null;
    s.seq++;
    return;
  }
  newRound(s, ctx, s.players.findIndex((p) => p.name === s.reveal.loser));
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "bid": {
      ensure(s.phase === "bid", "No bidding right now.");
      ensure(ctx.who === s.players[s.turn].name, `It is ${s.players[s.turn].name}'s turn.`);
      const count = a.count, face = a.face;
      ensure(Number.isInteger(count) && Number.isInteger(face) && faces(s).includes(face), `Bid on a face from ${faces(s)[0]} to 6.`);
      ensure(count >= 1 && count <= diceInPlay(s), `There are only ${diceInPlay(s)} dice in play.`);
      ensure(bidIsHigher(s.bid, count, face), "Raise the bid: more dice, or the same number of a higher face.");
      s.bid = { count, face, by: ctx.who };
      s.turn = nextAlive(s, s.turn);
      s.seq++;
      return;
    }

    case "liar": {
      ensure(s.phase === "bid", "No bidding right now.");
      ensure(ctx.who === s.players[s.turn].name, `It is ${s.players[s.turn].name}'s turn.`);
      ensure(!!s.bid, "There is no bid to challenge yet.");
      const counted = countFace(s, s.cups, s.bid.face);
      const bidWasTrue = counted >= s.bid.count;
      const challenger = ctx.who;
      const loserName = bidWasTrue ? challenger : s.bid.by;
      const loser = s.players.find((p) => p.name === loserName);
      loser.dice--;
      const eliminated = loser.dice === 0;
      if (eliminated) s.out.push(loserName);
      s.reveal = {
        challenger, bidder: s.bid.by, bid: { ...s.bid }, counted, bidWasTrue, loser: loserName, eliminated,
        cups: s.cups.map((c, i) => ({ name: s.players[i].name, cup: c.slice() })),
      };
      s.phase = "reveal";
      s.revealUntil = ctx.now && !ctx.local ? ctx.now + REVEAL_MS : null;      // one phone: the reveal stays until someone taps Next
      s.seq++;
      return;
    }

    case "next": {
      ensure(s.phase === "reveal", "Nothing to continue.");
      ensure(ctx.who !== null && s.players.some((p) => p.name === ctx.who), "Only players can continue.");
      advanceFromReveal(s, ctx);
      return;
    }

    case "timeout": {
      if (s.phase === "reveal" && (!s.revealUntil || ctx.now >= s.revealUntil)) advanceFromReveal(s, ctx);
      return;
    }

    default:
      throw new EngineError("Unknown action.");
  }
}

// ── Playing for someone who dropped or was skipped ───────────────────────────────────────────────────────────────
export function autoplay(s, who, ctx) {
  ensure(s.phase === "bid" && s.players[s.turn].name === who, "Not their turn.");
  const c = { who, rng: ctx.rng, now: ctx.now };
  const idx = s.turn;
  const mine = s.cups[idx];
  const total = diceInPlay(s);
  const unknown = total - mine.length;
  const chance = s.wild ? 1 / 3 : 1 / 6;
  const expected = (face) => mine.filter((d) => d === face || (s.wild && face !== 1 && d === 1)).length + unknown * chance;
  if (s.bid) {
    if (s.bid.count > expected(s.bid.face) + 0.75) { reduce(s, { type: "liar" }, c); return; }
    // raise as little as possible: the same count on a higher face if one is available, otherwise one more die
    const higher = faces(s).find((f) => f > s.bid.face);
    if (higher !== undefined && expected(higher) >= s.bid.count - 0.25) { reduce(s, { type: "bid", count: s.bid.count, face: higher }, c); return; }
    if (s.bid.count + 1 <= total) { reduce(s, { type: "bid", count: s.bid.count + 1, face: faces(s)[0] }, c); return; }
    reduce(s, { type: "liar" }, c);
    return;
  }
  let face = faces(s)[0], best = -1;
  for (const f of faces(s)) { const e = expected(f); if (e > best) { best = e; face = f; } }
  reduce(s, { type: "bid", count: Math.max(1, Math.floor(best)), face }, c);
}
