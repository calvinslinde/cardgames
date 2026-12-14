// node tools/test_forehead.mjs: rules tests for the forehead word game engine (Heads Up, Charades).
import * as H from '../js/engines/forehead.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const payload = { deckName: 'Test deck', words: ['Canoe', 'Raft', 'Hammock', 'Cooler', 'Paddle', 'Pinecone', 'Thermos'] };
const mk = (names = ['Ann', 'Bo', 'Cy'], opt = {}) => { const rng = seeded(3); return { s: H.init(names, { ...opt, payload }, { rng }), rng, t: 1000 }; };
const act = (g, who, a, dt = 0) => { rt(g.s); g.t += dt; H.reduce(g.s, a, { who, rng: g.rng, now: g.t }); };

{
  const g = mk();
  check('the first guesser is Ann, waiting to start', g.s.phase === 'ready' && H.actor(g.s) === 'Ann' && H.pending(g.s).join() === 'Ann');
  throws('only the guesser starts the turn', () => act(g, 'Bo', { type: 'begin' }), "Ann's turn");
  act(g, 'Ann', { type: 'begin', round: 1 });
  check('start gives a 3 second countdown on the server clock', g.s.phase === 'countdown' && H.deadline(g.s) === 1000 + H.COUNTDOWN_MS);
  act(g, 'Ann', { type: 'begin', round: 1 });
  check('a second tap on Start does nothing and is not an error', g.s.phase === 'countdown');
  act(g, null, { type: 'timeout' }, 500);
  check('an early timeout does nothing', g.s.phase === 'countdown');
  act(g, null, { type: 'timeout' }, 2600);
  check('after the countdown the turn runs for the chosen time', g.s.phase === 'play' && H.deadline(g.s) === 1000 + H.COUNTDOWN_MS + 60000);
  const word = g.s.words[g.s.idx];
  check('every phone sees the word, the guesser\'s included (it is held up to the room)', ['Ann', 'Bo', 'Cy', null].every((w) => H.view(g.s, w).word === word));
  check('the word is not in any view before or after the turn', H.view(mk().s, 'Bo').word === null);
  throws('only the guesser marks words', () => act(g, 'Bo', { type: 'mark', result: 'correct' }), 'guesser');
  throws('a mark is correct or pass', () => act(g, 'Ann', { type: 'mark', result: 'maybe' }), 'correct or pass');
  act(g, 'Ann', { type: 'mark', result: 'correct' }, 1000);
  act(g, 'Ann', { type: 'mark', result: 'pass' }, 1000);
  act(g, 'Ann', { type: 'mark', result: 'correct' }, 1000);
  check('marking moves on to the next word and counts correct ones', g.s.history.length === 3 && H.view(g.s, 'Bo').correct === 2 && H.view(g.s, 'Bo').word !== word && H.view(g.s, 'Bo').flash.correct === true);
  act(g, null, { type: 'timeout' }, 70000);
  check('when time is up the turn ends and the points are added', g.s.phase === 'summary' && g.s.players[0].score === 2 && H.view(g.s, 'Cy').history.length === 3 && H.deadline(g.s) === null);
  act(g, 'Ann', { type: 'mark', result: 'correct' });
  check('a late tap after the buzzer is ignored without an error', g.s.history.length === 3 && g.s.players[0].score === 2);
  act(g, 'Cy', { type: 'next', round: 1 });
  check('next: Bo is up, back to ready', g.s.phase === 'ready' && H.actor(g.s) === 'Bo' && g.s.round === 2 && g.s.history.length === 0);
  act(g, 'Ann', { type: 'next', round: 1 });
  check('a stale second Next tap does nothing', g.s.phase === 'ready' && g.s.round === 2);
  act(g, 'Bo', { type: 'begin', round: 2 }); act(g, null, { type: 'timeout' }, 3100); act(g, null, { type: 'timeout' }, 61000);
  act(g, 'Ann', { type: 'next', round: 2 }); act(g, 'Cy', { type: 'begin', round: 3 }); act(g, null, { type: 'timeout' }, 3100); act(g, null, { type: 'timeout' }, 61000);
  act(g, 'Ann', { type: 'next', round: 3 });
  check('after everyone has had a turn the game is over', g.s.phase === 'done' && H.isDone(g.s) && H.standings(g.s)[0].name === 'Ann');
}
{
  const g = mk(['Ann', 'Bo'], { seconds: 30 });
  act(g, 'Ann', { type: 'begin' }); act(g, null, { type: 'timeout' }, 3100);
  check('the turn length is an option', H.deadline(g.s) === 1000 + 3000 + 30000);
  for (let i = 0; i < 20; i++) act(g, 'Ann', { type: 'mark', result: 'pass' }, 100);
  check('the deck reshuffles and keeps going', g.s.history.length === 20 && g.s.idx < g.s.words.length);
  const a = mk(['Ann', 'Bo']); H.autoplay(a.s, 'Ann', { rng: a.rng, now: a.t });
  check('a guesser who dropped before starting misses their turn', a.s.phase === 'summary' && a.s.skipped === true && a.s.players[0].score === 0);
  const b = mk(['Ann', 'Bo']); act(b, 'Ann', { type: 'begin' }); act(b, null, { type: 'timeout' }, 3100); act(b, 'Ann', { type: 'mark', result: 'correct' }, 100);
  H.autoplay(b.s, 'Ann', { rng: b.rng, now: b.t });
  check('a guesser who dropped mid-turn keeps what they scored and the turn ends', b.s.phase === 'summary' && b.s.players[0].score === 1 && !b.s.skipped);
  throws('autoplay for someone who is not the guesser is refused', () => H.autoplay(mk().s, 'Bo', {}), 'Nothing to play');
}
check('options are cleaned', H.sanitize({ seconds: '45', deck: 'x'.repeat(40) }).seconds === 45 && H.sanitize({ seconds: 7 }).seconds === 60 && H.sanitize({ deck: 'x'.repeat(40) }).deck.length === 24);
check('payload words are cleaned', H.sanitizePayload({ deckName: 'D', words: ['a', '', null, 'b'.repeat(100)] }).words.length === 2);
// tilt: flat screen-up is correct, flat screen-down is a pass, upright is neutral, in portrait and landscape
check('tilt: screen up (flat) is correct', H.tiltZone(5, 3) === 'correct' && H.tiltZone(30, 0) === 'correct');
check('tilt: screen down is pass', H.tiltZone(175, 2) === 'pass' && H.tiltZone(-170, 5) === 'pass');
check('tilt: upright in portrait is neutral', H.tiltZone(90, 0) === 'neutral' && H.tiltZone(80, 5) === 'neutral');
check('tilt: upright in landscape is neutral', H.tiltZone(0, 88) === 'neutral' && H.tiltZone(2, -85) === 'neutral');
check('tilt: landscape screen-up is correct and screen-down is a pass', H.tiltZone(0, 20) === 'correct' && H.tiltZone(180, 10) === 'pass');
check('tilt: halfway is neither, and bad readings are ignored', H.tiltZone(55, 0) === null && H.tiltZone(null, 0) === null && H.tiltZone(NaN, 1) === null);
throws('too few players', () => H.init(['A'], { payload }, { rng: seeded(1) }), '2 to 12');
throws('too few words', () => H.init(['A', 'B'], { payload: { words: ['x'] } }, { rng: seeded(1) }), 'enough words');
done('forehead engine');
