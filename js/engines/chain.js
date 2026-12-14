// Telephone-style drawing chains: Telestrations and Telephone Doodles share this engine. No DOM, no network.
//
// Everyone starts a chain with a phrase. Each round the chains rotate one seat: the next player draws what the last one
// wrote, the one after writes what they think the drawing shows, and so on. After the last round the chains are shown one
// entry at a time, so everyone can watch the phrase mutate. Chain c is started by player c, and its k-th entry is made by
// player (c + k) mod n.
//
// Telestrations: each player is dealt three phrases to pick from (or writes their own), and nobody is on the clock.
// Telephone Doodles: write anything, with a clock on each step and optional twists (blurred drawings, mirror drawing, ...).
// A step that runs out of time is filled in ("(no answer)" or an empty drawing) so the game never waits on one person.
import { EngineError, ensure, shuffle, cleanName } from "./core.js";

export const meta = { id: "chain", title: "Drawing chains", min: 3, max: 10, onlineMin: 3 };
export const MAX_DRAWING = 240000;          // bytes of data URL: a drawing is a small JPEG, this is generous
export const NO_ANSWER = "(no answer)";

export const CHAOS = ["none", "rorschach", "whisper", "classified", "threewords"];
export const STYLES = ["normal", "mirror", "night", "impressionist", "speeddemon"];
export const defaults = { start: "choose", writeSeconds: 0, drawSeconds: 0, chaos: "none", style: "normal", blur: 0, tts: false };

const SECONDS = [0, 15, 20, 30, 45, 60, 90, 120, 180];
const pickSeconds = (v, d) => (SECONDS.includes(Number(v)) ? Number(v) : d);

export function sanitize(o = {}) {
  const style = STYLES.includes(o.style) ? o.style : "normal";
  let writeSeconds = pickSeconds(o.writeSeconds, 0);
  let drawSeconds = pickSeconds(o.drawSeconds, 0);
  if (style === "speeddemon") { writeSeconds = 15; drawSeconds = 20; }          // a short clock on every step
  return {
    start: o.start === "write" ? "write" : "choose",
    writeSeconds, drawSeconds,
    chaos: CHAOS.includes(o.chaos) ? o.chaos : "none",
    style,
    blur: Math.min(20, Math.max(0, Math.round(Number(o.blur) || 0))),
    tts: !!o.tts,
  };
}

export function sanitizePayload(p) {
  const words = Array.isArray(p && p.words) ? p.words : [];
  return {
    words: words.slice(0, 2000).map((w) => String(w || "").replace(/\s+/g, " ").trim().slice(0, 80)).filter(Boolean),
    monkey: !!(p && p.monkey),
  };
}

