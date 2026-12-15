// node tools/test_yahtzee.mjs: rules and fuzz tests for the Yahtzee engine.
import * as Y from '../js/engines/yahtzee.js';
import { seeded, EngineError } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const ctxFor = (who, rng) => ({ who, rng, now: 0 });
const mk = (players = ['Ann', 'Bo'], opt = {}, seed = 1) => ({ s: Y.init(players, opt, {}), rng: seeded(seed) });
const act = (g, who, a) => { rt(g.s); return Y.reduce(g.s, a, ctxFor(who, g.rng)); };

// ── scoring table ────────────────────────────────────────────────────────────────────────────────────────────────
const sc = (cat, dice, joker) => Y.scoreFor(cat, dice, joker);
check('aces', sc('ones', [1, 1, 3, 4, 1]) === 3);
check('sixes', sc('sixes', [6, 6, 6, 2, 6]) === 24);
check('three of a kind scores all dice', sc('three_kind', [3, 3, 3, 4, 6]) === 19);
check('three of a kind needs three', sc('three_kind', [3, 3, 2, 4, 6]) === 0);
check('four of a kind scores all dice', sc('four_kind', [5, 5, 5, 5, 2]) === 22);
check('four of a kind with five matching counts', sc('four_kind', [2, 2, 2, 2, 2]) === 10);
check('full house', sc('full_house', [2, 2, 3, 3, 3]) === 25);
check('five of a kind is not a plain full house', sc('full_house', [4, 4, 4, 4, 4]) === 0);
check('five of a kind is a full house with the joker', sc('full_house', [4, 4, 4, 4, 4], true) === 25);
check('two pair is not a full house', sc('full_house', [1, 1, 2, 2, 3]) === 0);
check('small straight 1-4', sc('sm_straight', [1, 2, 3, 4, 6]) === 30);
check('small straight 3-6 with a pair', sc('sm_straight', [3, 4, 4, 5, 6]) === 30);
check('no small straight', sc('sm_straight', [1, 2, 3, 5, 6]) === 0);
check('large straight 1-5', sc('lg_straight', [5, 4, 3, 2, 1]) === 40);
check('large straight 2-6', sc('lg_straight', [2, 3, 4, 5, 6]) === 40);
check('large straight needs five', sc('lg_straight', [1, 2, 3, 4, 6]) === 0);
check('straights score full with the joker', sc('lg_straight', [3, 3, 3, 3, 3], true) === 40 && sc('sm_straight', [3, 3, 3, 3, 3], true) === 30);
check('yahtzee', sc('yahtzee', [6, 6, 6, 6, 6]) === 50);
check('not yahtzee', sc('yahtzee', [6, 6, 6, 6, 5]) === 0);
check('chance', sc('chance', [1, 2, 3, 4, 6]) === 16);

// ── the turn flow: the three things the old scorecard got wrong ──────────────────────────────────────────────────
{
  const g = mk();
  throws('cannot score before the first roll', () => act(g, 'Ann', { type: 'score', cat: 'chance' }), 'roll');
  throws('cannot roll out of turn', () => act(g, 'Bo', { type: 'roll' }), "Ann's turn");
  throws('cannot keep dice on the first roll (keep is ignored, everything is rolled)', () => { act(g, 'Ann', { type: 'roll', keep: [true, true, true, true, true] }); act(g, 'Ann', { type: 'roll', keep: [true, true, true, true, true] }); }, 'kept');
}
{
  const g = mk();
  act(g, 'Ann', { type: 'roll', keep: [true, true, true, true, true] });
  check('the first roll rolls all five dice whatever keep says', g.s.dice.every((d) => d >= 1 && d <= 6) && g.s.rollsLeft === 2);
  throws('cannot roll with every die kept', () => act(g, 'Ann', { type: 'roll', keep: [true, true, true, true, true] }), 'kept');
  check('a refused roll does not use up a roll', g.s.rollsLeft === 2);
  act(g, 'Ann', { type: 'roll', keep: [true, true, true, false, false] });
  const kept = g.s.dice.slice(0, 3).join('');
  act(g, 'Ann', { type: 'roll', keep: [true, true, true, true, false] });
  check('third roll uses the last roll', g.s.rollsLeft === 0);
  throws('no fourth roll', () => act(g, 'Ann', { type: 'roll', keep: [true, false, false, false, false] }), 'no rolls left');
  check('kept dice stayed put across rolls', g.s.dice.slice(0, 3).join('') === kept);
}
{
  const g = mk(['Ann']);
  act(g, 'Ann', { type: 'roll' });
  g.s.dice = [1, 2, 3, 4, 6];
  throws('unknown box', () => act(g, 'Ann', { type: 'score', cat: 'nope' }), 'pick a box');
  act(g, 'Ann', { type: 'score', cat: 'yahtzee' });
  check('a box the dice do not fit records 0 straight away (no separate enter-0 step)', g.s.cells[0].yahtzee[0] === 0);
  check('the next turn starts clean', g.s.rolled === false && g.s.rollsLeft === 3 && g.s.dice.every((d) => d === 0));
  act(g, 'Ann', { type: 'roll' });
  throws('a used box cannot be used again', () => act(g, 'Ann', { type: 'score', cat: 'yahtzee' }), 'already used');
}

