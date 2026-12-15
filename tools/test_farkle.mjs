// node tools/test_farkle.mjs: rules and fuzz tests for the Farkle engine.
import * as F from '../js/engines/farkle.js';
import { seeded, EngineError } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const mk = (players = ['Ann', 'Bo'], opt = {}, seed = 3) => ({ s: F.init(players, opt, {}), rng: seeded(seed) });
const act = (g, who, a) => { rt(g.s); return F.reduce(g.s, a, { who, rng: g.rng, now: 0 }); };
// Put known dice on the table for the active player (as if just rolled).
function table(g, dice, extra = {}) { g.s.t.dice = dice.slice().sort((a, b) => a - b); g.s.t.rolled = true; Object.assign(g.s.t, extra); }

// ── scoring ──────────────────────────────────────────────────────────────────────────────────────────────────────
const ss = (...v) => F.selectionScore(v);
check('single 1', ss(1) === 100); check('single 5', ss(5) === 50); check('1 and 5', ss(1, 5) === 150);
check('two 1s', ss(1, 1) === 200); check('three 1s', ss(1, 1, 1) === 1000);
check('three 2s', ss(2, 2, 2) === 200); check('three 6s', ss(6, 6, 6) === 600); check('three 5s', ss(5, 5, 5) === 500);
check('four of a kind', ss(4, 4, 4, 4) === 1000); check('five of a kind', ss(3, 3, 3, 3, 3) === 2000); check('six of a kind', ss(6, 6, 6, 6, 6, 6) === 3000);
check('four 1s takes the better reading (1000 + 100)', ss(1, 1, 1, 1) === 1100);
check('four 5s is 1000 not 550', ss(5, 5, 5, 5) === 1000);
check('a dead die spoils the set', ss(1, 2) === 0 && ss(2, 2) === 0 && ss(1, 1, 3) === 0 && ss(5, 5, 5, 2) === 0);
check('straight', ss(1, 2, 3, 4, 5, 6) === 1500); check('three pairs', ss(2, 2, 3, 3, 4, 4) === 1500);
check('three pairs including 1s and 5s is still 1500', ss(1, 1, 5, 5, 2, 2) === 1500);
check('two triplets', ss(2, 2, 2, 3, 3, 3) === 2500); check('empty set scores nothing', ss() === 0);
check('four of a kind and a pair is not a special', ss(2, 2, 2, 2, 3, 3) === 0);
{
  const a = F.analyze([2, 3, 4, 6, 2, 3]);
  check('a roll with nothing scoring is a farkle', a.any === false);
  const b = F.analyze([1, 2, 3, 4, 6, 6]);
  check('analyze finds the lone 1', b.any && b.bestKeep.length === 1 && b.bestScore === 100 && b.scoring[0] === true && b.scoring[1] === false);
  const c = F.analyze([2, 2, 2, 5, 3, 4]);
  check('analyze prefers the larger set', c.bestScore === 250 && c.bestKeep.length === 4);
  const d = F.analyze([2, 2, 3, 3, 4, 4]);
  check('three pairs make every die score', d.any && d.scoring.every(Boolean) && d.bestScore === 1500);
}

