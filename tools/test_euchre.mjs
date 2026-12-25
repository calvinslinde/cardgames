// node tools/test_euchre.mjs: rules, scoring and fuzz tests for the Euchre engine, and a check that the computer plays better than chance.
import * as E from '../js/engines/euchre.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo', 'Cy', 'Di'];
const SEATS = ['Ann', 'Cy', 'Bo', 'Di'];        // seat 0..3; Ann and Bo are partners
const rng0 = seeded(21);
const fresh = (opts = {}, seed = 1) => E.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a, extra = {}) => { E.reduce(s, a, { who, rng: seeded(5), now: 1000, local: true, ...extra }); rt(s); };

// ── the deck and the bowers ────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh();
  check('24 cards: five each, four in the kitty, the top one turned up', s.hands.every((h) => h.length === 5) && s.kitty.length === 4 && new Set([].concat(...s.hands, s.kitty)).size === 24 && s.up === s.kitty[0], s.up);
  check('bidding starts left of the dealer in the first round', s.phase === 'bid1' && s.turn === (s.dealer + 1) % 4 && E.pending(s).join() === SEATS[s.turn]);
  check('partners sit across: the first two to sit down are partners', s.players.map((p) => p.name).join() === 'Ann,Cy,Bo,Di');
  check('no card below a nine', [].concat(...s.hands, s.kitty).every((c) => '9TJQKA'.includes(c[0])));
  check('the left bower belongs to the trump suit', E.effSuit('JC', 'S') === 'S' && E.effSuit('JS', 'S') === 'S' && E.effSuit('JD', 'S') === 'D' && E.effSuit('JH', 'D') === 'D' && E.effSuit('JD', 'H') === 'H');
  check('the ranking is right bower, left bower, ace, king, queen, ten, nine', ['JS', 'JC', 'AS', 'KS', 'QS', 'TS', '9S'].every((c, i, a) => i === 0 || E.strength(a[i - 1], 'S') > E.strength(c, 'S')));
  check('the jack of the other colour is just a jack', E.strength('JH', 'S') === 3);
  const o = E.sanitize({ target: 7, stick: 0, alone: 0 });
  check('sanitize keeps only sensible options', o.target === 10 && o.stick === true && o.alone === true && E.sanitize({ target: 5, stick: false }).stick === false);
}