// ── a repeated or late roll can never throw away the dice that were kept ────────────────────────────────────────────
// (a double tap on a slow connection, a message that arrives late, one player on two phones: his 12/15 "sometimes it wouldnt save dice")
{
  const g = mk();
  act(g, 'Ann', { type: 'roll', at: 0 });
  const first = g.s.dice.slice();
  throws('a second tap on the first Roll (it names a roll count that has already passed) is refused', () => act(g, 'Ann', { type: 'roll', at: 0 }), 'already made');
  check('and changes nothing: same dice, still two rolls left', g.s.dice.join('') === first.join('') && g.s.rollsLeft === 2);
  let code = '';
  try { act(g, 'Ann', { type: 'roll', at: 0 }); } catch (e) { code = e.code; }
  check('the refusal is marked stale, so the screen can ignore it quietly', code === 'stale', code);
  act(g, 'Ann', { type: 'roll', keep: [true, true, true, false, false], at: 1 });
  check('a roll that names the roll it follows goes through and the kept dice stay put', g.s.dice.slice(0, 3).join('') === first.slice(0, 3).join('') && g.s.rollsLeft === 1);
  const afterSecond = g.s.dice.join('');
  throws('the same roll sent twice does not roll again', () => act(g, 'Ann', { type: 'roll', keep: [true, true, true, false, false], at: 1 }), 'already made');
  check('...the dice are untouched and one roll is still left', g.s.dice.join('') === afterSecond && g.s.rollsLeft === 1);
  act(g, 'Ann', { type: 'roll', keep: [true, true, true, true, false] });
  check('screens that send no roll count still work', g.s.rollsLeft === 0);
  throws('a repeat of the last roll is refused as already made, not as "no rolls left"', () => act(g, 'Ann', { type: 'roll', keep: [true, false, false, false, false], at: 2 }), 'already made');
}

