// node tools/test_liars.mjs: rules and fuzz tests for the Liar's Dice engine.
import * as L from '../js/engines/liars_dice.js';
import { seeded, EngineError } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const mk = (players = ['Ann', 'Bo', 'Cy'], opt = {}, seed = 11) => { const rng = seeded(seed); return { s: L.init(players, opt, { rng }), rng }; };
const act = (g, who, a, now = 1000) => { rt(g.s); return L.reduce(g.s, a, { who, rng: g.rng, now }); };
const setCups = (g, cups) => { g.s.cups = cups.map((c) => c.slice()); g.s.players.forEach((p, i) => { p.dice = cups[i].length; }); };

{
  const g = mk();
  check('everyone starts with five dice in a cup', g.s.players.every((p) => p.dice === 5) && g.s.cups.every((c) => c.length === 5 && c.every((d) => d >= 1 && d <= 6)));
  check('Ann opens', L.actor(g.s) === 'Ann' && g.s.phase === 'bid');
  const va = L.view(g.s, 'Ann'), vb = L.view(g.s, 'Bo'), vtv = L.view(g.s, null);
  check('a player sees only their own cup', va.myCup.length === 5 && vb.myCup.join() === g.s.cups[1].join() && vtv.myCup === null);
  check('the view carries no cups for anyone else', !('cups' in va) && !JSON.stringify(vb).includes(JSON.stringify(g.s.cups[0])) || g.s.cups[0].join() === g.s.cups[1].join());
}
{
  const g = mk();
  throws('only the active player can bid', () => act(g, 'Bo', { type: 'bid', count: 1, face: 2 }), "Ann's turn");
  throws('cannot challenge before a bid', () => act(g, 'Ann', { type: 'liar' }), 'no bid');
  throws('wild ones: cannot bid on 1s', () => act(g, 'Ann', { type: 'bid', count: 1, face: 1 }), 'from 2');
  throws('cannot bid on a face that does not exist', () => act(g, 'Ann', { type: 'bid', count: 1, face: 7 }), 'from 2');
  throws('cannot bid more dice than exist', () => act(g, 'Ann', { type: 'bid', count: 16, face: 2 }), '15 dice');
  act(g, 'Ann', { type: 'bid', count: 3, face: 4 });
  check('a bid passes the turn', L.actor(g.s) === 'Bo' && g.s.bid.count === 3 && g.s.bid.face === 4 && g.s.bid.by === 'Ann');
  throws('a bid must go up', () => act(g, 'Bo', { type: 'bid', count: 3, face: 4 }), 'raise');
  throws('a lower face with the same count is not a raise', () => act(g, 'Bo', { type: 'bid', count: 3, face: 3 }), 'raise');
  throws('fewer dice is not a raise', () => act(g, 'Bo', { type: 'bid', count: 2, face: 6 }), 'raise');
  act(g, 'Bo', { type: 'bid', count: 3, face: 5 });
  act(g, 'Cy', { type: 'bid', count: 4, face: 2 });
  check('a higher count with a lower face is fine', g.s.bid.count === 4 && g.s.bid.face === 2 && L.actor(g.s) === 'Ann');
}
{
  // ones are wild: a bid on 4s counts the 1s too
  const g = mk(['Ann', 'Bo'], { wild: true });
  setCups(g, [[1, 1, 4, 5, 6], [4, 4, 2, 3, 3]]);
  act(g, 'Ann', { type: 'bid', count: 5, face: 4 });
  act(g, 'Bo', { type: 'liar' });
  check('wild: 4s + 1s = 2 + 1 + 2 = 5, so the bid was true and the challenger loses a die', g.s.reveal.counted === 5 && g.s.reveal.bidWasTrue && g.s.reveal.loser === 'Bo' && g.s.players[1].dice === 4);
  check('the reveal shows everyone\'s cup', g.s.reveal.cups.length === 2 && g.s.reveal.cups[0].cup.join() === '1,1,4,5,6');
  check('the view in reveal still hides nothing it should not (cups only inside the reveal)', L.view(g.s, 'Ann').myCup === null && L.view(g.s, 'Ann').reveal.cups.length === 2);
}
{
  const g = mk(['Ann', 'Bo'], { wild: false });
  setCups(g, [[1, 1, 4, 5, 6], [4, 4, 2, 3, 3]]);
  act(g, 'Ann', { type: 'bid', count: 5, face: 4 });
  act(g, 'Bo', { type: 'liar' });
  check('no wilds: only real 4s count (3), so the bidder was lying and loses a die', g.s.reveal.counted === 3 && !g.s.reveal.bidWasTrue && g.s.reveal.loser === 'Ann' && g.s.players[0].dice === 4);
  const h = mk(['Ann', 'Bo'], { wild: false });
  act(h, 'Ann', { type: 'bid', count: 1, face: 1 });
  check('no wilds: you may bid on 1s', h.s.bid.face === 1);
}
{
  // a round ends, the loser opens the next one
  const g = mk(['Ann', 'Bo', 'Cy']);
  setCups(g, [[2, 2, 2, 3, 4], [5, 5, 6, 6, 6], [3, 3, 4, 4, 5]]);
  act(g, 'Ann', { type: 'bid', count: 4, face: 6 });
  act(g, 'Bo', { type: 'liar' });
  check('Ann was lying: she loses a die and Bo called correctly', g.s.reveal.loser === 'Ann' && g.s.players[0].dice === 4);
  throws('no bidding during the reveal', () => act(g, 'Cy', { type: 'bid', count: 1, face: 2 }), 'no bidding');
  act(g, 'Cy', { type: 'next' });
  check('the loser opens the next round with fresh cups and no bid', L.actor(g.s) === 'Ann' && g.s.bid === null && g.s.round === 2 && g.s.cups[0].length === 4 && g.s.cups[1].length === 5);
  throws('continuing twice does nothing', () => act(g, 'Cy', { type: 'next' }), 'nothing to continue');
}
{
  // elimination and the winner
  const g = mk(['Ann', 'Bo', 'Cy']);
  setCups(g, [[2], [3, 3], [4, 4]]);
  act(g, 'Ann', { type: 'bid', count: 1, face: 6 });
  act(g, 'Bo', { type: 'liar' });
  check('Ann is eliminated when her last die goes', g.s.players[0].dice === 0 && g.s.reveal.eliminated && g.s.out.join() === 'Ann');
  act(g, 'Bo', { type: 'next' });
  check('play continues with the next player after the eliminated one', L.actor(g.s) === 'Bo' && g.s.phase === 'bid');
  g.s.cups = [[], [3, 3], [4]]; g.s.players[2].dice = 1;
  act(g, 'Bo', { type: 'bid', count: 1, face: 5 });
  act(g, 'Cy', { type: 'liar' });
  check('Bo was lying, Cy keeps their die (the bid was false)', g.s.reveal.loser === 'Bo');
  g.s.players[1].dice = 0; g.s.out.push('Bo');
  act(g, 'Cy', { type: 'next' });
  check('last player standing wins', g.s.phase === 'done' && g.s.winner === 'Cy' && L.standings(g.s).map((r) => r.name).join() === 'Cy,Bo,Ann');
}
{
  // the reveal moves on by itself if nobody taps
  const g = mk(['Ann', 'Bo']);
  setCups(g, [[2, 2, 2, 3, 4], [5, 5, 6, 6, 6]]);
  act(g, 'Ann', { type: 'bid', count: 2, face: 2 }, 5000);
  act(g, 'Bo', { type: 'liar' }, 5000);
  check('reveal sets a deadline', L.deadline(g.s) === 5000 + L.REVEAL_MS);
  act(g, null, { type: 'timeout' }, 5000 + 100);
  check('an early timeout does nothing', g.s.phase === 'reveal');
  act(g, null, { type: 'timeout' }, 5000 + L.REVEAL_MS + 1);
  check('timeout after the deadline starts the next round', g.s.phase === 'bid' && g.s.round === 2);
}
// ── whole games ──────────────────────────────────────────────────────────────────────────────────────────────────
function invariants(s) {
  for (let i = 0; i < s.players.length; i++) if (s.players[i].dice < 0 || s.players[i].dice > 5) return 'dice count';
  if (s.phase !== 'done' && s.cups.some((c, i) => c.length !== s.players[i].dice && s.phase === 'bid')) return 'cup size';
  if (s.phase === 'bid' && s.players[s.turn].dice === 0) return 'eliminated player to act';
  return null;
}
let bad = 0, games = 0, rounds = 0;
for (let seed = 1; seed <= 300; seed++) {
  const rng = seeded(seed * 13);
  const n = 2 + Math.floor(rng() * 7);
  const s = L.init(Array.from({ length: n }, (_, i) => 'P' + (i + 1)), { wild: rng() < 0.7 }, { rng });
  let guard = 0, why = null;
  while (!L.isDone(s) && guard++ < 5000) {
    try {
      if (s.phase === 'reveal') L.reduce(s, { type: 'next' }, { who: 'P1', rng, now: 1 });
      else L.autoplay(s, L.actor(s), { rng, now: 1 });
    } catch (e) { why = 'play: ' + e.message; break; }
    why = invariants(s); if (why) break;
  }
  games++; rounds += s.round;
  if (why || !L.isDone(s)) { bad++; console.log('bad game', seed, why || 'did not finish'); continue; }
  const alive = s.players.filter((p) => p.dice > 0);
  if (alive.length !== 1 || alive[0].name !== s.winner) { bad++; console.log('winner mismatch', seed); }
  if (s.players.reduce((a, p) => a + (5 - p.dice), 0) !== s.round) { bad++; console.log('lost dice != rounds played', seed, s.round); }
}
check(`${games} full autoplayed games finish with one winner (avg ${Math.round(rounds / games)} rounds)`, bad === 0, bad);
{
  let corrupt = 0; const rng = seeded(8); const types = ['bid', 'liar', 'next', 'timeout', 'zzz'];
  for (let g = 0; g < 80; g++) {
    const s = L.init(['A', 'B', 'C'], { wild: g % 2 === 0 }, { rng });
    for (let i = 0; i < 300 && !L.isDone(s); i++) {
      const who = ['A', 'B', 'C', null, 'Nobody'][Math.floor(rng() * 5)];
      const a = { type: types[Math.floor(rng() * types.length)], count: Math.floor(rng() * 8), face: Math.floor(rng() * 8) };
      const work = JSON.parse(JSON.stringify(s));
      try { L.reduce(work, a, { who, rng, now: 100000 }); Object.assign(s, work); } catch (e) { if (!(e instanceof EngineError)) { corrupt++; console.log('non-engine error', e); } }
      const why = invariants(s); if (why) { corrupt++; console.log('invariant', why); break; }
    }
  }
  check('random actions never break the state', corrupt === 0, corrupt);
}
done("liar's dice engine");
