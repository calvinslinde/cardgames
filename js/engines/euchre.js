// Euchre rules engine. No DOM, no network: runs in the browser (pass and play, computers) and in the room server.
//
// Four players in two partnerships (partners sit across), a 24-card deck (9 to ace), five cards each, and one card turned face up.
// Starting left of the dealer, each player may "order up" the turned card's suit as trump, or pass. If everyone passes, a second round lets each
// player name a different suit (the dealer must, if "stick the dealer" is on). The side that chose trump are the makers and need 3 of the 5
// tricks. When the card is ordered up the dealer takes it and discards one.
//
// The jack of trump is the best card (the right bower), the other jack of the same colour is next (the left bower, and it counts as trump),
// then the ace, king, queen, 10, 9. Follow suit if you can (the left bower follows trump, not its printed suit); highest trump wins, otherwise
// the highest card of the suit led.
//
// The makers score 1 point for 3 or 4 tricks and 2 for all 5; a maker who goes alone (the partner sits out) scores 4 for all five. If the makers
// take fewer than 3 they are "euchred" and the other side scores 2. First side to the target wins.
import { EngineError, ensure } from "./core.js";
import { rankOf, suitOf, shuffled, sortHand, SUIT_NAMES } from "./cards52.js";

export const meta = { id: "euchre", title: "Euchre", min: 4, max: 4, onlineMin: 1, fill: 4, bots: true, partners: true };
export const NEXT_HAND_MS = 40000;
const RANKS = "9TJQKA";

export const defaults = { target: 10, stick: true, alone: true };
export function sanitize(o = {}) {
  const t = Number(o.target);
  return { target: [5, 10, 15].includes(t) ? t : 10, stick: o.stick !== false, alone: o.alone !== false };
}

export const teamOf = (seat) => seat % 2;
export const partnerOf = (seat) => (seat + 2) % 4;
const SEAT_FOR_JOIN = [0, 2, 1, 3];
const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);
export const COLOR_MATE = { S: "C", C: "S", H: "D", D: "H" };

// The suit a card counts as once trump is known: the left bower belongs to the trump suit.
export function effSuit(card, trump) {
  if (trump && card[0] === "J" && card[1] === COLOR_MATE[trump]) return trump;
  return card[1];
}
// Strength inside its suit (trump has the bowers on top).
export function strength(card, trump) {
  if (trump && card[0] === "J") {
    if (card[1] === trump) return 30;
    if (card[1] === COLOR_MATE[trump]) return 29;
  }
  return RANKS.indexOf(card[0]) + 1;           // 9 = 1 ... A = 6
}

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 4, "Euchre is for four players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const seats = [];
  players.forEach((name, i) => { seats[SEAT_FOR_JOIN[i]] = { name, bot: bots.includes(name) }; });
  const rng = ctx.rng || Math.random;
  const s = {
    game: "euchre", target: o.target, stick: o.stick, aloneOk: o.alone,
    players: seats, scores: [0, 0], history: [],
    handNo: 0, dealer: Math.floor(rng() * 4), phase: "bid1", hands: [], kitty: [], up: null,
    trump: null, maker: null, alone: false, sitting: null, turned: null,
    turn: 0, trick: [], trickNo: 0, tricks: [0, 0, 0, 0], lastTrick: null, passes: 0,
    summary: null, deadline: null, winner: null, seq: 0,
  };
  deal(s, rng);
  return s;
}

function deal(s, rng) {
  const deck = shuffled(rng, RANKS);
  s.hands = [0, 1, 2, 3].map((i) => deck.slice(i * 5, i * 5 + 5));
  s.kitty = deck.slice(20);
  s.up = s.kitty[0];
  s.hands = s.hands.map((h) => sortHand(h));
  s.trump = null; s.maker = null; s.alone = false; s.sitting = null; s.turned = null;
  s.trick = []; s.trickNo = 0; s.tricks = [0, 0, 0, 0]; s.lastTrick = null; s.passes = 0; s.summary = null; s.deadline = null;
  s.phase = "bid1";
  s.turn = (s.dealer + 1) % 4;
  s.seq++;
}

