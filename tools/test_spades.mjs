// node tools/test_spades.mjs: rules, scoring and fuzz tests for the Spades engine, and a check that the computer plays better than chance.
import * as S from '../js/engines/spades.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo', 'Cy', 'Di'];        // join order; seats are Ann(0), Cy(1), Bo(2), Di(3), so Ann and Bo are partners
const SEATS = ['Ann', 'Cy', 'Bo', 'Di'];
const rng0 = seeded(11);
const fresh = (opts = {}, seed = 1) => S.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a, extra = {}) => { S.reduce(s, a, { who, rng: seeded(5), now: 1000, local: true, ...extra }); rt(s); };

// ── set-up ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh();
  check('the first two people to sit down are partners (seats 0 and 2)', s.players.map((p) => p.name).join() === 'Ann,Cy,Bo,Di' && S.teamOf(0) === S.teamOf(2) && S.partnerOf(0) === 2);
  check('13 cards each, 52 different cards', s.hands.every((h) => h.length === 13) && new Set([].concat(...s.hands)).size === 52);
  check('bidding starts with the player left of the dealer', s.phase === 'bid' && s.turn === (s.dealer + 1) % 4 && S.actor(s) === SEATS[s.turn] && S.pending(s).length === 1);
  throws('three players cannot start', () => S.init(['a', 'b', 'c'], {}, {}), 'four');
  const withBots = S.init(NAMES, { bots: ['Cy', 'Di'] }, { rng: seeded(3) });
  check('computers are flagged by seat', withBots.players.map((p) => p.bot).join() === 'false,true,false,true');
  check('sanitize keeps only sensible options', JSON.stringify(S.sanitize({ target: 5, nil: 0 })) === JSON.stringify({ target: 500, nil: true }) && S.sanitize({ target: 300 }).target === 300);
}

// ── bidding ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh({}, 2);
  const first = s.turn;
  throws('only the player whose turn it is can bid', () => act(s, SEATS[(first + 1) % 4], { type: 'bid', bid: 3 }), 'turn');
  throws('a bid must be 0 to 13', () => act(s, SEATS[first], { type: 'bid', bid: 14 }), '0 to 13');
  throws('no fractions', () => act(s, SEATS[first], { type: 'bid', bid: 2.5 }), '0 to 13');
  throws('no playing during the bidding', () => act(s, SEATS[first], { type: 'play', card: s.hands[first][0] }), 'no card');
  for (let k = 0; k < 4; k++) act(s, SEATS[s.turn], { type: 'bid', bid: 3 });
  check('after the fourth bid the play begins, led by the player left of the dealer', s.phase === 'play' && s.turn === (s.dealer + 1) % 4 && s.bids.every((b) => b === 3));
  const t = fresh({ nil: false }, 3);
  throws('with Nil switched off a bid of 0 is refused', () => act(t, SEATS[t.turn], { type: 'bid', bid: 0 }), 'nil');
}

// ── legal plays and tricks ─────────────────────────────────────────────────────────────────────────────────────
{
  const L = S.legalPlays;
  check('follow the suit led', L(['3H', '9H', 'KS', '4C'], [{ seat: 0, card: '7H' }]).join() === '3H,9H');
  check('void in the suit: anything, including a spade', L(['KS', '4C'], [{ seat: 0, card: '7H' }]).join() === 'KS,4C');
  check('spades cannot be led before they are broken', L(['KS', '4C', '9D'], []).join() === '4C,9D');
  check('only spades in hand: they may be led', L(['KS', '2S'], []).join() === 'KS,2S');
  check('once broken, spades may be led', L(['KS', '4C'], [], { broken: true }).join() === 'KS,4C');
}
{
  // hand-built play: a spade beats a higher card of the suit led, and a spade played on a heart breaks spades
  const s = fresh({}, 4);
  s.phase = 'play'; s.dealer = 3; s.turn = 0; s.trick = []; s.trickNo = 0; s.tricks = [0, 0, 0, 0]; s.broken = false; s.bids = [3, 3, 3, 3];
  s.hands = [['AH', '2C', '3C'], ['9S', '9C', '4C'], ['KH', '5C', '6C'], ['QH', '7C', '8C']];
  act(s, 'Ann', { type: 'play', card: 'AH' }); act(s, 'Cy', { type: 'play', card: '9S' }); act(s, 'Bo', { type: 'play', card: 'KH' }); act(s, 'Di', { type: 'play', card: 'QH' });
  check('a spade takes a trick that has none, whatever the ace of the suit led', s.lastTrick.winner === 1 && s.turn === 1 && s.tricks[1] === 1);
  check('a spade played on another suit breaks spades', s.broken === true);
  throws('Cy must lead; Ann cannot', () => act(s, 'Ann', { type: 'play', card: '2C' }), 'turn');
}

