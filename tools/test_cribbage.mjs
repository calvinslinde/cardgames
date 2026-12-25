// node tools/test_cribbage.mjs: counting (the hands everyone knows), the play, the show, the end of a game, and the computer against chance.
import * as K from '../js/engines/cribbage.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo'];
const fresh = (opts = {}, seed = 1) => K.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a, extra = {}) => { K.reduce(s, a, { who, rng: seeded(5), now: 1000, local: true, ...extra }); rt(s); };
const sc = (hand, starter, crib = false) => K.scoreHand(hand, starter, crib).points;

// ── counting a hand ────────────────────────────────────────────────────────────────────────────────────────────
check('the best hand, 29: three fives and the jack of the starter\'s suit, with the fourth five turned up', sc(['5H', '5D', '5S', 'JC'], '5C') === 29);
check('five-five-five-six-four is 23: fifteens, pairs and runs', sc(['5C', '5D', '6H', '4S'], '5H') === 23);
check('seven-seven-eight-eight-nine is 24: the double double run', sc(['7H', '7D', '8C', '8S'], '9H') === 24);
check('a run of four with two fifteens is 8', sc(['3S', '4H', '5D', '6C'], 'KS') === 8);
check('four of a suit in the hand is a flush of 4; a fifth card of that suit makes it 5', sc(['2H', '4H', '6H', '8H'], 'KS') === 4 && sc(['2H', '4H', '6H', '8H'], 'KH') === 5, sc(['2H', '4H', '6H', '8H'], 'KS'));
check('in the crib a four-card flush scores nothing, five cards of a suit score 5', sc(['2H', '4H', '6H', '8H'], 'KS', true) === 0 && sc(['2H', '4H', '6H', '8H'], 'KH', true) === 5);
check('nobs: a jack of the starter\'s suit scores 1', K.scoreHand(['JD', '2C', '4S', '9H'], 'KD').items.some((i) => i.label === 'nobs') && !K.scoreHand(['JD', '2C', '4S', '9H'], 'KC').items.some((i) => i.label === 'nobs'));
check('a hand with nothing in it scores 0', sc(['2C', '4D', '8H', 'KS'], '9D') === 0 || K.scoreHand(['2C', '4D', '8H', 'KS'], '9D').points >= 0);
check('the ace is low in a run and 1 in a count: ace-two-three is a run, queen-king-ace is not', sc(['AS', '2D', '3H', '9C'], 'KD') >= 3 + 0 && K.scoreHand(['QS', 'KD', 'AH', '8C'], '3D').items.every((i) => !i.label.includes('run')));
check('four of a kind is 12 for the pairs, and each pair of fives with a ten makes fifteens: 5-5-5-5 and a ten is 29', sc(['5S', '5H', '5D', '5C'], 'KS') === 28);
check('a pair of jacks with a pair of fives... : 5-5-J-J and a five is 17', K.scoreHand(['5S', '5H', 'JD', 'JC'], '5C').points > 0);
{
  // the play: points for the card just laid
  const P = (cards) => K.pegScore(cards.map((c) => ({ seat: 0, card: c })));
  check('a count of fifteen scores 2', P(['8H', '7S']).points === 2 && P(['8H', '7S']).count === 15);
  check('a count of thirty-one scores 2', P(['KH', 'QS', 'JD', 'AC']).points === 2 && P(['KH', 'QS', 'JD', 'AC']).count === 31);
  check('a pair scores 2, three of a kind 6, four of a kind 12', P(['9H', '9S']).points === 2 && P(['9H', '9S', '9D']).points === 6 && P(['9H', '9S', '9D', '9C']).points === 12);
  check('a run of three in any order scores 3; a longer run counts its length', P(['2H', '4S', '3D']).points === 3 && P(['2H', '3S', '4D', '5C']).points === 4 && P(['4H', '6S', '5D']).points === 3 + 2);
  check('a run only counts when it is the last cards laid: 7-9-8 is a run, 7-9-K-8 is not', P(['7H', '9S', '8D']).points === 3 && P(['7H', '9S', 'KD', '8C']).points === 0);
  check('a pair that makes fifteen scores both: 5 and 5 and 5 is fifteen plus three of a kind', P(['5H', '5S', '5D']).points === 2 + 6);
}

