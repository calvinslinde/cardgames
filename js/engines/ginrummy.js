// Gin Rummy rules engine. No DOM, no network: runs in the browser (pass and play, computer) and in the room server.
//
// Two players, ten cards each. Each turn you draw (the top of the stock or the top of the discard pile) and then discard one card. You are
// trying to arrange your cards into melds: sets (three or four cards of one rank) and runs (three or more in a row in one suit; the ace is low).
// Cards that are not in a meld are "deadwood" (ace 1, face cards 10, the rest their number). When your deadwood is 10 or less you may KNOCK:
// discard, and show your hand. If all ten cards are melded, that is GIN.
//
// After a knock the other player lays their cards out, and may add ("lay off") their spare cards to the knocker's melds. Then:
//  - the knocker has less deadwood: they score the difference;
//  - the knocker does not have less (an "undercut"): the other player scores the difference and 25 more;
//  - gin: the knocker scores 25 plus the other player's deadwood, and there are no lay-offs.
// If the stock is down to two cards and nobody has knocked, the hand is a draw. First to the target wins.
import { EngineError, ensure } from "./core.js";
import { rankOf, suitOf, shuffled, sortHand, RANKS, hasAll } from "./cards52.js";

export const meta = { id: "ginrummy", title: "Gin Rummy", min: 2, max: 2, onlineMin: 2, bots: true };
export const NEXT_HAND_MS = 60000;
export const KNOCK_MAX = 10;

export const defaults = { target: 100 };
export function sanitize(o = {}) { const t = Number(o.target); return { target: [50, 100, 150].includes(t) ? t : 100 }; }

export const cardValue = (c) => Math.min(10, rankOf(c) === 14 ? 1 : rankOf(c));       // the ace is 1 here (and low in runs)
const lowRank = (c) => (c[0] === "A" ? 1 : rankOf(c));                                // 1..13, ace low
export const deadwoodValue = (cards) => cards.reduce((a, c) => a + cardValue(c), 0);

// ── melds ──────────────────────────────────────────────────────────────────────────────────────────────────────
// Every set and run that can be made from these cards.
export function candidateMelds(cards) {
  const out = [];
  const byRank = {};
  for (const c of cards) (byRank[c[0]] = byRank[c[0]] || []).push(c);
  for (const r of Object.keys(byRank)) {
    const g = byRank[r];
    if (g.length >= 3) {
      if (g.length === 3) out.push(g.slice());
      else { out.push(g.slice()); for (let skip = 0; skip < g.length; skip++) out.push(g.filter((_, i) => i !== skip)); }
    }
  }
  const bySuit = {};
  for (const c of cards) (bySuit[c[1]] = bySuit[c[1]] || []).push(c);
  for (const su of Object.keys(bySuit)) {
    const g = bySuit[su].slice().sort((a, b) => lowRank(a) - lowRank(b));
    for (let i = 0; i < g.length; i++) {
      let j = i;
      while (j + 1 < g.length && lowRank(g[j + 1]) === lowRank(g[j]) + 1) j++;
      for (let a = i; a <= j; a++) for (let b = a + 2; b <= j; b++) out.push(g.slice(a, b + 1));
      i = j;
    }
  }
  return out;
}

// The way to meld these cards that leaves the least deadwood. Returns { melds, deadwood, value }.
export function bestArrangement(cards) {
  const melds = candidateMelds(cards);
  let best = { melds: [], deadwood: cards.slice(), value: deadwoodValue(cards) };
  const used = new Set();
  const chosen = [];
  const walk = (from, remaining) => {
    if (remaining < best.value) {
      best = { melds: chosen.map((m) => m.slice()), deadwood: cards.filter((c) => !used.has(c)), value: remaining };
      if (remaining === 0) return;
    }
    for (let i = from; i < melds.length && best.value > 0; i++) {
      const m = melds[i];
      if (m.some((c) => used.has(c))) continue;
      for (const c of m) used.add(c);
      chosen.push(m);
      walk(i + 1, remaining - deadwoodValue(m));
      chosen.pop();
      for (const c of m) used.delete(c);
    }
  };
  walk(0, best.value);
  return best;
}

export const deadwoodOf = (cards) => bestArrangement(cards).value;

// Can this card be added to that meld? (the knocker's sets take a fourth card, runs grow at either end)
export function fitsMeld(card, meld) {
  if (meld.length >= 3 && meld.every((c) => c[0] === meld[0][0])) return meld.length === 3 && !meld.some((c) => c[1] === card[1]) && card[0] === meld[0][0];
  const su = meld[0][1];
  if (card[1] !== su) return false;
  const rs = meld.map(lowRank).sort((a, b) => a - b);
  const r = lowRank(card);
  return r === rs[0] - 1 || r === rs[rs.length - 1] + 1;
}