// ── scoring ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const T = (bids, tricks, team = 0) => S.scoreTeam(team, bids, tricks);
  let r = T([3, 0, 2, 0], [3, 0, 3, 0]);
  check('a contract made: 10 a trick bid plus a point for each bag', r.points === 51 && r.bags === 1, r);
  r = T([4, 0, 3, 0], [3, 0, 3, 0]);
  check('a contract missed: minus 10 a trick bid', r.points === -70 && r.bags === 0, r);
  r = T([0, 0, 4, 0], [0, 0, 4, 0]);
  check('a Nil that takes nothing is +100, and the partner scores their own bid', r.points === 140, r);
  r = T([0, 0, 4, 0], [2, 0, 4, 0]);
  check('a Nil that fails is -100 and its tricks are bags', r.points === 40 - 100 && r.bags === 2, r);
  r = T([0, 0, 0, 0], [0, 0, 0, 0]);
  check('both partners Nil, both make it: +200', r.points === 200, r);
  r = T([0, 0, 0, 0], [1, 0, 0, 0]);
  check('both Nil, one fails: +100 -100', r.points === 0 && r.bags === 1, r);
  r = T([0, 5, 0, 2], [0, 4, 0, 5], 1);
  check('the other partnership is scored from its own seats', r.points === 72 && r.bags === 2 && r.contract === 7 && r.made === 9, r);
  r = T([4, 0, 0, 0], [3, 0, 2, 0]);
  check('a Nil partner\'s tricks do not count towards the bid', r.points === -40 + (2 === 0 ? 100 : -100), r);
}
{
  // ten bags cost 100
  const s = fresh({ target: 750 }, 8);
  s.phase = 'play'; s.dealer = 3; s.turn = 0; s.trick = []; s.trickNo = 12; s.broken = true;
  s.bids = [2, 3, 2, 3]; s.tricks = [5, 3, 2, 2]; s.bags = [8, 0]; s.scores = [100, 100];
  s.hands = [['2C'], ['3C'], ['4C'], ['5C']];
  for (const n of ['Ann', 'Cy', 'Bo', 'Di']) act(s, n, { type: 'play', card: s.hands[SEATS.indexOf(n)][0] });
  // team 0 bid 4, took 7 + 0 (Ann 5, Bo 2) -> 40 + 3 bags -> 8 + 3 = 11 bags -> one penalty
  check('crossing ten bags costs 100 and keeps the change', s.phase === 'scoring' && s.summary.gain[0] === 43 - 100 && s.bags[0] === 1, { g: s.summary.gain, b: s.bags });
  check('the score screen has a deadline online (and not on one phone)', s.deadline === null);
}
{
  // winning: to the target, ties play on, -200 loses
  const mk = (scores, bids, tricks) => {
    const s = fresh({ target: 300 }, 9);
    s.phase = 'play'; s.dealer = 3; s.turn = 0; s.trick = []; s.trickNo = 12; s.broken = true;
    s.bids = bids; s.tricks = tricks; s.scores = scores; s.bags = [0, 0];
    s.hands = [['2C'], ['3C'], ['4C'], ['5C']];
    for (const n of ['Ann', 'Cy', 'Bo', 'Di']) act(s, n, { type: 'play', card: s.hands[SEATS.indexOf(n)][0] });
    return s;
  };
  let s = mk([270, 100], [4, 2, 3, 2], [4, 2, 3, 2]);
  check('reaching the target wins the game', s.phase === 'done' && s.winner === 0 && S.isDone(s), s.scores);
  s = mk([290, 285], [3, 3, 2, 3], [3, 3, 3, 3]);
  check('both partnerships past the target: the higher score wins', s.phase === 'done' && s.winner === 1 && s.scores.join() === '341,346', s.scores);
  s = mk([-150, 50], [6, 2, 6, 2], [2, 2, 2, 2]);
  check('a partnership that falls to -200 has lost', s.phase === 'done' && s.winner === 1, s.scores);
  check('standings list the winning partnership first', S.standings(s).slice(0, 2).every((r) => r.score === s.scores[1]));
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function randomChoice(s, rng) {
  if (s.phase === 'bid') return [SEATS[s.turn], { type: 'bid', bid: (s.nil ? 0 : 1) + Math.floor(rng() * 4) }];
  const legal = S.legalPlays(s.hands[s.turn], s.trick, { broken: s.broken });
  return [SEATS[s.turn], { type: 'play', card: legal[Math.floor(rng() * legal.length)] }];
}
function playGame(opts, chooser, seed) {
  const rng = seeded(seed);
  const s = S.init(NAMES, opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (!S.isDone(s) && steps++ < 60000) {
    if (s.phase === 'scoring') { H_check(s); S.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const [who, a] = chooser(s, rng);
    try { S.reduce(s, a, { who, rng, now: 1000, local: true }); } catch (e) { bad = 'refused: ' + e.message + ' ' + JSON.stringify(a); break; }
    rt(s);
    if (s.phase === 'play') {
      const n = s.hands.reduce((x, h) => x + h.length, 0) + s.trick.length + 4 * s.trickNo;
      if (n !== 52) { bad = 'card count ' + n; break; }
    }
  }
  return { s, steps, bad };
}
let handsChecked = 0;
function H_check(s) { if (s.tricks.reduce((a, b) => a + b, 0) === 13) handsChecked++; }
{
  let ok = 0, problems = [];
  for (let g = 0; g < 50; g++) {
    const r = playGame({ target: g % 2 ? 300 : 500, nil: g % 4 !== 0 }, randomChoice, 100 + g);
    if (r.bad) problems.push(`game ${g}: ${r.bad}`); else if (S.isDone(r.s)) ok++; else problems.push(`game ${g}: not finished after ${r.steps} steps, scores ${r.s.scores}`);
  }
  check('50 random games finish, every card is accounted for, every hand has 13 tricks', ok === 50 && problems.length === 0 && handsChecked > 100, { ok, problems: problems.slice(0, 3), handsChecked });
}

// ── the computer ───────────────────────────────────────────────────────────────────────────────────────────────
function botTeamGame(seed, botSeats) {
  const rng = seeded(seed);
  const s = S.init(NAMES, { target: 300 }, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (!S.isDone(s) && steps++ < 8000) {
    if (s.phase === 'scoring') { S.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const seat = s.turn;
    try {
      if (botSeats.includes(seat)) S.autoplay(s, SEATS[seat], { rng, now: 1000, local: true });
      else { const [w, a] = randomChoice(s, rng); S.reduce(s, a, { who: w, rng, now: 1000, local: true }); }
    } catch (e) { bad = e.message; break; }
    rt(s);
  }
  return { s, bad };
}
{
  let errs = [], fin = 0;
  for (let g = 0; g < 30; g++) { const r = botTeamGame(300 + g, [0, 1, 2, 3]); if (r.bad) errs.push(r.bad); else if (S.isDone(r.s)) fin++; }
  check('four computers play 30 whole games without a refused move', fin === 30 && errs.length === 0, errs.slice(0, 2));
  let wins = 0, diff = 0, total = 0;
  for (let g = 0; g < 60; g++) {
    const r = botTeamGame(500 + g, [0, 2]);              // the computer's partnership against two players choosing at random
    if (r.bad) { errs.push(r.bad); continue; }
    total++; if (r.s.winner === 0) wins++; diff += r.s.scores[0] - r.s.scores[1];
  }
  check(`a computer partnership beats random play ${wins} games out of ${total} (average margin ${(diff / total).toFixed(0)})`, wins / total > 0.9, { wins, total });
}
{
  const s = S.init(NAMES, {}, { rng: seeded(77), now: 1000, local: true });
  let n = 0, ok = true;
  while (!S.isDone(s) && n++ < 4000 && ok) {
    try { S.autoplay(s, S.pending(s)[0] || 'Ann', { rng: rng0, now: 1000, local: true }); } catch (e) { ok = false; console.log('autoplay threw', e.message, s.phase); }
    rt(s);
  }
  check('autoplay works in every phase (bid, play, score screen) until the game is over', ok && S.isDone(s), { n, phase: s.phase });
  const v = S.view(s, 'Ann');
  check('a view hides everyone else\'s cards', !('hands' in v) && Array.isArray(v.counts));
  const f = fresh({}, 99);
  check('a stranger or spectator sees no hand', S.view(f, null).myHand === null && S.view(f, 'Zed').me === -1 && S.view(f, 'Ann').myHand.length === 13);
}

done('spades');
