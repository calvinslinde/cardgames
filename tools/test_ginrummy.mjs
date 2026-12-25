// node tools/test_ginrummy.mjs: melds, knocking, lay-offs, scoring and whole games for the Gin Rummy engine, and the computer against chance.
import * as G from '../js/engines/ginrummy.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo'];
const fresh = (opts = {}, seed = 1) => G.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a, extra = {}) => { G.reduce(s, a, { who, rng: seeded(5), now: 1000, local: true, ...extra }); rt(s); };
const ALL = []; for (const r of '23456789TJQKA') for (const su of 'SHDC') ALL.push(r + su);

// ── melds ──────────────────────────────────────────────────────────────────────────────────────────────────────
{
  let r = G.bestArrangement(['AS', '2S', '3S', '4H', '5H', '6H', '7H', '9C', '9D', '9H']);
  check('ten cards in melds are gin: a run of three, a run of four and a set', r.value === 0 && r.melds.length === 3, r);
  r = G.bestArrangement(['5H', '6H', '7H', '7C', '7D', '2S', 'KS', 'KD', '9C', '3D']);
  check('with the seven in a run or a set, the arrangement that leaves less is chosen (the set: 45, not the run: 48)', r.value === 45 && r.melds.length === 1 && r.melds[0].every((c) => c[0] === '7'), r);
  r = G.bestArrangement(['QS', 'KS', 'AS', '4D', '9C']);
  check('the ace is low only: queen, king, ace is not a run', r.melds.length === 0 && r.value === 10 + 10 + 1 + 4 + 9, r);
  r = G.bestArrangement(['AS', '2S', '3S', '4S', 'KD']);
  check('a run of four is one meld', r.melds.length === 1 && r.melds[0].length === 4 && r.value === 10, r);
  r = G.bestArrangement(['9C', '9D', '9H', '9S', '2C']);
  check('four of a kind is one set', r.melds.length === 1 && r.melds[0].length === 4 && r.value === 2, r);
  r = G.bestArrangement(['9C', '9D', '9H', '8C', '7C', '6C']);
  check('a set of nines and the run 6-7-8 of clubs together use every card', r.value === 0 && r.melds.length === 2, r);
  r = G.bestArrangement(['9C', '9D', '9H', '8C', '7C']);
  check('the nine of clubs can be in the set or the run, not both: the set leaves 15, the run 18', r.value === 15 && r.melds.length === 1, r);
  check('card values: ace 1, face cards and tens 10', G.cardValue('AS') === 1 && G.cardValue('KD') === 10 && G.cardValue('TC') === 10 && G.cardValue('7H') === 7 && G.cardValue('JC') === 10);
}
{
  const set3 = ['7C', '7D', '7H'];
  check('a fourth card joins a set of three', G.fitsMeld('7S', set3) && !G.fitsMeld('7C', set3) && !G.fitsMeld('8S', set3));
  check('a set of four takes nothing more', !G.fitsMeld('7S', ['7C', '7D', '7H', '7S']));
  const run = ['4H', '5H', '6H'];
  check('a run grows at either end, in its own suit', G.fitsMeld('3H', run) && G.fitsMeld('7H', run) && !G.fitsMeld('8H', run) && !G.fitsMeld('7S', run));
  check('the ace joins a run only at the low end', G.fitsMeld('AH', ['2H', '3H', '4H']) && !G.fitsMeld('AH', ['QH', 'KH', 'JH']) && G.fitsMeld('KH', ['TH', 'JH', 'QH']));
  const l = G.layOff([['4H', '5H', '6H'], ['9C', '9D', '9S']], ['7H', '8H', '9H', 'KD']);
  check('lay-offs chain: the 7, 8 and 9 of hearts go on, the king stays', l.left.join() === 'KD' && l.laid.length === 3, l);
}