// ── turn flow ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const g = mk();
  throws('cannot bank before rolling', () => act(g, 'Ann', { type: 'bank' }), 'roll first');
  throws('cannot roll out of turn', () => act(g, 'Bo', { type: 'roll' }), "Ann's turn");
  // force a roll that scores so the turn survives
  let tries = 0;
  while (tries++ < 200) { const h = mk(['Ann', 'Bo'], {}, tries); act(h, 'Ann', { type: 'roll' }); if (h.s.turn === 0) { Object.assign(g, h); break; } }
  check('a scoring first roll leaves the turn with Ann', g.s.turn === 0 && g.s.t.dice.length === 6);
  throws('cannot roll again without setting a die aside', () => act(g, 'Ann', { type: 'roll' }), 'set aside');
  throws('cannot roll again with an empty keep', () => act(g, 'Ann', { type: 'roll', keep: [] }), 'set aside');
}
{
  const g = mk(); table(g, [1, 2, 3, 4, 6, 6]);
  throws('cannot set aside a die that does not score', () => act(g, 'Ann', { type: 'roll', keep: [0, 1] }), 'has to score');
  throws('cannot set aside dice that are not on the table', () => act(g, 'Ann', { type: 'roll', keep: [9] }), 'from the roll');
  const rs = g.s.rollSeq;
  throws('a refused roll changes nothing', () => act(g, 'Ann', { type: 'roll', keep: [] }));
  check('rollSeq unchanged by refused roll', g.s.rollSeq === rs);
}
{
  const g = mk(); g.s.onBoard[0] = true; table(g, [1, 5, 2, 2, 3, 4]);   // sorted: 1 2 2 3 4 5: only the 1 and the 5 score
  act(g, 'Ann', { type: 'bank', keep: [0, 5] });
  check('bank adds the scoring dice and passes the turn', g.s.totals[0] === 150 && g.s.turn === 1 && g.s.history[0].join() === '150');
}
{
  // banking takes every scoring die on the table, picked or not
  const g = mk(); g.s.onBoard[0] = true; table(g, [1, 1, 1, 5, 2, 3]);
  act(g, 'Ann', { type: 'bank', keep: [3] });                                // the player only touched the 5
  check('bank takes the points of every scoring die on the table, not only the ones picked', g.s.totals[0] === 1050 && g.s.history[0].join() === '1050');
  check('and says what it took', g.s.event.type === 'bank' && g.s.event.score === 1050 && g.s.event.kept.length === 4 && g.s.event.dice.length === 6);
  const h = mk(); h.s.onBoard[0] = true; table(h, [1, 5, 2, 3, 4, 6]);
  act(h, 'Ann', { type: 'bank' });
  check('banking with nothing picked still takes everything (a straight is 1500)', h.s.totals[0] === 1500);
  const k = mk(); table(k, [2, 2, 2, 3, 4, 6], { score: 300, left: 5, set: [1, 1] });
  act(k, 'Ann', { type: 'bank' });
  check('points already set aside are added to what is on the table (300 + 200)', k.s.totals[0] === 500 && k.s.event.pot === 300 && k.s.event.set.length === 2);
}
{
  const g = mk(); table(g, [1, 2, 3, 4, 6, 6]);
  throws('500 needed to get on the board', () => act(g, 'Ann', { type: 'bank', keep: [0] }), '500');
  check('and nothing was banked', g.s.totals[0] === 0 && g.s.turn === 0);
  const h = mk(); table(h, [1, 1, 1, 2, 3, 4]);
  act(h, 'Ann', { type: 'bank', keep: [0, 1, 2] });
  check('1000 gets Ann on the board', h.s.totals[0] === 1000 && h.s.onBoard[0] === true);
}
{
  // rolling on: locked points accumulate and the dice left shrink
  const g = mk(); g.s.onBoard[0] = true; table(g, [1, 5, 2, 2, 3, 4], { left: 6 });
  act(g, 'Ann', { type: 'roll', keep: [0] });
  check('keeping one die leaves five to roll', g.s.turn === 1 || g.s.t.left === 5 && g.s.t.score === 100 && g.s.t.set.join() === '1', JSON.stringify(g.s.t));
}
{
  // hot dice
  const g = mk(); table(g, [1, 1, 1, 5, 5, 5], { left: 6 });
  act(g, 'Ann', { type: 'roll', keep: [0, 1, 2, 3, 4, 5] });
  check('hot dice: all six scored, six fresh dice rolled, points kept', g.s.t.left === 6 && g.s.t.score === 2500 || g.s.turn === 1);
  if (g.s.turn === 0) check('hot dice event announced', g.s.event && g.s.event.type === 'hot');
}
{
  // a farkle ends the turn with nothing banked
  const g = mk(['Ann', 'Bo']); let found = false;
  for (let seed = 1; seed < 400 && !found; seed++) {
    const h = mk(['Ann', 'Bo'], {}, seed); act(h, 'Ann', { type: 'roll' });
    if (h.s.turn === 1) { found = true; check('farkle passes the turn, banks nothing, and says so', h.s.totals[0] === 0 && h.s.history[0].join() === '0' && h.s.event.type === 'farkle' && h.s.event.dice.length === 6 && h.s.t.rolled === false); }
  }
  check('a farkle roll exists in the first 400 seeds', found);
}

