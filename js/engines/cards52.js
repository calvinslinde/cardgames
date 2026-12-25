// The standard 52-card deck for the card engines (Hearts, Spades, Euchre, Gin Rummy, Cribbage). No DOM.
//
// A card is a two-character string: its rank, then its suit. "AS" is the ace of spades, "TH" the ten of hearts, "2C" the two of clubs.
// Ranks run 2 3 4 5 6 7 8 9 T J Q K A; suits are S (spades), H (hearts), D (diamonds), C (clubs). Strings sort, compare and travel through JSON
// without any trouble, and a hand never needs more than a glance to read in a test.
import { shuffle } from "./core.js";

export const RANKS = "23456789TJQKA";
export const SUITS = "SHDC";
export const SUIT_NAMES = { S: "spades", H: "hearts", D: "diamonds", C: "clubs" };
export const SUIT_SYMBOLS = { S: "♠", H: "♥", D: "♦", C: "♣" };
export const RANK_NAMES = { 2: "two", 3: "three", 4: "four", 5: "five", 6: "six", 7: "seven", 8: "eight", 9: "nine", T: "ten", J: "jack", Q: "queen", K: "king", A: "ace" };

export const rankOf = (c) => RANKS.indexOf(c[0]) + 2;       // 2 to 14 (ace high)
export const suitOf = (c) => c[1];
export const isRed = (c) => c[1] === "H" || c[1] === "D";
export const cardName = (c) => `${RANK_NAMES[c[0]]} of ${SUIT_NAMES[c[1]]}`;
export const rankLabel = (c) => (c[0] === "T" ? "10" : c[0]);

export function makeDeck(ranks = RANKS) {
  const d = [];
  for (const s of SUITS) for (const r of ranks) d.push(r + s);
  return d;
}

export const shuffled = (rng, ranks) => shuffle(makeDeck(ranks), rng);

// A hand laid out for the eye: suits alternate black and red (so neighbouring suits are easy to tell apart), high cards first.
const SUIT_ORDER = "SHCD";
export function sortHand(hand, order = SUIT_ORDER) {
  return hand.slice().sort((a, b) => order.indexOf(a[1]) - order.indexOf(b[1]) || rankOf(b) - rankOf(a));
}

export const bySuit = (hand, suit) => hand.filter((c) => c[1] === suit);
export const without = (hand, cards) => { const drop = new Set(cards); return hand.filter((c) => !drop.has(c)); };
export const hasAll = (hand, cards) => cards.every((c) => hand.includes(c)) && new Set(cards).size === cards.length;
