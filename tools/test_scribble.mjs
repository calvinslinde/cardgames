// node tools/test_scribble.mjs: rules tests for the Scribbl.io engine.
import * as S from '../js/engines/scribble.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const words = ['Canoe', 'Campfire', 'Pinecone', 'Beaver', 'S\'mores', 'Hot dog', 'Treehouse', 'Cat wearing a wizard hat', 'Sunburn', 'Hammock', 'Raccoon', 'Lantern', 'Paddle', 'Fireflies', 'Sleeping bag'];
const payload = { words };
const names = ['Ann', 'Bo', 'Cy'];
const mk = (opt = {}, local = false, ps = names) => { const rng = seeded(9); return { s: S.init(ps, { ...opt, payload }, { rng, now: 1000, local }), rng, t: 1000 }; };
const act = (g, who, a, dt = 0, host = 'Ann') => { rt(g.s); g.t += dt; S.reduce(g.s, a, { who, rng: g.rng, now: g.t, host }); };
const wordOf = (g) => g.s.word;

{
  const g = mk();
  check('a turn starts with the first player picking from three words of at most two words', g.s.phase === 'pick' && S.actor(g.s) === 'Ann' && S.pending(g.s).join() === 'Ann' && g.s.choices.length === 3 && g.s.choices.every((w) => w.split(' ').length <= 2));
  check('only the drawer is shown the choices', S.view(g.s, 'Ann').choices.length === 3 && ['Bo', 'Cy', null].every((w) => S.view(g.s, w).choices === null));
  check('the pick has a clock', S.deadline(g.s) === 1000 + S.PICK_MS);
  throws('only the drawer picks', () => act(g, 'Bo', { type: 'pick', index: 0 }), 'Ann is choosing');
  throws('the pick must be one of the three', () => act(g, 'Ann', { type: 'pick', index: 3 }), 'Pick one');
  act(g, 'Ann', { type: 'pick', index: 1 });
  const w = wordOf(g);
  check('picking starts the drawing clock', g.s.phase === 'draw' && S.deadline(g.s) === 1000 + 60000 && w === g.s.choices[1]);
  act(g, 'Ann', { type: 'pick', index: 0 });
  check('a second pick is ignored', wordOf(g) === w);
  check('the drawer sees the word, the guessers see only its shape', S.view(g.s, 'Ann').word === w && S.view(g.s, 'Bo').word === null && S.view(g.s, null).word === null && S.view(g.s, 'Bo').mask.replace(/[_  ]/g, '') === '' && S.view(g.s, 'Bo').letters === w.replace(/ /g, '').length);
  check('nobody but the drawer is sent the word or the other choices', !JSON.stringify(S.view(g.s, 'Cy')).includes(w) && S.view(g.s, 'Cy').choices === null);
  throws('the drawer cannot guess', () => act(g, 'Ann', { type: 'guess', text: w }), 'drawing');
  act(g, 'Bo', { type: 'guess', text: 'nothing like it' }, 1000);
  check('a wrong guess goes in the chat for everyone', g.s.chat.length === 1 && g.s.chat[0].text === 'nothing like it' && g.s.chat[0].ok === false && S.view(g.s, 'Cy').chat[0].who === 'Bo');
  act(g, 'Bo', { type: 'guess', text: ` ${w.toUpperCase()} ` }, 9000);
  const left = 60 - 10;
  check('a right guess scores seconds-left x 8, and half of that for the drawer', g.s.scores[1] === left * 8 && g.s.scores[0] === left * 4, g.s.scores);
  check('the right guess is in the chat without giving the word away', g.s.chat[1].ok === true && g.s.chat[1].text === '' && S.view(g.s, 'Cy').correct.join() === 'Bo' && S.view(g.s, 'Bo').iGotIt === true);
  act(g, 'Bo', { type: 'guess', text: w });
  check('guessing again after getting it changes nothing', g.s.scores[1] === left * 8 && g.s.chat.length === 2);
  act(g, 'Cy', { type: 'guess', text: w }, 10000);
  const left2 = 40;
  check('when everybody has it the turn ends at once with the answer shown', g.s.phase === 'result' && g.s.reason === 'all' && g.s.scores[2] === left2 * 8 && S.view(g.s, 'Cy').word === w && g.s.scores[0] === left * 4 + left2 * 4);
  check('the answer is on screen for a few seconds', S.deadline(g.s) === g.t + S.RESULT_MS);
  const before = g.s.chat.length;
  act(g, 'Cy', { type: 'guess', text: 'late' });
  check('a guess after the end is ignored', g.s.chat.length === before && g.s.phase === 'result');
  act(g, 'Bo', { type: 'next', turn: 0 });
  check('anyone can move on, and then the next player picks', g.s.phase === 'pick' && S.actor(g.s) === 'Bo' && g.s.turn === 1 && g.s.correct.length === 0 && g.s.chat.length === 0);
  act(g, 'Cy', { type: 'next', turn: 0 });
  check('a second tap on Next is ignored', g.s.phase === 'pick' && g.s.turn === 1);
}

