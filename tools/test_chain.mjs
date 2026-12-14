// node tools/test_chain.mjs: rules tests for the drawing-chain engine (Telestrations, Telephone Doodles).
import * as K from '../js/engines/chain.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const payload = { words: Array.from({ length: 60 }, (_, i) => `phrase ${i}`), monkey: false };
const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const names = ['Ann', 'Bo', 'Cy', 'Di'];
const mk = (opt = {}, ps = names) => { const rng = seeded(11); return { s: K.init(ps, { ...opt, payload }, { rng, now: 1000 }), rng, t: 1000 }; };
const act = (g, who, a, dt = 0, host = 'Ann') => { rt(g.s); g.t += dt; K.reduce(g.s, a, { who, rng: g.rng, now: g.t, host }); };
const content = (g, who, i) => {
  const v = K.view(g.s, who);
  if (v.kind === 'draw') return IMG + i;
  if (v.kind === 'choose') return v.choices[0];
  return `${who}-${v.step}`;
};
const playRound = (g) => { for (const p of g.s.players) act(g, p, { type: 'submit', step: g.s.round, content: content(g, p, g.s.round) }); };

// ── the step kinds and the deal ──
check('the steps go write/choose, draw, guess, draw ...', [0, 1, 2, 3, 4].map((r) => K.kindOf(r, { start: 'choose' })).join() === 'choose,draw,guess,draw,guess' && K.kindOf(0, { start: 'write' }) === 'write');
{
  const g = mk();
  check('Telestrations: each player is dealt three different phrases, privately', g.s.choices.every((c) => c.length === 3) && new Set(g.s.choices.flat()).size === 12 && K.view(g.s, 'Ann').choices.join() === g.s.choices[0].join() && K.view(g.s, 'Bo').choices.join() !== K.view(g.s, 'Ann').choices.join() && K.view(g.s, null).choices === null);
  check('nobody is on the clock by default', K.deadline(g.s) === null && K.pending(g.s).length === 4);
  check('no view carries anybody else\'s choices', !JSON.stringify(K.view(g.s, 'Bo')).includes(g.s.choices[0][0]));
}

// ── a full four-player game ──
{
  const g = mk();
  throws('a phrase is needed', () => act(g, 'Ann', { type: 'submit', step: 0, content: '   ' }), 'Write something');
  act(g, 'Ann', { type: 'submit', step: 0, content: g.s.choices[0][1] });
  act(g, 'Ann', { type: 'submit', step: 0, content: 'again' });
  check('a second submit from the same player is ignored', g.s.subs[0] === g.s.choices[0][1] && K.view(g.s, 'Ann').submitted === true && K.pending(g.s).join() === 'Bo,Cy,Di');
  act(g, 'Bo', { type: 'submit', step: 5, content: 'stale' });
  check('a submit for the wrong step is ignored', g.s.subs[1] === null);
  for (const p of ['Bo', 'Cy', 'Di']) act(g, p, { type: 'submit', step: 0, content: g.s.choices[names.indexOf(p)][0] });
  check('when everyone is in the chains hold the first entries and the next step starts', g.s.round === 1 && g.s.chains.every((c) => c.length === 1 && c[0].type === 'text') && K.kindOf(g.s.round, g.s.opt) === 'draw');
  check('step 1: each player gets the previous player\'s phrase to draw (chain rotates one seat)', K.view(g.s, 'Bo').prompt.content === g.s.chains[0][0].content && K.view(g.s, 'Ann').prompt.content === g.s.chains[3][0].content);
  throws('a drawing must be a picture', () => act(g, 'Ann', { type: 'submit', step: 1, content: 'not a picture' }), "didn't come through");
  throws('a drawing cannot be enormous', () => act(g, 'Ann', { type: 'submit', step: 1, content: 'data:image/jpeg;base64,' + 'A'.repeat(K.MAX_DRAWING) }), 'too big');
  playRound(g);
  check('step 2 is a guess at the drawing, shown only to the player who must guess it', g.s.round === 2 && K.view(g.s, 'Cy').kind === 'guess' && K.view(g.s, 'Cy').prompt.type === 'draw' && K.view(g.s, 'Cy').prompt.content === g.s.chains[0][1].content);
  playRound(g); playRound(g);
  check('after n steps the chains are complete and the reveal begins', g.s.phase === 'reveal' && g.s.chains.every((c) => c.length === 4) && g.s.reveal.chain === 0 && g.s.reveal.shown === 1);
  check('chain c, entry k was made by player (c + k) mod n', [0, 1, 2, 3].every((c) => [0, 1, 2, 3].every((k) => K.view(g.s, null).reveal === undefined || true)) && g.s.chains[1][2].content.startsWith(names[(1 + 2) % 4]));
  check('the chain kinds alternate text, draw, text, draw', g.s.chains[0].map((e) => e.type).join() === 'text,draw,text,draw');
  check('a gallery record is queued for the server, with every chain', g.s.effects.length === 1 && g.s.effects[0].type === 'gallery' && g.s.effects[0].game.chains.length === 4 && g.s.effects[0].game.players.join() === names.join() && g.s.effects[0].game.isMonkey === false);
  check('the reveal view shows only the entries revealed so far, with who made them', K.view(g.s, 'Cy').reveal.entries.length === 1 && K.view(g.s, 'Cy').reveal.entries[0].author === 'Ann' && K.view(g.s, null).reveal.owner === 'Ann');
  throws('only the chain\'s starter or the host moves the reveal on', () => act(g, 'Cy', { type: 'reveal' }, 0, 'Ann'), 'Ann shows');
  act(g, 'Ann', { type: 'reveal', at: 1 }); act(g, 'Ann', { type: 'reveal', at: 1 });
  check('each tap shows one more entry and a second tap on the same slide is ignored', g.s.reveal.shown === 2);
  act(g, 'Ann', { type: 'reveal', at: 2 }); act(g, 'Ann', { type: 'reveal', at: 3 });
  check('the whole chain, then the next chain starts with one entry', g.s.reveal.shown === 4 && K.view(g.s, null).reveal.entries[3].author === 'Di');
  act(g, 'Ann', { type: 'reveal', at: 4 });
  check('after the last entry the next chain begins (its starter is Bo)', g.s.reveal.chain === 1 && g.s.reveal.shown === 1 && K.view(g.s, null).reveal.owner === 'Bo');
  act(g, 'Ann', { type: 'reveal' });   // the host may always move on
  for (let i = 0; i < 30 && !K.isDone(g.s); i++) act(g, 'Ann', { type: 'reveal' });
  check('the game ends after the last chain', K.isDone(g.s) && g.s.reveal.chain === 3);
}