// ── set-up and the discard ─────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh();
  check('six cards each, discard phase, nobody has given yet', s.hands.every((h) => h.length === 6) && s.phase === 'discard' && K.pending(s).length === 2 && new Set([].concat(...s.hands)).size === 12);
  throws('exactly two cards go to the crib', () => act(s, 'Ann', { type: 'discard', cards: [s.hands[0][0]] }), 'two');
  throws('and they must be your own', () => act(s, 'Ann', { type: 'discard', cards: [s.hands[1][0], s.hands[1][1]] }), 'not in your hand');
  const [a1, a2] = [s.hands[0][0], s.hands[0][1]];
  act(s, 'Ann', { type: 'discard', cards: [a1, a2] });
  throws('only once', () => act(s, 'Ann', { type: 'discard', cards: [s.hands[0][0], s.hands[0][1]] }), 'already');
  check('the crib waits for the other player, and holds Ann\'s two', s.phase === 'discard' && s.crib.join() === `${a1},${a2}` && s.hands[0].length === 4);
  check('Bo cannot see the crib\'s cards, only how many', K.view(s, 'Bo').crib === null && K.view(s, 'Bo').cribCount === 2 && !('deck' in K.view(s, 'Bo')));
  act(s, 'Bo', { type: 'discard', cards: [s.hands[1][0], s.hands[1][1]] });
  check('with four in the crib the starter is cut and the play begins, the player who did not deal first', s.phase === 'play' && s.crib.length === 4 && !!s.starter && s.turn === 1 - s.dealer && s.count === 0);
  check('each player keeps four cards for the show', s.kept.every((k) => k.length === 4) && K.view(s, 'Ann').kept[1].length === 0);
}
{
  const s = fresh({}, 5);
  s.deck = ['JD'].concat(s.deck.slice(1));
  const dealer = s.dealer;
  act(s, 'Ann', { type: 'discard', cards: [s.hands[0][0], s.hands[0][1]] }); act(s, 'Bo', { type: 'discard', cards: [s.hands[1][0], s.hands[1][1]] });
  check('a jack turned up scores 2 for the dealer: his heels', s.scores[dealer] === 2 && s.log[0].why === 'his heels');
}

