// Spades rules engine. No DOM, no network: runs in the browser (pass and play, computers) and in the room server.
//
// Four players in two partnerships (partners sit across from each other). Spades are always trump. After the deal every player bids how many
// tricks they expect to take (0 is "Nil": a bid to take none at all). Then the 13 tricks are played: follow suit if you can, otherwise play
// anything; the highest spade wins a trick that has one, otherwise the highest card of the suit led. Spades cannot be led until a spade has
// been played (unless that is all you hold).
//
// Scoring for a partnership: if the two bids together (leaving out a Nil) are made, 10 points a trick bid, plus 1 point for each extra trick
// ("bag"); if not, minus 10 a trick bid. A Nil that takes no tricks scores +100, and one that takes any scores -100. Ten bags in a row cost
// 100 points. First partnership to the target wins; one that falls to -200 loses.
import { EngineError, ensure } from "./core.js";
import { rankOf, suitOf, shuffled, sortHand, hasAll } from "./cards52.js";

export const meta = { id: "spades", title: "Spades", min: 4, max: 4, onlineMin: 1, fill: 4, bots: true, partners: true };
export const NEXT_HAND_MS = 40000;
export const BUST = -200;

export const defaults = { target: 500, nil: true };
export function sanitize(o = {}) {
  const t = Number(o.target);
  return { target: [300, 500, 750].includes(t) ? t : 500, nil: o.nil !== false };
}

export const teamOf = (seat) => seat % 2;
export const partnerOf = (seat) => (seat + 2) % 4;
const SEAT_FOR_JOIN = [0, 2, 1, 3];            // the first two people to sit down are partners
const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 4, "Spades is for four players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const seats = [];
  players.forEach((name, i) => { seats[SEAT_FOR_JOIN[i]] = { name, bot: bots.includes(name) }; });
  const rng = ctx.rng || Math.random;
  const s = {
    game: "spades", target: o.target, nil: o.nil,
    players: seats, scores: [0, 0], bags: [0, 0], history: [],
    handNo: 0, dealer: Math.floor(rng() * 4), phase: "bid", hands: [], bids: [null, null, null, null],
    turn: 0, trick: [], trickNo: 0, tricks: [0, 0, 0, 0], broken: false, lastTrick: null,
    summary: null, deadline: null, winner: null, seq: 0,
  };
  deal(s, rng);
  return s;
}

function deal(s, rng) {
  const deck = shuffled(rng);
  s.hands = [0, 1, 2, 3].map((i) => sortHand(deck.slice(i * 13, i * 13 + 13)));
  s.bids = [null, null, null, null];
  s.tricks = [0, 0, 0, 0]; s.trick = []; s.trickNo = 0; s.broken = false; s.lastTrick = null; s.summary = null; s.deadline = null;
  s.phase = "bid";
  s.turn = (s.dealer + 1) % 4;
  s.seq++;
}

export const actor = (s) => (s.phase === "bid" || s.phase === "play" ? s.players[s.turn].name : null);
export const pending = (s) => (s.phase === "bid" || s.phase === "play" ? [s.players[s.turn].name] : []);
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "scoring" ? s.deadline : null);

export function standings(s) {
  const t = [0, 1].map((k) => ({ k, score: s.scores[k] }));
  t.sort((a, b) => b.score - a.score || a.k - b.k);
  const rows = [];
  for (const { k, score } of t) for (const seat of [k, k + 2]) rows.push({ name: s.players[seat].name, score });
  return rows;
}

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s };
  delete v.hands;
  v.counts = s.hands.map((h) => h.length);
  v.myHand = i >= 0 ? s.hands[i].slice() : null;
  v.me = i;
  return v;
}

// Which cards may be played now.
export function legalPlays(hand, trick, { broken = false } = {}) {
  if (!hand.length) return [];
  if (!trick.length) {
    if (broken) return hand.slice();
    const rest = hand.filter((c) => c[1] !== "S");
    return rest.length ? rest : hand.slice();
  }
  const lead = suitOf(trick[0].card);
  const follow = hand.filter((c) => c[1] === lead);
  return follow.length ? follow : hand.slice();
}