// ── Yahtzee bonus and Joker ──────────────────────────────────────────────────────────────────────────────────────
function setup(cells, dice, opt = {}) {
  const g = mk(['Ann'], opt);
  for (const [cat, v] of Object.entries(cells)) g.s.cells[0][cat][0] = v;
  g.s.rolled = true; g.s.rollsLeft = 1; g.s.dice = dice.slice();
  return g;
}
{
  const g = setup({ yahtzee: 50 }, [6, 6, 6, 6, 6]);
  const legal = Y.legalCells(g.s);
  check('extra Yahtzee must go in the matching upper box while it is open', legal.length === 1 && legal[0].cat === 'sixes');
  throws('joker blocks other boxes while the upper box is open', () => act(g, 'Ann', { type: 'score', cat: 'chance' }), 'joker');
  act(g, 'Ann', { type: 'score', cat: 'sixes' });
  check('extra Yahtzee scores 30 in sixes and earns +100', g.s.cells[0].sixes[0] === 30 && Y.totals(g.s, 0).cols[0].yahtzeeBonus === 100);
}
{
  const g = setup({ yahtzee: 50, sixes: 12 }, [6, 6, 6, 6, 6]);
  const legal = Y.legalCells(g.s).map((c) => c.cat);
  check('with the upper box used, the joker opens every lower box', legal.length === 6 && legal.every((c) => Y.CAT[c].section === 'lower') && !legal.includes('yahtzee'));
  act(g, 'Ann', { type: 'score', cat: 'lg_straight' });
  check('joker large straight scores 40 and the bonus', g.s.cells[0].lg_straight[0] === 40 && g.s.bonus[0][0] === 1);
}
{
  const g = setup({ yahtzee: 0 }, [4, 4, 4, 4, 4]);
  act(g, 'Ann', { type: 'score', cat: 'fours' });
  check('no +100 when the Yahtzee box holds 0, but the joker still places it', g.s.bonus[0][0] === 0 && g.s.cells[0].fours[0] === 20);
}
{
  const g = setup({ yahtzee: 50, sixes: 6, three_kind: 1, four_kind: 1, full_house: 0, sm_straight: 0, lg_straight: 0, chance: 1 }, [6, 6, 6, 6, 6]);
  const legal = Y.legalCells(g.s).map((c) => c.cat);
  check('with every lower box full, the joker allows an open upper box (scoring 0)', legal.includes('ones') && legal.includes('fives') && !legal.includes('sixes'));
  act(g, 'Ann', { type: 'score', cat: 'ones' });
  check('and it records 0', g.s.cells[0].ones[0] === 0);
}
{
  const g = setup({}, [6, 6, 6, 6, 6]);
  act(g, 'Ann', { type: 'score', cat: 'yahtzee' });
  check('first Yahtzee scores 50 with no bonus', g.s.cells[0].yahtzee[0] === 50 && g.s.bonus[0][0] === 0);
  const h = setup({}, [3, 3, 3, 3, 3]);
  act(h, 'Ann', { type: 'score', cat: 'full_house' });
  check('a first Yahtzee is NOT a full house (no joker until the Yahtzee box is filled)', h.s.cells[0].full_house[0] === 0);
}
{
  const g = setup({ ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 18 }, [1, 2, 3, 4, 5]);
  check('upper bonus at 63', Y.totals(g.s, 0).cols[0].upperBonus === 35 && Y.totals(g.s, 0).grand === 63 + 35);
  const h = setup({ ones: 3, twos: 6, threes: 9, fours: 12, fives: 15, sixes: 12 }, [1, 2, 3, 4, 5]);
  check('no upper bonus at 62', Y.totals(h.s, 0).cols[0].upperBonus === 0);
}

// ── Triple Yahtzee ───────────────────────────────────────────────────────────────────────────────────────────────
{
  const g = setup({}, [2, 2, 2, 2, 2], { variant: 'triple' });
  check('triple has three columns', g.s.cols === 3 && g.s.cells[0].ones.length === 3);
  act(g, 'Ann', { type: 'score', cat: 'yahtzee', col: 2 });
  const t = Y.totals(g.s, 0);
  check('third column scores times three', t.cols[2].total === 50 && t.cols[2].scaled === 150 && t.grand === 150);
  throws('column out of range', () => { const h = setup({}, [1, 1, 1, 1, 1], { variant: 'triple' }); act(h, 'Ann', { type: 'score', cat: 'ones', col: 3 }); }, 'pick a box');
}

// ── real dice ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const g = mk(['Ann', 'Bo'], { dice: 'physical' });
  throws('physical mode has no virtual roll', () => act(g, 'Ann', { type: 'roll' }), 'real dice');
  throws('dice must be 1 to 6', () => act(g, 'Ann', { type: 'set_dice', dice: [1, 2, 3, 4, 7] }), 'enter all five');
  throws('cannot score before entering dice', () => act(g, 'Ann', { type: 'score', cat: 'chance' }), 'five dice');
  act(g, 'Ann', { type: 'set_dice', dice: [1, 2, 3, 4, 5] });
  act(g, 'Ann', { type: 'score', cat: 'lg_straight' });
  check('real dice score the same way', g.s.cells[0].lg_straight[0] === 40 && Y.actor(g.s) === 'Bo');
}
{
  const v = mk(['Ann', 'Bo']);
  throws('virtual mode refuses typed dice', () => act(v, 'Ann', { type: 'set_dice', dice: [1, 1, 1, 1, 1] }), 'rolls the dice for you');
}