// The other player lays spare cards onto the knocker's melds, as far as they go.
export function layOff(knockerMelds, spare) {
  const melds = knockerMelds.map((m) => m.slice());
  const left = spare.slice();
  const laid = [];
  let moved = true;
  while (moved) {
    moved = false;
    for (let i = 0; i < left.length; i++) {
      const c = left[i];
      const m = melds.find((mm) => fitsMeld(c, mm));
      if (m) { m.push(c); left.splice(i, 1); laid.push({ card: c, meld: melds.indexOf(m) }); moved = true; break; }
    }
  }
  return { melds, left, laid };
}

// ── the game ───────────────────────────────────────────────────────────────────────────────────────────────────
const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 2, "Gin Rummy is for two players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const rng = ctx.rng || Math.random;
  const s = {
    game: "ginrummy", target: o.target,
    players: players.map((name) => ({ name, bot: bots.includes(name) })),
    scores: [0, 0], handsWon: [0, 0], handNo: 0, dealer: Math.floor(rng() * 2), history: [],
    phase: "first", hands: [[], []], stock: [], discard: [], turn: 0, offered: 0, taken: null, mustStock: false,
    show: null, deadline: null, winner: null, seq: 0,
  };
  deal(s, rng);
  return s;
}

function deal(s, rng) {
  const deck = shuffled(rng);
  s.hands = [sortHand(deck.slice(0, 10)), sortHand(deck.slice(10, 20))];
  s.discard = [deck[20]];
  s.stock = deck.slice(21);
  s.phase = "first"; s.offered = 0; s.taken = null; s.mustStock = false; s.show = null; s.deadline = null;
  s.turn = 1 - s.dealer;                       // the player who did not deal is offered the first card
  s.seq++;
}

export const actor = (s) => (["first", "draw", "discard"].includes(s.phase) ? s.players[s.turn].name : null);
export const pending = (s) => { const a = actor(s); return a ? [a] : []; };
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "scoring" ? s.deadline : null);

export function standings(s) {
  return s.players.map((p, i) => ({ name: p.name, score: s.scores[i] })).sort((a, b) => b.score - a.score);
}

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s };
  delete v.hands; delete v.stock;
  v.stockCount = s.stock.length;
  v.counts = s.hands.map((h) => h.length);
  v.myHand = i >= 0 ? s.hands[i].slice() : null;
  v.me = i;
  v.top = s.discard.length ? s.discard[s.discard.length - 1] : null;
  v.discardCount = s.discard.length;
  v.discard = s.discard.slice(-6);                 // the pile face up, as far as anyone would look back
  return v;
}

function sortedDraw(s, seat, card) { s.hands[seat] = sortHand(s.hands[seat].concat(card)); }

function endHand(s, ctx, result) {
  s.history.push(result.delta);
  s.scores = s.scores.map((v, i) => v + result.delta[i]);
  if (result.winner !== null) s.handsWon[result.winner]++;
  s.show = { ...result, scores: s.scores.slice(), hand: s.handNo + 1 };
  s.handNo++;
  s.dealer = 1 - s.dealer;
  const top = Math.max(...s.scores);
  if (top >= s.target && s.scores[0] !== s.scores[1]) { s.phase = "done"; s.winner = s.scores[0] > s.scores[1] ? 0 : 1; s.deadline = null; }
  else { s.phase = "scoring"; s.deadline = ctx.now && !ctx.local ? ctx.now + NEXT_HAND_MS : null; }
  s.seq++;
}