export function refusal(v, hand) {
  if (!v.trick.length) return "Spades can't be led until a spade has been played.";
  const lead = suitOf(v.trick[0].card);
  if (hand.some((c) => c[1] === lead)) return `Follow suit: play a ${{ S: "spade", H: "heart", D: "diamond", C: "club" }[lead]}.`;
  return "You can't play that card.";
}

function trickWinner(trick) {
  const lead = suitOf(trick[0].card);
  let w = trick[0];
  for (const t of trick) {
    const a = suitOf(t.card) === "S", b = suitOf(w.card) === "S";
    if (a && !b) w = t;
    else if (a === b && suitOf(t.card) === (a ? "S" : lead) && rankOf(t.card) > rankOf(w.card)) w = t;
  }
  return w.seat;
}

// What a partnership scores for a hand. `bids` and `tricks` are per seat. Returns the points, the bags it adds and a short account for the score screen.
export function scoreTeam(team, bids, tricks) {
  const seats = [team, team + 2];
  const nil = seats.filter((i) => bids[i] === 0);
  const normal = seats.filter((i) => bids[i] > 0);
  const contract = normal.reduce((a, i) => a + bids[i], 0);
  const made = normal.reduce((a, i) => a + tricks[i], 0);
  let points = 0, bags = 0;
  const notes = [];
  if (contract > 0) {
    if (made >= contract) { points += 10 * contract + (made - contract); bags += made - contract; notes.push(`made ${contract}${made > contract ? ` (+${made - contract} bag${made - contract === 1 ? "" : "s"})` : ""}`); }
    else { points -= 10 * contract; notes.push(`set: bid ${contract}, took ${made}`); }
  }
  for (const i of nil) {
    if (tricks[i] === 0) { points += 100; notes.push("nil made"); }
    else { points -= 100; bags += tricks[i]; notes.push(`nil failed (${tricks[i]} trick${tricks[i] === 1 ? "" : "s"})`); }
  }
  return { points, bags, contract, made, notes };
}

function finishTrick(s, ctx) {
  const winner = trickWinner(s.trick);
  s.lastTrick = { cards: s.trick.map((t) => ({ seat: t.seat, card: t.card })), winner };
  s.tricks[winner]++;
  s.trickNo++;
  s.trick = [];
  s.turn = winner;
  if (s.trickNo === 13) endHand(s, ctx);
}