// ── whole games ──────────────────────────────────────────────────────────────────────────────────────────────────
function invariants(s) {
  if (!(s.rollsLeft >= 0 && s.rollsLeft <= 3)) return 'rollsLeft';
  if (!s.dice.every((d) => d >= 0 && d <= 6)) return 'dice';
  if (s.rolled !== s.dice.every((d) => d > 0)) return 'rolled flag';
  if (s.turn < 0 || s.turn >= s.players.length) return 'turn';
  for (let p = 0; p < s.players.length; p++) {
    const t = Y.totals(s, p);
    if (t.grand < 0 || t.grand > 100000) return 'total ' + t.grand;
    for (const c of Y.CATS) for (let col = 0; col < s.cols; col++) {
      const v = s.cells[p][c.id][col];
      if (v === null) continue;
      if (c.face && (v % c.face !== 0 || v > 5 * c.face)) return `${c.id}=${v}`;
      if (['full_house'].includes(c.id) && ![0, 25].includes(v)) return `${c.id}=${v}`;
      if (c.id === 'sm_straight' && ![0, 30].includes(v)) return `${c.id}=${v}`;
      if (c.id === 'lg_straight' && ![0, 40].includes(v)) return `${c.id}=${v}`;
      if (c.id === 'yahtzee' && ![0, 50].includes(v)) return `${c.id}=${v}`;
    }
  }
  return null;
}
let games = 0, badGames = 0;
for (let seed = 1; seed <= 300; seed++) {
  const rng = seeded(seed);
  const n = 1 + Math.floor(rng() * 6);
  const opt = { variant: rng() < 0.3 ? 'triple' : 'standard', dice: rng() < 0.25 ? 'physical' : 'virtual' };
  const players = Array.from({ length: n }, (_, i) => 'P' + (i + 1));
  const s = Y.init(players, opt, {});
  let guard = 0, bad = null;
  while (!Y.isDone(s) && guard++ < 2000) {
    const who = Y.actor(s);
    try { Y.autoplay(s, who, { rng, now: 0 }); } catch (e) { bad = 'autoplay threw: ' + e.message; break; }
    bad = invariants(s); if (bad) break;
  }
  games++;
  if (bad || !Y.isDone(s)) { badGames++; console.log('bad game', seed, opt, n, bad || 'did not finish'); continue; }
  const turns = (opt.variant === 'triple' ? 39 : 13);
  const filled = s.cells.every((card) => Y.CATS.every((c) => card[c.id].every((v) => v !== null)));
  if (!filled || guard !== turns * n) { badGames++; console.log('bad count', seed, guard, turns * n); }
}
check(`${games} full autoplayed games finish with a legal card`, badGames === 0, badGames);

// random (often illegal) actions never corrupt a state: a refused action leaves the original untouched
{
  let corrupt = 0;
  const rng = seeded(99);
  const types = ['roll', 'score', 'set_dice', 'timeout', 'bogus'];
  for (let g = 0; g < 60; g++) {
    const s = Y.init(['A', 'B', 'C'], { variant: g % 3 === 0 ? 'triple' : 'standard', dice: g % 5 === 0 ? 'physical' : 'virtual' }, {});
    for (let i = 0; i < 400 && !Y.isDone(s); i++) {
      const who = ['A', 'B', 'C', null][Math.floor(rng() * 4)];
      const a = { type: types[Math.floor(rng() * types.length)], cat: Y.CATS[Math.floor(rng() * 13)].id, col: Math.floor(rng() * 3), keep: Array.from({ length: 5 }, () => rng() < 0.5), dice: Array.from({ length: 5 }, () => 1 + Math.floor(rng() * 6)) };
      const before = JSON.stringify(s);
      const work = JSON.parse(before);
      try { Y.reduce(work, a, { who, rng, now: 0 }); Object.assign(s, work); }
      catch (e) { if (!(e instanceof EngineError)) { corrupt++; console.log('non-engine error', e); } }
      const bad = invariants(s); if (bad) { corrupt++; console.log('invariant', bad); break; }
    }
  }
  check('random actions never break the state', corrupt === 0, corrupt);
}

done('yahtzee engine');
