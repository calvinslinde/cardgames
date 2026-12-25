// Cribbage rules engine (two players, to 121). No DOM, no network: runs in the browser and in the room server.
//
// Each hand: six cards each, and each player puts two into the "crib", which belongs to the dealer. The player who did not deal cuts a starter card
// (a jack there scores the dealer 2, "his heels"). Then comes THE PLAY: starting with the player who did not deal, you take turns laying a card
// face up and calling the running count (ace 1, face cards 10), never past 31. Points are scored as you go: 15 or 31 for 2; a pair 2, three of a
// kind 6, four 12; a run of 3 or more in the last cards laid (any order) the length of the run; a "go" or the last card 1. Then THE SHOW: each hand
// of four cards plus the starter is counted (non-dealer first, then the dealer, then the crib): every set of cards adding to 15 scores 2, each pair
// 2, each run its length, four of a suit 4 (5 with the starter; the crib only counts a flush of five), and a jack the suit of the starter ("nobs") 1.
// The first to 121 wins, even in the middle of a count.
import { EngineError, ensure } from "./core.js";
import { rankOf, suitOf, shuffled, sortHand, without, hasAll } from "./cards52.js";

export const meta = { id: "cribbage", title: "Cribbage", min: 2, max: 2, onlineMin: 2, bots: true };
export const NEXT_MS = 45000;                    // online: each score screen waits this long for someone to tap Continue
export const GAME = 121;

export const defaults = { target: 121 };
export function sanitize(o = {}) { const t = Number(o.target); return { target: [61, 121].includes(t) ? t : 121 }; }

export const val = (c) => (c[0] === "A" ? 1 : Math.min(10, rankOf(c)));       // what a card counts for in a fifteen or in the play
const run = (c) => (c[0] === "A" ? 1 : rankOf(c));                    // rank for runs, the ace low

// ── counting ───────────────────────────────────────────────────────────────────────────────────────────────────
// The score of four cards plus the starter, with the reasons.
export function scoreHand(hand, starter, isCrib = false) {
  const cards = hand.concat(starter);
  const items = [];
  // fifteens
  let fifteens = 0;
  for (let m = 1; m < 1 << cards.length; m++) {
    let sum = 0;
    for (let i = 0; i < cards.length; i++) if (m & (1 << i)) sum += val(cards[i]);
    if (sum === 15) fifteens++;
  }
  if (fifteens) items.push({ label: `${fifteens} fifteen${fifteens === 1 ? "" : "s"}`, points: fifteens * 2 });
  // pairs
  let pairs = 0;
  for (let i = 0; i < cards.length; i++) for (let j = i + 1; j < cards.length; j++) if (cards[i][0] === cards[j][0]) pairs++;
  if (pairs) items.push({ label: pairs === 1 ? "a pair" : pairs === 3 ? "three of a kind" : pairs === 6 ? "four of a kind" : `${pairs} pairs`, points: pairs * 2 });
  // runs: the longest length that exists, once per way of picking the cards
  for (let len = 5; len >= 3; len--) {
    let count = 0;
    for (let m = 1; m < 1 << cards.length; m++) {
      let n = 0; const rs = [];
      for (let i = 0; i < cards.length; i++) if (m & (1 << i)) { n++; rs.push(run(cards[i])); }
      if (n !== len) continue;
      rs.sort((a, b) => a - b);
      if (rs.every((r, k) => k === 0 || r === rs[k - 1] + 1)) count++;
    }
    if (count) { items.push({ label: count === 1 ? `a run of ${len}` : `${count} runs of ${len}`, points: count * len }); break; }
  }
  // a flush
  const suits = hand.map(suitOf);
  if (suits.every((x) => x === suits[0])) {
    if (suitOf(starter) === suits[0]) items.push({ label: "a flush of five", points: 5 });
    else if (!isCrib) items.push({ label: "a flush", points: 4 });
  }
  // nobs
  if (hand.some((c) => c[0] === "J" && c[1] === suitOf(starter))) items.push({ label: "nobs", points: 1 });
  return { points: items.reduce((a, i) => a + i.points, 0), items };
}