// ── the first moves of a hand ──────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh({}, 3);
  check('ten cards each, one card face up, thirty-one in the stock, 52 in all', s.hands.every((h) => h.length === 10) && s.discard.length === 1 && s.stock.length === 31 && new Set([].concat(...s.hands, s.stock, s.discard)).size === 52);
  const first = s.turn;
  check('the player who did not deal is offered the first card', first === 1 - s.dealer && G.actor(s) === NAMES[first] && s.phase === 'first');
  throws('the other player cannot answer for them', () => act(s, NAMES[1 - first], { type: 'pass' }), 'turn');
  throws('no drawing before the offer is settled', () => act(s, NAMES[first], { type: 'draw', from: 'stock' }), 'time to draw');
  act(s, NAMES[first], { type: 'pass' });
  check('a pass offers the card to the dealer', s.turn === s.dealer && s.phase === 'first');
  act(s, NAMES[s.dealer], { type: 'pass' });
  check('both passed: the first player draws, and must draw from the stock', s.phase === 'draw' && s.turn === first && s.mustStock === true);
  throws('taking the passed card is refused', () => act(s, NAMES[first], { type: 'draw', from: 'discard' }), 'stock');
  act(s, NAMES[first], { type: 'draw', from: 'stock' });
  check('drawing makes eleven cards, and a discard is due', s.hands[first].length === 11 && s.phase === 'discard' && s.stock.length === 30);
  throws('knocking with a hand full of deadwood is refused', () => act(s, NAMES[first], { type: 'knock', card: s.hands[first][0] }), 'deadwood');
  const c = s.hands[first][5];
  act(s, NAMES[first], { type: 'discard', card: c });
  check('discarding puts the card on the pile and passes the turn', s.discard[s.discard.length - 1] === c && s.turn === s.dealer && s.phase === 'draw' && s.hands[first].length === 10);
}
{
  const s = fresh({}, 4);
  const first = s.turn, up = s.discard[0];
  act(s, NAMES[first], { type: 'take' });
  check('taking the first card gives eleven cards', s.hands[first].length === 11 && s.hands[first].includes(up) && s.discard.length === 0);
  throws('you cannot throw back the card you took from the pile', () => act(s, NAMES[first], { type: 'discard', card: up }), 'throw back');
  act(s, NAMES[first], { type: 'discard', card: s.hands[first].find((x) => x !== up) });
  const t = s.discard[s.discard.length - 1];
  act(s, NAMES[s.turn], { type: 'draw', from: 'discard' });
  check('drawing from the pile takes the card just thrown', s.taken === t && s.hands[1 - first].includes(t) && s.discard.length === 0);
}

