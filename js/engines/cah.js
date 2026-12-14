// Fill-in-the-blank party game engine (Cabin Fever and Cards Against Monkeys). No DOM, no network.
//
// Each round one player is the Card Czar. Everyone else plays cards from their hand to fill in the prompt, the Czar
// picks the funniest answer, and that player scores. First to the target score wins. The decks are chosen by the host's
// device and handed in when the game starts (`payload`), so the same engine runs every deck, including the private ones.
// With `physical` on, people play with real cards: the app only shows prompts, rotates the Czar, and keeps score.
import { EngineError, ensure, shuffle } from "./core.js";

export const meta = { id: "cah", title: "Fill in the blank", min: 3, max: 12, onlineMin: 3 };
export const HAND = 4;
export const BLANK_CARD = "✍️ [Write your own answer...]";   // the "write your own" card (same text as data.js CUSTOM_CARD_TEXT)
const MAX_CUSTOM = 140;

export const defaults = { target: 5, physical: false };
export function sanitize(o = {}) {
  const t = Number.isInteger(o.target) ? o.target : 5;
  return { target: Math.max(1, Math.min(20, t)), physical: !!o.physical };
}

// The decks come with the start request and never go out to players: only the host's device and this engine see them.
export function sanitizePayload(p) {
  const prompts = Array.isArray(p && p.prompts) ? p.prompts : [];
  const responses = Array.isArray(p && p.responses) ? p.responses : [];
  return {
    prompts: prompts.slice(0, 1500).map((x) => ({ text: String((x && x.text) || "").slice(0, 400), pick: x && x.pick === 2 ? 2 : 1 })).filter((x) => x.text),
    responses: responses.slice(0, 3000).map((x) => String(x || "").slice(0, 200)).filter(Boolean),
  };
}

