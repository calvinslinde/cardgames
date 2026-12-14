// node tools/test_cah.mjs: rules and fuzz tests for the fill-in-the-blank engine.
import * as C from '../js/engines/cah.js';
import { seeded, EngineError } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const mkDeck = (np = 20, nr = 200) => ({
  prompts: Array.from({ length: np }, (_, i) => ({ text: `Prompt ${i} is _______ and _______`, pick: i % 3 === 0 ? 2 : 1 })),
  responses: Array.from({ length: nr }, (_, i) => `Answer ${i}`),
});
const mk = (names = ['Ann', 'Bo', 'Cy', 'Di'], opt = {}, seed = 5, deck = mkDeck()) => { const rng = seeded(seed); return { s: C.init(names, { ...opt, payload: deck }, { rng }), rng }; };
const act = (g, who, a) => { rt(g.s); return C.reduce(g.s, a, { who, rng: g.rng, now: 0 }); };

{
  const g = mk();
  check('everyone starts with a full hand', g.s.hands.every((h) => h.length === C.HAND));
  check('Ann is the first Czar, the first player to submit is Bo', g.s.czar === 0 && C.actor(g.s) === 'Bo' && g.s.phase === 'submit');
  const vb = C.view(g.s, 'Bo');
  check('a player sees their own hand only, and nothing of the deck', vb.hand.join() === g.s.hands[1].join() && !('deck' in vb) && !('subs' in vb) && !('prompts' in vb) && !('hands' in vb));
  check('the Czar and TV have no hand to play', C.view(g.s, 'Ann').hand.length === 4 && C.view(g.s, null).hand === null);
  check('the pending list is everyone but the Czar', C.pending(g.s).join() === 'Bo,Cy,Di');
}
{
  const g = mk();
  const need = g.s.prompt.pick;
  throws('the Czar cannot play a card', () => act(g, 'Ann', { type: 'submit', cards: g.s.hands[0].slice(0, need) }), 'czar');
  throws('wrong number of cards', () => act(g, 'Bo', { type: 'submit', cards: g.s.hands[1].slice(0, need + 1) }), 'play');
  throws('a card that is not in the hand', () => act(g, 'Bo', { type: 'submit', cards: Array(need).fill('Nope') }), 'in your hand');
  throws('a stranger cannot play', () => act(g, 'Zed', { type: 'submit', cards: g.s.hands[1].slice(0, need) }), 'not in this game');
  const bo = g.s.hands[1].slice(0, need);
  act(g, 'Bo', { type: 'submit', cards: bo });
  check('playing removes the cards from the hand and records the submission', bo.every((c) => !g.s.hands[1].includes(c)) && g.s.hands[1].length === 4 - need);
  throws('a second submission is refused', () => act(g, 'Bo', { type: 'submit', cards: g.s.hands[1].slice(0, need) }), 'already');
  check('the next to play is Cy', C.actor(g.s) === 'Cy');
  check('Bo sees their own submission, others do not see it', C.view(g.s, 'Bo').mySub.join() === bo.join() && C.view(g.s, 'Cy').mySub === null && JSON.stringify(C.view(g.s, 'Cy')).indexOf(bo[0]) === -1 || bo.length === 0);
  act(g, 'Cy', { type: 'submit', cards: g.s.hands[2].slice(0, need) });
  check('still collecting', g.s.phase === 'submit');
  act(g, 'Di', { type: 'submit', cards: g.s.hands[3].slice(0, need) });
  check('when the last answer is in, the Czar judges', g.s.phase === 'judge' && C.actor(g.s) === 'Ann');
  const vj = C.view(g.s, 'Ann');
  check('judging shows anonymous answers (no names)', vj.entries.length === 3 && vj.entries.every((e) => Array.isArray(e.cards) && !('player' in e) && !('name' in e)));
  throws('only the Czar picks', () => act(g, 'Bo', { type: 'pick', index: 0 }), 'czar');
  throws('the pick must be a real answer', () => act(g, 'Ann', { type: 'pick', index: 9 }), 'pick one');
  act(g, 'Ann', { type: 'pick', index: 1 });
  const win = g.s.winner.player;
  check('the pick scores the round and reveals the winner', g.s.phase === 'result' && g.s.players[win].score === 1 && C.view(g.s, 'Cy').winner.name === g.s.players[win].name);
  throws('only the Czar starts the next round', () => act(g, 'Bo', { type: 'next' }), 'czar');
  act(g, 'Ann', { type: 'next' });
  check('next round: Bo is Czar, hands refilled, a new prompt, fresh submissions', g.s.czar === 1 && g.s.round === 2 && g.s.hands.every((h) => h.length === 4) && g.s.subs.every((x) => !x) && g.s.phase === 'submit');
}
{
  // write-your-own card
  const g = mk(['Ann', 'Bo', 'Cy']);
  g.s.prompt = { text: 'x _______', pick: 1 };
  g.s.hands[1] = [C.BLANK_CARD, 'A', 'B', 'C'];
  throws('a custom card needs real text', () => act(g, 'Bo', { type: 'submit', cards: ['   '] }), 'blank');
  act(g, 'Bo', { type: 'submit', cards: ['My own joke'] });
  check('the blank card is used up and the written text is what gets played', !g.s.hands[1].includes(C.BLANK_CARD) && g.s.subs[1].cards[0] === 'My own joke' && g.s.hands[1].length === 3);
  const h = mk(['Ann', 'Bo', 'Cy']); h.s.prompt = { text: 'x _______', pick: 1 }; h.s.hands[1] = ['A', 'B', 'C', 'D'];
  throws('cannot write a custom card without holding a blank', () => act(h, 'Bo', { type: 'submit', cards: ['Sneaky'] }), 'in your hand');
}
{
  // discard and skip
  const g = mk();
  const card = g.s.hands[1][0];
  act(g, 'Bo', { type: 'discard', card });
  check('a discarded card leaves the hand', !g.s.hands[1].includes(card) && g.s.hands[1].length === 3);
  throws('cannot discard a card you do not hold', () => act(g, 'Bo', { type: 'discard', card: 'zzz' }), 'in your hand');
  const before = g.s.prompt.text;
  throws('only the Czar can skip the prompt', () => act(g, 'Bo', { type: 'skip_prompt' }), 'czar');
  act(g, 'Ann', { type: 'skip_prompt' });
  check('the Czar can skip to a new prompt before answers come in', g.s.prompt.text !== before);
  act(g, 'Bo', { type: 'submit', cards: g.s.hands[1].slice(0, g.s.prompt.pick) });
  throws('no skipping once answers are in', () => act(g, 'Ann', { type: 'skip_prompt' }), 'already coming in');
}
{
  // winning
  const g = mk(['Ann', 'Bo', 'Cy'], { target: 1 });
  for (const n of ['Bo', 'Cy']) { const i = g.s.players.findIndex((p) => p.name === n); act(g, n, { type: 'submit', cards: g.s.hands[i].slice(0, g.s.prompt.pick) }); }
  act(g, 'Ann', { type: 'pick', index: 0 });
  check('reaching the target marks the round as the last', g.s.final === true && g.s.phase === 'result');
  act(g, 'Ann', { type: 'next' });
  check('then the game is over with standings', g.s.phase === 'done' && C.standings(g.s)[0].score === 1 && C.isDone(g.s));
}
{
  // real cards
  const g = mk(['Ann', 'Bo', 'Cy'], { physical: true });
  check('real cards: no hands, straight to picking', g.s.phase === 'judge' && g.s.hands.every((h) => h.length === 0) && C.view(g.s, 'Bo').hand === null);
  throws('real cards: cannot play a digital card', () => act(g, 'Bo', { type: 'submit', cards: ['x'] }), 'collected');
  throws('real cards: the Czar cannot award themselves', () => act(g, 'Ann', { type: 'pick', player: 'Ann' }), 'pick which player');
  act(g, 'Ann', { type: 'pick', player: 'Cy' });
  check('real cards: the Czar names the winner', g.s.players[2].score === 1 && g.s.phase === 'result');
  act(g, 'Ann', { type: 'next' });
  check('real cards: next round rotates the Czar and goes straight to picking', g.s.czar === 1 && g.s.phase === 'judge');
}
throws('too few players', () => C.init(['A', 'B'], { payload: mkDeck() }, { rng: seeded(1) }), '3 to 12');
throws('an empty deck is refused', () => C.init(['A', 'B', 'C'], { payload: { prompts: [], responses: [] } }, { rng: seeded(1) }), 'no prompt');
throws('too few answers for the hands', () => C.init(['A', 'B', 'C'], { payload: mkDeck(5, 5) }, { rng: seeded(1) }), 'enough answer');