// ── knocking and scoring: hands set up by hand ─────────────────────────────────────────────────────────────────
function setup(h0, h1, extra = {}) {
  const s = fresh({}, 9);
  const used = new Set([...h0, ...h1]);
  const rest = ALL.filter((c) => !used.has(c));
  s.hands = [h0.slice(), h1.slice()]; s.stock = rest.slice(0, 30); s.discard = [rest[30]];
  s.phase = 'discard'; s.turn = 0; s.taken = null; s.mustStock = false; s.dealer = 1; s.offered = 0;
  Object.assign(s, extra);
  return s;
}
const ANN_KNOCK = ['AS', '2S', '3S', '5H', '6H', '7H', '8H', '4D', '3C', '2C', 'KS'];          // after throwing the king: two runs, and 4+3+2 = 9 of deadwood
{
  const s = setup(['AS', '2S', '3S', '5H', '6H', '7H', '8H', '9C', '9D', '9S', 'KC'], ['AD', '2D', '4C', '5C', 'JH', 'QS', 'KD', '6S', '8D', '3H']);
  act(s, 'Ann', { type: 'knock', card: 'KC' });
  check('all ten cards melded is gin: 25 plus the other player\'s deadwood, and no lay-offs', s.show.kind === 'gin' && s.show.winner === 0 && s.scores[0] === 25 + 59 && s.show.laid.length === 0, s.show);
  check('the hand moves to the score screen', s.phase === 'scoring' && s.handNo === 1 && s.handsWon[0] === 1);
}
{
  const s = setup(ANN_KNOCK, ['AD', '2D', 'JH', 'QS', 'KD', '6S', '8D', 'TC', '9H', '4S']);
  throws('you cannot knock holding the king: with it the deadwood is too high only if you keep it', () => act(s, 'Ann', { type: 'knock', card: '4D' }), 'deadwood');
  act(s, 'Ann', { type: 'knock', card: 'KS' });
  check('knocking with 9 against more: the difference after lay-offs, 70 - 4 - 9 - 9 = 48', s.show.kind === 'knock' && s.show.winner === 0 && s.show.knockerValue === 9 && s.show.otherValue === 57 && s.scores[0] === 48 && s.scores[1] === 0, s.show);
  check('the other player\'s 4 of spades and 9 of hearts were laid onto the runs', s.show.laid.length === 2 && s.show.laid.map((l) => l.card).sort().join() === '4S,9H', s.show.laid);
}
{
  const s = setup(ANN_KNOCK, ['3D', '4D', '5D', '7C', '7S', '7H', 'TS', 'TC', 'TH', '2C']);
  act(s, 'Ann', { type: 'knock', card: 'KS' });
  check('an undercut: the other player has less deadwood and scores the difference plus 25', s.show.kind === 'undercut' && s.show.winner === 1 && s.scores[1] === 9 - 2 + 25 && s.scores[0] === 0, s.show);
}
{
  const s = setup(['AS', '2S', '3S', '5H', '6H', '7H', '8H', '9C', '9D', '9S', 'KC'], ['AD', '2D', '4C', '5C', 'JH', 'QS', 'KD', '6S', '8D', '3H'], { stock: ['KH', 'QH'] });
  act(s, 'Ann', { type: 'discard', card: 'KC' });
  check('when the stock is down to two cards and nobody went out, the hand is a draw: no points', s.show.kind === 'draw' && s.scores.join() === '0,0' && s.phase === 'scoring', s.show);
}
{
  // the end of a game and the score screen
  const s = setup(ANN_KNOCK, ['AD', '2D', 'JH', 'QS', 'KD', '6S', '8D', 'TC', '9H', '4S']);
  s.scores = [60, 20]; s.target = 100;
  act(s, 'Ann', { type: 'knock', card: 'KS' });
  check('reaching the target ends the game and the leader wins', s.phase === 'done' && s.winner === 0 && G.isDone(s) && s.scores[0] === 108, s.scores);
  check('standings list the winner first', G.standings(s)[0].name === 'Ann');
  const t = setup(ANN_KNOCK, ['AD', '2D', 'JH', 'QS', 'KD', '6S', '8D', 'TC', '9H', '4S']);
  act(t, 'Ann', { type: 'knock', card: 'KS' }, { local: false, now: 5000 });
  check('online, the score screen has a deadline', t.phase === 'scoring' && t.deadline === 5000 + G.NEXT_HAND_MS && G.deadline(t) === t.deadline);
  G.reduce(t, { type: 'timeout' }, { who: null, now: 5100 }); rt(t);
  check('an early timeout changes nothing', t.phase === 'scoring');
  G.reduce(t, { type: 'timeout' }, { who: null, now: 5000 + G.NEXT_HAND_MS + 1, rng: seeded(2) }); rt(t);
  check('after the deadline the next hand is dealt, and the deal has passed to the other player', t.phase === 'first' && t.handNo === 1 && t.hands.every((h) => h.length === 10) && t.dealer === 0);
  const u = setup(ANN_KNOCK, ['AD', '2D', 'JH', 'QS', 'KD', '6S', '8D', 'TC', '9H', '4S']);
  act(u, 'Ann', { type: 'knock', card: 'KS' });
  act(u, 'Bo', { type: 'next' });
  check('Continue deals the next hand', u.phase === 'first' && u.handNo === 1);
}

