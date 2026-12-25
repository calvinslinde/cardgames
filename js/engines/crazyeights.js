// Crazy Eights rules engine. Two to six players. No DOM, no network: runs in the browser and in the room server.
//
// Everyone is dealt a hand (7 cards with two players, 5 with more) and one card is turned up to start the pile. On your turn play a card that matches the
// suit or the rank of the top card, or play any eight (it is wild: you name the suit that comes next). If you have nothing to play you draw from the stock.
// First out wins the round and scores the points left in everyone else's hands: an eight counts 50, a king, queen, jack or ten 10, an ace 1, the rest their
// number. If the stock runs out and nobody can play, the round is blocked and the lowest hand wins the difference.
// Two house options: how many cards you draw when stuck (until one fits, three, or one), and "twists": a queen skips the next player, an ace reverses the
// direction, a two makes the next player draw two and miss their turn.
import { EngineError, ensure, shuffle } from "./core.js";
import { SUITS, SUIT_NAMES, rankOf, shuffled, sortHand, cardName } from "./cards52.js";

export const meta = { id: "crazyeights", title: "Crazy Eights", min: 2, max: 6, onlineMin: 2, bots: true };
export const NEXT_MS = 45000;
export const defaults = { target: 100, draw: "until", twists: false };
export function sanitize(o = {}) {
  const t = Number(o.target);
  return { target: [0, 100, 200].includes(t) ? t : 100, draw: ["until", "three", "one"].includes(o.draw) ? o.draw : "until", twists: o.twists === true || o.twists === "true" };
}

export const handSize = (n) => (n === 2 ? 7 : 5);
export const cardPoints = (c) => (c[0] === "8" ? 50 : "TJQK".includes(c[0]) ? 10 : c[0] === "A" ? 1 : Number(c[0]));
export const isEight = (c) => c[0] === "8";
export const playable = (card, top, suit) => card[0] === "8" || card[1] === suit || card[0] === top[0];
export const legalPlays = (hand, top, suit) => hand.filter((c) => playable(c, top, suit));
export const topCard = (s) => s.pile[s.pile.length - 1];

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);
const mod = (a, n) => ((a % n) + n) % n;
const canDraw = (s) => s.stock.length > 0 || s.pile.length > 1;

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= 2 && players.length <= 6, "Crazy Eights is for two to six players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const rng = ctx.rng || Math.random;
  const s = {
    game: "crazyeights", target: o.target, drawRule: o.draw, twists: o.twists,
    players: players.map((name) => ({ name, bot: bots.includes(name) })),
    scores: players.map(() => 0), round: 0, dealer: Math.floor(rng() * players.length), phase: "play",
    hands: [], stock: [], pile: [], suit: "S", turn: 0, dir: 1, passes: 0, last: null, summary: null, deadline: null, winner: null, seq: 0,
  };
  deal(s, rng);
  return s;
}

function deal(s, rng) {
  const n = s.players.length, k = handSize(n);
  const deck = shuffled(rng);
  s.hands = s.players.map((_, i) => sortHand(deck.slice(i * k, (i + 1) * k)));
  const stock = deck.slice(n * k);
  let idx = stock.length - 1;
  while (idx > 0 && isEight(stock[idx])) idx--;               // an eight never starts the pile
  const [start] = stock.splice(idx, 1);
  s.stock = stock; s.pile = [start]; s.suit = start[1];
  s.dir = 1; s.turn = mod(s.dealer + 1, n); s.passes = 0; s.last = null; s.summary = null; s.deadline = null; s.phase = "play";
  s.seq++;
}

