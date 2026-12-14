// node tools/test_mlt.mjs: rules and fuzz tests for the Most Likely To engine.
import * as M from '../js/engines/mlt.js';
import { seeded, EngineError } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const payload = { prompts: Array.from({ length: 12 }, (_, i) => `do thing ${i}`) };
const mk = (names = ['Ann', 'Bo', 'Cy', 'Di'], seed = 4) => { const rng = seeded(seed); return { s: M.init(names, { payload }, { rng }), rng }; };
const act = (g, who, a, extra = {}) => { rt(g.s); return M.reduce(g.s, a, { who, rng: g.rng, now: 0, ...extra }); };

{
  const g = mk();
  check('a round starts in voting with nobody having voted', g.s.phase === 'vote' && M.pending(g.s).length === 4 && M.actor(g.s) === 'Ann');
  throws('cannot vote for yourself', () => act(g, 'Ann', { type: 'vote', target: 'Ann' }), 'yourself');
  throws('cannot vote for a stranger', () => act(g, 'Ann', { type: 'vote', target: 'Zed' }), 'one of the players');
  throws('a stranger cannot vote', () => act(g, 'Zed', { type: 'vote', target: 'Ann' }), 'not in this game');
  act(g, 'Ann', { type: 'vote', target: 'Bo' });
  const vb = M.view(g.s, 'Cy');
  check('nobody sees anyone else\'s vote before the reveal', vb.myVote === null && vb.voted.join() === 'Ann' && !JSON.stringify(vb).includes('"votes"'));
  check('a voter sees their own vote', M.view(g.s, 'Ann').myVote === 'Bo');
  act(g, 'Ann', { type: 'vote', target: 'Cy' });
  check('a vote can be changed until the round closes', M.view(g.s, 'Ann').myVote === 'Cy');
  act(g, 'Bo', { type: 'vote', target: 'Cy' }); act(g, 'Cy', { type: 'vote', target: 'Bo' });
  check('still open until everyone has voted', g.s.phase === 'vote' && M.pending(g.s).join() === 'Di');
  act(g, 'Di', { type: 'vote', target: 'Cy' });
  check('the last vote closes the round: Cy has 3 votes, is ejected and gets a sus point', g.s.phase === 'reveal' && g.s.result.ejected.join() === 'Cy' && g.s.players[2].sus === 1 && g.s.result.counts[0].name === 'Cy' && g.s.result.counts[0].votes === 3);
  throws('no more votes after the reveal', () => act(g, 'Ann', { type: 'vote', target: 'Bo' }), 'over');
  act(g, 'Bo', { type: 'next' });
  check('anyone can move on: a fresh round with a new prompt', g.s.phase === 'vote' && g.s.round === 2 && g.s.votes.every((v) => v === null));
  for (const [w, t] of [['Ann', 'Bo'], ['Bo', 'Ann'], ['Cy', 'Bo'], ['Di', 'Ann']]) act(g, w, { type: 'vote', target: t });
  check('a tie ejects nobody and gives nobody sus', g.s.result.tie === true && g.s.players.every((p, i) => p.sus === (i === 2 ? 1 : 0)));
  throws('only the host ends the game', () => act(g, 'Bo', { type: 'end' }, { host: 'Ann' }), 'host');
  act(g, 'Ann', { type: 'end' }, { host: 'Ann' });
  check('the host ends it with standings', g.s.phase === 'done' && M.standings(g.s)[0].name === 'Cy' && M.isDone(g.s));
}
throws('too few players', () => M.init(['A', 'B'], { payload }, { rng: seeded(1) }), '3 to 15');
throws('no prompts', () => M.init(['A', 'B', 'C'], { payload: { prompts: [] } }, { rng: seeded(1) }), 'no prompts');
{
  let bad = 0;
  for (let seed = 1; seed <= 150; seed++) {
    const rng = seeded(seed); const n = 3 + Math.floor(rng() * 12);
    const s = M.init(Array.from({ length: n }, (_, i) => 'P' + i), { payload }, { rng });
    let rounds = 0;
    while (!M.isDone(s) && rounds < 40) {
      while (s.phase === 'vote') { const w = M.pending(s)[0]; try { M.autoplay(s, w, { rng, now: 0 }); } catch (e) { bad++; console.log(e.message); break; } }
      if (s.phase === 'reveal') { rounds++; M.reduce(s, rounds >= 5 ? { type: 'end' } : { type: 'next' }, { who: 'P0', host: 'P0', rng, now: 0 }); }
    }
    if (!M.isDone(s) || s.players.reduce((a, p) => a + p.sus, 0) > rounds) { bad++; console.log('bad game', seed); }
  }
  check('150 full autoplayed games end cleanly', bad === 0, bad);
}
done('most likely to engine');
