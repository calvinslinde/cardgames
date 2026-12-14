// "Who is most likely to…" voting game engine (Cabin Most Likely To and Zesty Most Likely To). No DOM, no network.
//
// Each round everyone votes, secretly and at the same time, for the player a prompt fits best (not themselves). When
// the last vote is in the tallies are shown. The single top vote-getter is "ejected" and earns a sus point; a tie ejects
// nobody. Play as many rounds as you like. The prompts are handed in by the host's device when the game starts.
import { EngineError, ensure, shuffle } from "./core.js";

export const meta = { id: "mlt", title: "Most Likely To", min: 3, max: 15, onlineMin: 3 };
export const defaults = {};
export const sanitize = () => ({});

export function sanitizePayload(p) {
  const prompts = Array.isArray(p && p.prompts) ? p.prompts : [];
  return { prompts: prompts.slice(0, 2000).map((x) => String(typeof x === "string" ? x : (x && x.text) || "").slice(0, 300)).filter(Boolean) };
}

const idx = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `This game is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const { prompts } = sanitizePayload(options.payload);
  ensure(prompts.length > 0, "There are no prompts in the deck.");
  return {
    game: "mlt",
    players: players.map((name) => ({ name, sus: 0 })),
    deck: shuffle(prompts, rng),
    pos: 0,
    round: 1,
    votes: players.map(() => null),
    phase: "vote",
    result: null,
    seq: 0,
  };
}

export function actor(s) {
  if (s.phase === "vote") { const i = s.votes.findIndex((v) => v === null); return i >= 0 ? s.players[i].name : null; }
  return null;
}
export function pending(s) { return s.phase === "vote" ? s.players.filter((_, i) => s.votes[i] === null).map((p) => p.name) : []; }
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export function standings(s) { return s.players.map((p) => ({ name: p.name, score: p.sus })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  const i = idx(s, who);
  return {
    game: "mlt", seq: s.seq, phase: s.phase, round: s.round,
    prompt: s.deck[s.pos % s.deck.length],
    players: s.players.map((p) => ({ name: p.name, sus: p.sus })),
    voted: s.players.filter((_, k) => s.votes[k] !== null).map((p) => p.name),
    myVote: i >= 0 && s.votes[i] !== null ? s.players[s.votes[i]].name : null,
    result: s.phase === "vote" ? null : s.result,
  };
}

function tally(s) {
  const counts = s.players.map(() => 0);
  for (const t of s.votes) if (t !== null) counts[t]++;
  const max = Math.max(...counts);
  const ejected = counts.map((c, i) => (c === max && max > 0 ? i : -1)).filter((i) => i >= 0);
  if (ejected.length === 1) s.players[ejected[0]].sus++;
  s.result = {
    counts: s.players.map((p, i) => ({ name: p.name, votes: counts[i] })).sort((a, b) => b.votes - a.votes),
    ejected: ejected.map((i) => s.players[i].name),
    tie: ejected.length > 1,
  };
  s.phase = "reveal";
}

export function reduce(s, a, ctx) {
  const me = idx(s, ctx.who);
  switch (a && a.type) {
    case "vote": {
      ensure(s.phase === "vote", "Voting is over for this round.");
      ensure(me >= 0, "You're not in this game.");
      const t = idx(s, a.target);
      ensure(t >= 0, "Vote for one of the players.");
      ensure(t !== me, "You can't vote for yourself.");
      s.votes[me] = t;
      s.seq++;
      if (s.votes.every((v) => v !== null)) tally(s);
      return;
    }
    case "next": {
      ensure(s.phase === "reveal", "The round isn't over.");
      ensure(ctx.who === null || me >= 0, "Only players can continue.");
      s.pos++; s.round++;
      s.votes = s.players.map(() => null);
      s.result = null;
      s.phase = "vote";
      s.seq++;
      return;
    }
    case "end": {
      ensure(s.phase === "reveal", "Finish the round first.");
      ensure(!ctx.host || ctx.who === ctx.host, "Only the host can end the game.");
      s.phase = "done";
      s.seq++;
      return;
    }
    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

export function autoplay(s, who, ctx) {
  const rng = ctx.rng || Math.random;
  const me = idx(s, who);
  if (s.phase === "vote" && me >= 0 && s.votes[me] === null) {
    const others = s.players.filter((_, i) => i !== me);
    reduce(s, { type: "vote", target: others[Math.floor(rng() * others.length)].name }, { who, rng, now: ctx.now, host: ctx.host });
    return;
  }
  throw new EngineError("Nothing to play for them.");
}