export const actor = (s) => (s.phase === "play" ? s.players[s.turn].name : null);
export const pending = (s) => (s.phase === "play" ? [s.players[s.turn].name] : []);
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "scoring" ? s.deadline : null);
export function standings(s) { return s.players.map((p, i) => ({ name: p.name, score: s.scores[i], seat: i })).sort((a, b) => b.score - a.score || a.seat - b.seat).map(({ name, score }) => ({ name, score })); }

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s, me: i };
  v.counts = s.hands.map((h) => h.length);
  v.stockCount = s.stock.length;
  v.top = topCard(s);
  v.pileCount = s.pile.length;
  v.myHand = i >= 0 ? s.hands[i].slice() : null;
  const reveal = s.phase === "scoring" || s.phase === "done";
  v.hands = reveal ? s.hands : null;
  delete v.stock; delete v.pile;
  return v;
}

export function refusal(v, card) {
  if (card && card[0] === "8") return "An eight can always be played.";
  return `That card doesn't match: play a ${SUIT_NAMES[v.suit].replace(/s$/, "")} or a ${v.top ? v.top[0] === "T" ? "10" : v.top[0] : ""}, or an eight.`;
}

function takeStock(s, rng) {
  if (!s.stock.length && s.pile.length > 1) { const keep = s.pile.pop(); s.stock = shuffle(s.pile, rng); s.pile = [keep]; }
  return s.stock.length ? s.stock.pop() : null;
}

// A player who cannot play and cannot draw (the stock is gone) passes without being asked. If everyone does in a row the round is blocked.
function skipStuck(s, ctx) {
  let guard = 0;
  while (s.phase === "play" && guard++ <= s.players.length) {
    if (legalPlays(s.hands[s.turn], topCard(s), s.suit).length) return;
    if (canDraw(s)) return;
    s.passes++;
    s.last = { seat: s.turn, pass: true };
    if (s.passes >= s.players.length) { endRound(s, null, true, ctx); return; }
    s.turn = mod(s.turn + s.dir, s.players.length);
  }
}

function endRound(s, winner, blocked, ctx) {
  const totals = s.hands.map((h) => h.reduce((a, c) => a + cardPoints(c), 0));
  let win = winner, gain = 0;
  if (blocked) {
    const low = Math.min(...totals);
    const lows = totals.map((t, i) => (t === low ? i : -1)).filter((i) => i >= 0);
    win = lows.length === 1 ? lows[0] : null;
    if (win !== null) gain = totals.reduce((a, t, i) => (i === win ? a : a + t), 0) - low;
  } else gain = totals.reduce((a, t, i) => (i === winner ? a : a + t), 0);
  if (win !== null) s.scores[win] += gain;
  s.summary = { round: s.round + 1, winner: win, blocked: !!blocked, gain, totals, scores: s.scores.slice() };
  s.round++;
  s.dealer = mod(s.dealer + 1, s.players.length);
  const top = Math.max(...s.scores);
  const leaders = s.scores.filter((x) => x === top).length;
  const finished = s.target === 0 ? win !== null : top >= s.target && leaders === 1;
  if (finished) { s.phase = "done"; s.winner = s.target === 0 ? win : s.scores.indexOf(top); s.deadline = null; }
  else { s.phase = "scoring"; s.deadline = ctx && ctx.now && !ctx.local ? ctx.now + NEXT_MS : null; }
}