// What the card just played scores in the play, given the cards laid since the count last started from zero.
export function pegScore(stack) {
  const items = [];
  const count = stack.reduce((a, t) => a + val(t.card), 0);
  if (count === 15) items.push({ label: "fifteen", points: 2 });
  if (count === 31) items.push({ label: "thirty-one", points: 2 });
  let n = 1;
  while (n < stack.length && stack[stack.length - 1 - n].card[0] === stack[stack.length - 1].card[0]) n++;
  if (n === 2) items.push({ label: "a pair", points: 2 });
  else if (n === 3) items.push({ label: "three of a kind", points: 6 });
  else if (n === 4) items.push({ label: "four of a kind", points: 12 });
  for (let len = stack.length; len >= 3; len--) {
    const rs = stack.slice(-len).map((t) => run(t.card)).sort((a, b) => a - b);
    if (rs.every((r, k) => k === 0 || r === rs[k - 1] + 1)) { items.push({ label: `a run of ${len}`, points: len }); break; }
  }
  return { points: items.reduce((a, i) => a + i.points, 0), items, count };
}

// ── the game ───────────────────────────────────────────────────────────────────────────────────────────────────
const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 2, "Cribbage is for two players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const rng = ctx.rng || Math.random;
  const s = {
    game: "cribbage", target: o.target,
    players: players.map((name) => ({ name, bot: bots.includes(name) })),
    scores: [0, 0], back: [0, 0],                          // the front and back pegs: `back` is where each player's score stood before the last scoring
    handNo: 0, dealer: Math.floor(rng() * 2), phase: "discard",
    hands: [[], []], kept: [[], []], crib: [], starter: null, gave: [false, false],
    count: 0, stack: [], played: [[], []], turn: 0, said: [false, false], last: null,
    show: null, log: [], deadline: null, winner: null, seq: 0,
  };
  deal(s, rng);
  return s;
}

function deal(s, rng) {
  const deck = shuffled(rng);
  s.hands = [sortHand(deck.slice(0, 6)), sortHand(deck.slice(6, 12))];
  s.deck = deck.slice(12);
  s.kept = [[], []]; s.crib = []; s.starter = null; s.gave = [false, false];
  s.count = 0; s.stack = []; s.played = [[], []]; s.said = [false, false]; s.last = null; s.show = null; s.log = []; s.deadline = null;
  s.phase = "discard";
  s.seq++;
}

export const actor = (s) => {
  if (s.phase === "play") return s.players[s.turn].name;
  if (s.phase === "discard") { const p = s.players.find((pl, i) => !s.gave[i] && !pl.bot); return p ? p.name : null; }
  return null;
};
export const pending = (s) => {
  if (s.phase === "play") return [s.players[s.turn].name];
  if (s.phase === "discard") return s.players.filter((_, i) => !s.gave[i]).map((p) => p.name);
  return [];
};
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "show" ? s.deadline : null);

export function standings(s) {
  return s.players.map((p, i) => ({ name: p.name, score: s.scores[i] })).sort((a, b) => b.score - a.score);
}

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s };
  delete v.hands; delete v.deck;
  v.counts = s.hands.map((h) => h.length);
  v.myHand = i >= 0 ? s.hands[i].slice() : null;
  v.me = i;
  v.cribCount = s.crib.length;
  // the crib's cards are secret until the show reaches it
  if (!(s.phase === "show" && s.show && s.show.step >= 2) && s.phase !== "done") v.crib = null;
  v.kept = s.phase === "show" || s.phase === "done" ? s.kept : [[], []].map((_, k) => (k === i ? s.kept[k] : []));
  return v;
}

function addPoints(s, seat, pts, why) {
  if (!pts) return false;
  s.back[seat] = s.scores[seat];
  s.scores[seat] = Math.min(s.target, s.scores[seat] + pts);
  s.log.push({ seat, points: pts, why });
  if (s.scores[seat] >= s.target) { s.phase = "done"; s.winner = seat; s.deadline = null; return true; }
  return false;
}