export const actor = (s) => (["bid1", "bid2", "play"].includes(s.phase) ? s.players[s.turn].name : s.phase === "discard" ? s.players[s.dealer].name : null);
export const pending = (s) => { const a = actor(s); return a ? [a] : []; };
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
  delete v.hands; delete v.kitty;
  v.counts = s.hands.map((h) => h.length);
  v.myHand = i >= 0 ? s.hands[i].slice() : null;
  v.me = i;
  // the turned-up card is public while it is on the table; afterwards it is in the dealer's hand or turned down
  if (s.phase !== "bid1" && s.phase !== "bid2") v.up = s.turned === "up" ? s.up : null;
  return v;
}

export function legalPlays(hand, trick, trump) {
  if (!hand.length) return [];
  if (!trick.length) return hand.slice();
  const lead = effSuit(trick[0].card, trump);
  const follow = hand.filter((c) => effSuit(c, trump) === lead);
  return follow.length ? follow : hand.slice();
}

export function refusal(v, hand) {
  if (!v.trick.length) return "You can't play that card.";
  const lead = effSuit(v.trick[0].card, v.trump);
  if (hand.some((c) => effSuit(c, v.trump) === lead)) return `Follow suit: play a ${SUIT_NAMES[lead].replace(/s$/, "")}${lead === v.trump ? " (trump)" : ""}.`;
  return "You can't play that card.";
}

function nextSeat(s, from) {
  let i = (from + 1) % 4;
  if (s.sitting === i) i = (i + 1) % 4;
  return i;
}

function trickWinner(trick, trump) {
  const lead = effSuit(trick[0].card, trump);
  let w = trick[0];
  for (const t of trick) {
    const a = effSuit(t.card, trump), b = effSuit(w.card, trump);
    if (a === trump && b !== trump) w = t;
    else if (a === b && (a === trump || a === lead) && strength(t.card, trump) > strength(w.card, trump)) w = t;
  }
  return w.seat;
}

function startPlay(s) {
  s.phase = "play";
  s.turn = (s.dealer + 1) % 4;
  if (s.sitting === s.turn) s.turn = (s.turn + 1) % 4;
  s.trick = [];
  s.seq++;
}

function chooseTrump(s, seat, suit, alone) {
  s.trump = suit; s.maker = seat;
  s.alone = !!alone && s.aloneOk;
  s.sitting = s.alone ? partnerOf(seat) : null;
}

export function scoreHand(makerTeam, makerTricks, alone) {
  if (makerTricks >= 3) {
    if (makerTricks === 5) return { team: makerTeam, points: alone ? 4 : 2, note: alone ? "alone, all five tricks" : "all five tricks" };
    return { team: makerTeam, points: 1, note: `took ${makerTricks} tricks` };
  }
  return { team: 1 - makerTeam, points: 2, note: "euchred" };
}