// ── piggyback ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const g = mk(['Ann', 'Bo', 'Cy'], { piggyback: true }); g.s.onBoard[0] = true; table(g, [1, 1, 1, 2, 3, 4]);
  act(g, 'Ann', { type: 'bank', keep: [0, 1, 2] });
  check('banking with dice left offers a piggyback', F.canPiggyback(g.s) && g.s.last.score === 1000 && g.s.last.left === 3 && g.s.last.name === 'Ann');
  act(g, 'Bo', { type: 'roll', piggy: true });
  check('piggyback starts from the last score and dice', g.s.t.piggy === true || g.s.turn === 2);
  if (g.s.turn === 1) check('piggyback roll uses only the dice left', g.s.t.dice.length === 3 && g.s.t.score === 1000);
  const h = mk(['Ann', 'Bo'], { piggyback: false }); table(h, [1, 1, 1, 2, 3, 4]); act(h, 'Ann', { type: 'bank', keep: [0, 1, 2] });
  check('no piggyback offer when the rule is off', !F.canPiggyback(h.s) && h.s.last === null);
  const k = mk(['Ann', 'Bo'], { piggyback: true }); table(k, [1, 1, 1, 5, 5, 5]); act(k, 'Ann', { type: 'bank', keep: [0, 1, 2, 3, 4, 5] });
  check('no piggyback when all six dice were used', k.s.last === null);
  throws('cannot piggyback when there is nothing to take', () => { const m = mk(['Ann', 'Bo'], { piggyback: true }); act(m, 'Ann', { type: 'roll', piggy: true }); }, 'nothing to piggyback');
}

// ── final round ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  const g = mk(['Ann', 'Bo', 'Cy']); g.s.onBoard = [true, true, true]; g.s.totals = [9900, 3000, 2000];
  table(g, [1, 1, 1, 2, 3, 4]);
  act(g, 'Ann', { type: 'bank', keep: [0, 1, 2] });
  check('crossing 10000 starts a final round, everyone else still plays', g.s.totals[0] === 10900 && g.s.finalFrom === 0 && g.s.phase === 'play' && g.s.turn === 1 && g.s.event.type === 'final');
  table(g, [1, 5, 2, 3, 4, 6]); act(g, 'Bo', { type: 'bank', keep: [0, 4] });
  table(g, [5, 2, 3, 4, 6, 6]); act(g, 'Cy', { type: 'bank', keep: [3] });
  check('the game ends when play returns to the player who crossed', g.s.phase === 'done' && F.standings(g.s)[0].name === 'Ann');
  throws('no moves after the end', () => act(g, 'Ann', { type: 'roll' }), 'over');
}

// ── real dice ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const g = mk(['Ann', 'Bo'], { dice: 'physical' });
  throws('real dice: no virtual roll', () => act(g, 'Ann', { type: 'roll' }), 'real dice');
  throws('real dice: first turn needs 500', () => act(g, 'Ann', { type: 'log', points: 300 }), '500');
  throws('real dice: steps of 50', () => act(g, 'Ann', { type: 'log', points: 525 }), '50');
  act(g, 'Ann', { type: 'log', points: 600 });
  check('real dice: logged score is banked', g.s.totals[0] === 600 && g.s.turn === 1);
  act(g, 'Bo', { type: 'log', points: 0 });
  check('real dice: 0 is a farkle', g.s.history[1].join() === '0' && g.s.turn === 0);
  throws('virtual game refuses a logged score', () => { const v = mk(); act(v, 'Ann', { type: 'log', points: 500 }); }, 'rolls the dice for you');
}