const canPlay = (s, seat) => s.hands[seat].some((c) => s.count + val(c) <= 31);

// After a card (or when someone cannot play): whose turn is it, has the count to be reset, is the play over?
function advance(s, ctx, mover) {
  const other = 1 - mover;
  if (s.hands[0].length === 0 && s.hands[1].length === 0) {
    // the last card of the play: one for it, unless the count reached 31 (that already scored 2)
    if (s.count !== 31) { if (addPoints(s, mover, 1, "last card")) return; }
    startShow(s, ctx);
    return;
  }
  if (s.count === 31) { s.count = 0; s.stack = []; s.said = [false, false]; s.turn = s.hands[other].length ? other : mover; return; }
  if (s.hands[other].length && canPlay(s, other)) { s.turn = other; return; }
  // the other player cannot play ("go")
  if (s.hands[mover].length && canPlay(s, mover)) { s.said[other] = true; s.turn = mover; return; }
  // neither can: one for the go, the count starts again, and the player who did not play last leads
  if (addPoints(s, mover, 1, "go")) return;
  s.count = 0; s.stack = []; s.said = [false, false];
  s.turn = s.hands[other].length ? other : mover;
  // a player who has no cards left simply drops out of the round
}

function startShow(s, ctx) {
  s.phase = "show";
  const nd = 1 - s.dealer;
  const hands = [s.kept[nd], s.kept[s.dealer], s.crib];
  const who = [nd, s.dealer, s.dealer];
  const results = hands.map((h, k) => ({ who: who[k], crib: k === 2, cards: h.slice(), ...scoreHand(h, s.starter, k === 2) }));
  s.show = { results, step: -1 };
  showNext(s, ctx);
}

// Reveal the next count: its points go on the board as it is shown.
function showNext(s, ctx) {
  s.show.step++;
  const r = s.show.results[s.show.step];
  const won = addPoints(s, r.who, r.points, r.crib ? "the crib" : "the hand");
  s.deadline = won ? null : (ctx.now && !ctx.local ? ctx.now + NEXT_MS : null);
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "discard": {
      ensure(s.phase === "discard", "Nobody is putting cards in the crib right now.");
      const i = seatOf(s, ctx.who);
      ensure(i >= 0, "You are not at this table.");
      ensure(!s.gave[i], "You already gave your cards to the crib.");
      const cards = a.cards;
      ensure(Array.isArray(cards) && cards.length === 2 && cards[0] !== cards[1], "Give exactly two cards to the crib.");
      ensure(hasAll(s.hands[i], cards), "Those cards are not in your hand.");
      s.hands[i] = without(s.hands[i], cards);
      s.kept[i] = s.hands[i].slice();
      s.crib.push(...cards);
      s.gave[i] = true;
      if (s.gave.every(Boolean)) {
        s.starter = s.deck[0];                                              // the cut
        s.phase = "play";
        s.turn = 1 - s.dealer;
        if (s.starter[0] === "J") addPoints(s, s.dealer, 2, "his heels");
      }
      s.seq++;
      return;
    }

    case "play": {
      ensure(s.phase === "play", "No card can be played right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const card = a.card;
      ensure(typeof card === "string" && s.hands[i].includes(card), "That card is not in your hand.");
      ensure(s.count + val(card) <= 31, "That would take the count past 31.");
      s.hands[i] = s.hands[i].filter((c) => c !== card);
      s.stack.push({ seat: i, card });
      s.played[i].push(card);
      const r = pegScore(s.stack);
      s.count = r.count;
      s.last = { seat: i, card, items: r.items, points: r.points, count: r.count };
      s.said = [false, false];
      if (addPoints(s, i, r.points, r.items.map((x) => x.label).join(", "))) { s.seq++; return; }
      advance(s, ctx, i);
      s.seq++;
      return;
    }

    case "next": {
      ensure(s.phase === "show", "Nothing to continue.");
      ensure(ctx.who !== null && seatOf(s, ctx.who) >= 0, "Only players can continue.");
      if (s.show.step < 2) { showNext(s, ctx); s.seq++; return; }
      s.dealer = 1 - s.dealer; s.handNo++;
      deal(s, ctx.rng || Math.random);
      return;
    }

    case "timeout": {
      if (s.phase === "show" && (!s.deadline || ctx.now >= s.deadline)) {
        if (s.show.step < 2) { showNext(s, ctx); s.seq++; } else { s.dealer = 1 - s.dealer; s.handNo++; deal(s, ctx.rng || Math.random); }
      }
      return;
    }

    default:
      throw new EngineError("Unknown action.");
  }
}