// whole games on autoplay, any table size, with the deck running out and being reshuffled
let bad = 0, games = 0;
for (let seed = 1; seed <= 200; seed++) {
  const rng = seeded(seed * 11);
  const n = 3 + Math.floor(rng() * 10);
  const deck = mkDeck(8 + Math.floor(rng() * 10), n * 4 + 5 + Math.floor(rng() * 20));
  const total = deck.responses.length + 6;
  const physical = rng() < 0.15;
  const s = C.init(Array.from({ length: n }, (_, i) => 'P' + i), { target: 1 + Math.floor(rng() * 3), physical, payload: deck }, { rng });
  let guard = 0, why = null;
  while (!C.isDone(s) && guard++ < 3000) {
    const pend = C.pending(s);
    if (!pend.length) { why = 'nobody pending'; break; }
    try { C.autoplay(s, pend[0], { rng, now: 0 }); } catch (e) { why = 'autoplay: ' + e.message; break; }
    if (!physical && s.phase === 'submit' && s.subs.every((x) => !x)) {
      const held = s.hands.reduce((a, h) => a + h.length, 0);
      if (held + s.deck.length + s.discard.length !== total) { why = `cards not conserved: ${held}+${s.deck.length}+${s.discard.length} != ${total}`; break; }
      if (s.hands.some((h) => h.length > C.HAND)) { why = 'hand too big'; break; }
    }
  }
  games++;
  if (why || !C.isDone(s)) { bad++; console.log('bad game', seed, n, why || 'did not finish'); continue; }
  if (Math.max(...s.players.map((p) => p.score)) < s.target) { bad++; console.log('ended below target', seed); }
}
check(`${games} full autoplayed games finish with every card accounted for`, bad === 0, bad);

