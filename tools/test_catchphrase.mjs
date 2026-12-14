// node tools/test_catchphrase.mjs: rules tests for the Catchphrase engine.
import * as C from '../js/engines/catchphrase.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const payload = { words: Array.from({ length: 40 }, (_, i) => `phrase ${i}`) };
const mk = (players, opt = {}, local = false) => { const rng = seeded(5); return { s: C.init(players, { ...opt, payload }, { rng, local }), rng, t: 1000 }; };
const act = (g, who, a, dt = 0) => { rt(g.s); g.t += dt; C.reduce(g.s, a, { who, rng: g.rng, now: g.t }); };
const online = (opt) => mk(['Ann', 'Bo', 'Cy', 'Di'], opt);

// ── teams ──
check('players alternate between the teams by seat', JSON.stringify(C.assignTeams(['A', 'B', 'C', 'D'])) === '[0,1,0,1]');
check('the host can move a player (names match without regard to case)', JSON.stringify(C.assignTeams(['A', 'B', 'C', 'D'], { b: 1 })) === '[0,0,0,1]');
check('neither team is ever left empty', C.assignTeams(['A', 'B'], { A: 1, B: 1 }).includes(1) && C.assignTeams(['A', 'B'], { A: 2, B: 2 }).includes(0));
{
  const g = online({ teams: { Bo: 1 } });
  check('online: two named teams built from the roster', g.s.teams[0].members.join() === 'Ann,Bo,Cy' && g.s.teams[1].members.join() === 'Di' && g.s.teams[0].name === 'Team Blue');
  const h = online();
  check('by default Blue is Ann and Cy, Green is Bo and Di', h.s.teams[0].members.join() === 'Ann,Cy' && h.s.teams[1].members.join() === 'Bo,Di');
}

// ── an online round ──
{
  const g = online({ seconds: 30 });
  const first = g.s.cur;
  check('Team Blue goes first and its first member is the describer', g.s.active === 0 && first === 'Ann' && C.actor(g.s) === 'Ann' && C.pending(g.s).join() === 'Ann' && g.s.phase === 'claim');
  check('before the clock starts nobody is sent a phrase', ['Ann', 'Bo', 'Di', null].every((w) => C.view(g.s, w).word === null) && C.deadline(g.s) === null);
  throws('only the describer can start', () => act(g, 'Bo', { type: 'start' }), "Ann's turn");
  act(g, 'Ann', { type: 'pass' });
  check('the describer can pass to a teammate', g.s.cur === 'Cy' && C.actor(g.s) === 'Cy');
  act(g, 'Cy', { type: 'start', round: 1 });
  check('starting runs the server clock for the round length', g.s.phase === 'describing' && C.deadline(g.s) === 1000 + 30000);
  act(g, 'Cy', { type: 'start', round: 1 });
  check('a second tap on Start is ignored', g.s.phase === 'describing' && C.deadline(g.s) === 31000);
  const w = g.s.words[g.s.idx];
  check('only the describer is told the phrase', C.view(g.s, 'Cy').word === w && ['Ann', 'Bo', 'Di', null].every((x) => C.view(g.s, x).word === null), JSON.stringify(C.view(g.s, 'Ann')));
  check('no view contains the phrase list', !JSON.stringify(C.view(g.s, 'Bo')).includes('phrase 3'));
  throws('only the describer can mark it guessed', () => act(g, 'Ann', { type: 'guessed' }), "Cy's turn");
  act(g, 'Cy', { type: 'guessed' }, 10000);
  check('guessed: next phrase, the other team is up, and the clock waits', g.s.phase === 'claim' && g.s.active === 1 && g.s.cur === 'Bo' && g.s.left === 20000 && C.deadline(g.s) === null && g.s.words[g.s.idx] !== w);
  act(g, 'Bo', { type: 'start' });
  check('the other team gets the remaining time', C.deadline(g.s) === g.t + 20000);
  act(g, 'Bo', { type: 'skip' }, 1000);
  check('a skip costs two seconds and shows a new phrase', C.deadline(g.s) === g.t - 1000 + 20000 - 2000);
  act(g, 'Bo', { type: 'guessed' }, 3000);
  check('passed back: Blue again, and the next member of Blue describes', g.s.active === 0 && g.s.cur === 'Ann' && g.s.phase === 'claim');
  const w2 = g.s.words[g.s.idx];
  act(g, 'Ann', { type: 'start' });
  act(g, null, { type: 'timeout' }, 100);
  check('an early timeout does nothing', g.s.phase === 'describing');
  act(g, null, { type: 'timeout' }, 60000);
  check('when the clock runs out the team holding the phone loses and the other team scores', g.s.phase === 'buzzed' && g.s.last.caught === 0 && g.s.last.scorer === 1 && g.s.teams[1].score === 1 && g.s.teams[0].score === 0);
  act(g, 'Ann', { type: 'guessed' });
  check('a late Guessed after the buzzer changes nothing', g.s.phase === 'buzzed' && g.s.teams[1].score === 1);
  act(g, 'Bo', { type: 'next', round: 1 });
  check('next round: the team that scored starts, with a full clock', g.s.phase === 'claim' && g.s.active === 1 && g.s.left === 30000 && g.s.round === 2 && g.s.last === null);
  act(g, 'Ann', { type: 'next', round: 1 });
  check('a stale second Next is ignored', g.s.round === 2);
  check('Green is up and its next describer is Di (Bo went last)', g.s.cur === 'Di');
}