const idx = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `This game is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const opt = sanitize(options);
  const payload = sanitizePayload(options.payload);
  ensure(payload.prompts.length > 0, "There are no prompt cards in the deck.");
  if (!opt.physical) ensure(payload.responses.length >= players.length * HAND, "There aren't enough answer cards in the deck.");
  const s = {
    game: "cah",
    players: players.map((name) => ({ name, score: 0 })),
    target: opt.target,
    physical: opt.physical,
    czar: 0,
    round: 1,
    phase: "submit",
    prompts: payload.prompts,
    promptOrder: shuffle(payload.prompts.map((_, i) => i), rng),
    promptPos: 0,
    prompt: null,
    deck: opt.physical ? [] : shuffle(payload.responses.concat(Array(6).fill(BLANK_CARD)), rng),
    discard: [],
    hands: players.map(() => []),
    subs: players.map(() => null),
    order: [],
    winner: null,
    final: false,
    effects: [],        // things for the server to do outside the table (remember a winning custom card)
    seq: 0,
  };
  if (!opt.physical) s.players.forEach((_, i) => { s.hands[i] = draw(s, HAND, rng); });
  dealPrompt(s, rng);
  if (opt.physical) s.phase = "judge";
  return s;
}

// ── Cards ────────────────────────────────────────────────────────────────────────────────────────────────────────
function draw(s, n, rng) {
  const out = [];
  for (let i = 0; i < n; i++) {
    if (!s.deck.length) {
      if (!s.discard.length) break;
      s.deck = shuffle(s.discard, rng);
      s.discard = [];
    }
    let card = s.deck.pop();
    // nobody should hold two of the same card
    if (card && card !== BLANK_CARD) {
      let guard = 0;
      while (guard++ < 100 && s.deck.length && (s.hands.some((h) => h.includes(card)) || out.includes(card))) { s.discard.push(card); card = s.deck.pop(); }
    }
    if (card) out.push(card);
  }
  return out;
}

function dealPrompt(s, rng) {
  if (s.promptPos >= s.promptOrder.length) { s.promptOrder = shuffle(s.prompts.map((_, i) => i), rng); s.promptPos = 0; }
  s.prompt = s.prompts[s.promptOrder[s.promptPos++]];
}

// ── Reading the state ────────────────────────────────────────────────────────────────────────────────────────────
// Who the game wants input from. In pass-and-play this is also whose turn it is to hold the phone.
export function actor(s) {
  if (s.phase === "done") return null;
  if (s.phase === "submit") {
    for (let k = 1; k <= s.players.length; k++) {
      const i = (s.czar + k) % s.players.length;
      if (i !== s.czar && !s.subs[i]) return s.players[i].name;
    }
    return null;
  }
  return s.players[s.czar].name;
}
export function pending(s) {
  if (s.phase === "submit") return s.players.filter((_, i) => i !== s.czar && !s.subs[i]).map((p) => p.name);
  if (s.phase === "judge" || s.phase === "result") return [s.players[s.czar].name];
  return [];
}
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export function standings(s) {
  return s.players.map((p) => ({ name: p.name, score: p.score })).sort((a, b) => b.score - a.score);
}

export function view(s, who) {
  const i = idx(s, who);
  const v = {
    game: "cah", seq: s.seq, phase: s.phase, round: s.round, target: s.target, physical: s.physical,
    players: s.players.map((p) => ({ name: p.name, score: p.score })),
    czar: s.players[s.czar].name,
    prompt: s.prompt,
    hand: i >= 0 && !s.physical && s.phase !== "done" ? s.hands[i].slice() : null,
    submitted: s.players.filter((_, k) => k !== s.czar && s.subs[k]).map((p) => p.name),
    mySub: i >= 0 && s.subs[i] ? s.subs[i].cards.slice() : null,
    entries: null,
    winner: null,
    final: s.final,
  };
  if (s.phase === "judge" && !s.physical) v.entries = s.order.map((k) => ({ cards: s.subs[k].cards.slice() }));
  if ((s.phase === "result" || s.phase === "done") && s.winner) {
    v.winner = { name: s.players[s.winner.player].name, cards: s.winner.cards ? s.winner.cards.slice() : null };
  }
  return v;
}

// ── Moves ────────────────────────────────────────────────────────────────────────────────────────────────────────
function removeFromHand(hand, card) {
  const k = hand.indexOf(card);
  ensure(k >= 0, "That card isn't in your hand.");
  hand.splice(k, 1);
}

// Files a player's answer, and moves on to judging once every answer is in.
function record(s, me, played, written, rng, toDiscard = played) {
  s.discard.push(...toDiscard);
  s.subs[me] = { cards: played, written };
  s.seq++;
  if (s.players.every((_, i) => i === s.czar || s.subs[i])) {
    s.order = shuffle(s.players.map((_, i) => i).filter((i) => i !== s.czar), rng);
    s.phase = "judge";
  }
}

function endRound(s, winnerIdx, cards) {
  s.players[winnerIdx].score++;
  s.winner = { player: winnerIdx, cards };
  const sub = s.subs[winnerIdx];
  if (sub && sub.written) for (const text of sub.written) s.effects.push({ type: "custom_card", text });
  s.final = s.players[winnerIdx].score >= s.target;
  s.phase = "result";
  s.seq++;
}

export function reduce(s, a, ctx) {
  const rng = ctx.rng || Math.random;
  const me = idx(s, ctx.who);
  switch (a && a.type) {
    case "submit": {
      ensure(s.phase === "submit" && !s.physical, "Answers aren't being collected right now.");
      ensure(me >= 0, "You're not in this game.");
      ensure(me !== s.czar, "You're the Czar this round: wait for the answers.");
      ensure(!s.subs[me], "You've already played your cards.");
      const need = s.prompt.pick;
      const cards = Array.isArray(a.cards) ? a.cards.map((c) => String(c)) : [];
      ensure(cards.length === need, `Play ${need} card${need === 1 ? "" : "s"}.`);
      const hand = s.hands[me].slice();
      const played = [];
      const written = [];
      for (const c of cards) {
        if (hand.includes(c) && c !== BLANK_CARD) { removeFromHand(hand, c); played.push(c); continue; }
        // not a card from the hand: it has to be what the player wrote on their "write your own" card
        const text = c.trim().slice(0, MAX_CUSTOM);
        ensure(text && c !== BLANK_CARD, "Write something on the blank card first.");
        removeFromHand(hand, BLANK_CARD);
        played.push(text);
        written.push(text);
      }
      s.hands[me] = hand;
      record(s, me, played, written, rng);
      return;
    }

    case "discard": {
      ensure(s.phase === "submit" && !s.physical, "You can only discard while answers are being played.");
      ensure(me >= 0 && me !== s.czar && !s.subs[me], "Not now.");
      removeFromHand(s.hands[me], String(a.card));
      s.discard.push(String(a.card));
      s.seq++;
      return;
    }

    case "skip_prompt": {
      ensure(s.phase === "submit" || (s.phase === "judge" && s.physical), "Not now.");
      ensure(me === s.czar, "Only the Czar can skip the prompt.");
      ensure(s.subs.every((x) => !x), "Answers are already coming in.");
      dealPrompt(s, rng);
      s.seq++;
      return;
    }

    case "pick": {
      ensure(s.phase === "judge", "Nothing to judge yet.");
      ensure(me === s.czar, "Only the Czar picks the winner.");
      if (s.physical) {
        const w = idx(s, a.player);
        ensure(w >= 0 && w !== s.czar, "Pick which player's card won.");
        endRound(s, w, null);
        return;
      }
      ensure(Number.isInteger(a.index) && a.index >= 0 && a.index < s.order.length, "Pick one of the answers.");
      const w = s.order[a.index];
      endRound(s, w, s.subs[w].cards.slice());
      return;
    }

    case "next": {
      ensure(s.phase === "result", "The round isn't over.");
      ensure(me === s.czar || ctx.who === null, "The Czar starts the next round.");
      if (s.final) { s.phase = "done"; s.seq++; return; }
      s.czar = (s.czar + 1) % s.players.length;
      s.round++;
      s.winner = null;
      s.subs = s.players.map(() => null);
      s.order = [];
      if (!s.physical) s.players.forEach((_, i) => { const need = HAND - s.hands[i].length; if (need > 0) s.hands[i].push(...draw(s, need, rng)); });
      dealPrompt(s, rng);
      s.phase = s.physical ? "judge" : "submit";
      s.seq++;
      return;
    }

    case "timeout":
      return;

    default:
      throw new EngineError("Unknown action.");
  }
}

// ── Playing for someone who dropped or was skipped ───────────────────────────────────────────────────────────────
export function autoplay(s, who, ctx) {
  const rng = ctx.rng || Math.random;
  const c = { who, rng, now: ctx.now };
  const me = idx(s, who);
  if (s.phase === "submit" && me >= 0 && me !== s.czar && !s.subs[me]) {
    const need = s.prompt.pick;
    const real = shuffle(s.hands[me].filter((x) => x !== BLANK_CARD), rng).slice(0, need);
    // A hand with too few ordinary cards (it's mostly blanks) plays what it has and fills the rest with a stand-in.
    const played = real.concat(Array(need - real.length).fill("(no answer)"));
    for (const card of real) removeFromHand(s.hands[me], card);
    record(s, me, played, [], rng, real);
    return;
  }
  if (s.phase === "judge" && me === s.czar) {
    if (s.physical) { const others = s.players.filter((_, i) => i !== s.czar); reduce(s, { type: "pick", player: others[Math.floor(rng() * others.length)].name }, c); }
    else reduce(s, { type: "pick", index: Math.floor(rng() * s.order.length) }, c);
    return;
  }
  if (s.phase === "result" && me === s.czar) { reduce(s, { type: "next" }, c); return; }
  throw new EngineError("Nothing to play for them.");
}
