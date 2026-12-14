// Forehead word game engine (Heads Up and Charades). No DOM, no network.
//
// Players take turns being the guesser. The guesser holds the phone to their forehead, screen facing the room, and the
// others give clues (Heads Up) or act the word out (Charades). Tilt the phone down or tap Correct when they get it, tilt
// it up or tap Pass to skip. The clock is the server's: 3 seconds to get ready, then the turn. Each correct word is a
// point, every player gets one turn, and the most points wins.
//
// The word is on every phone, the guesser's included: that phone is held up for the whole room to read, as in the
// physical game. (Players who are not in the same room are trusted not to peek.)
import { EngineError, ensure, shuffle } from "./core.js";

export const meta = { id: "forehead", title: "Forehead word game", min: 2, max: 12, onlineMin: 2 };
export const COUNTDOWN_MS = 3000;
export const defaults = { seconds: 60, deck: "" };
export function sanitize(o = {}) {
  const sec = [30, 45, 60, 90].includes(Number(o.seconds)) ? Number(o.seconds) : 60;
  return { seconds: sec, deck: String(o.deck || "").slice(0, 24) };
}
export function sanitizePayload(p) {
  const words = Array.isArray(p && p.words) ? p.words : [];
  return { deckName: String((p && p.deckName) || "").slice(0, 60), words: words.slice(0, 1000).map((w) => String(w || "").slice(0, 60)).filter(Boolean) };
}

// Where the phone is pointing, from the device's tilt angles: "correct" when the screen faces up (head tipped down),
// "pass" when it faces down (head tipped back), "neutral" when it is upright, otherwise null. The vertical part of the
// screen's direction is cos(beta) * cos(gamma), which holds in portrait and landscape alike.
export function tiltZone(beta, gamma) {
  if (typeof beta !== "number" || typeof gamma !== "number" || Number.isNaN(beta) || Number.isNaN(gamma)) return null;
  const up = Math.cos((beta * Math.PI) / 180) * Math.cos((gamma * Math.PI) / 180);
  if (up > 0.7) return "correct";
  if (up < -0.7) return "pass";
  if (Math.abs(up) < 0.5) return "neutral";
  return null;
}

const idx = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `This game is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const opt = sanitize(options);
  const { deckName, words } = sanitizePayload(options.payload);
  ensure(words.length >= 5, "There aren't enough words in the deck.");
  return {
    game: "forehead",
    players: players.map((name) => ({ name, score: 0 })),
    deckName, words: shuffle(words, rng), idx: 0,
    seconds: opt.seconds,
    turn: 0, round: 1,
    phase: "ready",                       // ready | countdown | play | summary | done
    deadline: null,
    history: [],                          // { word, correct } for the turn in progress
    skipped: false,
    flash: null,                          // { seq, correct, word }: the latest mark, for the colour flash
    seq: 0,
  };
}

export function actor(s) { return s.phase === "done" || s.phase === "summary" ? null : s.players[s.turn].name; }
export function pending(s) { return s.phase === "ready" ? [s.players[s.turn].name] : []; }
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "countdown" || s.phase === "play" ? s.deadline : null);
export function standings(s) { return s.players.map((p) => ({ name: p.name, score: p.score })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  return {
    game: "forehead", seq: s.seq, phase: s.phase, round: s.round, total: s.players.length,
    players: s.players.map((p) => ({ name: p.name, score: p.score })),
    guesser: s.players[s.turn].name, deckName: s.deckName, seconds: s.seconds,
    deadline: deadline(s),
    word: s.phase === "play" ? s.words[s.idx] : null,
    correct: s.history.filter((h) => h.correct).length,
    flash: s.flash,
    history: s.phase === "summary" || s.phase === "done" ? s.history : null,
    skipped: s.skipped,
  };
}

function endTurn(s) {
  s.players[s.turn].score += s.history.filter((h) => h.correct).length;
  s.phase = "summary";
  s.deadline = null;
  s.seq++;
}

export function reduce(s, a, ctx) {
  const now = ctx.now || Date.now();
  const me = idx(s, ctx.who);
  switch (a && a.type) {
    case "begin": {
      if (s.phase !== "ready" && a.round === s.round) return;           // a second tap on the same button
      ensure(s.phase === "ready", "The turn has already started.");
      ensure(me === s.turn, `It's ${s.players[s.turn].name}'s turn.`);
      s.phase = "countdown";
      s.deadline = now + COUNTDOWN_MS;
      s.history = [];
      s.skipped = false;
      s.flash = null;
      s.seq++;
      return;
    }
    case "mark": {
      if (s.phase !== "play") return;                                    // a tap that landed just after the buzzer
      ensure(me === s.turn, "Only the guesser marks words.");
      ensure(a.result === "correct" || a.result === "pass", "Mark correct or pass.");
      if (now > s.deadline + 400) return;
      const word = s.words[s.idx];
      s.history.push({ word, correct: a.result === "correct" });
      s.idx++;
      if (s.idx >= s.words.length) { s.words = shuffle(s.words, ctx.rng || Math.random); s.idx = 0; }
      s.flash = { seq: ++s.seq, correct: a.result === "correct", word };
      return;
    }
    case "timeout": {
      if (s.phase === "countdown" && now >= s.deadline) { s.phase = "play"; s.deadline = s.deadline + s.seconds * 1000; s.seq++; }
      else if (s.phase === "play" && now >= s.deadline) endTurn(s);
      return;
    }
    case "next": {
      if (a.round !== undefined && (a.round !== s.round || s.phase !== "summary")) return;   // a second tap on the same button
      ensure(s.phase === "summary", "The turn isn't over.");
      if (s.round >= s.players.length) { s.phase = "done"; s.seq++; return; }
      s.round++;
      s.turn = (s.turn + 1) % s.players.length;
      s.phase = "ready";
      s.history = [];
      s.skipped = false;
      s.seq++;
      return;
    }
    default: throw new EngineError("Unknown action.");
  }
}

// A guesser who has dropped misses their turn: before it starts it is skipped, and during it the turn ends.
export function autoplay(s, who, ctx) {
  ensure(s.players[s.turn].name === who, "Nothing to play for them.");
  if (s.phase === "ready" || s.phase === "countdown") {
    s.history = [];
    s.skipped = true;
    s.phase = "summary";
    s.deadline = null;
    s.seq++;
  } else if (s.phase === "play") endTurn(s);
  else throw new EngineError("Nothing to play for them.");
}