// ── buzz by lateness, scoring to the target, game over ──
{
  const g = online({ target: 3, seconds: 15 });
  for (let r = 1; r <= 5 && !C.isDone(g.s); r++) {
    const who = g.s.cur;
    act(g, who, { type: 'start' });
    act(g, who, { type: 'guessed' }, 20000);      // a Guessed that lands after the clock ran out is the buzzer, not a guess
    check(`round ${r}: a late Guessed counts as the buzzer`, g.s.phase === 'buzzed' && g.s.last.caught === g.s.active);
    act(g, 'Ann', { type: 'next', round: g.s.round });
  }
  check('the first team to the target wins and the game ends', C.isDone(g.s) && C.standings(g.s)[0].score === 3);
  check('standings list both teams, best first', C.standings(g.s).length === 2 && C.standings(g.s)[0].score >= C.standings(g.s)[1].score);
}
{
  const g = online({ seconds: 15 });
  act(g, 'Ann', { type: 'start' }); act(g, 'Ann', { type: 'skip' }, 14000); 
  check('a skip that uses up the last of the clock ends the round', g.s.phase === 'buzzed' && g.s.teams[1].score === 1);
}

// ── people who drop ──
{
  const g = online();
  C.autoplay(g.s, 'Ann');
  check('a describer who is away passes the turn to a teammate', g.s.cur === 'Cy' && g.s.phase === 'claim');
  const h = mk(['Ann', 'Bo'], { teams: { Ann: 1, Bo: 2 } });
  C.autoplay(h.s, 'Ann');
  check('a team of one whose describer is away forfeits the round', h.s.phase === 'buzzed' && h.s.teams[1].score === 1);
  throws('autoplay for someone who is not up is refused', () => C.autoplay(g.s, 'Bo'), 'Nothing to play');
}

// ── one phone ──
{
  const g = mk(['Team Blue', 'Team Green'], { seconds: 45, target: 5 }, true);
  check('local: the teams are the two players and nobody is "the describer"', g.s.teams.map((t) => t.name).join() === 'Team Blue,Team Green' && C.actor(g.s) === null && C.pending(g.s).length === 0);
  check('local: the phrase is covered before the round starts', C.view(g.s, null).word === null);
  act(g, null, { type: 'start' });
  check('local: starting shows the phrase and runs the clock', C.view(g.s, null).word !== null && C.deadline(g.s) === g.t + 45000);
  const d0 = C.deadline(g.s);
  act(g, null, { type: 'guessed' }, 5000);
  check('local: guessed passes the phone, covers the next phrase, and the clock keeps running', g.s.active === 1 && C.view(g.s, null).word === null && C.deadline(g.s) === d0 && g.s.phase === 'describing');
  act(g, null, { type: 'reveal' });
  check('local: the receiving team uncovers it', C.view(g.s, null).word !== null);
  act(g, null, { type: 'skip' }, 1000);
  check('local: skip takes two seconds off', C.deadline(g.s) === d0 - 2000);
  act(g, null, { type: 'timeout' }, 60000);
  check('local: the buzzer gives the point to the team that was not holding it', g.s.phase === 'buzzed' && g.s.last.caught === 1 && g.s.teams[0].score === 1);
  act(g, null, { type: 'next', round: 1 });
  check('local: the scoring team starts the next round', g.s.active === 0 && g.s.phase === 'claim');
  throws('local: two teams only', () => C.init(['A', 'B', 'C'], { payload }, { local: true, rng: seeded(1) }), 'Two teams');
}
check('options are cleaned', C.sanitize({ target: 99, seconds: 1, category: 'x', teams: { a: 1, b: 7 } }).target === 20 && C.sanitize({ seconds: 1 }).seconds === 15 && C.sanitize({ category: 'x' }).category === 'family' && Object.keys(C.sanitize({ teams: { a: 1, b: 7 } }).teams).join() === 'a');
throws('too few phrases', () => C.init(['A', 'B'], { payload: { words: ['x'] } }, { rng: seeded(1) }), 'enough phrases');
done('catchphrase engine');