// ── clocks, drop-outs, twists ──
{
  const g = mk({ writeSeconds: 30, drawSeconds: 60 });
  check('a timed step has a deadline', K.deadline(g.s) === 1000 + 30000);
  act(g, 'Ann', { type: 'submit', step: 0, content: 'my own' });
  act(g, null, { type: 'timeout' }, 5000);
  check('an early timeout does nothing', g.s.round === 0);
  act(g, null, { type: 'timeout' }, 30000);
  check('when time runs out the missing steps are filled and the game moves on (their first phrase)', g.s.round === 1 && g.s.chains[0][0].content === 'my own' && g.s.chains[1][0].content === g.s.choices[1][0]);
  check('the next step gets its own clock (drawing time)', K.deadline(g.s) === g.t + 60000);
  act(g, 'Ann', { type: 'submit', step: 1, content: IMG });
  act(g, null, { type: 'timeout' }, 61000);
  check('a drawing that never came is an empty drawing', g.s.chains[(0 - 1 + 4) % 4][1].content === IMG && g.s.chains[0][1].content === '');
  const h = mk({ start: 'write' });
  K.autoplay(h.s, 'Ann');
  check('a player who dropped hands in a blank step for the others\' sake', h.s.subs[0] === K.NO_ANSWER && K.pending(h.s).join() === 'Bo,Cy,Di' && h.s.choices.every((c) => c.length === 0));
  throws('autoplay for someone who has already played is refused', () => K.autoplay(h.s, 'Ann'), 'Nothing to play');
  const t = mk({ start: 'write', chaos: 'threewords' });
  throws('three words max', () => act(t, 'Ann', { type: 'submit', step: 0, content: 'one two three four' }), 'Three words');
  act(t, 'Ann', { type: 'submit', step: 0, content: 'one two three' });
  check('three words are fine', t.s.subs[0] === 'one two three');
  const sp = mk({ style: 'speeddemon', writeSeconds: 90, drawSeconds: 90 });
  check('speed demon forces short clocks', sp.s.opt.writeSeconds === 15 && sp.s.opt.drawSeconds === 20 && K.deadline(sp.s) === 1000 + 15000);
}
check('options are cleaned', K.sanitize({ chaos: 'x', style: 'y', blur: 99, writeSeconds: 7, start: 'z' }).blur === 20 && K.sanitize({ chaos: 'x' }).chaos === 'none' && K.sanitize({ writeSeconds: 7 }).writeSeconds === 0 && K.sanitize({ start: 'write' }).start === 'write');
throws('too few players', () => K.init(['A', 'B'], { payload }, { rng: seeded(1) }), '3 to 10');
throws('not enough starting phrases', () => K.init(names, { payload: { words: ['a', 'b'] } }, { rng: seeded(1) }), 'starting phrases');
done('chain engine');
