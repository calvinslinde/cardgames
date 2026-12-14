// node tools/test_storybook.mjs: rules tests for the Cozy Chronicles engine.
import * as B from '../js/engines/storybook.js';
import { STORIES } from '../js/story_templates.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const IMG = 'data:image/jpeg;base64,/9j/4AAQSkZJRg==';
const names = ['Ann', 'Bo', 'Cy', 'Di'];
const mk = (ps = names, local = false) => { const rng = seeded(21); return { s: B.init(ps, {}, { rng, now: 1000, local }), rng, t: 1000 }; };
const act = (g, who, a, host = 'Ann') => { rt(g.s); B.reduce(g.s, a, { who, rng: g.rng, now: g.t, host }); };
const fillFor = (g, who) => Object.fromEntries(g.s.assign[who].map((k) => [k, `w-${k}`]));

// ── every template is consistent ──
let bad = 0;
for (const n of Object.keys(STORIES)) for (const st of STORIES[n]) {
  const keys = new Set(st.blanks.map((b) => b.key));
  const used = [...st.sentences.join(' ').matchAll(/\{(\w+)\}/g)].map((m) => m[1]);
  if (used.some((k) => !keys.has(k)) || st.sentences.length !== Number(n)) bad++;
}
check('every story has one sentence per player and only blanks it defines', bad === 0, bad);

{
  const g = mk();
  const asked = Object.values(g.s.assign).flat();
  check('every blank the story uses is asked of exactly one player, and nobody is left out', new Set(asked).size === asked.length && asked.length === g.s.blanks.length && names.every((n) => g.s.assign[n].length >= 1));
  check('a view shows a player only their own blanks', B.view(g.s, 'Ann').mine.length === g.s.assign.Ann.length && B.view(g.s, 'Ann').mine.every((b) => b.label) && !JSON.stringify(B.view(g.s, 'Bo')).includes(g.s.assign.Ann[0]));
  check('and never the story, the words or anyone else\'s drawing yet', !JSON.stringify(B.view(g.s, 'Bo')).includes(g.s.template[0].slice(0, 12)));
  throws('every blank has to be filled', () => act(g, 'Ann', { type: 'words', words: {} }), 'every blank');
  act(g, 'Ann', { type: 'words', words: fillFor(g, 'Ann') });
  check('words are kept and the others are still being waited on', B.view(g.s, 'Ann').submitted === true && B.pending(g.s).join() === 'Bo,Cy,Di');
  act(g, 'Ann', { type: 'words', words: { [g.s.assign.Ann[0]]: 'changed' } });
  check('a second submit is ignored', g.s.words[g.s.assign.Ann[0]] === `w-${g.s.assign.Ann[0]}`);
  for (const p of ['Bo', 'Cy', 'Di']) act(g, p, { type: 'words', words: fillFor(g, p) });
  check('when the last word is in, the story is filled in and each player gets one sentence', g.s.phase === 'draw' && g.s.sentences.length === 4 && g.s.sentences.every((t) => !t.includes('{')) && B.view(g.s, 'Cy').sentence === g.s.sentences[2]);
  check('the words really are in the sentences', g.s.sentences.join(' ').includes('w-'));
  throws('a drawing must be a picture', () => act(g, 'Ann', { type: 'draw', image: 'x' }), "didn't come through");
  for (const p of names) act(g, p, { type: 'draw', image: IMG + p });
  check('with every drawing in, the storybook opens on page one and a gallery record is queued', g.s.phase === 'review' && g.s.page === 0 && g.s.effects.length === 1 && g.s.effects[0].game.chains.length === 4 && g.s.effects[0].game.isChronicles === true && g.s.effects[0].game.chains[1][0].type === 'text' && g.s.effects[0].game.chains[1][1].content === IMG + 'Bo');
  const v = B.view(g.s, 'Di');
  check('a page shows the sentence, the picture and who drew it', v.page === 0 && v.illustrator === 'Ann' && v.drawing === IMG + 'Ann' && v.sentence === g.s.sentences[0] && v.pages === 4);
  throws('only the illustrator or the host turns the page', () => act(g, 'Cy', { type: 'page' }, 'Ann'), 'Ann turns');
  act(g, 'Ann', { type: 'page', at: 0 }); act(g, 'Ann', { type: 'page', at: 0 });
  check('a page turns once even if tapped twice', g.s.page === 1);
  act(g, 'Ann', { type: 'page' }); act(g, 'Cy', { type: 'page' }); act(g, 'Di', { type: 'page' });
  check('after the last page the story is done', B.isDone(g.s));
}

// ── people who drop ──
{
  const g = mk();
  B.autoplay(g.s, 'Ann');
  check('a player who dropped has their blanks filled so the story goes on', B.pending(g.s).join() === 'Bo,Cy,Di' && g.s.assign.Ann.every((k) => g.s.words[k] === 'mystery'));
  for (const p of ['Bo', 'Cy', 'Di']) act(g, p, { type: 'words', words: fillFor(g, p) });
  B.autoplay(g.s, 'Bo');
  check('and their picture is an empty one', g.s.drawings[1] === '' && B.pending(g.s).join() === 'Ann,Cy,Di');
  throws('autoplay for someone who has played is refused', () => B.autoplay(g.s, 'Bo'), 'Nothing to play');
}

// ── one phone ──
{
  const g = mk(['A', 'B', 'C'], true);
  const seen = [];
  while (g.s.phase === 'words') { const who = B.actor(g.s); seen.push(who); act(g, who, { type: 'words', words: fillFor(g, who) }); }
  check('local: players take turns for their words, in seat order', seen.join() === 'A,B,C');
  const drew = [];
  while (g.s.phase === 'draw') { const who = B.actor(g.s); drew.push(who); act(g, who, { type: 'draw', image: IMG }); }
  check('local: and then for their pictures', drew.join() === 'A,B,C' && g.s.phase === 'review' && B.actor(g.s) === null);
}
for (const n of [3, 5, 8]) { const g = mk(Array.from({ length: n }, (_, i) => `P${i}`)); check(`a story exists for ${n} players`, g.s.sentences !== undefined && g.s.n === n && g.s.template.length === n); }
throws('too few players', () => B.init(['A', 'B'], {}, { rng: seeded(1) }), '3 to 8');
done('storybook engine');