// ── The computer player ─────────────────────────────────────────────────────────────────────────────────────────
// It only uses its own cards and what has been played.

function fullDeckWithout(known) {
  const out = []; const drop = new Set(known);
  for (const r of "A23456789TJQK") for (const su of "SHDC") if (!drop.has(r + su)) out.push(r + su);
  return out;
}

// What four kept cards are worth on average over every starter that could turn up.
export function expectedHand(keep, known) {
  const unseen = fullDeckWithout(known);
  let t = 0;
  for (const st of unseen) t += scoreHand(keep, st, false).points;
  return t / unseen.length;
}

function cribValue(pair) {
  const [a, b] = pair;
  let v = 0;
  if (a[0] === b[0]) v += 2.2;
  if (val(a) + val(b) === 15) v += 2.1;
  if (a[0] === "5" || b[0] === "5") v += 1.2;
  if (Math.abs(run(a) - run(b)) === 1) v += 0.9; else if (Math.abs(run(a) - run(b)) === 2) v += 0.4;
  if (a[1] === b[1]) v += 0.3;
  return v;
}

export function botDiscard(hand, isDealer, rng = Math.random) {
  let best = null;
  for (let i = 0; i < hand.length; i++) for (let j = i + 1; j < hand.length; j++) {
    const toss = [hand[i], hand[j]];
    const keep = hand.filter((_, k) => k !== i && k !== j);
    const score = expectedHand(keep, hand) + (isDealer ? 1 : -1) * cribValue(toss) + (rng() - 0.5) * 0.05;
    if (!best || score > best.score) best = { toss, score };
  }
  return best.toss;
}

export function botPlay(s, seat, rng = Math.random) {
  const hand = s.hands[seat].filter((c) => s.count + val(c) <= 31);
  let best = null;
  for (const c of hand) {
    const stack = s.stack.concat({ seat, card: c });
    const r = pegScore(stack);
    let v = r.points * 3;
    const after = r.count;
    // do not hand the opponent an easy fifteen or thirty-one
    if (after === 5 || after === 10 || after === 21) v -= 1.6;
    if (after === 11 && r.points === 0) v -= 0.4;
    if (after < 15 && s.stack.length === 0) v += (val(c) === 4 ? 0.5 : 0) - (val(c) === 5 ? 1 : 0);          // lead low, and not a five
    v += (val(c) <= 4 ? 0.1 : 0) - (hand.length > 1 && val(c) === 10 ? 0.0 : 0);
    // keep cards that can still score: a pair of the same rank stays in the hand when the other one can be played later
    v += (rng() - 0.5) * 0.1;
    if (!best || v > best.v) best = { card: c, v };
  }
  return best.card;
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const seat = seatOf(s, who);
  ensure(seat >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "discard") { ensure(!s.gave[seat], "Already gave."); reduce(s, { type: "discard", cards: botDiscard(s.hands[seat], s.dealer === seat, rng) }, c); }
  else if (s.phase === "play") { ensure(seat === s.turn, "Not their turn."); reduce(s, { type: "play", card: botPlay(s, seat, rng) }, c); }
  else if (s.phase === "show") reduce(s, { type: "next" }, c);
  else throw new EngineError("Nothing to play.");
}