export function reduce(s, a, ctx) {
  const n = s.players.length;
  switch (a && a.type) {
    case "play": {
      ensure(s.phase === "play", "No card can be played right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const card = a.card;
      ensure(typeof card === "string" && s.hands[i].includes(card), "That card is not in your hand.");
      ensure(playable(card, topCard(s), s.suit), refusal({ suit: s.suit, top: topCard(s) }, card));
      let suit = card[1];
      if (isEight(card)) { ensure(SUITS.includes(a.suit), "Choose a suit for the eight."); suit = a.suit; }
      s.hands[i] = s.hands[i].filter((c) => c !== card);
      s.pile.push(card); s.suit = suit; s.passes = 0;
      s.last = { seat: i, card, suit };
      if (!s.hands[i].length) { endRound(s, i, false, ctx); s.seq++; return; }
      let steps = 1;
      if (s.twists) {
        if (card[0] === "Q") { steps = 2; s.last.skip = mod(i + s.dir, n); }
        else if (card[0] === "A") { s.dir = -s.dir; s.last.reverse = true; if (n === 2) steps = 2; }
        else if (card[0] === "2") {
          const victim = mod(i + s.dir, n);
          let got = 0;
          for (let k = 0; k < 2; k++) { const c = takeStock(s, ctx.rng || Math.random); if (c) { s.hands[victim].push(c); got++; } }
          s.hands[victim] = sortHand(s.hands[victim]);
          s.last.penalty = { seat: victim, n: got };
          steps = 2;
        }
      }
      s.turn = mod(i + s.dir * steps, n);
      skipStuck(s, ctx);
      s.seq++;
      return;
    }
    case "draw": {
      ensure(s.phase === "play", "Nothing to draw for.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      ensure(!legalPlays(s.hands[i], topCard(s), s.suit).length, "You have a card you can play.");
      ensure(canDraw(s), "There is nothing left to draw.");
      const limit = s.drawRule === "one" ? 1 : s.drawRule === "three" ? 3 : Infinity;
      let got = 0;
      while (got < limit && canDraw(s)) {
        const c = takeStock(s, ctx.rng || Math.random);
        if (!c) break;
        s.hands[i].push(c); got++;
        if (playable(c, topCard(s), s.suit)) break;
      }
      s.hands[i] = sortHand(s.hands[i]);
      s.passes = 0;
      s.last = { seat: i, draw: got };
      if (!legalPlays(s.hands[i], topCard(s), s.suit).length) { s.last.passed = true; s.turn = mod(i + s.dir, n); skipStuck(s, ctx); }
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
      if (s.phase === "scoring" && s.deadline && ctx.now >= s.deadline) deal(s, ctx.rng || Math.random);
      return;
    }
    default: throw new EngineError("Unknown action.");
  }
}

// ── The computer ────────────────────────────────────────────────────────────────────────────────────────────────
// Play the card that leaves the best hand: get rid of heavy cards, keep the eights for when they are needed, and steer the pile toward the suit I hold most of.
export function botMove(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const legal = legalPlays(hand, topCard(s), s.suit);
  if (!legal.length) return { type: "draw" };
  const n = s.players.length;
  const next = mod(seat + s.dir, n);
  const nextCount = s.hands[next].length;
  let best = null;
  for (const card of legal) {
    const rest = hand.filter((c) => c !== card);
    const count = { S: 0, H: 0, D: 0, C: 0 };
    for (const c of rest) if (!isEight(c)) count[c[1]]++;
    let suit = card[1];
    if (isEight(card)) {                                                      // name the suit I hold most of (ties: random)
      const top = Math.max(...SUITS.split("").map((x) => count[x]));
      const pick = SUITS.split("").filter((x) => count[x] === top);
      suit = pick[Math.floor(rng() * pick.length)];
    }
    let v = cardPoints(card) * (isEight(card) ? 0 : 0.35) + count[suit] * 1.1;
    if (isEight(card)) v += rest.length <= 2 ? 6 : rest.some((c) => !isEight(c) && playable(c, card, suit)) ? -5 : -1.5;
    if (s.twists && nextCount <= 3 && (card[0] === "Q" || card[0] === "2" || (card[0] === "A" && n > 2))) v += 3;
    v += (rng() - 0.5) * 0.6;
    if (!best || v > best.v) best = { v, card, suit };
  }
  return isEight(best.card) ? { type: "play", card: best.card, suit: best.suit } : { type: "play", card: best.card };
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const seat = seatOf(s, who);
  ensure(seat >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "scoring") { reduce(s, { type: "next" }, c); return; }
  ensure(s.phase === "play" && seat === s.turn, "Not their turn.");
  reduce(s, botMove(s, seat, rng), c);
}
