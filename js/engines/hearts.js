// Hearts rules engine. No DOM, no network: runs in the browser (pass and play, computers) and in the room server.
//
// Four players, 13 cards each. Every hand starts with three cards passed to the left, the right, across, then none, over and over.
// Whoever holds the two of clubs leads it. Follow suit if you can. Hearts cannot be led until a heart (or the queen of spades) has been
// played, and nobody can play a point card on the first trick unless they have nothing else. Whoever takes a trick keeps its cards and
// leads the next. Every heart is 1 point and the queen of spades is 13, so a hand is worth 26 points and LOW is good. Take all 26 and you
// "shoot the moon": you score 0 and everyone else gets 26. The game ends when someone reaches the target, and the lowest score wins.
// Option: the jack of diamonds is worth -10 to whoever takes it.
import { EngineError, ensure } from "./core.js";
import { SUIT_NAMES, rankOf, suitOf, shuffled, sortHand, without, hasAll, cardName } from "./cards52.js";

export const meta = { id: "hearts", title: "Hearts", min: 4, max: 4, onlineMin: 1, fill: 4, bots: true };
export const NEXT_HAND_MS = 40000;                 // online: the score screen waits this long for someone to tap Continue

export const defaults = { target: 100, passing: true, jd: false };
export function sanitize(o = {}) {
  const t = Number(o.target);
  return { target: [50, 100, 150].includes(t) ? t : 100, passing: o.passing !== false, jd: !!o.jd };
}

export const POINTS_PER_HAND = 26;
export const pointValue = (c, jd) => (c[1] === "H" ? 1 : c === "QS" ? 13 : jd && c === "JD" ? -10 : 0);
const isPointCard = (c) => c[1] === "H" || c === "QS";          // what the first trick must not carry
const DIRS = ["left", "right", "across", "none"];
const OFFSET = { left: 1, right: 3, across: 2 };

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 4, "Hearts is for four players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  const s = {
    game: "hearts", target: o.target, passing: o.passing, jd: o.jd,
    players: players.map((name) => ({ name, bot: bots.includes(name) })),
    scores: [0, 0, 0, 0], handNo: 0, history: [],
    phase: "play", hands: [], pass: [null, null, null, null], received: [[], [], [], []], passDir: "none",
    turn: 0, trick: [], trickNo: 0, taken: [[], [], [], []], broken: false, lastTrick: null,
    summary: null, deadline: null, winner: null, seq: 0,
  };
  deal(s, ctx.rng || Math.random);
  return s;
}

function deal(s, rng) {
  const deck = shuffled(rng);
  s.hands = [0, 1, 2, 3].map((i) => sortHand(deck.slice(i * 13, i * 13 + 13)));
  s.pass = [null, null, null, null];
  s.received = [[], [], [], []];
  s.taken = [[], [], [], []];
  s.trick = []; s.trickNo = 0; s.broken = false; s.lastTrick = null; s.summary = null; s.deadline = null;
  s.passDir = s.passing ? DIRS[s.handNo % 4] : "none";
  if (s.passDir === "none") beginPlay(s); else s.phase = "pass";
  s.seq++;
}

function beginPlay(s) {
  s.phase = "play";
  s.turn = s.hands.findIndex((h) => h.includes("2C"));
  s.trick = [];
}

function exchange(s) {
  const off = OFFSET[s.passDir];
  const out = s.pass.map((p) => p.slice());
  for (let i = 0; i < 4; i++) s.received[(i + off) % 4] = out[i].slice();
  for (let i = 0; i < 4; i++) s.hands[i] = sortHand(without(s.hands[i], out[i]).concat(s.received[i]));
  s.pass = [null, null, null, null];
}

export const actor = (s) => {
  if (s.phase === "play") return s.players[s.turn].name;
  if (s.phase === "pass") { const p = s.players.find((pl, i) => !s.pass[i] && !pl.bot); return p ? p.name : null; }
  return null;
};
export const pending = (s) => {
  if (s.phase === "play") return [s.players[s.turn].name];
  if (s.phase === "pass") return s.players.filter((_, i) => !s.pass[i]).map((p) => p.name);
  return [];
};
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "scoring" ? s.deadline : null);

export function standings(s) {
  return s.players.map((p, i) => ({ name: p.name, score: s.scores[i], seat: i })).sort((a, b) => a.score - b.score || a.seat - b.seat).map(({ name, score }) => ({ name, score }));
}

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s };
  delete v.hands; delete v.pass; delete v.received;
  v.counts = s.hands.map((h) => h.length);
  v.passed = s.pass.map((p) => !!p);
  v.myHand = i >= 0 ? s.hands[i].slice() : null;
  v.myPass = i >= 0 && s.pass[i] ? s.pass[i].slice() : null;
  v.myReceived = i >= 0 ? s.received[i].slice() : [];
  v.me = i;
  return v;
}

