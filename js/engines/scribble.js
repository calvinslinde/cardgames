// Scribbl.io engine: one player draws a secret word while everyone else races to guess it. No DOM, no network.
//
// Every round each player draws once, in seat order. The drawer picks one of three words, then has the clock to draw it.
// A correct guess scores `seconds left x 8` for the guesser and half of that for the drawer, per correct guess; when
// everybody has guessed it, or time is up, the word is shown and the next player draws. The drawing itself travels as
// short-lived messages between phones (not through the rules), so this engine only keeps score and the guess chat.
//
// On one phone there are no typed guesses: the drawer taps who got it ("award"), or gives up on the word.
import { EngineError, ensure, shuffle, cleanName } from "./core.js";

export const meta = { id: "scribble", title: "Scribbl.io", min: 2, max: 10, onlineMin: 2 };
export const PICK_MS = 20000;               // time to choose a word before one is chosen for you
export const RESULT_MS = 6000;              // how long the answer is shown before the next drawer
export const defaults = { rounds: 2, seconds: 60 };

const SECONDS = [30, 45, 60, 90, 120];
export function sanitize(o = {}) {
  const rounds = Math.round(Number(o.rounds));
  const seconds = Number(o.seconds);
  return { rounds: rounds >= 1 && rounds <= 5 ? rounds : 2, seconds: SECONDS.includes(seconds) ? seconds : 60 };
}
export function sanitizePayload(p) {
  const words = Array.isArray(p && p.words) ? p.words : [];
  return { words: words.slice(0, 2000).map((w) => String(w || "").replace(/\s+/g, " ").trim().slice(0, 60)).filter(Boolean) };
}

// A guess matches the word when letters and digits agree, ignoring case, spaces and punctuation ("smores" is "S'mores").
export const norm = (s) => String(s == null ? "" : s).toLowerCase().replace(/[^a-z0-9]/g, "");
const maskOf = (word) => word.split("").map((c) => (c === " " ? "  " : /[a-z0-9]/i.test(c) ? "_" : c)).join(" ");

const idx = (s, name) => s.players.indexOf(name);
const drawerName = (s) => s.players[s.turn];

