// node tools/test_ohhell.mjs: the plan of rounds, the dealer's forbidden bid, following suit, trump, scoring, and the computer, for the Oh Hell engine.
import * as O from '../js/engines/ohhell.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo', 'Cy', 'Di'];
const mk = (opts = {}, seed = 1) => O.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a, extra = {}) => { O.reduce(s, a, { who, rng: seeded(5), now: 1000, local: true, ...extra }); rt(s); };

{
  check('the plan goes up to the most cards and back down: 1 to 7 and 6 to 1 is 13 rounds', JSON.stringify(O.planFor(7)) === JSON.stringify([1, 2, 3, 4, 5, 6, 7, 6, 5, 4, 3, 2, 1]) && O.planFor(5).length === 9 && O.planFor(10).length === 19);
  const s = mk();
  check('round one: one card each and a turned-up card that names trump', s.hands.every((h) => h.length === 1) && /^[2-9TJQKA][SHDC]$/.test(s.turnUp) && s.trump === s.turnUp[1] && s.phase === 'bid');
  check('bidding starts left of the dealer', s.turn === (s.dealer + 1) % 4 && O.actor(s) === NAMES[s.turn]);
  check('sanitize', O.sanitize({ most: 3 }).most === 7 && O.sanitize({ most: 10 }).most === 10);
}
{
  // bidding: the dealer cannot make the bids add up to the tricks
  const s = mk({}, 3);
  s.round = 2; s.plan = O.planFor(7);
  const k = O.cardsThisRound(s);       // 3 cards
  for (let q = 0; q < 4; q++) { s.hands[q] = ['2C', '3C', '4C']; }
  s.turn = (s.dealer + 1) % 4; s.bids = [null, null, null, null];
  throws('a bid over the number of cards is refused', () => act(s, NAMES[s.turn], { type: 'bid', bid: 4 }), '0 to 3');
  const order = [1, 2, 3, 4].map((x) => (s.dealer + x) % 4);
  act(s, NAMES[order[0]], { type: 'bid', bid: 1 });
  act(s, NAMES[order[1]], { type: 'bid', bid: 1 });
  act(s, NAMES[order[2]], { type: 'bid', bid: 0 });
  check('the dealer is told the one bid they cannot make: 3 minus 2 = 1', O.forbiddenBid(s) === 1 && O.view(s, NAMES[s.dealer]).forbidden === 1 && O.view(s, NAMES[order[0]]).forbidden === 1);
  throws('and may not make it', () => act(s, NAMES[s.dealer], { type: 'bid', bid: 1 }), "can't bid 1");
  act(s, NAMES[s.dealer], { type: 'bid', bid: 2 });
  check('after the dealer, the play starts with the player left of the dealer', s.phase === 'play' && s.turn === (s.dealer + 1) % 4 && s.bids.reduce((a, b) => a + b, 0) === 4);
}
{
  // a hand of play: follow suit, trump beats, scoring
  const s = mk({}, 4);
  s.round = 1; s.plan = O.planFor(7); s.trump = 'S'; s.turnUp = '2S'; s.phase = 'play'; s.dealer = 3; s.turn = 0; s.trickNo = 0; s.trick = []; s.tricks = [0, 0, 0, 0];
  s.bids = [1, 1, 0, 1];
  s.hands = [['AH', '2D'], ['3S', '4H'], ['KH', '5C'], ['5H', '6D']];
  act(s, 'Ann', { type: 'play', card: 'AH' });
  throws('a player holding the suit must follow it', () => act(s, 'Bo', { type: 'play', card: '3S' }), 'follow suit');
  act(s, 'Bo', { type: 'play', card: '4H' }); act(s, 'Cy', { type: 'play', card: 'KH' }); act(s, 'Di', { type: 'play', card: '5H' });
  check('the highest card of the suit led wins and leads next', s.lastTrick.winner === 0 && s.turn === 0 && s.tricks[0] === 1);
  act(s, 'Ann', { type: 'play', card: '2D' }); act(s, 'Bo', { type: 'play', card: '3S' }); act(s, 'Cy', { type: 'play', card: '5C' }); act(s, 'Di', { type: 'play', card: '6D' });
  check('a trump beats the suit led; the round ends after the last trick', s.lastTrick.winner === 1 && s.phase === 'scoring' && s.summary.tricks.join() === '1,1,0,0', s.summary);
  check('exactly the bid scores 10 plus the bid, otherwise nothing', s.summary.gain.join() === '11,11,10,0' && s.scores.join() === '11,11,10,0', s.summary);
  check('the deal moves on and Continue starts the next round with more cards', s.dealer === 0);
  act(s, 'Cy', { type: 'next' });
  check('round 3 has three cards each', s.phase === 'bid' && s.hands.every((h) => h.length === 3) && s.round === 2);
  const t = mk({}, 5); t.phase = 'scoring'; t.deadline = 5000; 
  O.reduce(t, { type: 'timeout' }, { who: null, now: 4000, rng: seeded(1) }); rt(t);
  check('the score screen waits for its deadline', t.phase === 'scoring');
  O.reduce(t, { type: 'timeout' }, { who: null, now: 6000, rng: seeded(1) }); rt(t);
  check('and then deals', t.phase === 'bid');
  check('roundScore', O.roundScore(2, 2) === 12 && O.roundScore(0, 0) === 10 && O.roundScore(3, 1) === 0);
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function game(chooser, seed, most) {
  const rng = seeded(seed);
  const s = O.init(NAMES, { most }, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (s.phase !== 'done' && steps++ < 20000) {
    if (s.phase === 'scoring') { O.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const seat = s.turn;
    const a = chooser(s, seat, rng);
    try { O.reduce(s, a, { who: NAMES[seat], rng, now: 1000, local: true }); } catch (e) { bad = e.message + ' ' + JSON.stringify(a); break; }
    rt(s);
    if (s.phase === 'play') {
      const n = s.hands.reduce((x, h) => x + h.length, 0) + s.trick.length + 4 * s.trickNo;
      if (n !== 4 * O.cardsThisRound(s)) { bad = 'card count ' + n; break; }
    }
  }
  return { s, bad };
}
const random = (s, seat, rng) => {
  if (s.phase === 'bid') { const f = O.forbiddenBid(s); const opts = Array.from({ length: O.cardsThisRound(s) + 1 }, (_, i) => i).filter((x) => x !== f); return { type: 'bid', bid: opts[Math.floor(rng() * opts.length)] }; }
  const l = O.legalPlays(s.hands[seat], s.trick); return { type: 'play', card: l[Math.floor(rng() * l.length)] };
};
{
  let bad = [], fin = 0;
  for (let g = 0; g < 30; g++) { const r = game(random, 100 + g, [5, 7, 10][g % 3]); if (r.bad) bad.push(r.bad); else if (r.s.phase === 'done') fin++; }
  check('30 games of random legal choices (5, 7 and 10 cards at most) finish and never lose a card', bad.length === 0 && fin === 30, { bad: bad.slice(0, 2), fin });
  const comp = (s, seat, rng) => (s.phase === 'bid' ? { type: 'bid', bid: O.botBid(s, seat, rng) } : { type: 'play', card: O.botPlay(s, seat, rng) });
  let exact = 0, total = 0, illegal = [];
  for (let g = 0; g < 20; g++) { const r = game(comp, 300 + g, 7); if (r.bad) illegal.push(r.bad); else for (const h of r.s.history) for (let i = 0; i < 4; i++) { total++; if (h.bids[i] === h.tricks[i]) exact++; } }
  check(`four computers play 20 whole games without a refused move and make their bid ${(100 * exact / total).toFixed(0)}% of the time`, illegal.length === 0 && exact / total > 0.3 && exact / total < 0.8, { illegal: illegal.slice(0, 1), exact, total });
  let w = 0, n = 0, pts = [0, 0];
  for (let g = 0; g < 30; g++) { const side = g % 4; const r = game((s, seat, rng) => (seat === side ? comp(s, seat, rng) : random(s, seat, rng)), 500 + g, 7); n++; if (r.s.winner === side) w++; pts[0] += r.s.scores[side]; pts[1] += r.s.scores.reduce((a, b, i) => (i === side ? a : a + b), 0) / 3; }
  check(`one computer against three random players wins ${w} of ${n} (25% would be chance) and scores ${(pts[0] / n).toFixed(0)} against ${(pts[1] / n).toFixed(0)}`, w / n > 0.6 && pts[0] > pts[1] * 1.5, { w, n, pts });
  const t = mk({ most: 5 }, 7); let k = 0;
  while (t.phase !== 'done' && k++ < 10000) { O.autoplay(t, O.pending(t)[0] || 'Ann', { rng: seeded(k), now: 1000, local: true }); rt(t); }
  check('autoplay plays every phase to the end of the game', t.phase === 'done' && t.history.length === 9);
  const v = O.view(mk({}, 9), 'Ann');
  check('a view hides the others\' cards', !('hands' in v) && v.myHand.length === 1 && v.counts.join() === '1,1,1,1');
}

done('ohhell');
