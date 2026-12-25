// Oh Hell rules engine (also called Contract Whist). Four players. No DOM, no network: runs in the browser and in the room server.
//
// Each round everyone is dealt the same number of cards (1 in the first round, then 2, 3 ... up to the most you chose, then back down to 1), and one more
// card is turned up to name the trump suit. Starting left of the dealer, everyone bids how many tricks they will win. The dealer bids last and may not
// make the bids add up to the number of tricks (so somebody always misses). Then the tricks are played: follow suit if you can, trump wins over other
// suits, highest of the suit led otherwise. The player left of the dealer leads.
// Scoring: win exactly the number you bid and you score 10 plus the bid; miss it (by one trick or ten) and you score nothing.
import { EngineError, ensure } from "./core.js";
import { rankOf, suitOf, shuffled, sortHand, hasAll, SUIT_NAMES } from "./cards52.js";

export const meta = { id: "ohhell", title: "Oh Hell", min: 4, max: 4, onlineMin: 1, fill: 4, bots: true };
export const NEXT_MS = 40000;
export const defaults = { most: 7 };
export function sanitize(o = {}) { const n = Number(o.most); return { most: [5, 7, 10].includes(n) ? n : 7 }; }
export const planFor = (most) => { const up = []; for (let k = 1; k <= most; k++) up.push(k); const down = []; for (let k = most - 1; k >= 1; k--) down.push(k); return up.concat(down); };

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 4, "Oh Hell is for four players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const rng = ctx.rng || Math.random;
  const s = {
    game: "ohhell", most: o.most, plan: planFor(o.most),
    players: players.map((name) => ({ name, bot: bots.includes(name) })),
    scores: [0, 0, 0, 0], round: 0, dealer: Math.floor(rng() * 4), phase: "bid", hands: [], turnUp: null, trump: null,
    bids: [null, null, null, null], tricks: [0, 0, 0, 0], turn: 0, trick: [], trickNo: 0, lastTrick: null, history: [], summary: null, deadline: null, winner: null, seq: 0,
  };
  deal(s, rng);
  return s;
}

function deal(s, rng) {
  const k = s.plan[s.round];
  const deck = shuffled(rng);
  s.hands = [0, 1, 2, 3].map((i) => sortHand(deck.slice(i * k, (i + 1) * k)));
  s.turnUp = deck[4 * k];
  s.trump = suitOf(s.turnUp);
  s.bids = [null, null, null, null]; s.tricks = [0, 0, 0, 0]; s.trick = []; s.trickNo = 0; s.lastTrick = null; s.summary = null; s.deadline = null;
  s.phase = "bid";
  s.turn = (s.dealer + 1) % 4;
  s.seq++;
}

export const cardsThisRound = (s) => s.plan[s.round];
export const actor = (s) => (s.phase === "bid" || s.phase === "play" ? s.players[s.turn].name : null);
export const pending = (s) => { const a = actor(s); return a ? [a] : []; };
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "scoring" ? s.deadline : null);
export function standings(s) { return s.players.map((p, i) => ({ name: p.name, score: s.scores[i], seat: i })).sort((a, b) => b.score - a.score || a.seat - b.seat).map(({ name, score }) => ({ name, score })); }

// The number the dealer may not bid (it would make the bids add up to the tricks), or null.
export function forbiddenBid(s) {
  if (s.turn !== s.dealer || s.phase !== "bid") return null;
  const others = s.bids.reduce((a, b, i) => (i === s.dealer ? a : a + (b === null ? 0 : b)), 0);
  const k = cardsThisRound(s);
  const f = k - others;
  return f >= 0 && f <= k ? f : null;
}

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s };
  delete v.hands;
  v.counts = s.hands.map((h) => h.length);
  v.myHand = i >= 0 ? s.hands[i].slice() : null;
  v.me = i;
  v.k = cardsThisRound(s);
  v.forbidden = forbiddenBid(s);
  return v;
}

export function legalPlays(hand, trick) {
  if (!trick.length) return hand.slice();
  const lead = suitOf(trick[0].card);
  const follow = hand.filter((c) => c[1] === lead);
  return follow.length ? follow : hand.slice();
}
export function refusal(v, hand) {
  if (!v.trick.length) return "You can't play that card.";
  const lead = suitOf(v.trick[0].card);
  if (hand.some((c) => c[1] === lead)) return `Follow suit: play a ${SUIT_NAMES[lead].replace(/s$/, "")}.`;
  return "You can't play that card.";
}

function winner(trick, trump) {
  const lead = suitOf(trick[0].card);
  let w = trick[0];
  for (const t of trick) {
    const a = suitOf(t.card) === trump, b = suitOf(w.card) === trump;
    if (a && !b) w = t;
    else if (a === b && suitOf(t.card) === (a ? trump : lead) && rankOf(t.card) > rankOf(w.card)) w = t;
  }
  return w.seat;
}

export function roundScore(bid, took) { return bid === took ? 10 + bid : 0; }