function endHand(s, ctx) {
  const parts = [0, 1].map((t) => scoreTeam(t, s.bids, s.tricks));
  const penalties = [0, 0];
  for (const t of [0, 1]) {
    s.bags[t] += parts[t].bags;
    while (s.bags[t] >= 10) { s.bags[t] -= 10; penalties[t] += 100; parts[t].notes.push("10 bags: -100"); }
    s.scores[t] += parts[t].points - penalties[t];
  }
  s.history.push([parts[0].points - penalties[0], parts[1].points - penalties[1]]);
  s.summary = { hand: s.handNo + 1, bids: s.bids.slice(), tricks: s.tricks.slice(), gain: [parts[0].points - penalties[0], parts[1].points - penalties[1]], notes: [parts[0].notes, parts[1].notes], scores: s.scores.slice(), bags: s.bags.slice() };
  s.handNo++;
  s.dealer = (s.dealer + 1) % 4;
  // the game: first to the target; a partnership at -200 or worse has lost
  const [a, b] = s.scores;
  let win = null;
  if (a <= BUST && b > BUST) win = 1; else if (b <= BUST && a > BUST) win = 0;
  else if (a <= BUST && b <= BUST) win = a >= b ? 0 : 1;
  else if ((a >= s.target || b >= s.target) && a !== b) win = a > b ? 0 : 1;
  if (win !== null) { s.phase = "done"; s.winner = win; s.deadline = null; }
  else { s.phase = "scoring"; s.deadline = ctx.now && !ctx.local ? ctx.now + NEXT_HAND_MS : null; }
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "bid": {
      ensure(s.phase === "bid", "Nobody is bidding right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn to bid.`);
      const n = a.bid;
      ensure(Number.isInteger(n) && n >= 0 && n <= 13, "Bid from 0 to 13.");
      ensure(n > 0 || s.nil, "Nil bids are switched off in this game.");
      s.bids[i] = n;
      if (s.bids.every((b) => b !== null)) { s.phase = "play"; s.turn = (s.dealer + 1) % 4; }      // the player left of the dealer leads
      else s.turn = (i + 1) % 4;
      s.seq++;
      return;
    }

    case "play": {
      ensure(s.phase === "play", "No card can be played right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const card = a.card;
      ensure(typeof card === "string" && s.hands[i].includes(card), "That card is not in your hand.");
      ensure(legalPlays(s.hands[i], s.trick, { broken: s.broken }).includes(card), refusal(s, s.hands[i]));
      s.hands[i] = s.hands[i].filter((c) => c !== card);
      s.trick.push({ seat: i, card });
      if (card[1] === "S") s.broken = true;
      if (s.trick.length === 4) finishTrick(s, ctx); else s.turn = (i + 1) % 4;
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

    default:
      throw new EngineError("Unknown action.");
  }
}

// ── The computer player ─────────────────────────────────────────────────────────────────────────────────────────
// It uses only its own hand, the cards on the table, the bids and the tricks taken so far.

const counts = (hand) => { const n = { S: 0, H: 0, D: 0, C: 0 }; for (const c of hand) n[c[1]]++; return n; };

// How many tricks this hand is worth, roughly: honours in spades and the side suits, extra spades, and short side suits that can be trumped.
export function handValue(hand) {
  const n = counts(hand);
  const has = (c) => hand.includes(c);
  let t = 0;
  if (has("AS")) t += 1;
  if (has("KS")) t += n.S >= 2 ? 0.9 : 0.45;
  if (has("QS")) t += n.S >= 3 ? 0.7 : 0.2;
  if (has("JS") && n.S >= 4) t += 0.35;
  if (n.S > 3) t += (n.S - 3) * 0.7;
  for (const su of "HDC") {
    if (has("A" + su)) t += 0.95;
    if (has("K" + su)) t += n[su] >= 2 ? 0.65 : 0.25;
    if (has("Q" + su) && n[su] >= 3 && has("K" + su)) t += 0.25;
    if (n[su] === 0 && n.S >= 3) t += 0.9;
    else if (n[su] === 1 && n.S >= 3 && !has("A" + su)) t += 0.35;
  }
  return t;
}

export function botBid(hand, s, seat, rng = Math.random) {
  const t = handValue(hand);
  const n = counts(hand);
  const aces = hand.filter((c) => c[0] === "A").length;
  const topSpade = hand.filter((c) => c[1] === "S").reduce((m, c) => Math.max(m, rankOf(c)), 0);
  const kings = hand.filter((c) => c[0] === "K").length;
  if (s.nil && t < 1.25 && aces === 0 && kings <= 1 && topSpade <= 10 && n.S <= 3) return 0;
  let bid = Math.round(t + (rng() - 0.5) * 0.4);
  // the partner's bid is known if they bid already: do not push the pair far past what the table can hold
  const p = s.bids[partnerOf(seat)];
  if (p !== null && p > 0 && p + bid > 11) bid = Math.max(1, 11 - p);
  return Math.max(1, Math.min(13, bid));
}

function need(s, seat) {
  const team = teamOf(seat);
  const seats = [team, team + 2];
  const normal = seats.filter((i) => s.bids[i] > 0);
  const contract = normal.reduce((a, i) => a + s.bids[i], 0);
  const made = normal.reduce((a, i) => a + s.tricks[i], 0);
  return { contract, made, need: contract - made };
}

export function botPlay(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const legal = legalPlays(hand, s.trick, { broken: s.broken });
  if (legal.length === 1) return legal[0];
  const lowest = (cards) => cards.slice().sort((a, b) => rankOf(a) - rankOf(b) || rng() - 0.5)[0];
  const highest = (cards) => cards.slice().sort((a, b) => rankOf(b) - rankOf(a) || rng() - 0.5)[0];
  const nonSpade = (cards) => cards.filter((c) => c[1] !== "S");
  const myNil = s.bids[seat] === 0;
  const partner = partnerOf(seat);
  const partnerNil = s.bids[partner] === 0;
  const { need: tricksNeeded } = need(s, seat);
  const n = counts(hand);

  // what is winning the trick right now
  let winCard = null, winSeat = -1;
  if (s.trick.length) { winSeat = trickWinner(s.trick); winCard = s.trick.find((t) => t.seat === winSeat).card; }
  const beats = (c) => {
    if (!winCard) return true;
    const cs = c[1] === "S", ws = winCard[1] === "S";
    if (cs && !ws) return true;
    if (cs === ws && c[1] === winCard[1]) return rankOf(c) > rankOf(winCard);
    return false;
  };
  const last = s.trick.length === 3;

  if (!s.trick.length) {                                                       // leading
    if (myNil) { const rest = nonSpade(legal); return lowest(rest.length ? rest : legal); }
    if (partnerNil) { const rest = nonSpade(legal); return lowest(rest.length ? rest : legal); }
    if (tricksNeeded > 0) {
      const aces = legal.filter((c) => c[0] === "A" && c[1] !== "S");
      if (aces.length) return highest(aces);
      const kings = legal.filter((c) => c[0] === "K" && c[1] !== "S" && n[c[1]] >= 2);
      if (kings.length && rng() < 0.5) return kings[0];
      if (s.broken && legal.some((c) => c[1] === "S") && n.S >= 4) return highest(legal.filter((c) => c[1] === "S"));
      const rest = nonSpade(legal);
      return lowest(rest.length ? rest : legal);
    }
    const rest = nonSpade(legal);                                               // the bid is made: stay out of tricks (every extra trick is a bag)
    return lowest(rest.length ? rest : legal);
  }

  const lead = suitOf(s.trick[0].card);
  const follows = legal.every((c) => c[1] === lead);

  if (myNil) {
    if (follows) {
      const under = legal.filter((c) => !beats(c));
      if (under.length) return highest(under);
      return lowest(legal);
    }
    const rest = nonSpade(legal);                                               // void: throw away the most dangerous card, and never trump
    if (rest.length) return highest(rest);
    return lowest(legal);
  }

  if (partnerNil && winSeat === partner) {                                      // cover the partner's Nil: take the trick away from them
    const over = legal.filter((c) => beats(c));
    if (over.length) return lowest(over);
  }

  const partnerWinning = winSeat === partner && !partnerNil;
  const partnerSafe = partnerWinning && (last || rankOf(winCard) >= 13 || winCard[1] === "S" && rankOf(winCard) >= 11);
  if (follows) {
    if (partnerSafe) return lowest(legal);
    const winners = legal.filter((c) => beats(c));
    if (winners.length && (tricksNeeded > 0 || !last)) {
      if (tricksNeeded <= 0 && last) return lowest(legal);
      return lowest(winners);
    }
    return lowest(legal);
  }
  // void in the suit that was led
  const spades = legal.filter((c) => c[1] === "S");
  const rest = nonSpade(legal);
  if (partnerSafe) return rest.length ? lowest(rest) : lowest(legal);
  if (spades.length && tricksNeeded > 0) {
    const winners = spades.filter((c) => beats(c));
    if (winners.length) return lowest(winners);
  }
  return rest.length ? lowest(rest) : lowest(legal);
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const seat = seatOf(s, who);
  ensure(seat >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "bid") {
    ensure(seat === s.turn, "Not their turn.");
    reduce(s, { type: "bid", bid: botBid(s.hands[seat], s, seat, rng) }, c);
  } else if (s.phase === "play") {
    ensure(seat === s.turn, "Not their turn.");
    reduce(s, { type: "play", card: botPlay(s, seat, rng) }, c);
  } else if (s.phase === "scoring") reduce(s, { type: "next" }, c);
  else throw new EngineError("Nothing to play.");
}