function deal(s, rng) {
  const out = [];
  while (out.length < 3 && s.deck.length) {
    const w = s.deck.pop();
    if (w.split(" ").length <= 2) out.push(w);
  }
  while (out.length < 3) out.push(["Pinecone", "Canoe", "Campfire"][out.length]);
  s.choices = out;
}

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `This game is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const now = ctx.now === undefined ? Date.now() : ctx.now;
  const opt = sanitize(options);
  const { words } = sanitizePayload(options.payload);
  ensure(words.length >= 12, "There aren't enough words in the deck.");
  const s = {
    game: "scribble", local: !!ctx.local, players: players.slice(), opt,
    scores: players.map(() => 0),
    deck: shuffle(words, rng), choices: [], word: "",
    round: 1, turn: 0,
    phase: "pick",                         // pick | draw | result | done
    deadline: null,
    correct: [],                           // names who have guessed it this turn
    gains: players.map(() => 0),           // points scored this turn, by seat
    chat: [],                              // { who, text, ok } most recent guesses
    reason: "",                            // why the turn ended: all | time | award | giveup
    seq: 0,
  };
  startPick(s, rng, now);
  return s;
}

function startPick(s, rng, now) {
  if (s.deck.length < 12) s.deck = shuffle(s.deck.concat(s.choices), rng);       // never run dry in a long game
  deal(s, rng);
  s.word = "";
  s.phase = "pick";
  s.deadline = s.local ? null : now + PICK_MS;            // one phone: nobody is hurried while the phone is being passed
  s.correct = [];
  s.gains = s.players.map(() => 0);
  s.chat = [];
  s.reason = "";
  s.seq++;
}

export const actor = (s) => (s.phase === "pick" || s.phase === "draw" ? drawerName(s) : null);
export const pending = (s) => (s.phase === "pick" ? [drawerName(s)] : []);
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "done" ? null : s.deadline);
export function standings(s) { return s.players.map((name, i) => ({ name, score: s.scores[i] })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  const me = who === null ? -1 : idx(s, who);
  const drawing = me === s.turn;
  const known = s.phase === "result" || s.phase === "done";
  return {
    game: "scribble", seq: s.seq, local: s.local, phase: s.phase, round: s.round, rounds: s.opt.rounds, seconds: s.opt.seconds,
    turn: s.turn, drawer: drawerName(s), drawing, players: s.players.slice(),
    scores: s.players.map((name, i) => ({ name, score: s.scores[i], gain: s.gains[i], got: s.correct.includes(name) })),
    choices: s.phase === "pick" && (drawing || s.local) ? s.choices.slice() : null,
    word: known || (s.phase === "draw" && (drawing || s.local)) ? s.word : null,
    mask: s.phase === "draw" && s.word ? maskOf(s.word) : "",
    letters: s.phase === "draw" ? s.word.replace(/[^a-z0-9]/gi, "").length : 0,
    deadline: s.deadline, correct: s.correct.slice(), chat: s.chat.slice(-30), reason: s.reason,
    iGotIt: me >= 0 && s.correct.includes(who),
  };
}

function endTurn(s, reason, now) {
  s.phase = "result";
  s.reason = reason;
  s.deadline = s.local ? null : now + RESULT_MS;          // one phone: someone taps Next
  s.seq++;
}

function nextTurn(s, rng, now) {
  s.turn++;
  if (s.turn >= s.players.length) {
    s.turn = 0;
    s.round++;
    if (s.round > s.opt.rounds) { s.phase = "done"; s.deadline = null; s.seq++; return; }
  }
  startPick(s, rng, now);
}

function award(s, i, now) {
  const base = Math.max(0, Math.ceil((s.deadline - now) / 1000)) * 8;
  s.scores[i] += base;
  s.gains[i] += base;
  s.scores[s.turn] += Math.floor(base / 2);
  s.gains[s.turn] += Math.floor(base / 2);
  s.correct.push(s.players[i]);
}

export function reduce(s, a, ctx) {
  const now = ctx.now === undefined ? Date.now() : ctx.now;
  const rng = ctx.rng || Math.random;
  const me = ctx.who === null ? -1 : idx(s, ctx.who);
  switch (a && a.type) {
    case "pick": {
      if (s.phase !== "pick") return;                                  // a second tap
      ensure(s.local || me === s.turn, `${drawerName(s)} is choosing.`);
      ensure(Number.isInteger(a.index) && a.index >= 0 && a.index < s.choices.length, "Pick one of the words.");
      s.word = s.choices[a.index];
      s.phase = "draw";
      s.deadline = now + s.opt.seconds * 1000;
      s.seq++;
      return;
    }
    case "guess": {
      ensure(!s.local, "Guesses are spoken aloud on one phone.");
      if (s.phase !== "draw") return;                                  // a guess that landed after the end
      ensure(me >= 0, "Only players can guess.");
      ensure(me !== s.turn, "You're the one drawing.");
      if (s.correct.includes(ctx.who)) return;                         // already got it: nothing more to say
      const text = String(a.text == null ? "" : a.text).replace(/\s+/g, " ").trim().slice(0, 60);
      if (!text) return;
      if (norm(text) === norm(s.word)) {
        award(s, me, now);
        s.chat.push({ who: ctx.who, text: "", ok: true });
        if (s.players.every((_, i) => i === s.turn || s.correct.includes(s.players[i]))) endTurn(s, "all", now);
      } else {
        s.chat.push({ who: ctx.who, text, ok: false });
      }
      if (s.chat.length > 60) s.chat = s.chat.slice(-40);
      s.seq++;
      return;
    }
    case "award": {                                                    // one phone: the drawer says who got it
      ensure(s.local, "Not now.");
      if (s.phase !== "draw") return;
      const i = idx(s, a.name);
      ensure(i >= 0 && i !== s.turn, "Pick a player who was guessing.");
      award(s, i, now);
      endTurn(s, "award", now);
      return;
    }
    case "giveup": {
      if (s.phase !== "draw") return;
      ensure(s.local || me === s.turn || ctx.who === ctx.host, "Only the drawer can give up.");
      endTurn(s, "giveup", now);
      return;
    }
    case "next": {
      if (a.turn !== undefined && (a.turn !== s.turn + s.players.length * (s.round - 1) || s.phase !== "result")) return;   // a second tap
      ensure(s.phase === "result", "The turn isn't over.");
      nextTurn(s, rng, now);
      return;
    }
    case "timeout": {
      if (!s.deadline || now < s.deadline) return;
      if (s.phase === "pick") { s.word = s.choices[Math.floor(rng() * s.choices.length)]; s.phase = "draw"; s.deadline = now + s.opt.seconds * 1000; s.seq++; }
      else if (s.phase === "draw") endTurn(s, "time", now);
      else if (s.phase === "result") nextTurn(s, rng, now);
      return;
    }
    default: throw new EngineError("Unknown action.");
  }
}

// A drawer who has gone quiet: pick a word for them so the turn can start.
export function autoplay(s, who, ctx = {}) {
  ensure(s.phase === "pick" && drawerName(s) === who, "Nothing to play for them.");
  const rng = ctx.rng || Math.random;
  const now = ctx.now === undefined ? Date.now() : ctx.now;
  s.word = s.choices[Math.floor(rng() * s.choices.length)];
  s.phase = "draw";
  s.deadline = now + s.opt.seconds * 1000;
  s.seq++;
}

export const turnNumber = (s) => s.turn + s.players.length * (s.round - 1);