function endRound(s, ctx) {
  const gain = s.bids.map((b, i) => roundScore(b, s.tricks[i]));
  s.scores = s.scores.map((x, i) => x + gain[i]);
  s.summary = { round: s.round + 1, rounds: s.plan.length, k: cardsThisRound(s), trump: s.trump, bids: s.bids.slice(), tricks: s.tricks.slice(), gain, scores: s.scores.slice() };
  s.history.push(s.summary);
  s.round++;
  s.dealer = (s.dealer + 1) % 4;
  if (s.round >= s.plan.length) {
    s.phase = "done";
    const top = Math.max(...s.scores);
    s.winner = s.scores.indexOf(top);
  } else { s.phase = "scoring"; s.deadline = ctx.now && !ctx.local ? ctx.now + NEXT_MS : null; }
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "bid": {
      ensure(s.phase === "bid", "Nobody is bidding right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn to bid.`);
      const k = cardsThisRound(s);
      ensure(Number.isInteger(a.bid) && a.bid >= 0 && a.bid <= k, `Bid from 0 to ${k}.`);
      const f = forbiddenBid(s);
      ensure(a.bid !== f, `The dealer can't bid ${f}: the bids would add up to the tricks.`);
      s.bids[i] = a.bid;
      if (s.bids.every((b) => b !== null)) { s.phase = "play"; s.turn = (s.dealer + 1) % 4; } else s.turn = (i + 1) % 4;
      s.seq++;
      return;
    }
    case "play": {
      ensure(s.phase === "play", "No card can be played right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      ensure(typeof a.card === "string" && s.hands[i].includes(a.card), "That card is not in your hand.");
      ensure(legalPlays(s.hands[i], s.trick).includes(a.card), refusal(s, s.hands[i]));
      s.hands[i] = s.hands[i].filter((c) => c !== a.card);
      s.trick.push({ seat: i, card: a.card });
      if (s.trick.length === 4) {
        const w = winner(s.trick, s.trump);
        s.lastTrick = { cards: s.trick.map((t) => ({ seat: t.seat, card: t.card })), winner: w };
        s.tricks[w]++; s.trickNo++; s.trick = []; s.turn = w;
        if (s.trickNo === cardsThisRound(s)) endRound(s, ctx);
      } else s.turn = (i + 1) % 4;
      s.seq++;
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
    default: throw new EngineError("Unknown action.");
  }
}

// ── The computer ────────────────────────────────────────────────────────────────────────────────────────────────
// A rough chance that each card wins a trick, from its rank and whether it is trump; the bid is their sum, nudged to stay legal for the dealer.
const TRUMP_P = { 14: 0.92, 13: 0.78, 12: 0.64, 11: 0.5, 10: 0.4, 9: 0.3, 8: 0.22, 7: 0.16, 6: 0.12, 5: 0.09, 4: 0.07, 3: 0.05, 2: 0.04 };
const SIDE_P = { 14: 0.62, 13: 0.3, 12: 0.14, 11: 0.07, 10: 0.04 };

export function botBid(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const k = cardsThisRound(s);
  let est = 0;
  for (const c of hand) est += c[1] === s.trump ? TRUMP_P[rankOf(c)] : (SIDE_P[rankOf(c)] || 0) * (k <= 2 ? 0.9 : 1);
  let bid = Math.max(0, Math.min(k, Math.round(est + (rng() - 0.5) * 0.5)));
  const f = forbiddenBid(s);
  if (bid === f) bid = bid + 1 <= k && (est > bid || bid === 0) ? bid + 1 : Math.max(0, bid - 1);
  if (bid === f) bid = bid === 0 ? Math.min(k, 1) : bid - 1;
  return bid;
}

export function botPlay(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const legal = legalPlays(hand, s.trick);
  if (legal.length === 1) return legal[0];
  const need = s.bids[seat] - s.tricks[seat];                         // tricks still wanted (negative: too many already)
  const left = hand.length;
  const low = (cs) => cs.slice().sort((a, b) => rankOf(a) - rankOf(b) || rng() - 0.5)[0];
  const high = (cs) => cs.slice().sort((a, b) => rankOf(b) - rankOf(a) || rng() - 0.5)[0];
  const trumpOf = (cs) => cs.filter((c) => c[1] === s.trump);
  const wantMore = need > 0 && need >= left * 0.4;                       // behind: go for the trick
  const mustAvoid = need <= 0;                                         // already have enough: duck from now on
  let winCard = null;
  if (s.trick.length) { const w = winner(s.trick, s.trump); winCard = s.trick.find((t) => t.seat === w).card; }
  const beats = (c) => !winCard || (c[1] === winCard[1] ? rankOf(c) > rankOf(winCard) : c[1] === s.trump);
  if (!s.trick.length) {                                              // leading
    if (mustAvoid) return low(legal);
    const sure = legal.filter((c) => (c[1] === s.trump && rankOf(c) >= 13) || (c[1] !== s.trump && rankOf(c) === 14));
    if (sure.length) return high(sure);
    return wantMore ? high(legal) : low(legal);
  }
  const winners = legal.filter(beats);
  if (mustAvoid || !wantMore && rng() < 0.7) {
    const under = legal.filter((c) => !beats(c));
    if (under.length) return high(under);                             // lose with the highest card that still loses
    return low(legal);
  }
  if (winners.length) {
    const last = s.trick.length === 3;
    return last ? low(winners) : (rng() < 0.5 ? low(winners) : high(winners));
  }
  return low(legal);
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const seat = seatOf(s, who);
  ensure(seat >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "bid") { ensure(seat === s.turn, "Not their turn."); reduce(s, { type: "bid", bid: botBid(s, seat, rng) }, c); }
  else if (s.phase === "play") { ensure(seat === s.turn, "Not their turn."); reduce(s, { type: "play", card: botPlay(s, seat, rng) }, c); }
  else if (s.phase === "scoring") reduce(s, { type: "next" }, c);
  else throw new EngineError("Nothing to play.");
}