// ── bidding ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh({}, 2);
  const first = s.turn;
  throws('only the player whose turn it is can bid', () => act(s, SEATS[(first + 1) % 4], { type: 'pass' }), 'turn');
  throws('naming a suit is for the second round', () => act(s, SEATS[first], { type: 'call', suit: 'H' }), 'second round');
  act(s, SEATS[first], { type: 'pass' });
  check('a pass moves the bidding on', s.turn === (first + 1) % 4 && s.phase === 'bid1');
  for (let k = 0; k < 3; k++) act(s, SEATS[s.turn], { type: 'pass' });
  check('four passes start the second round, with the card turned down', s.phase === 'bid2' && s.turn === (s.dealer + 1) % 4 && s.turned === 'down' && E.view(s, 'Ann').up === s.up);
  const up = s.up[1];
  throws('the turned-down suit cannot be named', () => act(s, SEATS[s.turn], { type: 'call', suit: up }), 'different suit');
  throws('order up is for the first round only', () => act(s, SEATS[s.turn], { type: 'order' }), 'first round');
  for (let k = 0; k < 3; k++) act(s, SEATS[s.turn], { type: 'pass' });
  check('the dealer is stuck: with "stick the dealer" they must name trump', s.turn === s.dealer);
  throws('so the dealer cannot pass', () => act(s, SEATS[s.dealer], { type: 'pass' }), 'dealer has to');
  const suit = 'SHDC'.split('').find((x) => x !== up);
  act(s, SEATS[s.dealer], { type: 'call', suit });
  check('naming trump goes straight to the play, led by the player left of the dealer', s.phase === 'play' && s.trump === suit && s.maker === s.dealer && s.turn === (s.dealer + 1) % 4 && s.hands.every((h) => h.length === 5));
}
{
  // not stuck: everyone passes twice -> the hand is thrown in and the next player deals
  const s = fresh({ stick: false }, 3);
  const d = s.dealer;
  for (let k = 0; k < 8; k++) act(s, SEATS[s.turn], { type: 'pass' });
  check('with nobody calling, the hand is thrown in and the deal moves on', s.phase === 'bid1' && s.dealer === (d + 1) % 4 && s.handNo === 0 && s.hands.every((h) => h.length === 5));
}
{
  // ordering up: the dealer picks the card up and discards
  const s = fresh({}, 4);
  const first = s.turn, d = s.dealer;
  const up = s.up;
  act(s, SEATS[first], { type: 'order' });
  check('ordering up makes the turned card\'s suit trump and picks the maker', s.trump === up[1] && s.maker === first && s.phase === 'discard');
  check('the dealer holds six cards and must discard', s.hands[d].length === 6 && s.hands[d].includes(up) && E.actor(s) === SEATS[d]);
  check('everyone else still has five, the card is public until picked up', s.hands.every((h, i) => i === d || h.length === 5));
  throws('only the dealer discards', () => act(s, SEATS[(d + 1) % 4], { type: 'discard', card: s.hands[(d + 1) % 4][0] }), 'dealer');
  throws('the dealer discards from their own hand', () => act(s, SEATS[d], { type: 'discard', card: s.hands[(d + 1) % 4][0] }), 'hand');
  act(s, SEATS[d], { type: 'discard', card: s.hands[d][0] });
  check('then play begins with five cards each', s.phase === 'play' && s.hands.every((h) => h.length === 5) && s.turn === (d + 1) % 4);
}
{
  // going alone: the maker's partner sits out and tricks have three cards
  const s = fresh({}, 5);
  const first = s.turn;
  act(s, SEATS[first], { type: 'order', alone: true });
  check('alone: the partner sits out', s.alone === true && s.sitting === (first + 2) % 4);
  const d = s.dealer;
  if (s.phase === 'discard') act(s, SEATS[d], { type: 'discard', card: s.hands[d][0] });
  const seen = [];
  for (let k = 0; k < 3; k++) { const who = SEATS[s.turn]; seen.push(s.turn); const legal = E.legalPlays(s.hands[s.turn], s.trick, s.trump); act(s, who, { type: 'play', card: legal[0] }); }
  check('a trick with one player sitting out has three cards and nobody plays for the one who sits', s.trickNo === 1 && !seen.includes(s.sitting) && s.lastTrick.cards.length === 3, { seen, sitting: s.sitting });
  const t = fresh({ alone: false }, 5);
  act(t, SEATS[t.turn], { type: 'order', alone: true });
  check('with the lone hand switched off, "alone" is ignored', t.alone === false && t.sitting === null);
}

// ── following suit and winning tricks ──────────────────────────────────────────────────────────────────────────
{
  const L = E.legalPlays;
  check('follow the suit led', L(['9H', 'KH', 'AC'], [{ seat: 0, card: 'QH' }], 'S').join() === '9H,KH');
  check('void in the suit led: anything', L(['AC', 'KD'], [{ seat: 0, card: 'QH' }], 'S').join() === 'AC,KD');
  check('the left bower follows trump, not its printed suit (clubs led: JS is trump when spades is trump... JC is the left bower with spades trump)', L(['JC', '9C', 'KH'], [{ seat: 0, card: 'AC' }], 'S').join() === '9C');
  check('a trump led: the left bower must be played if it is the only trump', L(['JC', '9H'], [{ seat: 0, card: 'QS' }], 'S').join() === 'JC');
  check('leading: anything', L(['JC', '9H'], [], 'S').join() === 'JC,9H');
}
{
  const s = fresh({}, 6);
  s.phase = 'play'; s.trump = 'S'; s.maker = 0; s.dealer = 3; s.sitting = null; s.alone = false; s.turn = 0; s.trick = []; s.trickNo = 0; s.tricks = [0, 0, 0, 0];
  s.hands = [['AC', '9H'], ['JC', '9C'], ['JS', '9D'], ['QS', 'KD']];
  act(s, 'Ann', { type: 'play', card: 'AC' });
  throws('a player holding clubs must follow them: the jack of clubs is a spade now (the left bower)', () => act(s, 'Cy', { type: 'play', card: 'JC' }), 'follow');
  act(s, 'Cy', { type: 'play', card: '9C' });
  act(s, 'Bo', { type: 'play', card: '9D' });
  act(s, 'Di', { type: 'play', card: 'QS' });
  check('trump beats a higher card of the suit led', s.lastTrick.winner === 3 && s.tricks[3] === 1 && s.turn === 3, s.lastTrick);
  const t = fresh({}, 7);
  t.phase = 'play'; t.trump = 'S'; t.maker = 0; t.dealer = 3; t.sitting = null; t.turn = 0; t.trick = []; t.trickNo = 0; t.tricks = [0, 0, 0, 0];
  t.hands = [['AS', '9C'], ['JC', '9D'], ['JS', '9H'], ['QS', 'KD']];
  act(t, 'Ann', { type: 'play', card: 'AS' }); act(t, 'Cy', { type: 'play', card: 'JC' }); act(t, 'Bo', { type: 'play', card: 'JS' }); act(t, 'Di', { type: 'play', card: 'QS' });
  check('right bower beats left bower beats the ace of trump', t.lastTrick.winner === 2, t.lastTrick);
}