{
  let corrupt = 0; const rng = seeded(21); const types = ['submit', 'discard', 'pick', 'next', 'skip_prompt', 'timeout', 'zz'];
  for (let g = 0; g < 80; g++) {
    const s = C.init(['A', 'B', 'C', 'D'], { target: 2, physical: g % 7 === 0, payload: mkDeck() }, { rng });
    for (let i = 0; i < 300 && !C.isDone(s); i++) {
      const who = ['A', 'B', 'C', 'D', null, 'Q'][Math.floor(rng() * 6)];
      const wi = s.players.findIndex((p) => p.name === who);
      const a = { type: types[Math.floor(rng() * types.length)], cards: [String(wi >= 0 && s.hands[wi][0]), 'x'].slice(0, Math.floor(rng() * 3)), card: wi >= 0 ? s.hands[wi][0] : 'x', index: Math.floor(rng() * 5), player: ['A', 'B', 'C'][Math.floor(rng() * 3)] };
      const work = JSON.parse(JSON.stringify(s));
      try { C.reduce(work, a, { who, rng, now: 0 }); Object.assign(s, work); } catch (e) { if (!(e instanceof EngineError)) { corrupt++; console.log('non-engine error', e); } }
      if (s.players.some((p) => p.score < 0)) { corrupt++; break; }
    }
  }
  check('random actions never break the state', corrupt === 0, corrupt);
}
done('fill-in-the-blank engine');
