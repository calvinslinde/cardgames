// node tools/test_quiplash.mjs: rules and fuzz tests for the Quiplash engine.
import * as Q from '../js/engines/quiplash.js';
import { seeded, EngineError } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const payload = { prompts: Array.from({ length: 40 }, (_, i) => `Prompt ${i}`) };
const mk = (names = ['Ann', 'Bo', 'Cy', 'Di'], seed = 8) => { const rng = seeded(seed); return { s: Q.init(names, { payload }, { rng }), rng }; };
const act = (g, who, a) => { rt(g.s); return Q.reduce(g.s, a, { who, rng: g.rng, now: 0 }); };
const answerAll = (g) => { for (const n of g.s.players) { for (const t of Q.view(g.s, n).myTasks || []) if (!t.answered) act(g, n, { type: 'answer', task: t.id, text: `${n} says ${t.prompt}` }); } };

{
  const g = mk();
  check('round 1: everyone gets two prompts, each prompt goes to two players', g.s.tasks.length === 8 && g.s.players.every((_, i) => g.s.tasks.filter((t) => t.player === i).length === 2));
  const vb = Q.view(g.s, 'Bo');
  check('a player sees only their own prompts', vb.myTasks.length === 2 && vb.myTasks.every((t) => !t.answered) && !JSON.stringify(Q.view(g.s, 'Ann')).includes(`"player"`) );
  const t0 = Q.view(g.s, 'Bo').myTasks[0];
  throws('cannot answer someone else\'s prompt', () => { const other = g.s.tasks.find((t) => t.player !== 1); act(g, 'Bo', { type: 'answer', task: other.id, text: 'x' }); }, "isn't yours");
  throws('an answer cannot be empty', () => act(g, 'Bo', { type: 'answer', task: t0.id, text: '  ' }), 'write an answer');
  act(g, 'Bo', { type: 'answer', task: t0.id, text: 'a very funny thing' });
  throws('one answer per prompt', () => act(g, 'Bo', { type: 'answer', task: t0.id, text: 'again' }), 'already');
  check('the answer is hidden from the others until the reveal', !JSON.stringify(Q.view(g.s, 'Cy')).includes('very funny'));
  answerAll(g);
  check('when every answer is in, voting starts on the first matchup', g.s.phase === 'vote' && g.s.matchups.length === 4);
  const m = Q.view(g.s, 'Ann').matchup;
  check('the matchup shows two anonymous answers; the two writers cannot vote', m.a1 && m.a2 && !('p1' in m) && (m.mine ? !m.canVote : true));
  const mu = g.s.matchups[g.s.cur];
  const writers = [g.s.players[mu.p1], g.s.players[mu.p2]];
  throws('a writer cannot vote on their own matchup', () => act(g, writers[0], { type: 'vote', choice: 1 }), 'sit this vote out');
  const voters = g.s.players.filter((n) => !writers.includes(n));
  act(g, voters[0], { type: 'vote', choice: 1 });
  throws('one vote each', () => act(g, voters[0], { type: 'vote', choice: 2 }), 'already');
  throws('a vote is 1 or 2', () => act(g, voters[1], { type: 'vote', choice: 3 }), 'one of the two');
  act(g, voters[1], { type: 'vote', choice: 1 });
  check('after the last vote the answers are revealed with names and points: a unanimous answer is a QUIPLASH', g.s.phase === 'reveal' && g.s.reveal.answers[0].votes === 2 && g.s.reveal.answers[0].quiplash === true && g.s.reveal.answers[0].pts === 2 * 100 + 150 && g.s.scores[writers[0]] === 350 && g.s.scores[writers[1]] === 0);
  act(g, 'Cy', { type: 'next' });
  check('next goes to the next matchup', g.s.phase === 'vote' && g.s.cur === 1);
}
{
  // whole game by autoplay and by "next"
  let bad = 0;
  for (let seed = 1; seed <= 100; seed++) {
    const rng = seeded(seed); const n = 3 + Math.floor(rng() * 6);
    const s = Q.init(Array.from({ length: n }, (_, i) => 'P' + i), { payload }, { rng });
    let guard = 0;
    while (!Q.isDone(s) && guard++ < 3000) {
      if (['reveal', 'board', 'last_reveal'].includes(s.phase)) { Q.reduce(s, { type: 'next' }, { who: 'P0', rng, now: 0 }); continue; }
      const w = Q.pending(s)[0];
      try { Q.autoplay(s, w, { rng, now: 0 }); } catch (e) { bad++; console.log('autoplay', e.message, s.phase); break; }
    }
    if (!Q.isDone(s) || s.round !== 3) { bad++; console.log('bad game', seed, s.phase, s.round); }
    const total = Object.values(s.scores).reduce((a, b) => a + b, 0);
    if (total <= 0) { bad++; console.log('no points', seed); }
  }
  check('100 full games (3 rounds incl. the Last Lash) finish with points handed out', bad === 0, bad);
}
{
  // last lash: cannot vote for your own answer; 300 a vote
  const g = mk(['Ann', 'Bo', 'Cy']); g.s.round = 3; g.s.pool = g.s.pool.slice(); 
  Q.init; // (round 3 is reached through play; set up directly for a focused check)
  const s2 = Q.init(['Ann', 'Bo', 'Cy'], { payload }, { rng: seeded(3) });
  s2.round = 3; s2.scores = { Ann: 0, Bo: 0, Cy: 0 };
  // jump straight into a last-lash writing phase
  s2.tasks = [0, 1, 2].map((i) => ({ id: i, matchup: 0, player: i, prompt: 'Last one', answer: null })); s2.phase = 'write';
  const G = { s: s2, rng: seeded(4) };
  for (const [i, n] of ['Ann', 'Bo', 'Cy'].entries()) act(G, n, { type: 'answer', task: i, text: `${n} answer` });
  check('everyone answers the same prompt, then everyone votes', s2.phase === 'last_vote' && s2.last.answers.length === 3);
  const own = s2.last.answers.findIndex((a) => a.player === 0);
  throws('you cannot vote for your own answer', () => act(G, 'Ann', { type: 'last_vote', index: own }), 'own answer');
  const idxOf = (p) => s2.last.answers.findIndex((a) => a.player === p);
  act(G, 'Ann', { type: 'last_vote', index: idxOf(1) }); act(G, 'Bo', { type: 'last_vote', index: idxOf(2) }); act(G, 'Cy', { type: 'last_vote', index: idxOf(1) });
  check('300 points a vote: Bo got two, Cy got one', s2.phase === 'last_reveal' && s2.scores.Bo === 600 && s2.scores.Cy === 300 && s2.scores.Ann === 0);
  act(G, 'Ann', { type: 'next' });
  check('then the game is over', s2.phase === 'done' && Q.standings(s2)[0].name === 'Bo');
}
throws('too few players', () => Q.init(['A', 'B'], { payload }, { rng: seeded(1) }), '3 to 8');
done('quiplash engine');