// Which cards may be played now? `hand` is the player's cards, `trick` the cards already on the table ([{ seat, card }]).
export function legalPlays(hand, trick, { broken = false, first = false } = {}) {
  if (!hand.length) return [];
  if (!trick.length) {
    if (first) return hand.includes("2C") ? ["2C"] : hand.slice();
    if (broken) return hand.slice();
    const safe = hand.filter((c) => c[1] !== "H");
    return safe.length ? safe : hand.slice();
  }
  const lead = suitOf(trick[0].card);
  const follow = hand.filter((c) => c[1] === lead);
  if (follow.length) return follow;
  if (first) { const clean = hand.filter((c) => !isPointCard(c)); return clean.length ? clean : hand.slice(); }
  return hand.slice();
}

// Why a card cannot be played right now (works on the engine's state or on a player's view of it).
export function refusal(s, hand) {
  if (!s.trick.length) {
    if (s.trickNo === 0) return "Lead the two of clubs.";
    return "Hearts can't be led until a heart has been played.";
  }
  const lead = suitOf(s.trick[0].card);
  if (hand.some((c) => c[1] === lead)) return `Follow suit: play a ${SUIT_NAMES[lead].replace(/s$/, "")}.`;
  if (s.trickNo === 0) return "No hearts or the queen of spades on the first trick.";
  return "You can't play that card.";
}

function trickWinner(trick) {
  const lead = suitOf(trick[0].card);
  let w = trick[0];
  for (const t of trick) if (suitOf(t.card) === lead && rankOf(t.card) > rankOf(w.card)) w = t;
  return w.seat;
}

function finishTrick(s, ctx) {
  const winner = trickWinner(s.trick);
  s.lastTrick = { cards: s.trick.map((t) => ({ seat: t.seat, card: t.card })), winner };
  for (const t of s.trick) if (pointValue(t.card, s.jd) !== 0) s.taken[winner].push(t.card);
  s.trickNo++;
  s.trick = [];
  s.turn = winner;
  if (s.trickNo === 13) endHand(s, ctx);
}

// Scores for one hand from the point cards each player took. Shooting the moon: all thirteen hearts and the queen of spades.
export function scoreHand(taken, jd = false) {
  const points = taken.map((cards) => cards.reduce((a, c) => a + pointValue(c, jd), 0));
  const moon = taken.findIndex((cards) => cards.includes("QS") && cards.filter((c) => c[1] === "H").length === 13);
  const gain = moon >= 0 ? points.map((_, i) => (i === moon ? 0 : POINTS_PER_HAND)) : points.slice();
  return { points, gain, moon: moon >= 0 ? moon : null };
}