function showdown(s, ctx, knocker, discardCard) {
  const other = 1 - knocker;
  const mine = bestArrangement(s.hands[knocker]);
  const gin = mine.value === 0;
  const theirs = bestArrangement(s.hands[other]);
  let oppMelds = theirs.melds, oppDead = theirs.deadwood, laid = [], knockMelds = mine.melds;
  if (!gin) {
    const l = layOff(mine.melds, theirs.deadwood);
    knockMelds = l.melds; oppDead = l.left; laid = l.laid;
  }
  const kDead = mine.value, oDead = deadwoodValue(oppDead);
  let delta = [0, 0], winner = null, kind;
  if (gin) { delta[knocker] = 25 + oDead; winner = knocker; kind = "gin"; }
  else if (kDead < oDead) { delta[knocker] = oDead - kDead; winner = knocker; kind = "knock"; }
  else { delta[other] = kDead - oDead + 25; winner = other; kind = "undercut"; }
  endHand(s, ctx, {
    kind, knocker, winner, delta, discarded: discardCard,
    knockerMelds: knockMelds, knockerDeadwood: mine.deadwood, knockerValue: kDead,
    otherMelds: oppMelds, otherDeadwood: oppDead, otherValue: oDead, laid,
  });
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "take": {                                            // the first card of the hand is offered, round one
      ensure(s.phase === "first", "The first card is not on offer any more.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const c = s.discard.pop();
      sortedDraw(s, i, c);
      s.taken = c; s.phase = "discard"; s.seq++;
      return;
    }

    case "pass": {
      ensure(s.phase === "first", "You can only pass on the first card.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      s.offered++;
      if (s.offered === 2) { s.phase = "draw"; s.turn = 1 - s.dealer; s.mustStock = true; }       // both passed: the player who started draws from the stock
      else s.turn = 1 - s.turn;
      s.seq++;
      return;
    }

    case "draw": {
      ensure(s.phase === "draw", "It is not time to draw.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      if (a.from === "discard") {
        ensure(!s.mustStock, "Both of you passed the first card: draw from the stock.");
        ensure(s.discard.length > 0, "The discard pile is empty.");
        const c = s.discard.pop();
        sortedDraw(s, i, c); s.taken = c;
      } else {
        ensure(a.from === "stock", "Draw from the stock or the discard pile.");
        ensure(s.stock.length > 2, "The stock has run out.");
        sortedDraw(s, i, s.stock.pop()); s.taken = null;
      }
      s.mustStock = false;
      s.phase = "discard"; s.seq++;
      return;
    }

    case "discard":
    case "knock": {
      ensure(s.phase === "discard", "Draw a card first.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const card = a.card;
      ensure(typeof card === "string" && s.hands[i].includes(card), "That card is not in your hand.");
      ensure(card !== s.taken, "You can't throw back the card you just took from the discard pile.");
      const rest = s.hands[i].filter((c) => c !== card);
      if (a.type === "knock") {
        const dw = deadwoodOf(rest);
        ensure(dw <= KNOCK_MAX, `You can only knock with ${KNOCK_MAX} or less in deadwood (you have ${dw}).`);
        s.hands[i] = rest;
        s.discard.push(card);
        showdown(s, ctx, i, card);
        return;
      }
      s.hands[i] = rest;
      s.discard.push(card);
      s.taken = null;
      if (s.stock.length <= 2) {                           // nobody went out: the hand is a draw
        endHand(s, ctx, { kind: "draw", knocker: null, winner: null, delta: [0, 0], discarded: card });
        return;
      }
      s.turn = 1 - s.turn; s.phase = "draw"; s.seq++;
      return;
    }

    case "next": {
      ensure(s.phase === "scoring", "Nothing to continue.");
      ensure(ctx.who !== null && seatOf(s, ctx.who) >= 0, "Only players can continue.");
      deal(s, ctx.rng || Math.random);
      return;
    }

    case "timeout": {
      if (s.phase === "scoring" && (!s.deadline || ctx.now >= s.deadline)) deal(s, ctx.rng || Math.random);
      return;
    }

    default:
      throw new EngineError("Unknown action.");
  }
}

// ── The computer player ─────────────────────────────────────────────────────────────────────────────────────────
// It looks at its own hand and the cards on the discard pile.

function bestDiscard(hand, forbidden, rng) {
  // throw away the card that leaves the least deadwood; among equals the one that is least likely to become part of a meld
  let best = null;
  for (const c of hand) {
    if (c === forbidden) continue;
    const rest = hand.filter((x) => x !== c);
    const dw = deadwoodOf(rest);
    // keep cards that are close to forming something: neighbours in the suit, or pairs
    const near = rest.filter((x) => (x[0] === c[0]) || (x[1] === c[1] && Math.abs(lowRank(x) - lowRank(c)) <= 2)).length;
    const score = dw * 10 - near * 2 + cardValue(c) * 0.3 * -1 + (rng() - 0.5) * 0.2;
    if (!best || score < best.score) best = { card: c, dw, score };
  }
  return best;
}

export function botPlay(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const top = s.discard.length ? s.discard[s.discard.length - 1] : null;
  if (s.phase === "first") {
    const cur = deadwoodOf(hand);
    const withUp = bestDiscard(hand.concat(top), top, rng);
    return withUp.dw <= cur - 3 || withUp.dw <= 2 ? { type: "take" } : { type: "pass" };
  }
  if (s.phase === "draw") {
    if (s.mustStock || !top) return { type: "draw", from: "stock" };
    const cur = deadwoodOf(hand);
    const withTop = bestDiscard(hand.concat(top), top, rng);
    // take the card if it makes (or joins) a meld; the card we would throw back instead must not be it
    const arr = bestArrangement(hand.concat(top));
    const inMeld = arr.melds.some((m) => m.includes(top));
    return inMeld && withTop.dw < cur ? { type: "draw", from: "discard" } : { type: "draw", from: "stock" };
  }
  // discard phase: discard, and knock when it is worth it
  const choice = bestDiscard(hand, s.taken, rng);
  const dw = choice.dw;
  const late = s.stock.length <= 14;
  if (dw === 0) return { type: "knock", card: choice.card };
  if (dw <= KNOCK_MAX) {
    const opp = s.hands[1 - seat].length;
    if (dw <= 3 || (dw <= 6 && s.stock.length <= 30) || (late && dw <= 10) || (dw <= 8 && opp === 10 && s.stock.length <= 22)) return { type: "knock", card: choice.card };
  }
  return { type: "discard", card: choice.card };
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const seat = seatOf(s, who);
  ensure(seat >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "scoring") { reduce(s, { type: "next" }, c); return; }
  ensure(["first", "draw", "discard"].includes(s.phase), "Nothing to play.");
  ensure(seat === s.turn, "Not their turn.");
  reduce(s, botPlay(s, seat, rng), c);
}
