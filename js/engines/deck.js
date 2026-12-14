// A shared stack of cards (Would You Rather, Red Flag / Green Flag, Truth or Dare, Roasts, Rizz Roulette). No DOM, no network.
//
// One card is up at a time and everyone looks at the same card. In Truth or Dare the player whose turn it is picks
// Truth or Dare first, and the next card of that kind comes up; then it's the next player's turn. The deck is handed in by
// the host's device when the game starts, already ordered, so cards you haven't seen yet come first.
import { EngineError, ensure, shuffle } from "./core.js";

export const meta = { id: "deck", title: "Card deck", min: 1, max: 20, onlineMin: 1 };
export const defaults = {};
export const sanitize = () => ({});

export function sanitizePayload(p) {
  const cards = Array.isArray(p && p.cards) ? p.cards : [];
  return {
    tod: !!(p && p.tod),
    cards: cards.slice(0, 4000).map((c) => ({ tag: String((c && (c.tag || c.type)) || "Card").slice(0, 40), text: String((c && c.text) || "").slice(0, 400) })).filter((c) => c.text),
  };
}

const KIND = {
  truth: (c) => c.tag === "Truth" || c.tag === "Confession",
  dare: (c) => c.tag === "Dare" || c.tag === "Challenge" || c.tag === "Rizz Challenge",
};

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `This game is for up to ${meta.max} players.`);
  const { cards, tod } = sanitizePayload(options.payload);
  ensure(cards.length > 0, "There are no cards in the deck.");
  return { game: "deck", players: players.slice(), turn: 0, cards, pos: 0, tod, chosen: null, round: 1, seq: 0 };
}

export const actor = (s) => (s.tod ? s.players[s.turn] : null);
export const pending = (s) => (s.tod && !s.chosen ? [s.players[s.turn]] : []);
export const isDone = () => false;
export const deadline = () => null;
export const standings = () => null;

export function view(s) {
  const showing = s.tod ? s.chosen : s.cards[s.pos];
  return {
    game: "deck", seq: s.seq, tod: s.tod, player: s.players[s.turn], round: s.round,
    card: showing ? { tag: showing.tag, text: showing.text } : null,
    choosing: s.tod && !s.chosen,
    remaining: s.cards.length - s.pos - 1,
    last: s.pos >= s.cards.length - 1,
    size: s.cards.length,
  };
}

function reshuffle(s, rng) {
  s.cards = shuffle(s.cards, rng);
  s.pos = 0;
  s.chosen = null;
}

export function reduce(s, a, ctx) {
  const rng = ctx.rng || Math.random;
  switch (a && a.type) {
    case "next": {
      // `from` is the card number the tapper was looking at: two quick taps (or two phones) never skip a card
      if (a.from !== undefined && a.from !== s.seq) return;
      if (s.tod) {
        ensure(s.chosen, "Choose Truth or Dare first.");
        s.turn = (s.turn + 1) % s.players.length;
        s.chosen = null;
      }
      s.pos++;
      if (s.pos >= s.cards.length) { reshuffle(s, rng); s.round++; }
      s.seq++;
      return;
    }
    case "choose": {
      ensure(s.tod, "This deck doesn't ask Truth or Dare.");
      ensure(!s.chosen, "A card is already up.");
      ensure(ctx.who === s.players[s.turn], `It's ${s.players[s.turn]}'s turn to choose.`);
      const match = KIND[a.kind];
      ensure(match, "Pick Truth or Dare.");
      let at = -1;
      for (let i = s.pos; i < s.cards.length; i++) if (match(s.cards[i])) { at = i; break; }
      if (at < 0) {
        reshuffle(s, rng);
        for (let i = 0; i < s.cards.length; i++) if (match(s.cards[i])) { at = i; break; }
      }
      ensure(at >= 0, "No cards of that kind in this deck.");
      [s.cards[s.pos], s.cards[at]] = [s.cards[at], s.cards[s.pos]];
      s.chosen = s.cards[s.pos];
      s.seq++;
      return;
    }
    case "reshuffle": {
      reshuffle(s, rng);
      s.seq++;
      return;
    }
    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

export function autoplay(s, who, ctx) {
  ensure(s.tod && !s.chosen && s.players[s.turn] === who, "Nothing to play for them.");
  const rng = ctx.rng || Math.random;
  reduce(s, { type: "choose", kind: rng() < 0.5 ? "truth" : "dare" }, { who, rng, now: ctx.now });
}