// ── whole games with random legal moves ────────────────────────────────────────────────────────────────────────
function randomMove(s, rng) {
  const seat = s.turn;
  if (s.phase === 'first') return [seat, { type: rng() < 0.4 ? 'take' : 'pass' }];
  if (s.phase === 'draw') return [seat, { type: 'draw', from: !s.mustStock && s.discard.length && rng() < 0.4 ? 'discard' : 'stock' }];
  const hand = s.hands[seat].filter((c) => c !== s.taken);
  const card = hand[Math.floor(rng() * hand.length)];
  const rest = s.hands[seat].filter((c) => c !== card);
  if (G.deadwoodOf(rest) <= 10 && rng() < 0.6) return [seat, { type: 'knock', card }];
  return [seat, { type: 'discard', card }];
}
function playGame(opts, chooser, seed) {
  const rng = seeded(seed);
  const s = G.init(NAMES, opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (!G.isDone(s) && steps++ < 20000) {
    if (s.phase === 'scoring') { G.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const [seat, a] = chooser(s, rng);
    try { G.reduce(s, a, { who: NAMES[seat], rng, now: 1000, local: true }); } catch (e) { bad = 'refused: ' + e.message + ' ' + JSON.stringify(a) + ' ' + s.phase; break; }
    rt(s);
    if (s.phase !== 'scoring' && s.phase !== 'done') {
      const n = s.hands[0].length + s.hands[1].length + s.stock.length + s.discard.length;
      if (n !== 52) { bad = 'card count ' + n + ' in ' + s.phase; break; }
    }
  }
  return { s, steps, bad };
}
{
  let ok = 0, problems = [], hands = 0;
  for (let g = 0; g < 60; g++) {
    const r = playGame({ target: 50 }, randomMove, 100 + g);
    if (r.bad) problems.push(`game ${g}: ${r.bad}`); else if (G.isDone(r.s)) { ok++; hands += r.s.handNo; }      // (players choosing at random often run the stock out, so a few games stay level for a very long time)
  }
  check('60 games of random legal moves are never refused, no card is ever lost or duplicated, and most reach a winner', problems.length === 0 && ok >= 40, { ok, problems: problems.slice(0, 3) });
}

// ── the computer ───────────────────────────────────────────────────────────────────────────────────────────────
function botGame(seed, botSeats) {
  const rng = seeded(seed);
  const s = G.init(NAMES, { target: 100 }, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (!G.isDone(s) && steps++ < 20000) {
    if (s.phase === 'scoring') { G.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const seat = s.turn;
    try {
      if (botSeats.includes(seat)) G.autoplay(s, NAMES[seat], { rng, now: 1000, local: true });
      else { const [, a] = randomMove(s, rng); G.reduce(s, a, { who: NAMES[seat], rng, now: 1000, local: true }); }
    } catch (e) { bad = e.message + ' ' + s.phase; break; }
    rt(s);
  }
  return { s, bad };
}
{
  let errs = [], fin = 0, knocks = 0, gins = 0, draws = 0, hands = 0;
  for (let g = 0; g < 30; g++) {
    const r = botGame(300 + g, [0, 1]);
    if (r.bad) errs.push(r.bad); else if (G.isDone(r.s)) fin++;
    for (const _ of r.s.history) hands++;
  }
  check('two computers play 30 whole games without a refused move', fin === 30 && errs.length === 0, errs.slice(0, 2));
  let wins = 0, total = 0;
  for (let g = 0; g < 60; g++) { const r = botGame(500 + g, [g % 2]); if (r.bad) { errs.push(r.bad); continue; } total++; if (r.s.winner === g % 2) wins++; }
  check(`the computer beats random play ${wins} games out of ${total}`, wins / total > 0.85, { wins, total });
  // do the computers' hands end in knocks and gins, not only in draws?
  let kinds = { knock: 0, gin: 0, undercut: 0, draw: 0 };
  for (let g = 0; g < 20; g++) {
    const rng = seeded(900 + g); const s = G.init(NAMES, { target: 100 }, { rng, now: 1000, local: true });
    let n = 0;
    while (!G.isDone(s) && n++ < 20000) {
      if (s.phase === 'scoring') { kinds[s.show.kind]++; G.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
      G.autoplay(s, NAMES[s.turn], { rng, now: 1000, local: true }); rt(s);
    }
  }
  check('computers finish hands by knocking and going gin, and rarely run the stock out', kinds.knock + kinds.gin > 4 * kinds.draw && kinds.draw < 40, kinds);
}
{
  const f = fresh({}, 99);
  const v = G.view(f, 'Ann');
  check('a view hides the other hand and the stock, shows the top of the pile', !('hands' in v) && !('stock' in v) && v.myHand.length === 10 && v.stockCount === 31 && v.top === f.discard[0] && G.view(f, null).myHand === null);
  let n = 0, ok = true;
  const s = G.init(NAMES, {}, { rng: seeded(77), now: 1000, local: true });
  while (!G.isDone(s) && n++ < 20000 && ok) {
    try { G.autoplay(s, G.pending(s)[0] || 'Ann', { rng: seeded(n), now: 1000, local: true }); } catch (e) { ok = false; console.log('autoplay threw', e.message, s.phase); }
    rt(s);
  }
  check('autoplay works in every phase until the game is over', ok && G.isDone(s), { n, phase: s.phase });
}

done('ginrummy');
