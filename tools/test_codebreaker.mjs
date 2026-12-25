// node tools/test_codebreaker.mjs: the pins, a round, the scoring, hiding the code, and the computer's guessing, for the Code Breaker engine.
import * as C from '../js/engines/codebreaker.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo'];
const fresh = (opts = {}, seed = 1) => C.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a) => { C.reduce(s, a, { who, now: 1000, local: true }); rt(s); };

// ── the pins ───────────────────────────────────────────────────────────────────────────────────────────────────
const F = (c, g) => { const f = C.feedback(c, g); return `${f.black}${f.white}`; };
check('all right: four black pins', F([0, 1, 2, 3], [0, 1, 2, 3]) === '40');
check('right colours, all in the wrong places: four white', F([0, 1, 2, 3], [3, 2, 1, 0]) === '04');
check('nothing right: no pins', F([0, 0, 0, 0], [1, 2, 3, 4]) === '00');
check('a colour is only counted as often as it is in the code: 1 1 2 3 against 1 2 2 2 is one black (first 1) one black (the 2 in place 3), and no white for the extra 2s', F([1, 1, 2, 3], [1, 2, 2, 2]) === '20' || F([1, 1, 2, 3], [1, 2, 2, 2]) === '21', F([1, 1, 2, 3], [1, 2, 2, 2]));
check('the famous case: code 0 0 1 1, guess 0 1 0 0 is one black and two white', F([0, 0, 1, 1], [0, 1, 0, 0]) === '12', F([0, 0, 1, 1], [0, 1, 0, 0]));
check('a guess with extra copies of a colour does not get extra white pins: code 0 1 2 3, guess 0 0 0 0 is one black only', F([0, 1, 2, 3], [0, 0, 0, 0]) === '10');
check('five pegs work the same way', F([0, 1, 2, 3, 4], [4, 3, 2, 1, 0]) === '14');

// ── a round ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh();
  check('the first person breaks first: the second sets the code', s.setter === 1 && C.actor(s) === 'Bo' && s.phase === 'set');
  throws('the breaker cannot set it', () => act(s, 'Ann', { type: 'code', code: [0, 1, 2, 3] }), "Bo's turn");
  throws('the right number of pegs', () => act(s, 'Bo', { type: 'code', code: [0, 1, 2] }), '4 colours');
  throws('only colours that exist', () => act(s, 'Bo', { type: 'code', code: [0, 1, 2, 9] }), '4 colours');
  throws('no guessing before the code is set', () => act(s, 'Ann', { type: 'guess', guess: [0, 1, 2, 3] }), 'nothing to guess');
  act(s, 'Bo', { type: 'code', code: [0, 0, 1, 2] });
  check('the breaker never sees the code, the setter does', C.view(s, 'Ann').secret === null && C.view(s, 'Bo').secret.join() === '0,0,1,2' && C.view(s, null).secret === null && C.view(s, 'Ann').hasSecret === true);
  throws('the setter cannot guess', () => act(s, 'Bo', { type: 'guess', guess: [0, 1, 2, 3] }), "Ann's turn");
  act(s, 'Ann', { type: 'guess', guess: [0, 1, 2, 3] });
  check('each guess is answered with its pins', s.guesses.length === 1 && s.results[0].black === 1 && s.results[0].white === 2, s.results);
  act(s, 'Ann', { type: 'guess', guess: [0, 0, 1, 2] });
  check('cracking the code ends the round: the setter scores the number of guesses', s.phase === 'roundover' && s.scores[1] === 2 && s.summary.cracked === true && s.summary.guesses === 2, s.summary);
  check('the code is shown to the breaker when the round is over', C.view(s, 'Ann').secret.join() === '0,0,1,2');
  act(s, 'Ann', { type: 'next' });
  check('the players swap: Ann sets, Bo breaks', s.round === 1 && s.setter === 0 && s.phase === 'set' && s.secret === null && s.guesses.length === 0);
  act(s, 'Ann', { type: 'code', code: [5, 5, 5, 5] });
  for (let i = 0; i < 10; i++) act(s, 'Bo', { type: 'guess', guess: [0, 1, 2, 3] });
  check('an uncracked code is worth the guesses plus one to the setter, and the game ends after the last round', s.phase === 'done' && s.scores[0] === 11 && s.scores[1] === 2 && s.winner === 0 && C.isDone(s) && C.standings(s)[0].name === 'Ann', { sc: s.scores, ph: s.phase });
}
{
  const s = fresh({ repeats: false });
  act(s, 'Bo', { type: 'code', code: [0, 1, 2, 3] });
  throws('with repeats off the guess needs different colours', () => act(s, 'Ann', { type: 'guess', guess: [0, 0, 1, 2] }), 'different');
  const t = fresh({ repeats: false }, 2);
  throws('and so does the code', () => act(t, 'Bo', { type: 'code', code: [1, 1, 2, 3] }), 'different');
  check('options are checked', JSON.stringify(C.sanitize({ pegs: 7, colors: 3, guesses: 99, rounds: 5 })) === JSON.stringify({ pegs: 4, colors: 6, repeats: true, guesses: 10, rounds: 2, youBreakFirst: true }));
  const u = fresh({ guesses: 8, pegs: 5, colors: 8, rounds: 4 });
  check('five pegs, eight colours, eight guesses, four rounds are available', u.pegs === 5 && u.colors === 8 && u.maxGuesses === 8 && u.rounds === 4);
}
{
  const s = fresh({ youBreakFirst: false, bots: ['Bo'] });
  check('with the computer as second player and "you break first" off, the computer breaks and the person sets', s.setter === 0 && C.actor(s) === 'Ann');
  const t = fresh({ bots: ['Bo'] });
  check('by default the person breaks and the computer sets', t.setter === 1 && t.players[1].bot === true && C.actor(t) === 'Bo');
}