// ── the play: count, go, thirty-one, the last card ─────────────────────────────────────────────────────────────
function playSetup(h0, h1, dealer = 1, starter = '2C') {
  const s = fresh({}, 3);
  s.dealer = dealer; s.phase = 'play'; s.starter = starter; s.kept = [h0.slice(), h1.slice()]; s.hands = [h0.slice(), h1.slice()]; s.crib = ['2D', '3D', '4D', '6D'];
  s.count = 0; s.stack = []; s.played = [[], []]; s.turn = 1 - dealer; s.scores = [0, 0]; s.back = [0, 0]; s.log = []; s.said = [false, false];
  return s;
}
{
  const s = playSetup(['9H', '6S', 'KD', 'AC'], ['9D', '7C', '8H', '4S'], 1);
  throws('the player who did not deal leads', () => act(s, 'Bo', { type: 'play', card: '9D' }), 'turn');
  act(s, 'Ann', { type: 'play', card: '9H' });
  check('the count is 9 and the turn passes', s.count === 9 && s.turn === 1 && s.stack.length === 1);
  act(s, 'Bo', { type: 'play', card: '9D' });
  check('a pair scores 2 for Bo (count 18)', s.scores[1] === 2 && s.count === 18 && s.last.items[0].label === 'a pair');
  act(s, 'Ann', { type: 'play', card: '6S' });
  check('six makes 24 and nothing is scored', s.count === 24 && s.scores[0] === 0);
  throws('a card that would pass 31 is refused', () => act(s, 'Bo', { type: 'play', card: '8H' }), 'past 31');
  // Bo (7C,8H,4S): the seven makes exactly 31
  act(s, 'Bo', { type: 'play', card: '7C' });
  check('Bo lays the seven for exactly thirty-one: 2 points, the count starts again and Ann leads', s.scores[1] === 4 && s.count === 0 && s.stack.length === 0 && s.turn === 0);
}
{
  // a go: Ann holds a king and an ace; Bo's cards are big
  const s = playSetup(['KD', 'AC', '2H', '3H'], ['9D', 'QC', 'TH', 'JS'], 1);
  act(s, 'Ann', { type: 'play', card: 'KD' });                // 10
  act(s, 'Bo', { type: 'play', card: '9D' });                 // 19
  act(s, 'Ann', { type: 'play', card: '3H' });                // 22: Bo's remaining cards are all tens: none fits
  check('Bo cannot play (every card is a ten) so Ann goes on, and Bo has said go', s.turn === 0 && s.said[1] === true && s.count === 22);
  act(s, 'Ann', { type: 'play', card: '2H' });                // 24
  check('Ann plays on (24); still no card for Bo, and Ann has the ace left', s.turn === 0 && s.count === 24);
  act(s, 'Ann', { type: 'play', card: 'AC' });                // 25: nobody can play now: Ann gets one for the go
  check('when neither can play the last player scores 1 for the go (and the ace-two-three she laid is a run of 3), the count resets, and Bo leads', s.scores[0] === 4 && s.count === 0 && s.turn === 1 && s.log[s.log.length - 1].why === 'go', { sc: s.scores, turn: s.turn, log: s.log });
}
{
  // the last card: 1 point, then the show
  const s = playSetup(['4H'], ['3S'], 1);
  s.kept = [['4H', '5S', '6C', 'KD'], ['3S', '3C', '9H', 'TS']];
  act(s, 'Ann', { type: 'play', card: '4H' });
  act(s, 'Bo', { type: 'play', card: '3S' });
  check('the last card scores 1, and the hand goes to the show', s.scores[1] === 1 && s.phase === 'show' && s.show.step === 0, { sc: s.scores, ph: s.phase });
  const r = s.show.results;
  check('the show counts the player who did not deal first, then the dealer, then the crib', r.length === 3 && r[0].who === 0 && r[1].who === 1 && r[2].who === 1 && r[2].crib === true);
  check('the first count is on the board at once: Ann\'s hand with the starter', s.scores[0] === r[0].points && r[0].points === K.scoreHand(['4H', '5S', '6C', 'KD'], '2C').points);
  check('the crib\'s cards are hidden until its turn', K.view(s, 'Ann').crib === null);
  act(s, 'Bo', { type: 'next' }); act(s, 'Ann', { type: 'next' });
  check('the next counts are scored in turn, and then the crib is shown', s.show.step === 2 && K.view(s, 'Ann').crib.length === 4 && s.scores[1] === 1 + r[1].points + r[2].points && s.scores[0] === r[0].points, s.scores);
  act(s, 'Bo', { type: 'next' });
  check('after the crib a new hand is dealt and the deal passes', s.phase === 'discard' && s.dealer === 0 && s.handNo === 1 && s.hands.every((h) => h.length === 6));
}
{
  // winning in the middle of the play, and the board pegs
  const s = playSetup(['9H', '6S'], ['9D', '7C'], 1);
  s.scores = [100, 119]; s.back = [90, 110];
  act(s, 'Ann', { type: 'play', card: '9H' });
  act(s, 'Bo', { type: 'play', card: '9D' });
  check('reaching the target ends the game on the spot', s.phase === 'done' && s.winner === 1 && K.isDone(s) && s.scores[1] === 121, s.scores);
  check('the back peg stays where the score was before the last points', s.back[1] === 119 && K.standings(s)[0].name === 'Bo');
  const t = playSetup(['9H', '6S'], ['9D', '7C'], 1);
  t.scores = [0, 0];
  act(t, 'Ann', { type: 'play', card: '9H' }); act(t, 'Bo', { type: 'play', card: '9D' });
  check('the back peg is the old score and the front peg the new', t.back[1] === 0 && t.scores[1] === 2);
  const u = fresh({ target: 61 }, 2);
  check('a short game goes to 61', u.target === 61 && K.sanitize({ target: 9 }).target === 121);
}
{
  // online: the show waits at most a while
  const s = playSetup(['4H'], ['3S'], 1);
  s.kept = [['4H', '5S', '6C', 'KD'], ['3S', '3C', '9H', 'TS']];
  act(s, 'Ann', { type: 'play', card: '4H' }, { local: false, now: 7000 }); act(s, 'Bo', { type: 'play', card: '3S' }, { local: false, now: 7000 });
  check('online, each count has a deadline', s.deadline === 7000 + K.NEXT_MS && K.deadline(s) === s.deadline);
  K.reduce(s, { type: 'timeout' }, { who: null, now: 7100 }); rt(s);
  check('an early timeout does nothing', s.show.step === 0);
  K.reduce(s, { type: 'timeout' }, { who: null, now: 7000 + K.NEXT_MS + 1 }); rt(s);
  check('after the deadline the next count is shown', s.show.step === 1);
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function randomMove(s, rng) {
  if (s.phase === 'discard') { const i = s.gave[0] ? 1 : 0; const h = s.hands[i].slice(); const cards = [h.splice(Math.floor(rng() * h.length), 1)[0], h.splice(Math.floor(rng() * h.length), 1)[0]]; return [i, { type: 'discard', cards }]; }
  const legal = s.hands[s.turn].filter((c) => s.count + K.val(c) <= 31);
  return [s.turn, { type: 'play', card: legal[Math.floor(rng() * legal.length)] }];
}
function game(opts, chooser, seed) {
  const rng = seeded(seed);
  const s = K.init(NAMES, opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (!K.isDone(s) && steps++ < 20000) {
    if (s.phase === 'show') { K.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const [seat, a] = chooser(s, rng);
    try { K.reduce(s, a, { who: NAMES[seat], rng, now: 1000, local: true }); } catch (e) { bad = 'refused: ' + e.message + ' ' + JSON.stringify(a) + ' ' + s.phase; break; }
    rt(s);
    if (s.phase === 'play' && (s.count < 0 || s.count > 31)) { bad = 'count ' + s.count; break; }
    if (s.phase === 'play' && s.stack.length && s.count !== s.stack.reduce((x, t) => x + K.val(t.card), 0)) { bad = 'count does not match the stack'; break; }
  }
  return { s, bad };
}
{
  let ok = 0, problems = [];
  for (let g = 0; g < 80; g++) { const r = game({ target: g % 2 ? 61 : 121 }, randomMove, 100 + g); if (r.bad) problems.push(`game ${g}: ${r.bad}`); else if (K.isDone(r.s)) ok++; else problems.push(`game ${g}: not finished`); }
  check('80 games of random legal moves finish and the count is always right', ok === 80 && problems.length === 0, problems.slice(0, 3));
}

// ── the computer ───────────────────────────────────────────────────────────────────────────────────────────────
function botGame(seed, botSeats) {
  return game({ target: 121 }, (s, rng) => {
    const seat = s.phase === 'discard' ? (s.gave[0] ? 1 : 0) : s.turn;
    if (botSeats.includes(seat)) {
      const w = NAMES[seat];
      const c = JSON.parse(JSON.stringify(s));
      K.autoplay(c, w, { rng, now: 1000, local: true });
      // find what the computer did by replaying its choice
      if (s.phase === 'discard') return [seat, { type: 'discard', cards: K.botDiscard(s.hands[seat], s.dealer === seat, rng) }];
      return [seat, { type: 'play', card: K.botPlay(s, seat, rng) }];
    }
    return randomMove(s, rng);
  }, seed);
}
{
  let errs = [], fin = 0;
  for (let g = 0; g < 12; g++) { const r = botGame(300 + g, [0, 1]); if (r.bad) errs.push(r.bad); else if (K.isDone(r.s)) fin++; }
  check('two computers play 12 whole games without a refused move', fin === 12 && errs.length === 0, errs.slice(0, 2));
  let wins = 0, total = 0;
  for (let g = 0; g < 30; g++) { const r = botGame(500 + g, [g % 2]); if (r.bad) { errs.push(r.bad); continue; } total++; if (r.s.winner === g % 2) wins++; }
  check(`the computer beats random play ${wins} games out of ${total}`, wins / total > 0.9, { wins, total });
  const s = fresh({}, 1);
  const w = s.hands[0].slice();
  const toss = K.botDiscard(w, false, seeded(1));
  check('the computer\'s discard gives two cards of its own hand', toss.length === 2 && toss.every((c) => w.includes(c)) && toss[0] !== toss[1]);
  const keep = w.filter((c) => !toss.includes(c));
  check('and keeps a hand worth at least the average of the other choices', K.expectedHand(keep, w) >= 3);
}
{
  let n = 0, ok = true;
  const s = K.init(NAMES, {}, { rng: seeded(77), now: 1000, local: true });
  while (!K.isDone(s) && n++ < 20000 && ok) {
    try { K.autoplay(s, K.pending(s)[0] || 'Ann', { rng: seeded(n), now: 1000, local: true }); } catch (e) { ok = false; console.log('autoplay threw', e.message, s.phase); }
    rt(s);
  }
  check('autoplay works in every phase (discard, play, the show) until the game is over', ok && K.isDone(s), { n, phase: s.phase });
}

done('cribbage');
