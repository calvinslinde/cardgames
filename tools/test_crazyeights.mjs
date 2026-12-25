// node tools/test_crazyeights.mjs: matching, wild eights, drawing rules, twists, scoring, blocked rounds and the computer, for the Crazy Eights engine.
import * as C from '../js/engines/crazyeights.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const mk = (n = 3, opts = {}, seed = 1) => C.init(['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'].slice(0, n), { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a, extra = {}) => { C.reduce(s, a, { who, rng: seeded(5), now: 1000, local: true, ...extra }); rt(s); };
const total = (s) => s.hands.reduce((a, h) => a + h.length, 0) + s.stock.length + s.pile.length;

{
  const s2 = mk(2), s4 = mk(4), s6 = mk(6);
  check('hands: seven cards with two players, five with more; one card starts the pile; 52 cards in all', s2.hands.every((h) => h.length === 7) && s4.hands.every((h) => h.length === 5) && s6.hands.every((h) => h.length === 5) && [s2, s4, s6].every((s) => s.pile.length === 1 && total(s) === 52));
  let eight = 0; for (let g = 1; g < 200; g++) if (C.topCard(mk(3, {}, g))[0] === '8') eight++;
  check('an eight never starts the pile (200 deals)', eight === 0);
  check('play starts left of the dealer', s4.turn === (s4.dealer + 1) % 4 && C.actor(s4) === s4.players[s4.turn].name);
  check('sanitize', C.sanitize({ target: 7, draw: 'x' }).target === 100 && C.sanitize({ target: 0, draw: 'three', twists: true }).draw === 'three' && C.sanitize({ twists: true }).twists === true);
  throws('one player cannot start', () => C.init(['Ann'], {}, { rng: seeded(1) }), 'two to six');
  const v = C.view(s4, 'Ann');
  check("a view hides other hands and the stock", v.hands === null && !('stock' in v) && !('pile' in v) && v.myHand.length === 5 && v.stockCount === s4.stock.length && v.top === C.topCard(s4));
  check('scoring values: eight 50, face cards and ten 10, ace 1, others their number', C.cardPoints('8H') === 50 && C.cardPoints('KS') === 10 && C.cardPoints('TD') === 10 && C.cardPoints('AC') === 1 && C.cardPoints('5H') === 5);
}
{
  // matching and wild eights
  const s = mk(3, {}, 2);
  s.hands = [['5H', '9S', '8C', 'KD'], ['2H', '3C'], ['4D', '6C']]; s.pile = ['5S']; s.suit = 'S'; s.stock = ['7D', '7H', '2D', '2C', '3D']; s.turn = 0; s.dir = 1;
  throws('a card that matches neither suit nor rank is refused', () => act(s, 'Ann', { type: 'play', card: 'KD' }), "doesn't match");
  throws('another player cannot play out of turn', () => act(s, 'Bo', { type: 'play', card: '2H' }), "Ann's turn");
  throws('a card not in the hand is refused', () => act(s, 'Ann', { type: 'play', card: 'AS' }), 'not in your hand');
  throws('an eight needs a suit', () => act(s, 'Ann', { type: 'play', card: '8C' }), 'Choose a suit');
  throws('a drawing while holding a playable card is refused', () => act(s, 'Ann', { type: 'draw' }), 'can play');
  act(s, 'Ann', { type: 'play', card: '5H' });
  check('matching the rank changes the suit', s.suit === 'H' && C.topCard(s) === '5H' && s.turn === 1);
  act(s, 'Bo', { type: 'play', card: '2H' });
  check('matching the suit works', s.suit === 'H' && s.turn === 2);
  act(s, 'Cy', { type: 'draw' });
  check('with nothing to play, draw until a card fits: 3D does not, 2C matches the two of hearts', s.hands[2].includes('2C') && s.last.draw === 2 && s.turn === 2 && s.stock.length === 3, [s.hands[2], s.last, s.stock]);
  act(s, 'Cy', { type: 'play', card: '2C' });
  check('and then it is played, and the next player is up', C.topCard(s) === '2C' && s.suit === 'C' && s.turn === 0);
  const t = mk(3, {}, 3);
  t.hands = [['8C', '9S'], ['2H', '3C'], ['4D', '6C']]; t.pile = ['5S']; t.suit = 'S'; t.stock = ['7D']; t.turn = 0;
  act(t, 'Ann', { type: 'play', card: '8C', suit: 'D' });
  check('a played eight sets the suit that comes next, whatever the eight\'s own suit', t.suit === 'D' && C.topCard(t) === '8C' && t.turn === 1);
  throws('after the eight, only that suit (or an eight) fits', () => act(t, 'Bo', { type: 'play', card: '2H' }), "doesn't match");
}
{
  // drawing rules
  for (const [rule, expect] of [['three', 3], ['one', 1]]) {
    const s = mk(2, { draw: rule }, 4);
    s.hands = [['3C', '4C'], ['9S', 'KC']]; s.pile = ['5S']; s.suit = 'S'; s.stock = ['7S', 'KD', 'QD', 'JD', 'TD']; s.turn = 0;
    act(s, 'Ann', { type: 'draw' });
    check(`draw rule "${rule}": takes up to ${expect} and passes the turn when nothing fits`, s.hands[0].length === 2 + expect && s.last.draw === expect && s.last.passed && s.turn === 1, [s.hands[0], s.last, s.turn]);
  }
  const u = mk(2, { draw: 'three' }, 4);
  u.hands = [['3C', '4C'], ['9S', 'KC']]; u.pile = ['5S']; u.suit = 'S'; u.stock = ['QD', '7S', 'TD']; u.turn = 0;
  act(u, 'Ann', { type: 'draw' });
  check('drawing stops as soon as a card fits and the turn stays to play it', u.hands[0].length === 4 && u.hands[0].includes('7S') && !u.hands[0].includes('QD') && u.turn === 0 && u.stock.length === 1, [u.hands[0], u.turn, u.stock]);
  // the stock runs out: the pile (but its top card) is shuffled back
  const r = mk(2, {}, 5);
  r.hands = [['3C', '4C'], ['9S', 'KC']]; r.pile = ['2D', '2C', '3H', '4H', '5S']; r.suit = 'S'; r.stock = []; r.turn = 0;
  act(r, 'Ann', { type: 'draw' });
  check('an empty stock is refilled from the pile, keeping the top card', C.topCard(r) === '5S' && r.pile.length === 1 && r.hands[0].length > 2, [r.pile, r.stock, r.hands]);
  check('...and the cards are all still there', total(r) === 9);
}
{
  // scoring
  const s = mk(3, { target: 100 }, 6);
  s.hands = [['5H'], ['8D', 'KS'], ['AC', '9D']]; s.pile = ['4H']; s.suit = 'H'; s.stock = ['2S']; s.turn = 0;
  act(s, 'Ann', { type: 'play', card: '5H' });
  check('going out scores the points left in everyone else\'s hands (8 = 50, K = 10, A = 1, 9 = 9)', s.phase === 'scoring' && s.summary.gain === 70 && s.scores.join() === '70,0,0' && s.summary.winner === 0, s.summary);
  check('the deal passes on, and the summary lists every hand total', s.summary.totals.join() === '0,60,10');
  act(s, 'Bo', { type: 'next' });
  check('Next round deals again', s.phase === 'play' && s.hands.every((h) => h.length === 5) && s.round === 1 && total(s) === 52);
  const t = mk(2, { target: 100 }, 7); t.scores = [95, 40];
  t.hands = [['5H'], ['8D']]; t.pile = ['4H']; t.suit = 'H'; t.stock = ['2S']; t.turn = 0;
  act(t, 'Ann', { type: 'play', card: '5H' });
  check('reaching the target ends the game', t.phase === 'done' && t.winner === 0 && t.scores[0] === 145);
  const o = mk(2, { target: 0 }, 8);
  o.hands = [['5H'], ['9D']]; o.pile = ['4H']; o.suit = 'H'; o.stock = ['2S']; o.turn = 0;
  act(o, 'Ann', { type: 'play', card: '5H' });
  check('"one hand" ends after the first round', o.phase === 'done' && o.winner === 0 && o.scores[0] === 9);
  const q = mk(2, {}, 9); q.phase = 'scoring'; q.deadline = 5000;
  C.reduce(q, { type: 'timeout' }, { who: null, now: 4000, rng: seeded(1) }); rt(q);
  check('the score screen waits for its deadline...', q.phase === 'scoring');
  C.reduce(q, { type: 'timeout' }, { who: null, now: 6000, rng: seeded(1) }); rt(q);
  check('...then deals', q.phase === 'play');
}
{
  // blocked round: the last card is drawn and nobody can play
  const mkB = (hands, stock) => { const s = mk(3, { target: 100 }, 10); s.hands = hands; s.pile = ['5S']; s.suit = 'S'; s.stock = stock; s.turn = 0; return s; };
  const s = mkB([['3C'], ['QD', 'KC'], ['JD', 'TC']], ['7D']);
  act(s, 'Ann', { type: 'draw' });
  check('the last card is drawn, everybody passes in turn, and the round is blocked: the lowest hand (10) wins the difference (20 + 20 - 10)', s.phase === 'scoring' && s.summary.blocked && s.summary.winner === 0 && s.summary.gain === 30 && s.scores[0] === 30, s.summary);
  const t = mkB([['3C'], ['QD'], ['JD', 'TC']], ['7D']);
  act(t, 'Ann', { type: 'draw' });
  check('level lowest hands in a blocked round: nobody scores and the game goes on', t.phase === 'scoring' && t.summary.winner === null && t.scores.every((x) => x === 0), t.summary);
  const u = mkB([['3C'], ['QD', '5D'], ['JD', 'TC']], ['7D']);
  act(u, 'Ann', { type: 'draw' });
  check('a player who can still play is not passed over: Bo can play a five, so the round goes on with Bo to move', u.phase === 'play' && u.turn === 1 && u.last.draw === 1, [u.phase, u.turn, u.last]);
}
{
  // twists
  const mkT = (n, hands, top, suit, stock = ['2S', '3S', '4S', '6S', '7S', '9S']) => { const s = mk(n, { twists: true }, 11); s.hands = hands; s.pile = [top]; s.suit = suit; s.stock = stock; s.turn = 0; s.dir = 1; return s; };
  const a = mkT(3, [['QH', '3C'], ['4D', '5D'], ['6D', '7D']], '5H', 'H');
  act(a, 'Ann', { type: 'play', card: 'QH' });
  check('a queen skips the next player', a.turn === 2 && a.last.skip === 1, [a.turn, a.last]);
  const b = mkT(3, [['AH', '3C'], ['4D', '5D'], ['6D', '7D']], '5H', 'H');
  act(b, 'Ann', { type: 'play', card: 'AH' });
  check('an ace reverses the direction: the player on the other side is next, and play goes that way from now on', b.turn === 2 && b.dir === -1 && b.last.reverse, [b.turn, b.dir]);
  b.hands[2] = ['AH' === 'x' ? 'x' : '4H', '7D']; act(b, 'Cy', { type: 'play', card: '4H' });
  check('...so after Cy it is Bo, not Ann', b.turn === 1);
  const c = mkT(3, [['2H', '3C'], ['4D', '5D'], ['6D', '7D']], '5H', 'H');
  act(c, 'Ann', { type: 'play', card: '2H' });
  check('a two: the next player draws two cards and loses their turn', c.hands[1].length === 4 && c.turn === 2 && c.last.penalty.seat === 1 && c.last.penalty.n === 2 && c.stock.length === 4, [c.hands[1], c.turn, c.last]);
  const d = mkT(2, [['QH', '3C', '9D'], ['4D', '5D']], '5H', 'H');
  act(d, 'Ann', { type: 'play', card: 'QH' });
  check('two players: a queen means you play again', d.turn === 0);
  const e = mkT(2, [['AH', '3C', '9D'], ['4D', '5D']], '5H', 'H');
  act(e, 'Ann', { type: 'play', card: 'AH' });
  check('two players: an ace is a skip too', e.turn === 0);
  const f = mkT(2, [['2H', '3C', '9D'], ['4D', '5D']], '5H', 'H');
  act(f, 'Ann', { type: 'play', card: '2H' });
  check('two players: a two makes the other draw two and you go again', f.turn === 0 && f.hands[1].length === 4);
  const g = mk(3, { twists: false }, 12);
  g.hands = [['QH', '3C'], ['4D', '5D'], ['6D', '7D']]; g.pile = ['5H']; g.suit = 'H'; g.stock = ['2S']; g.turn = 0;
  act(g, 'Ann', { type: 'play', card: 'QH' });
  check('with twists off a queen is an ordinary card', g.turn === 1 && g.dir === 1);
  const h = mkT(3, [['2H'], ['4D', '5D'], ['6D', '7D']], '5H', 'H');
  act(h, 'Ann', { type: 'play', card: '2H' });
  check('going out with a two ends the round and the penalty is not dealt', h.phase === 'scoring' && h.hands[1].length === 2);
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function game(chooser, seed, n, opts = {}) {
  const rng = seeded(seed);
  const names = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo'].slice(0, n);
  const s = C.init(names, opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (s.phase !== 'done' && steps++ < 20000) {
    if (s.phase === 'scoring') { C.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const seat = s.turn;
    const a = chooser(s, seat, rng);
    try { C.reduce(s, a, { who: names[seat], rng, now: 1000, local: true }); } catch (e) { bad = e.message + ' ' + JSON.stringify(a); break; }
    rt(s);
    if (total(s) !== 52) { bad = 'card count ' + total(s); break; }
  }
  return { s, bad, steps };
}
const random = (s, seat, rng) => {
  const l = C.legalPlays(s.hands[seat], C.topCard(s), s.suit);
  if (!l.length) return { type: 'draw' };
  const c = l[Math.floor(rng() * l.length)];
  return C.isEight(c) ? { type: 'play', card: c, suit: 'SHDC'[Math.floor(rng() * 4)] } : { type: 'play', card: c };
};
const comp = (s, seat, rng) => C.botMove(s, seat, rng);
{
  let bad = [], fin = 0, n = 0;
  for (let g = 0; g < 60; g++) {
    const players = 2 + (g % 5);
    const opts = { target: [0, 100, 200][g % 3], draw: ['until', 'three', 'one'][g % 3], twists: g % 2 === 0 };
    const r = game(random, 100 + g, players, opts); n++;
    if (r.bad) bad.push(r.bad); else if (r.s.phase === 'done') fin++;
  }
  check('60 games of random legal moves (2 to 6 players, every option) finish and never lose a card', bad.length === 0 && fin === n, { bad: bad.slice(0, 2), fin });
  let bad2 = [], fin2 = 0;
  for (let g = 0; g < 40; g++) { const r = game(comp, 300 + g, 2 + (g % 5), { target: 100, twists: g % 2 === 1, draw: ['until', 'three', 'one'][g % 3] }); if (r.bad) bad2.push(r.bad); else if (r.s.phase === 'done') fin2++; }
  check('40 games of computers against each other finish without a refused move', bad2.length === 0 && fin2 === 40, { bad2: bad2.slice(0, 2), fin2 });
  for (const tw of [false, true]) {
    let w = 0, N = 100;
    for (let g = 0; g < N; g++) { const side = g % 2; const r = game((s, seat, rng) => (seat === side ? comp(s, seat, rng) : random(s, seat, rng)), 700 + g, 2, { target: 100, twists: tw }); if (r.s.winner === side) w++; }
    check(`a computer against a random player wins ${w} of ${N} games to 100 (twists ${tw ? 'on' : 'off'}; chance would be 50)`, w >= 58, w);
  }
  const t = mk(4, {}, 20); let k = 0;
  while (t.phase !== 'done' && k++ < 10000) { C.autoplay(t, C.pending(t)[0] || 'Ann', { rng: seeded(k), now: 1000, local: true }); rt(t); }
  check('autoplay plays every phase to the end of the game', t.phase === 'done' && t.winner >= 0);
}

done('crazyeights');