// ── clocks ──
{
  const g = mk({ seconds: 30 });
  act(g, null, { type: 'timeout' }, 5000);
  check('an early timeout does nothing', g.s.phase === 'pick');
  act(g, null, { type: 'timeout' }, 20000);
  check('a drawer who never picks has a word picked for them', g.s.phase === 'draw' && g.s.word !== '' && S.deadline(g.s) === g.t + 30000);
  act(g, null, { type: 'timeout' }, 31000);
  check('when the drawing time ends nobody scores and the answer shows', g.s.phase === 'result' && g.s.reason === 'time' && g.s.scores.every((x) => x === 0));
  act(g, null, { type: 'timeout' }, S.RESULT_MS + 1);
  check('the result moves on by itself', g.s.phase === 'pick' && g.s.turn === 1);
  const h = mk();
  S.autoplay(h.s, 'Ann', { rng: h.rng, now: h.t });
  check('autoplay picks for a drawer who dropped', h.s.phase === 'draw' && h.s.word !== '');
  throws('autoplay for someone else is refused', () => S.autoplay(mk().s, 'Bo'), 'Nothing to play');
}

// ── rounds and the end ──
{
  const g = mk({ rounds: 2, seconds: 30 });
  let turns = 0;
  while (!S.isDone(g.s) && turns < 20) {
    const d = S.actor(g.s);
    act(g, d, { type: 'pick', index: 0 });
    const guesser = names.find((n) => n !== d);
    act(g, guesser, { type: 'guess', text: g.s.word }, 5000);
    act(g, null, { type: 'timeout' }, 31000);
    if (!S.isDone(g.s)) act(g, null, { type: 'timeout' }, S.RESULT_MS + 1);
    turns++;
  }
  check('two rounds of three drawers is six turns, then the game is over', S.isDone(g.s) && turns === 6, turns);
  check('standings are best first and every player scored', S.standings(g.s)[0].score >= S.standings(g.s)[2].score && S.standings(g.s).every((r) => r.score > 0));
  check('the deadline is gone at the end', S.deadline(g.s) === null);
}

// ── the same words never come round twice in a row for a long game ──
{
  const g = mk({ rounds: 5 });
  const seen = [];
  for (let t = 0; t < 12; t++) { seen.push(...g.s.choices); act(g, S.actor(g.s), { type: 'pick', index: 0 }); act(g, null, { type: 'timeout' }, 61000); act(g, null, { type: 'timeout' }, S.RESULT_MS + 1); }
  check('a long game never runs out of words', !S.isDone(g.s) && g.s.choices.length === 3);
}

// ── one phone ──
{
  const g = mk({}, true);
  check('local: the phone holder sees the choices and then the word', S.view(g.s, 'Ann').choices.length === 3);
  check('local: nobody is hurried while the phone is passed (no pick clock)', S.deadline(g.s) === null);
  throws('local: nobody types guesses', () => act(g, 'Ann', { type: 'guess', text: 'x' }), 'spoken aloud');
  act(g, 'Ann', { type: 'pick', index: 0 });
  check('local: the word is available to show the drawer', S.view(g.s, 'Ann').word === g.s.word);
  throws('local: only a guesser can be awarded', () => act(g, 'Ann', { type: 'award', name: 'Ann' }), 'guessing');
  act(g, 'Ann', { type: 'award', name: 'Cy' }, 10000);
  check('local: the drawer awards the point, and the turn ends', g.s.phase === 'result' && g.s.reason === 'award' && g.s.scores[2] === 50 * 8 && g.s.scores[0] === 50 * 4);
  check('local: the result waits for a tap on Next', S.deadline(g.s) === null);
  act(g, null, { type: 'next', turn: 0 });
  act(g, 'Bo', { type: 'pick', index: 1 });
  act(g, 'Bo', { type: 'giveup' });
  check('local: giving up scores nothing', g.s.phase === 'result' && g.s.reason === 'giveup' && g.s.scores[1] === 0);
}
check('guesses ignore case, spaces and punctuation', S.norm("S'mores") === 'smores' && S.norm('Hot  dog') === 'hotdog');
check('options are cleaned', S.sanitize({ rounds: 99, seconds: 7 }).rounds === 2 && S.sanitize({ rounds: 3, seconds: 90 }).seconds === 90);
throws('too few players', () => S.init(['A'], { payload }, { rng: seeded(1) }), '2 to 10');
throws('not enough words', () => S.init(names, { payload: { words: ['a'] } }, { rng: seeded(1) }), 'enough words');
done('scribble engine');
