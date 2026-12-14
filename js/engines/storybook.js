// Cozy Chronicles engine: a story told in blanks and pictures. No DOM, no network.
//
// The table gets a story with a number of sentences equal to the number of players. Everyone is secretly asked for a few
// words (a noun, an adjective...) without seeing the story. When the last word is in, the sentences are filled in, one
// sentence goes to each player, and each of them draws theirs. Then the storybook is read out a page at a time.
//
// On one phone, players take turns filling in their words and then their pictures.
import { EngineError, ensure, shuffle } from "./core.js";
import { STORIES } from "../story_templates.js";

export const meta = { id: "storybook", title: "Cozy Chronicles", min: 3, max: 8, onlineMin: 3 };
export const MAX_DRAWING = 240000;
export const defaults = {};
export const sanitize = () => ({});

const idx = (s, name) => s.players.indexOf(name);
const keysUsed = (story) => new Set([...story.sentences.join(" ").matchAll(/\{(\w+)\}/g)].map((m) => m[1]));

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `This game is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const stories = STORIES[players.length];
  ensure(stories && stories.length, "There's no story for this many players.");
  const story = stories[Math.floor(rng() * stories.length)];
  const used = keysUsed(story);
  const blanks = story.blanks.filter((b) => used.has(b.key));                 // a blank nobody's sentence uses is not asked for
  // blanks go round the table in a shuffled order, so nobody can guess which part of the story is theirs
  const order = shuffle(players, rng);
  const assign = Object.fromEntries(players.map((p) => [p, []]));
  blanks.forEach((b, i) => assign[order[i % order.length]].push(b.key));
  return {
    game: "storybook", local: !!ctx.local, players: players.slice(), n: players.length,
    title: story.title, template: story.sentences.slice(), blanks: blanks.map((b) => ({ key: b.key, label: b.label })),
    assign, words: {},                              // key -> the word typed
    sentences: [],                                  // filled in, one per player
    drawings: players.map(() => null),
    phase: "words",                                 // words | draw | review | done
    page: 0, effects: [], seq: 0,
  };
}

const wordsIn = (s, name) => s.assign[name].every((k) => s.words[k] !== undefined);

export function actor(s) {
  if (!s.local) return null;
  if (s.phase === "words") return s.players.find((p) => !wordsIn(s, p)) || null;
  if (s.phase === "draw") { const i = s.drawings.findIndex((d) => d === null); return i >= 0 ? s.players[i] : null; }
  return null;
}
export function pending(s) {
  if (s.phase === "words") return s.players.filter((p) => !wordsIn(s, p));
  if (s.phase === "draw") return s.players.filter((_, i) => s.drawings[i] === null);
  return [];
}
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export const standings = () => null;

export function view(s, who) {
  const me = who === null ? -1 : idx(s, who);
  const base = { game: "storybook", seq: s.seq, phase: s.phase, n: s.n, players: s.players.slice(), title: s.title, local: s.local };
  if (s.phase === "words") {
    const label = Object.fromEntries(s.blanks.map((b) => [b.key, b.label]));
    return {
      ...base, mine: me >= 0 ? s.assign[who].map((k) => ({ key: k, label: label[k] })) : [],
      submitted: me >= 0 && wordsIn(s, who),
      waiting: s.players.filter((p) => !wordsIn(s, p)), done: s.players.filter((p) => wordsIn(s, p)),
      wordsIn: Object.keys(s.words).length, wordsTotal: s.blanks.length,
    };
  }
  if (s.phase === "draw") {
    return {
      ...base, sentence: me >= 0 ? s.sentences[me] : null, submitted: me >= 0 && s.drawings[me] !== null,
      waiting: s.players.filter((_, i) => s.drawings[i] === null), done: s.players.filter((_, i) => s.drawings[i] !== null),
    };
  }
  const p = Math.min(s.page, s.n - 1);
  return { ...base, page: p, pages: s.n, sentence: s.sentences[p], drawing: s.drawings[p] || "", illustrator: s.players[p] };
}

function compile(s) {
  s.sentences = s.template.map((t) => t.replace(/\{(\w+)\}/g, (_, k) => (s.words[k] !== undefined ? s.words[k] : "…")));
}

function galleryRecord(s, now) {
  return {
    id: now.toString(36) + Math.random().toString(36).slice(2, 6),
    date: new Date(now).toISOString(),
    players: s.players.slice(), storyTitle: s.title, isChronicles: true, isMonkey: false, settings: { rounds: 1 },
    chains: s.drawings.map((d, i) => [{ type: "text", content: s.sentences[i], by: "The story" }, { type: "draw", content: d || "", by: s.players[i] }]),
  };
}

function afterWords(s) {
  if (!s.players.every((p) => wordsIn(s, p))) return;
  compile(s);
  s.phase = "draw";
}
function afterDrawings(s, now) {
  if (s.drawings.some((d) => d === null)) return;
  s.phase = "review";
  s.page = 0;
  s.effects.push({ type: "gallery", game: galleryRecord(s, now) });
}

export function reduce(s, a, ctx) {
  const now = ctx.now === undefined ? Date.now() : ctx.now;
  const me = ctx.who === null ? -1 : idx(s, ctx.who);
  switch (a && a.type) {
    case "words": {
      ensure(me >= 0, "Only players can play.");
      if (s.phase !== "words" || wordsIn(s, ctx.who)) return;                      // a late or repeated tap
      const given = a.words && typeof a.words === "object" ? a.words : {};
      for (const k of s.assign[ctx.who]) {
        const w = String(given[k] == null ? "" : given[k]).replace(/\s+/g, " ").trim().slice(0, 24);
        ensure(w, "Fill in every blank.");
        s.words[k] = w;
      }
      s.seq++;
      afterWords(s);
      return;
    }
    case "draw": {
      ensure(me >= 0, "Only players can play.");
      if (s.phase !== "draw" || s.drawings[me] !== null) return;
      const img = a.image;
      ensure(typeof img === "string" && (/^data:image\/(jpeg|png);base64,/.test(img) || img === ""), "That drawing didn't come through.");
      ensure(img.length <= MAX_DRAWING, "That drawing is too big.");
      s.drawings[me] = img;
      s.seq++;
      afterDrawings(s, now);
      return;
    }
    case "page": {
      ensure(s.phase === "review", "Not now.");
      if (a.at !== undefined && a.at !== s.page) return;                           // a second tap on the same button
      ensure(ctx.who === null || ctx.who === s.players[s.page] || ctx.who === ctx.host, `${s.players[s.page]} turns the page.`);
      if (s.page + 1 >= s.n) s.phase = "done"; else s.page++;
      s.seq++;
      return;
    }
    default: throw new EngineError("Unknown action.");
  }
}

// A player who has dropped: their blanks become "…" and their page an empty drawing, so the story still gets told.
export function autoplay(s, who, ctx = {}) {
  const me = idx(s, who);
  ensure(me >= 0, "Nothing to play for them.");
  if (s.phase === "words" && !wordsIn(s, who)) {
    for (const k of s.assign[who]) if (s.words[k] === undefined) s.words[k] = "mystery";
    s.seq++;
    afterWords(s);
  } else if (s.phase === "draw" && s.drawings[me] === null) {
    s.drawings[me] = "";
    s.seq++;
    afterDrawings(s, ctx.now === undefined ? Date.now() : ctx.now);
  } else throw new EngineError("Nothing to play for them.");
}