function endHand(s, ctx) {
  const r = scoreHand(s.taken, s.jd);
  s.scores = s.scores.map((v, i) => v + r.gain[i]);
  s.history.push(r.gain);
  s.summary = { points: r.points, gain: r.gain, moon: r.moon, scores: s.scores.slice(), hand: s.handNo + 1 };
  s.handNo++;
  const low = Math.min(...s.scores);
  if (Math.max(...s.scores) >= s.target && s.scores.filter((v) => v === low).length === 1) {
    s.phase = "done";
    s.winner = s.players[s.scores.indexOf(low)].name;
    s.deadline = null;
  } else {
    s.phase = "scoring";
    s.deadline = ctx.now && !ctx.local ? ctx.now + NEXT_HAND_MS : null;       // one phone: the scores stay until someone taps Continue
  }
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "pass": {
      ensure(s.phase === "pass", "Nobody is passing cards right now.");
      const i = seatOf(s, ctx.who);
      ensure(i >= 0, "You are not at this table.");
      ensure(!s.pass[i], "You already passed your cards.");
      const cards = a.cards;
      ensure(Array.isArray(cards) && cards.length === 3, "Pass exactly three cards.");
      ensure(hasAll(s.hands[i], cards), "Pass three different cards from your hand.");
      s.pass[i] = cards.slice();
      if (s.pass.every(Boolean)) { exchange(s); beginPlay(s); }
      s.seq++;
      return;
    }

    case "play": {
      ensure(s.phase === "play", "No card can be played right now.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      const card = a.card;
      ensure(typeof card === "string" && s.hands[i].includes(card), "That card is not in your hand.");
      const legal = legalPlays(s.hands[i], s.trick, { broken: s.broken, first: s.trickNo === 0 });
      ensure(legal.includes(card), refusal(s, s.hands[i]));
      s.hands[i] = s.hands[i].filter((c) => c !== card);
      s.trick.push({ seat: i, card });
      s.received[i] = [];
      if (card[1] === "H" || card === "QS") s.broken = true;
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

// ── The computer player (also plays for someone who dropped) ────────────────────────────────────────────────────
// It only uses what a player at the table can see: its own hand, the cards on the table and the point cards already taken.

function suitCounts(hand) { const n = { S: 0, H: 0, D: 0, C: 0 }; for (const c of hand) n[c[1]]++; return n; }

export function botPass(hand) {
  const n = suitCounts(hand);
  const hasQS = hand.includes("QS");
  const score = (c) => {
    const r = rankOf(c), su = c[1];
    let v = r;
    if (c === "QS") v += n.S >= 5 ? -4 : 40;                               // the queen is only safe with plenty of low spades under her
    else if (su === "S" && r >= 13) v += n.S >= 5 || hasQS ? 0 : 22;       // the ace and king of spades attract the queen
    else if (su === "S") v -= 3;
    if (su === "H" && r >= 10) v += n.H >= 6 ? 0 : 9;                      // high hearts take the points late
    if (su === "H" && r < 10) v -= 2;
    if ((su === "C" || su === "D") && n[su] <= 3) v += 9 - n[su] * 2;      // a short suit becomes a void
    if (c === "2C") v -= 1;
    return v;
  };
  return hand.slice().sort((x, y) => score(y) - score(x)).slice(0, 3);
}

function pointsInTrick(trick, jd) { return trick.reduce((a, t) => a + pointValue(t.card, jd), 0); }

export function botPlay(s, seat, rng = Math.random) {
  const hand = s.hands[seat];
  const legal = legalPlays(hand, s.trick, { broken: s.broken, first: s.trickNo === 0 });
  if (legal.length === 1) return legal[0];
  const pick = (cards, key, lowest = true) => {            // the best card by `key`, a random one among equals
    let best = null, bestV = null;
    for (const c of cards) {
      const v = key(c) + rng() * 0.01;
      if (best === null || (lowest ? v < bestV : v > bestV)) { best = c; bestV = v; }
    }
    return best;
  };
  const qsGone = s.taken.some((t) => t.includes("QS")) || s.trick.some((t) => t.card === "QS");
  const hasQS = hand.includes("QS");
  const spadesLow = hand.filter((c) => c[1] === "S" && rankOf(c) < 12).length;
  const allPoints = s.taken.reduce((a, t) => a + t.filter((c) => c[1] === "H" || c === "QS").length, 0);
  // someone is running away with every point so far: take a trick with a point card in it to stop the moon
  const runaway = s.taken.findIndex((t, j) => j !== seat && allPoints >= 8 && t.filter((c) => c[1] === "H" || c === "QS").length === allPoints);

  if (!s.trick.length) {                                                    // leading
    return pick(legal, (c) => {
      const r = rankOf(c);
      let v = r;
      if (c[1] === "H") v += 8;
      if (c[1] === "S") {
        if (hasQS && spadesLow < 3) v += 14;
        else if (!qsGone && !hasQS && r < 12) v -= 3;                      // low spades flush the queen out of someone else's hand
        else if (!qsGone && r >= 13) v += 16;
      }
      if (c === "QS") v += 30;
      return v;
    });
  }

  const lead = suitOf(s.trick[0].card);
  const follows = legal.every((c) => c[1] === lead);
  if (follows) {
    let top = s.trick.filter((t) => suitOf(t.card) === lead).reduce((m, t) => Math.max(m, rankOf(t.card)), 0);
    const last = s.trick.length === 3;
    const pts = pointsInTrick(s.trick, s.jd);
    if (runaway >= 0 && pts > 0) {
      const over = legal.filter((c) => rankOf(c) > top);
      if (over.length) return pick(over, (c) => rankOf(c));
    }
    const under = legal.filter((c) => rankOf(c) < top);
    if (under.length) return pick(under, (c) => rankOf(c), false);          // duck with the highest card that still loses
    // every card wins the trick (unless someone behind plays higher)
    if (last) {
      const safe = legal.filter((c) => c !== "QS");
      return pick(safe.length ? safe : legal, (c) => rankOf(c), pts === 0);   // nothing in it: shed the highest; points in it: take them with the lowest
    }
    const safe = legal.filter((c) => c !== "QS");
    return pick(safe.length ? safe : legal, (c) => rankOf(c));
  }

  // out of the suit that was led: get rid of the cards that hurt
  const trickWinSeat = (() => { const l = suitOf(s.trick[0].card); let w = s.trick[0]; for (const t of s.trick) if (suitOf(t.card) === l && rankOf(t.card) > rankOf(w.card)) w = t; return w.seat; })();
  if (legal.includes("QS")) return "QS";
  if (s.jd && legal.includes("JD") && trickWinSeat === seat) return "JD";
  return pick(legal, (c) => {
    const r = rankOf(c);
    let v = r;
    if (c[1] === "H") v += 20;                                              // hearts first: they are points for whoever wins this trick
    if (c === "AS" || c === "KS") v += hasQS ? 0 : 12;
    if (s.jd && c === "JD") v -= 30;
    return v;
  }, false);
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const seat = seatOf(s, who);
  ensure(seat >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "pass") {
    ensure(!s.pass[seat], "Already passed.");
    reduce(s, { type: "pass", cards: botPass(s.hands[seat]) }, c);
  } else if (s.phase === "play") {
    ensure(seat === s.turn, "Not their turn.");
    reduce(s, { type: "play", card: botPlay(s, seat, rng) }, c);
  } else if (s.phase === "scoring") {
    reduce(s, { type: "next" }, c);
  } else throw new EngineError("Nothing to play.");
}

export const cardLabel = cardName;
