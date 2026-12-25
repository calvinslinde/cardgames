// Shared helpers for the game engines.
//
// An engine is a plain ES module with no DOM and no network code, so the very same file runs in the browser
// (pass-and-play) and inside the room's Durable Object (online). It exports:
//
//   meta                          { id, title, min, max }
//   init(players, options, ctx)   -> a fresh state            (ctx = { rng, now })
//   reduce(state, action, ctx)    -> mutates `state` in place, or throws EngineError to refuse the action
//                                    (ctx = { who, rng, now }; `who` is the acting player's name, or null for the clock)
//   view(state, who)              -> what that player is allowed to see (who = null for a TV / spectator)
//   actor(state)                  -> name of the player whose input is expected (hot-seat play), or null
//   pending(state)                -> names the game is currently waiting on (used to skip players who dropped)
//   autoplay(state, who, ctx)     -> list of actions that play a sensible move for `who` (skipped or dropped players)
//   deadline(state)               -> epoch ms when the clock must act next, or null
//   standings(state)              -> [{ name, score }] best first, or null
//   isDone(state)                 -> true once the game is over
//
// The server calls reduce() on a private copy, so a refused action can never leave a half-changed state behind.

export class EngineError extends Error {
  constructor(message, code = "rule") {
    super(message);
    this.name = "EngineError";
    this.code = code;
  }
}

export function ensure(cond, message, code) {
  if (!cond) throw new EngineError(message, code);
}

export const clone = (o) => JSON.parse(JSON.stringify(o));

export const rollDie = (rng) => 1 + Math.floor(rng() * 6);

export function shuffle(arr, rng) {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(rng() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

// A small seedable generator so tests can replay a game exactly.
export function seeded(seed) {
  let s = (seed >>> 0) || 1;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = s;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// Names are how players are identified: trimmed, single-spaced, at most 14 characters.
export const cleanName = (s) => String(s == null ? "" : s).replace(/\s+/g, " ").trim().slice(0, 14);
export const sameName = (a, b) => cleanName(a).toLowerCase() === cleanName(b).toLowerCase();

// Names for computer players, in the order they sit down. A computer never takes a name a person at the table already has.
export const BOT_NAMES = ["Ruth", "Walt", "June", "Otis", "Pearl", "Gus", "Mabel", "Hank"];
export function botNames(count, taken = []) {
  const used = new Set(taken.map((n) => String(n).toLowerCase()));
  const out = [];
  for (const n of BOT_NAMES) { if (out.length >= count) break; if (!used.has(n.toLowerCase())) out.push(n); }
  for (let i = 1; out.length < count; i++) if (!used.has(`computer ${i}`)) out.push(`Computer ${i}`);
  return out;
}