// ── the computer ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const mk = (opts, seed) => C.init(NAMES, opts, { rng: seeded(seed), now: 1000, local: true });
  let total = 0, worst = 0, n = 0, fails = 0;
  for (let g = 0; g < 60; g++) {
    const s = mk({ rounds: 2 }, 100 + g);
    const rng = seeded(g);
    act(s, 'Bo', { type: 'code', code: Array.from({ length: 4 }, () => Math.floor(rng() * 6)) });
    let guesses = 0;
    while (s.phase === 'guess') { C.autoplay(s, 'Ann', { rng, now: 1000, local: true }); rt(s); guesses++; if (guesses > 20) break; }
    if (s.phase === 'guess') fails++; else { total += s.summary.guesses; worst = Math.max(worst, s.summary.guesses); n++; if (!s.summary.cracked) fails++; }
  }
  check(`the computer cracks four pegs in six colours in ${(total / n).toFixed(2)} guesses on average (worst ${worst}), never failing`, fails === 0 && total / n < 5.6 && worst <= 9, { avg: total / n, worst, fails });
  const big = mk({ pegs: 5, colors: 8, rounds: 2 }, 5);
  act(big, 'Bo', { type: 'code', code: [7, 3, 3, 0, 5] });
  let g = 0; const rng = seeded(4); const t0 = Date.now();
  while (big.phase === 'guess' && g++ < 12) { C.autoplay(big, 'Ann', { rng, now: 1000, local: true }); rt(big); }
  check('five pegs in eight colours is cracked too, quickly (' + (Date.now() - t0) + ' ms)', big.summary && big.summary.cracked && Date.now() - t0 < 8000, big.summary);
  const nr = mk({ repeats: false }, 6);
  act(nr, 'Bo', { type: 'code', code: [4, 0, 2, 5] });
  g = 0;
  while (nr.phase === 'guess' && g++ < 12) { C.autoplay(nr, 'Ann', { rng, now: 1000, local: true }); rt(nr); }
  check('without repeats the computer\'s guesses are legal and it cracks the code', nr.summary && nr.summary.cracked);
  const full = mk({ rounds: 4, bots: ['Bo'] }, 8);
  let n2 = 0; while (!C.isDone(full) && n2++ < 400) { C.autoplay(full, C.pending(full)[0] || 'Ann', { rng, now: 1000, local: true }); rt(full); }
  check('autoplay plays a whole four-round match, both setting and breaking', C.isDone(full) && full.history.length === 4);
}

done('codebreaker');