function endHand(s, ctx) {
  const makerTeam = teamOf(s.maker);
  const made = s.tricks[makerTeam] + s.tricks[makerTeam + 2];
  const r = scoreHand(makerTeam, made, s.alone);
  s.scores[r.team] += r.points;
  s.history.push({ team: r.team, points: r.points });
  s.summary = { hand: s.handNo + 1, maker: s.maker, trump: s.trump, alone: s.alone, makerTricks: made, team: r.team, points: r.points, note: r.note, scores: s.scores.slice() };
  s.handNo++;
  s.dealer = (s.dealer + 1) % 4;
  const [a, b] = s.scores;
  if (a >= s.target || b >= s.target) { s.phase = "done"; s.winner = a >= s.target ? 0 : 1; s.deadline = null; }
  else { s.phase = "scoring"; s.deadline = ctx.now && !ctx.local ? ctx.now + NEXT_HAND_MS : null; }
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "pass": {
      ensure(s.phase === "bid1" || s.phase === "bid2", "Nobody is bidding right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      ensure(!(s.phase === "bid2" && s.stick && i === s.dealer), "The dealer has to name trump.");
      s.passes++;
      if (s.phase === "bid1" && s.passes === 4) { s.phase = "bid2"; s.passes = 0; s.turn = (s.dealer + 1) % 4; s.turned = "down"; }
      else if (s.phase === "bid2" && s.passes === 4) {
        // everyone passed twice (only possible with the dealer allowed to pass): the hand is thrown in
        s.dealer = (s.dealer + 1) % 4; deal(s, ctx.rng || Math.random); return;
      } else s.turn = (i + 1) % 4;
      s.seq++;
      return;
    }

    case "order": {
      ensure(s.phase === "bid1", "The turned-up card can only be ordered up in the first round.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      chooseTrump(s, i, suitOf(s.up), a.alone);
      s.turned = "up";
      if (s.sitting === s.dealer) { startPlay(s); return; }                          // the dealer sits out: the card is simply gone
      s.hands[s.dealer] = sortHand(s.hands[s.dealer].concat(s.up));                  // the dealer picks it up and must discard one
      s.phase = "discard";
      s.seq++;
      return;
    }

    case "call": {
      ensure(s.phase === "bid2", "Trump can only be named in the second round.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      ensure(typeof a.suit === "string" && "SHDC".includes(a.suit) && a.suit.length === 1, "Name a suit.");
      ensure(a.suit !== suitOf(s.up), `${SUIT_NAMES[suitOf(s.up)][0].toUpperCase() + SUIT_NAMES[suitOf(s.up)].slice(1)} was turned down: name a different suit.`);
      chooseTrump(s, i, a.suit, a.alone);
      startPlay(s);
      return;
    }

    case "discard": {
      ensure(s.phase === "discard", "Nothing to discard.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.dealer, "Only the dealer discards.");
      ensure(typeof a.card === "string" && s.hands[i].includes(a.card), "That card is not in your hand.");
      s.hands[i] = s.hands[i].filter((c) => c !== a.card);
      startPlay(s);
      return;
    }

    case "play": {
      ensure(s.phase === "play", "No card can be played right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const card = a.card;
      ensure(typeof card === "string" && s.hands[i].includes(card), "That card is not in your hand.");
      ensure(legalPlays(s.hands[i], s.trick, s.trump).includes(card), refusal(s, s.hands[i]));
      s.hands[i] = s.hands[i].filter((c) => c !== card);
      s.trick.push({ seat: i, card });
      const need = s.sitting === null ? 4 : 3;
      if (s.trick.length === need) {
        const winner = trickWinner(s.trick, s.trump);
        s.lastTrick = { cards: s.trick.map((t) => ({ seat: t.seat, card: t.card })), winner };
        s.tricks[winner]++;
        s.trickNo++;
        s.trick = [];
        s.turn = winner;
        if (s.trickNo === 5) endHand(s, ctx);
      } else s.turn = nextSeat(s, i);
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
// It uses its own hand, the turned-up card, the bidding and the tricks played; never anyone else's cards.

const VALUE = { 9: 0.8, T: 1.0, Q: 1.3, K: 1.6, A: 2.1 };
// How strong a hand has to be before the computer orders up (round one), names trump (round two) or goes alone.
export const TUNE = { order: 5.4, call: 4.8, alone: 10.0 };
// How good a hand is with `trump` as trump (about: tricks it can win, counted in rough points).
export function handScore(hand, trump) {
  let t = 0, trumps = 0;
  const suits = { S: 0, H: 0, D: 0, C: 0 };
  for (const c of hand) {
    const e = effSuit(c, trump);
    suits[e]++;
    if (e === trump) {
      trumps++;
      if (c[0] === "J") t += c[1] === trump ? 3.2 : 2.7;
      else t += VALUE[c[0]];
    } else if (c[0] === "A") t += 1.1;
    else if (c[0] === "K" && suits[e] >= 1) t += 0.15;
  }
  if (trumps >= 3) t += 0.8 * (trumps - 2);
  for (const su of "SHDC") if (su !== trump && suits[su] === 0 && trumps >= 2) t += 0.6;     // a void can be trumped
  return t;
}

export function botBid(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const isDealer = seat === s.dealer;
  const jitter = (rng() - 0.5) * 0.5;
  if (s.phase === "bid1") {
    const trump = suitOf(s.up);
    let sc = handScore(isDealer ? hand.concat(s.up) : hand, trump) + jitter;
    if (isDealer) sc += 0.6;                                          // the dealer gets the card
    if (seat === partnerOf(s.dealer)) sc += 0.4;                      // the partner's dealer gets it
    if (seat === (s.dealer + 1) % 4 || seat === (s.dealer + 3) % 4) sc -= 0.6;   // the opponent's dealer gets it
    const alone = s.aloneOk && sc >= TUNE.alone;
    return sc >= TUNE.order ? { type: "order", alone } : { type: "pass" };
  }
  // second round: the best suit that is not the turned-down one
  let best = null, bestV = -1;
  for (const su of "SHDC") {
    if (su === suitOf(s.up)) continue;
    const v = handScore(hand, su) + jitter;
    if (v > bestV) { bestV = v; best = su; }
  }
  const forced = s.stick && isDealer;
  if (bestV >= TUNE.call || forced) return { type: "call", suit: best, alone: s.aloneOk && bestV >= TUNE.alone };
  return { type: "pass" };
}

export function botDiscard(s, seat) {
  const hand = s.hands[seat];
  const trump = s.trump;
  const score = (c) => {
    const e = effSuit(c, trump);
    if (e === trump) return 100 + strength(c, trump);
    const n = hand.filter((x) => effSuit(x, trump) === e).length;
    return (c[0] === "A" ? 40 : 0) + strength(c, trump) + (n === 1 ? -6 : 0);         // a lone off-suit card makes a void
  };
  return hand.slice().sort((a, b) => score(a) - score(b))[0];
}

export function botPlay(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const trump = s.trump;
  const legal = legalPlays(hand, s.trick, trump);
  if (legal.length === 1) return legal[0];
  const str = (c) => strength(c, trump);
  const low = (cards) => cards.slice().sort((a, b) => str(a) - str(b) || rng() - 0.5)[0];
  const high = (cards) => cards.slice().sort((a, b) => str(b) - str(a) || rng() - 0.5)[0];
  const isTrump = (c) => effSuit(c, trump) === trump;
  const mine = teamOf(seat) === teamOf(s.maker);
  const partner = partnerOf(seat);
  const trumps = legal.filter(isTrump);

  if (!s.trick.length) {                                                                 // leading
    if (mine) {
      if (trumps.length) {
        const top = high(trumps);
        if (str(top) >= 29 || trumps.length >= 3) return top;                           // lead the bowers, or a long trump suit, to draw the others out
      }
      const aces = legal.filter((c) => c[0] === "A" && !isTrump(c));
      if (aces.length) return aces[0];
      return trumps.length ? low(trumps) : low(legal);
    }
    const aces = legal.filter((c) => c[0] === "A" && !isTrump(c));                       // defending: cash the aces, never lead trump
    if (aces.length) return aces[0];
    const off = legal.filter((c) => !isTrump(c));
    return off.length ? low(off) : low(legal);
  }

  const winSeat = trickWinner(s.trick, trump);
  const winCard = s.trick.find((t) => t.seat === winSeat).card;
  const beats = (c) => {
    const a = effSuit(c, trump), b = effSuit(winCard, trump);
    if (a === trump && b !== trump) return true;
    if (a === b) return str(c) > str(winCard);
    return false;
  };
  const left = (s.sitting === null ? 4 : 3) - s.trick.length - 1;                          // players still to play after me
  const partnerWinning = winSeat === partner;
  const winners = legal.filter(beats);
  if (partnerWinning) {
    if (left === 0 || str(winCard) >= 29 || (winCard[0] === "A" && !isTrump(winCard) && !s.trick.some((t) => isTrump(t.card)))) return low(legal);
    if (!winners.length) return low(legal);
    return low(legal);
  }
  if (winners.length) {
    const cheap = low(winners);
    // do not waste a bower on a trick that is already won cheaply by an off-suit card unless it is needed
    return cheap;
  }
  return low(legal);
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const seat = seatOf(s, who);
  ensure(seat >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "bid1" || s.phase === "bid2") {
    ensure(seat === s.turn, "Not their turn.");
    reduce(s, botBid(s, seat, rng), c);
  } else if (s.phase === "discard") {
    ensure(seat === s.dealer, "Not their turn.");
    reduce(s, { type: "discard", card: botDiscard(s, seat) }, c);
  } else if (s.phase === "play") {
    ensure(seat === s.turn, "Not their turn.");
    reduce(s, { type: "play", card: botPlay(s, seat, rng) }, c);
  } else if (s.phase === "scoring") reduce(s, { type: "next" }, c);
  else throw new EngineError("Nothing to play.");
}