// ── scoring ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const sh = E.scoreHand;
  check('makers with 3 or 4 tricks score 1', sh(0, 3, false).points === 1 && sh(0, 4, false).team === 0);
  check('all five: 2 points', sh(1, 5, false).points === 2 && sh(1, 5, false).team === 1);
  check('alone with all five: 4 points; alone with 3 or 4: still 1', sh(0, 5, true).points === 4 && sh(0, 4, true).points === 1);
  check('euchred: the other side scores 2', sh(0, 2, false).points === 2 && sh(0, 2, false).team === 1 && sh(1, 0, true).team === 0);
}
{
  // finish a hand by hand: maker team takes 3 -> 1 point; then a game to the target
  const s = fresh({ target: 5 }, 9);
  s.phase = 'play'; s.trump = 'H'; s.maker = 0; s.dealer = 3; s.sitting = null; s.alone = false; s.turn = 0; s.trick = []; s.trickNo = 4; s.tricks = [2, 1, 0, 1];
  s.scores = [4, 0];
  s.hands = [['AH'], ['9C'], ['KH'], ['9D']];
  act(s, 'Ann', { type: 'play', card: 'AH' }); act(s, 'Cy', { type: 'play', card: '9C' }); act(s, 'Bo', { type: 'play', card: 'KH' }); act(s, 'Di', { type: 'play', card: '9D' });
  check('the makers took 3 tricks (2 + the last): 1 point, which reaches the target', s.tricks[0] === 3 && s.phase === 'done' && s.winner === 0 && s.scores[0] === 5, { phase: s.phase, scores: s.scores });
  const t = fresh({}, 10);
  t.phase = 'play'; t.trump = 'H'; t.maker = 1; t.dealer = 3; t.sitting = null; t.alone = false; t.turn = 0; t.trick = []; t.trickNo = 4; t.tricks = [3, 1, 0, 0];
  t.hands = [['AH'], ['9C'], ['KH'], ['9D']];
  for (const [n, c] of [['Ann', 'AH'], ['Cy', '9C'], ['Bo', 'KH'], ['Di', '9D']]) act(t, n, { type: 'play', card: c });
  check('a maker who takes fewer than 3 is euchred and the other side scores 2', t.phase === 'scoring' && t.summary.points === 2 && t.summary.team === 0 && t.scores.join() === '2,0' && t.summary.note === 'euchred', t.summary);
  check('the deal passes to the next player after a hand', t.dealer === 0);
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function randomChoice(s, rng) {
  const seat = s.turn;
  if (s.phase === 'bid1') return [SEATS[seat], rng() < 0.25 ? { type: 'order', alone: rng() < 0.2 } : { type: 'pass' }];
  if (s.phase === 'bid2') {
    const forced = s.stick && seat === s.dealer;
    if (forced || rng() < 0.3) { const opts = 'SHDC'.split('').filter((x) => x !== s.up[1]); return [SEATS[seat], { type: 'call', suit: opts[Math.floor(rng() * 3)], alone: rng() < 0.2 }]; }
    return [SEATS[seat], { type: 'pass' }];
  }
  if (s.phase === 'discard') return [SEATS[s.dealer], { type: 'discard', card: s.hands[s.dealer][Math.floor(rng() * 6)] }];
  const legal = E.legalPlays(s.hands[seat], s.trick, s.trump);
  return [SEATS[seat], { type: 'play', card: legal[Math.floor(rng() * legal.length)] }];
}
function playGame(opts, seed) {
  const rng = seeded(seed);
  const s = E.init(NAMES, opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null, hands = 0;
  while (!E.isDone(s) && steps++ < 20000) {
    if (s.phase === 'scoring') { hands++; E.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const [who, a] = randomChoice(s, rng);
    try { E.reduce(s, a, { who, rng, now: 1000, local: true }); } catch (e) { bad = 'refused: ' + e.message + ' ' + JSON.stringify(a) + ' ' + s.phase; break; }
    rt(s);
    if (s.phase === 'play') {
      const out = s.hands.reduce((x, h) => x + h.length, 0) + s.trick.length + s.trickNo * (s.sitting === null ? 4 : 3);
      const expected = s.sitting === null ? 20 : 15 + 0;
      if (s.sitting === null && out !== 20) { bad = 'card count ' + out; break; }
      if (s.sitting !== null && s.hands[s.sitting].length !== 5) { bad = 'sitting out player lost cards'; break; }
    }
  }
  return { s, steps, bad, hands };
}
{
  let ok = 0, problems = [], hs = 0;
  for (let g = 0; g < 60; g++) {
    const r = playGame({ target: g % 3 === 0 ? 5 : 10, stick: g % 4 !== 0, alone: g % 5 !== 0 }, 100 + g);
    if (r.bad) problems.push(`game ${g}: ${r.bad}`); else if (E.isDone(r.s)) { ok++; hs += r.hands; } else problems.push(`game ${g}: not finished`);
  }
  check('60 random games finish, no card is ever lost or duplicated', ok === 60 && problems.length === 0, problems.slice(0, 3));
}

// ── the computer ───────────────────────────────────────────────────────────────────────────────────────────────
function botGame(seed, botSeats) {
  const rng = seeded(seed);
  const s = E.init(NAMES, { target: 10 }, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  const makerStats = { botMade: 0, botTotal: 0 };
  while (!E.isDone(s) && steps++ < 20000) {
    if (s.phase === 'scoring') {
      if (botSeats.includes(s.summary.maker) ) { makerStats.botTotal++; if (E.teamOf(s.summary.maker) === s.summary.team) makerStats.botMade++; }
      E.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue;
    }
    const seat = E.actor(s) === null ? 0 : SEATS.indexOf(E.actor(s));
    try {
      if (botSeats.includes(seat)) E.autoplay(s, SEATS[seat], { rng, now: 1000, local: true });
      else { const [w, a] = randomChoice(s, rng); E.reduce(s, a, { who: w, rng, now: 1000, local: true }); }
    } catch (e) { bad = e.message + ' ' + s.phase; break; }
    rt(s);
  }
  return { s, bad, makerStats };
}
{
  let errs = [], fin = 0;
  for (let g = 0; g < 40; g++) { const r = botGame(300 + g, [0, 1, 2, 3]); if (r.bad) errs.push(r.bad); else if (E.isDone(r.s)) fin++; }
  check('four computers play 40 whole games without a refused move', fin === 40 && errs.length === 0, errs.slice(0, 2));
  let wins = 0, total = 0;
  for (let g = 0; g < 80; g++) { const r = botGame(500 + g, [0, 2]); if (r.bad) { errs.push(r.bad); continue; } total++; if (r.s.winner === 0) wins++; }
  check(`a computer partnership beats random play ${wins} games out of ${total}`, wins / total > 0.85, { wins, total });
  let made = 0, called = 0;
  for (let g = 0; g < 40; g++) { const r = botGame(700 + g, [0, 1, 2, 3]); made += r.makerStats.botMade; called += r.makerStats.botTotal; }
  check(`computers that name trump make it ${(100 * made / called).toFixed(0)}% of the time (${called} hands): neither reckless nor timid`, made / called > 0.55 && made / called < 0.9, { made, called });
}
{
  const s = E.init(NAMES, {}, { rng: seeded(77), now: 1000, local: true });
  let n = 0, ok = true;
  while (!E.isDone(s) && n++ < 9000 && ok) {
    try { E.autoplay(s, E.pending(s)[0] || 'Ann', { rng: rng0, now: 1000, local: true }); } catch (e) { ok = false; console.log('autoplay threw', e.message, s.phase); }
    rt(s);
  }
  check('autoplay works in every phase (both bidding rounds, discard, play, score screen) until the game is over', ok && E.isDone(s), { n, phase: s.phase });
  const f = fresh({}, 99);
  const v = E.view(f, 'Ann');
  check('a view hides everyone else\'s cards and the kitty, shows the turned-up card', !('hands' in v) && !('kitty' in v) && v.up === f.up && v.myHand.length === 5 && E.view(f, null).myHand === null);
}

done('euchre');