// What a step asks for: "write" (round 0), then "draw" and "guess" alternating.
export const kindOf = (round, opt) => (round === 0 ? (opt.start === "choose" ? "choose" : "write") : round % 2 === 1 ? "draw" : "guess");
const isText = (kind) => kind !== "draw";
const secondsFor = (s) => (isText(kindOf(s.round, s.opt)) ? s.opt.writeSeconds : s.opt.drawSeconds);
const chainFor = (s, i, round = s.round) => (((i - round) % s.n) + s.n) % s.n;

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `This game is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const now = ctx.now === undefined ? Date.now() : ctx.now;
  const opt = sanitize(options);
  const { words, monkey } = sanitizePayload(options.payload);
  const pool = shuffle(words, rng);
  const choices = players.map(() => []);
  if (opt.start === "choose") {
    ensure(pool.length >= players.length * 3, "There aren't enough starting phrases.");
    for (const c of choices) for (let k = 0; k < 3; k++) c.push(pool.pop());
  }
  const s = {
    game: "chain", local: !!ctx.local, players: players.slice(), n: players.length, opt, monkey,
    choices,
    chains: players.map(() => []),
    round: 0,
    phase: "work",                      // work | reveal | done
    subs: players.map(() => null),      // this step's entries, by player; null = not in yet
    deadline: null,
    reveal: { chain: 0, shown: 1 },
    effects: [],
    seq: 0,
  };
  startStep(s, now);
  return s;
}

function startStep(s, now) {
  const secs = secondsFor(s);
  s.deadline = !s.local && secs ? now + secs * 1000 : null;          // on one phone players take turns, so there is no shared clock
  s.subs = s.players.map(() => null);
}

const idx = (s, name) => s.players.indexOf(name);

// One shared phone: the players take their turns one after another, so someone is always "up". Online everyone plays at once.
export const actor = (s) => (s.local && s.phase === "work" ? (s.subs.findIndex((x) => x === null) >= 0 ? s.players[s.subs.findIndex((x) => x === null)] : null) : null);
export function pending(s) { return s.phase === "work" ? s.players.filter((_, i) => s.subs[i] === null) : []; }
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "work" ? s.deadline : null);
export const standings = () => null;

const entryView = (s, c, k) => ({ type: s.chains[c][k].type, content: s.chains[c][k].content, author: s.players[(c + k) % s.n] });

export function view(s, who) {
  const me = who === null ? -1 : idx(s, who);
  const base = { game: "chain", seq: s.seq, phase: s.phase, n: s.n, players: s.players.slice(), opt: s.opt };
  if (s.phase === "work") {
    const kind = kindOf(s.round, s.opt);
    let prompt = null;
    if (me >= 0 && s.round > 0) prompt = s.chains[chainFor(s, me)][s.round - 1];
    return {
      ...base, step: s.round, kind, deadline: s.deadline,
      submitted: me >= 0 && s.subs[me] !== null,
      waiting: s.players.filter((_, i) => s.subs[i] === null),
      done: s.players.filter((_, i) => s.subs[i] !== null),
      choices: me >= 0 && s.round === 0 && kind === "choose" ? s.choices[me].slice() : null,
      prompt: prompt ? { type: prompt.type, content: prompt.content } : null,
      mine: me >= 0,
    };
  }
  const c = s.reveal.chain;
  return {
    ...base, step: s.n,
    reveal: { chain: c, owner: s.players[c], shown: s.reveal.shown, total: s.n, chains: s.n, entries: Array.from({ length: s.reveal.shown }, (_, k) => entryView(s, c, k)) },
  };
}

function check(s, kind, content) {
  if (kind === "draw") {
    ensure(typeof content === "string" && /^data:image\/(jpeg|png);base64,/.test(content) || content === "", "That drawing didn't come through.");
    ensure(content.length <= MAX_DRAWING, "That drawing is too big.");
    return content;
  }
  const text = String(content == null ? "" : content).replace(/\s+/g, " ").trim().slice(0, 100);
  ensure(text, "Write something first.");
  if (s.opt.chaos === "threewords") ensure(text.split(" ").length <= 3, "Three words at most.");
  return text;
}

function advance(s, now) {
  for (let i = 0; i < s.n; i++) s.chains[chainFor(s, i)].push({ type: isText(kindOf(s.round, s.opt)) ? "text" : "draw", content: s.subs[i] });
  s.round++;
  s.seq++;
  if (s.round >= s.n) {
    s.phase = "reveal";
    s.deadline = null;
    s.reveal = { chain: 0, shown: 1 };
    s.effects.push({ type: "gallery", game: galleryRecord(s, now) });
    return;
  }
  startStep(s, now);
}

// What the doodle gallery keeps of a finished game.
function galleryRecord(s, now) {
  return {
    id: now.toString(36) + Math.random().toString(36).slice(2, 6),
    date: new Date(now).toISOString(),
    players: s.players.slice(), isMonkey: s.monkey,
    settings: { chaosMode: s.opt.chaos, drawStyle: s.opt.style, blurPx: s.opt.blur, writeTime: s.opt.writeSeconds, drawTime: s.opt.drawSeconds },
    chains: s.chains.map((ch, c) => ch.map((e, k) => ({ type: e.type, content: e.content, by: s.players[(c + k) % s.n] }))),
  };
}

const fill = (kind) => (kind === "draw" ? "" : NO_ANSWER);

export function reduce(s, a, ctx) {
  const now = ctx.now === undefined ? Date.now() : ctx.now;
  switch (a && a.type) {
    case "submit": {
      const me = ctx.who === null ? -1 : idx(s, ctx.who);
      ensure(me >= 0, "Only players can play.");
      if (s.phase !== "work" || (a.step !== undefined && a.step !== s.round)) return;       // a late or repeated tap
      if (s.subs[me] !== null) return;
      s.subs[me] = check(s, kindOf(s.round, s.opt), a.content);
      s.seq++;
      if (s.subs.every((x) => x !== null)) advance(s, now);
      return;
    }
    case "timeout": {
      if (s.phase !== "work" || !s.deadline || now < s.deadline) return;
      const kind = kindOf(s.round, s.opt);
      s.subs = s.subs.map((x, i) => (x === null ? (kind === "choose" ? s.choices[i][0] : fill(kind)) : x));
      advance(s, now);
      return;
    }
    case "reveal": {
      ensure(s.phase === "reveal", "Not now.");
      const pos = s.reveal.chain * s.n + s.reveal.shown;
      if (a.at !== undefined && a.at !== pos) return;                                      // a second tap on the same button
      const owner = s.players[s.reveal.chain];
      ensure(ctx.who === null || ctx.who === owner || ctx.who === ctx.host, `${owner} shows their chain.`);
      if (s.reveal.shown < s.n) s.reveal.shown++;
      else if (s.reveal.chain + 1 < s.n) s.reveal = { chain: s.reveal.chain + 1, shown: 1 };
      else s.phase = "done";
      s.seq++;
      return;
    }
    default: throw new EngineError("Unknown action.");
  }
}

// A player who has dropped hands in a blank step so the others are not held up.
export function autoplay(s, who) {
  const me = idx(s, who);
  ensure(s.phase === "work" && me >= 0 && s.subs[me] === null, "Nothing to play for them.");
  const kind = kindOf(s.round, s.opt);
  s.subs[me] = kind === "choose" ? s.choices[me][0] : fill(kind);
  s.seq++;
  if (s.subs.every((x) => x !== null)) advance(s, Date.now());
}
