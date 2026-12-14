// node tools/test_deck.mjs: rules tests for the card-deck engine.
import * as D from '../js/engines/deck.js';
import { seeded, EngineError } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const plain = { tod: false, cards: Array.from({ length: 5 }, (_, i) => ({ tag: 'Would You Rather', text: `Card ${i}` })) };
const todDeck = { tod: true, cards: [...Array.from({ length: 4 }, (_, i) => ({ tag: 'Truth', text: `Truth ${i}` })), ...Array.from({ length: 4 }, (_, i) => ({ tag: 'Dare', text: `Dare ${i}` }))] };
const mk = (payload, names = ['Ann', 'Bo', 'Cy'], seed = 2) => { const rng = seeded(seed); return { s: D.init(names, { payload }, { rng }), rng }; };
const act = (g, who, a) => { rt(g.s); return D.reduce(g.s, a, { who, rng: g.rng, now: 0 }); };

{
  const g = mk(plain);
  const v = D.view(g.s);
  check('a plain deck shows the first card at once', v.card.text === 'Card 0' && v.choosing === false && v.remaining === 4 && v.last === false);
  const seq = g.s.seq;
  act(g, 'Ann', { type: 'next', from: seq });
  check('next moves on one card', D.view(g.s).card.text === 'Card 1');
  act(g, 'Bo', { type: 'next', from: seq });
  check('a second tap on the old card (two phones at once) does not skip a card', D.view(g.s).card.text === 'Card 1');
  for (let i = 0; i < 3; i++) act(g, 'Ann', { type: 'next', from: g.s.seq });
  check('the last card is flagged', D.view(g.s).last === true && D.view(g.s).card.text === 'Card 4');
  act(g, 'Ann', { type: 'next', from: g.s.seq });
  check('past the last card the deck reshuffles and carries on', D.view(g.s).remaining === 4 && D.view(g.s).card && g.s.round === 2);
  check('nobody is waited on in a plain deck', D.pending(g.s).length === 0 && D.actor(g.s) === null && !D.isDone(g.s));
}
{
  const g = mk(todDeck);
  const v = D.view(g.s);
  check('truth or dare starts by asking the first player to choose, with no card showing', v.choosing && v.card === null && v.player === 'Ann' && D.pending(g.s).join() === 'Ann');
  throws('only the player whose turn it is chooses', () => act(g, 'Bo', { type: 'choose', kind: 'truth' }), "Ann's turn");
  throws('next needs a choice first', () => act(g, 'Ann', { type: 'next' }), 'choose');
  act(g, 'Ann', { type: 'choose', kind: 'dare' });
  check('choosing Dare brings up a Dare card', D.view(g.s).card.tag === 'Dare' && !D.view(g.s).choosing);
  throws('cannot choose twice', () => act(g, 'Ann', { type: 'choose', kind: 'truth' }), 'already up');
  act(g, 'Cy', { type: 'next' });
  check('next passes the turn to Bo, who must choose', D.view(g.s).player === 'Bo' && D.view(g.s).choosing);
  act(g, 'Bo', { type: 'choose', kind: 'truth' });
  check('choosing Truth brings up a Truth card', D.view(g.s).card.tag === 'Truth');
  const seen = new Set();
  for (let i = 0; i < 12; i++) { const w = D.actor(g.s); if (D.view(g.s).choosing) act(g, w, { type: 'choose', kind: i % 2 ? 'truth' : 'dare' }); seen.add(D.view(g.s).card.text); act(g, 'Ann', { type: 'next' }); }
  check('it keeps going past the end of the deck by reshuffling', seen.size >= 6);
  const h = mk({ tod: true, cards: [{ tag: 'Truth', text: 'only truths' }] });
  throws('no Dare in a deck without any', () => act(h, 'Ann', { type: 'choose', kind: 'dare' }), 'no cards of that kind');
  const p = mk(todDeck); D.autoplay(p.s, 'Ann', { rng: p.rng, now: 0 });
  check('a dropped player\'s choice is made for them', !D.view(p.s).choosing && D.view(p.s).card);
}
throws('an empty deck is refused', () => D.init(['A'], { payload: { cards: [] } }, { rng: seeded(1) }), 'no cards');
done('card deck engine');
