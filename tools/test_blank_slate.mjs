// node tools/test_blank_slate.mjs: rules tests for the Blank Slate engine.
import * as B from '../js/engines/blank_slate.js';
import { seeded, EngineError } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const payload = { prompts: Array.from({ length: 30 }, (_, i) => `_____ WORD${i}`) };
const mk = (names = ['Ann', 'Bo', 'Cy', 'Di'], seed = 6) => { const rng = seeded(seed); return { s: B.init(names, { payload }, { rng }), rng }; };
const act = (g, who, a) => { rt(g.s); return B.reduce(g.s, a, { who, rng: g.rng, now: 0 }); };
const round = (g, words) => { act(g, g.s.players[g.s.picker].name, { type: 'pick', index: 0 }); for (const [n, w] of Object.entries(words)) act(g, n, { type: 'write', word: w }); };

{
  const g = mk();
  check('a round starts with the picker choosing between two phrases', g.s.phase === 'pick' && B.actor(g.s) === 'Ann' && B.view(g.s, 'Bo').choices.length === 2);
  throws('only the picker chooses', () => act(g, 'Bo', { type: 'pick', index: 0 }), 'choosing');
  throws('the choice must be one of two', () => act(g, 'Ann', { type: 'pick', index: 2 }), 'one of the two');
  throws('no writing before a phrase is chosen', () => act(g, 'Bo', { type: 'write', word: 'x' }), 'collected');
  act(g, 'Ann', { type: 'pick', index: 1 });
  check('the chosen phrase is the prompt', g.s.prompt === g.s.choices[1] && g.s.phase === 'write' && B.view(g.s, 'Bo').choices === null);
  throws('a word is needed', () => act(g, 'Bo', { type: 'write', word: '   ' }), 'write a word');
  act(g, 'Bo', { type: 'write', word: ' Lake  ' });
  check('words are tidied and kept secret from others', g.s.answers[1] === 'LAKE' && B.view(g.s, 'Cy').myWord === undefined && B.view(g.s, 'Bo').myWord === 'LAKE' && !JSON.stringify(B.view(g.s, 'Cy')).includes('LAKE'));
  throws('one word per round', () => act(g, 'Bo', { type: 'write', word: 'x' }), 'already');
  act(g, 'Ann', { type: 'write', word: 'lake' }); act(g, 'Cy', { type: 'write', word: 'dock' });
  check('still collecting', g.s.phase === 'write' && B.pending(g.s).join() === 'Di');
  act(g, 'Di', { type: 'write', word: 'boat' });
  const r = B.view(g.s, 'Di').result;
  check('exactly two matching words score 3 each, unique words score nothing', g.s.phase === 'reveal' && r.rows[0].word === 'LAKE' && r.rows[0].points === 3 && g.s.players[0].score === 3 && g.s.players[1].score === 3 && g.s.players[2].score === 0 && g.s.players[3].score === 0);
  act(g, 'Cy', { type: 'next' });
  check('next round: the next player picks, fresh phrases', g.s.phase === 'pick' && B.actor(g.s) === 'Bo' && g.s.round === 2 && g.s.prompt === null);
  round(g, { Ann: 'sun', Bo: 'sun', Cy: 'sun', Di: 'moon' });
  check('three or more matching words score 1 each', g.s.players[0].score === 4 && g.s.players[1].score === 4 && g.s.players[2].score === 1 && g.s.players[3].score === 0);
}
{
  const g = mk(); g.s.players[0].score = 24;
  round(g, { Ann: 'a', Bo: 'a', Cy: 'b', Di: 'c' });
  check('reaching 25 flags the win', g.s.result.winnerFound === true);
  act(g, 'Bo', { type: 'next' });
  check('then the game ends with standings', g.s.phase === 'done' && B.standings(g.s)[0].name === 'Ann' && B.isDone(g.s));
}
{
  const g = mk(); act(g, 'Ann', { type: 'pick', index: 0 });
  B.autoplay(g.s, 'Bo', { rng: g.rng, now: 0 }); act(g, 'Ann', { type: 'write', word: 'x' }); act(g, 'Cy', { type: 'write', word: 'x' });
  B.autoplay(g.s, 'Di', { rng: g.rng, now: 0 });
  check('players who dropped are skipped: they score nothing and match nobody', g.s.phase === 'reveal' && g.s.result.skipped.join() === 'Bo,Di' && g.s.players[0].score === 3 && g.s.players[1].score === 0);
}
throws('too few players', () => B.init(['A', 'B'], { payload }, { rng: seeded(1) }), '3 to 8');
{
  let bad = 0;
  for (let seed = 1; seed <= 120; seed++) {
    const rng = seeded(seed); const n = 3 + Math.floor(rng() * 6);
    const s = B.init(Array.from({ length: n }, (_, i) => 'P' + i), { payload }, { rng });
    let guard = 0;
    while (!B.isDone(s) && guard++ < 2000) {
      const pend = B.pending(s);
      if (s.phase === 'reveal') { B.reduce(s, { type: 'next' }, { who: 'P0', rng, now: 0 }); continue; }
      const w = pend[0];
      if (s.phase === 'pick') B.reduce(s, { type: 'pick', index: Math.floor(rng() * 2) }, { who: w, rng, now: 0 });
      else B.reduce(s, { type: 'write', word: ['LAKE', 'DOCK', 'BOAT', 'SUN', 'FISH'][Math.floor(rng() * 5)] }, { who: w, rng, now: 0 });
    }
    if (!B.isDone(s) || !s.players.some((p) => p.score >= B.TARGET)) { bad++; console.log('bad game', seed, guard); }
  }
  check('120 full games reach 25 points and end', bad === 0, bad);
}
done('blank slate engine');