// ── whole games and fuzz ─────────────────────────────────────────────────────────────────────────────────────────
function invariants(s) {
  if (!s.totals.every((t) => Number.isInteger(t) && t >= 0 && t % 50 === 0)) return 'totals ' + s.totals;
  if (s.t.left < 1 || s.t.left > 6) return 'left';
  if (s.t.dice.some((d) => d < 1 || d > 6)) return 'dice';
  for (let p = 0; p < s.players.length; p++) {
    const sum = s.history[p].reduce((a, b) => a + b, 0);
    if (sum !== s.totals[p]) return `history/total mismatch for ${p}: ${sum} vs ${s.totals[p]}`;
    if (s.totals[p] > 0 && !s.onBoard[p]) return 'on board';
  }
  return null;
}
let bad = 0, games = 0, totalTurns = 0;
for (let seed = 1; seed <= 300; seed++) {
  const rng = seeded(seed * 7);
  const n = 1 + Math.floor(rng() * 8);
  const opt = { piggyback: rng() < 0.5, dice: rng() < 0.15 ? 'physical' : 'virtual' };
  const s = F.init(Array.from({ length: n }, (_, i) => 'P' + (i + 1)), opt, {});
  let guard = 0, why = null;
  while (!F.isDone(s) && guard++ < 20000) {
    const who = F.actor(s);
    try {
      if (s.physical) {
        // someone with real dice reports what each turn was worth
        const p = s.turn; let pts = rng() < 0.3 ? 0 : 50 * (1 + Math.floor(rng() * 30));
        if (pts > 0 && !s.onBoard[p] && pts < F.ON_BOARD) pts = F.ON_BOARD;
        F.reduce(s, { type: 'log', points: pts }, { who, rng, now: 0 });
      } else F.autoplay(s, who, { rng, now: 0 });
    } catch (e) { why = 'play: ' + e.message; break; }
    why = invariants(s); if (why) break;
  }
  games++;
  if (why || !F.isDone(s)) { bad++; console.log('bad farkle game', seed, opt, n, why || 'did not finish (' + guard + ')'); continue; }
  if (!(F.standings(s)[0].score >= F.TARGET)) { bad++; console.log('game ended without anyone reaching the target', seed); }
  totalTurns += guard;
}
check(`${games} full autoplayed games finish cleanly (avg ${Math.round(totalTurns / games)} turns)`, bad === 0, bad);
{
  let corrupt = 0; const rng = seeded(5); const types = ['roll', 'bank', 'log', 'timeout', 'zzz'];
  for (let g = 0; g < 80; g++) {
    const s = F.init(['A', 'B', 'C'], { piggyback: g % 2 === 0, dice: g % 6 === 0 ? 'physical' : 'virtual' }, {});
    for (let i = 0; i < 300 && !F.isDone(s); i++) {
      const who = ['A', 'B', 'C', null][Math.floor(rng() * 4)];
      const a = { type: types[Math.floor(rng() * types.length)], keep: Array.from({ length: Math.floor(rng() * 4) }, () => Math.floor(rng() * 7)), piggy: rng() < 0.3, points: Math.floor(rng() * 40) * 50 };
      const work = JSON.parse(JSON.stringify(s));
      try { F.reduce(work, a, { who, rng, now: 0 }); Object.assign(s, work); } catch (e) { if (!(e instanceof EngineError)) { corrupt++; console.log('non-engine error', e); } }
      const why = invariants(s); if (why) { corrupt++; console.log('invariant', why); break; }
    }
  }
  check('random actions never break the state', corrupt === 0, corrupt);
}
done('farkle engine');
