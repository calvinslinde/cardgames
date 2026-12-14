// Blank Slate engine. No DOM, no network.
//
// Each round one player (the picker) chooses one of two phrases with a blank, like "_____ HOUSE". Everyone secretly writes
// the word they think will complete it. Then the words are revealed: if exactly two players wrote the same word they each
// score 3; if three or more matched they each score 1; a word nobody else wrote scores nothing. First to 25 wins.
import { EngineError, ensure, shuffle } from "./core.js";

export const meta = { id: "blank_slate", title: "Blank Slate", min: 3, max: 8, onlineMin: 3 };
export const TARGET = 25;
export const defaults = {};
export const sanitize = () => ({});

export function sanitizePayload(p) {
  const prompts = Array.isArray(p && p.prompts) ? p.prompts : [];
  return { prompts: prompts.slice(0, 3000).map((x) => String(x || "").slice(0, 80)).filter(Boolean) };
}

const idx = (s, name) => s.players.findIndex((p) => p.name === name);
const norm = (w) => String(w == null ? "" : w).replace(/\s+/g, " ").trim().toUpperCase().slice(0, 24);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `Blank Slate is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const { prompts } = sanitizePayload(options.payload);
  ensure(prompts.length >= 2, "There aren't enough phrases in the deck.");
  const s = {
    game: "blank_slate",
    players: players.map((name) => ({ name, score: 0 })),
    deck: shuffle(prompts, rng),
    pos: 0,
    round: 1,
    picker: 0,
    phase: "pick",
    choices: [],
    prompt: null,
    answers: players.map(() => null),           // null: not written yet; "": sat the word out (null survives JSON, undefined does not)
    result: null,
    seq: 0,
  };
  s.choices = twoCards(s);
  return s;
}

function twoCards(s) { return [s.deck[s.pos % s.deck.length], s.deck[(s.pos + 1) % s.deck.length]]; }

export function actor(s) {
  if (s.phase === "pick") return s.players[s.picker].name;
  if (s.phase === "write") { const i = s.answers.findIndex((a) => a === null); return i >= 0 ? s.players[i].name : null; }
  return null;
}
export function pending(s) {
  if (s.phase === "pick") return [s.players[s.picker].name];
  if (s.phase === "write") return s.players.filter((_, i) => s.answers[i] === null).map((p) => p.name);
  return [];
}
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export function standings(s) { return s.players.map((p) => ({ name: p.name, score: p.score })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  const i = idx(s, who);
  return {
    game: "blank_slate", seq: s.seq, phase: s.phase, round: s.round, target: TARGET,
    players: s.players.map((p) => ({ name: p.name, score: p.score })),
    picker: s.players[s.picker].name,
    choices: s.phase === "pick" ? s.choices : null,
    prompt: s.prompt,
    submitted: s.players.filter((_, k) => s.answers[k] !== null).map((p) => p.name),
    myWord: i >= 0 && s.answers[i] !== null ? s.answers[i] : undefined,
    result: s.phase === "reveal" || s.phase === "done" ? s.result : null,
  };
}

function reveal(s) {
  const groups = new Map();
  s.answers.forEach((w, i) => { if (w) { if (!groups.has(w)) groups.set(w, []); groups.get(w).push(i); } });
  const rows = [];
  for (const [word, who] of groups) {
    const points = who.length === 2 ? 3 : who.length > 2 ? 1 : 0;
    who.forEach((i) => { s.players[i].score += points; });
    rows.push({ word, names: who.map((i) => s.players[i].name), points });
  }
  rows.sort((a, b) => b.points - a.points || b.names.length - a.names.length);
  const skipped = s.players.filter((_, i) => !s.answers[i]).map((p) => p.name);
  s.result = { rows, skipped, winnerFound: s.players.some((p) => p.score >= TARGET) };
  s.phase = "reveal";
}

export function reduce(s, a, ctx) {
  const me = idx(s, ctx.who);
  switch (a && a.type) {
    case "pick": {
      ensure(s.phase === "pick", "A phrase has already been chosen.");
      ensure(me === s.picker, `${s.players[s.picker].name} is choosing the phrase.`);
      ensure(a.index === 0 || a.index === 1, "Pick one of the two phrases.");
      s.prompt = s.choices[a.index];
      s.phase = "write";
      s.answers = s.players.map(() => null);
      s.seq++;
      return;
    }
    case "write": {
      ensure(s.phase === "write", "Words aren't being collected right now.");
      ensure(me >= 0, "You're not in this game.");
      ensure(s.answers[me] === null, "You've already written your word.");
      const w = norm(a.word);
      ensure(w, "Write a word first.");
      s.answers[me] = w;
      s.seq++;
      if (s.answers.every((x) => x !== null)) reveal(s);
      return;
    }
    case "next": {
      ensure(s.phase === "reveal", "The round isn't over.");
      ensure(ctx.who === null || me >= 0, "Only players can continue.");
      if (s.result.winnerFound) { s.phase = "done"; s.seq++; return; }
      s.pos = (s.pos + 2) % s.deck.length;
      s.round++;
      s.picker = (s.picker + 1) % s.players.length;
      s.choices = twoCards(s);
      s.prompt = null;
      s.result = null;
      s.answers = s.players.map(() => null);
      s.phase = "pick";
      s.seq++;
      return;
    }
    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

// A player who has dropped sits the word out (it scores nothing and can't match anyone).
export function autoplay(s, who, ctx) {
  const rng = ctx.rng || Math.random;
  const me = idx(s, who);
  if (s.phase === "pick" && me === s.picker) { reduce(s, { type: "pick", index: Math.floor(rng() * 2) }, { who, rng, now: ctx.now }); return; }
  if (s.phase === "write" && me >= 0 && s.answers[me] === null) {
    s.answers[me] = "";
    s.seq++;
    if (s.answers.every((x) => x !== null)) reveal(s);
    return;
  }
  throw new EngineError("Nothing to play for them.");
}
