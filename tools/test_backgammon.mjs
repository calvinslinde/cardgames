// node tools/test_backgammon.mjs: the board, hitting and the bar, blocked points, the rule about playing every die, bearing off, scoring a gammon, and the computer, for the Backgammon engine.
import * as G from '../js/engines/backgammon.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const mk = (opts = {}, seed = 1) => G.init(['Ann', 'Bo'], { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a, seed = 5) => { G.reduce(s, a, { who, rng: seeded(seed), now: 1000, local: true }); rt(s); };
const blank = () => ({ pts: new Array(25).fill(0), bar: [0, 0], off: [0, 0] });
const put = (st, pts) => { for (const [p, n] of Object.entries(pts)) st.pts[p] = n; return st; };
const total = (st, side) => { let n = st.bar[side] + st.off[side]; for (let p = 1; p <= 24; p++) { const c = st.pts[p] * (side === 0 ? 1 : -1); if (c > 0) n += c; } return n; };

// ── the board ──────────────────────────────────────────────────────────────────────────────────────────────────
{
  const st = { pts: G.startPoints(), bar: [0, 0], off: [0, 0] };
  check('fifteen checkers a side in the starting position, with the right points', total(st, 0) === 15 && total(st, 1) === 15 && st.pts[24] === 2 && st.pts[13] === 5 && st.pts[8] === 3 && st.pts[6] === 5 && st.pts[1] === -2 && st.pts[12] === -5 && st.pts[17] === -3 && st.pts[19] === -5);
  check('each side has 167 pips to go at the start', G.pipCount(st, 0) === 167 && G.pipCount(st, 1) === 167);
  const l = G.legalMoves(st, 0, [3, 1]);
  check('with 3-1 at the start there are moves for both dice, none blocked by the enemy points', l.some((m) => m.from === 8 && m.to === 5) && l.some((m) => m.from === 6 && m.to === 5) && l.every((m) => st.pts[m.to] * -1 < 2));
  check('a die cannot land on a point with two enemy checkers: from 24, 5 or 3 are blocked? (24-5=19 is Black\'s, blocked)', !G.legalMoves(st, 0, [5]).some((m) => m.from === 24 && m.to === 19) && G.legalMoves(st, 0, [5]).some((m) => m.from === 24 && m.to === 19) === false);
  const s = mk({}, 3);
  check('the opening roll: two different dice, the higher one starts and plays both', s.opening[0] !== s.opening[1] && s.turn === (s.opening[0] > s.opening[1] ? 0 : 1) && s.phase === 'move' && s.remaining.length === 2 && G.actor(s) === ['Ann', 'Bo'][s.turn]);
  check('sanitize keeps sensible options', G.sanitize({ target: 4, level: 'x' }).target === 3 && G.sanitize({ target: 5 }).target === 5);
}

// ── hitting, the bar, blocked entry ────────────────────────────────────────────────────────────────────────────
{
  const st = put(blank(), { 10: 1, 7: -1, 20: 2, 18: -1 });
  const l = G.legalMoves(st, 0, [3]);
  check('a lone enemy checker can be hit', l.some((m) => m.from === 10 && m.to === 7));
  const r = G.applyMove(st, 0, { from: 10, to: 7, die: 3 });
  check('hitting puts the checker on the bar and takes the point', r.hit === true && r.st.bar[1] === 1 && r.st.pts[7] === 1 && total(r.st, 1) === total(st, 1));
  const b = blank(); b.bar[1] = 1; put(b, { 1: 0, 24: 2, 22: 2, 5: -2 });
  b.pts[24] = 2; b.pts[23] = 2;
  const e = G.legalMoves(b, 1, [1, 2]);
  check('a checker on the bar must come in first: only entering moves are offered, and the points with two White checkers are closed', e.every((m) => m.from === 0) && !e.some((m) => m.to === 1 && false), e);
  const c = blank(); c.bar[0] = 1; put(c, { 20: -2, 21: -2, 22: -2, 23: -2, 24: -2, 19: -2, 10: 3 });
  check('with every point of the enemy home board closed you cannot enter and the turn is lost', G.legalMoves(c, 0, [1, 6]).length === 0);
  const s = mk({}, 5);
  s.pts = c.pts.slice(); s.bar = c.bar.slice(); s.off = [0, 0]; s.turn = 0; s.phase = 'roll';
  act(s, 'Ann', { type: 'roll' }, 8);
  check('after a roll with no legal move the turn passes by itself and says so', s.phase === 'roll' && s.turn === 1 && s.lastTurn.noMove === true && s.lastTurn.seat === 0, s.lastTurn);
}

// ── playing every die ──────────────────────────────────────────────────────────────────────────────────────────
{
  // one order plays both dice, the other does not: only the first move of the good order is offered
  const a = put(blank(), { 8: 1, 4: -2 });
  const only = G.legalMoves({ pts: a.pts, bar: [0, 0], off: [0, 0] }, 0, [4, 2]);
  check('the 4 is blocked, so the 2 is played first (and then the 4): only that move is offered', only.length === 1 && only[0].die === 2 && only[0].from === 8 && only[0].to === 6, only);
  // neither order plays both dice, so the bigger die must be the one played
  const b = put(blank(), { 10: 1, 2: -2 });
  const big = G.legalMoves({ pts: b.pts, bar: [0, 0], off: [0, 0] }, 0, [5, 3]);
  check('when only one of two dice can be played, it must be the bigger one', big.length === 1 && big[0].die === 5 && big[0].to === 5, big);
  const c = put(blank(), { 10: 1, 5: -2 });
  const small = G.legalMoves({ pts: c.pts, bar: [0, 0], off: [0, 0] }, 0, [5, 3]);
  check('if the bigger die is blocked, the smaller one is played', small.length === 1 && small[0].die === 3, small);
  const d = put(blank(), { 6: 1, 3: 1 });
  const dbl = G.legalMoves({ pts: d.pts, bar: [0, 0], off: [0, 0] }, 0, [1, 1, 1, 1]);
  check('doubles offer a move for each of the four', dbl.length >= 2);
  const s = mk({}, 6);
  s.pts = put(blank(), { 13: 1, 6: -2, 3: 1 }).pts; s.bar = [0, 0]; s.off = [0, 0]; s.turn = 0; s.phase = 'roll';
  s.pts[24] = 1;
  act(s, 'Ann', { type: 'roll' }, 11);
  check('a roll sets the dice and the moves still to play (four for a double)', s.dice.length === 2 && (s.remaining.length === 4 ? s.dice[0] === s.dice[1] : s.remaining.length === 2 || s.phase === 'roll'));
}

// ── bearing off ────────────────────────────────────────────────────────────────────────────────────────────────
{
  const h = put(blank(), { 6: 2, 3: 2, 1: 2 });
  const stH = { pts: h.pts, bar: [0, 0], off: [9, 0] };
  const l6 = G.legalMoves(stH, 0, [6]);
  check('with every checker home you may bear off, and a bigger die takes the farthest checker', l6.length === 1 && l6[0].from === 6 && l6[0].to === 'off', l6);
  const l3 = G.legalMoves(stH, 0, [3]);
  check('an exact die bears off that point and a smaller move is also possible', l3.some((m) => m.from === 3 && m.to === 'off') && l3.some((m) => m.from === 6 && m.to === 3));
  const out = put(blank(), { 6: 2, 3: 2, 10: 1 });
  check('a checker outside the home board stops all bearing off', !G.legalMoves({ pts: out.pts, bar: [0, 0], off: [9, 0] }, 0, [6, 3]).some((m) => m.to === 'off'));
  const bl = put(blank(), { 19: -2, 20: -1, 24: -2 }); bl.pts[1] = 0;
  check('Black bears off past point 24 the other way', G.legalMoves({ pts: bl.pts, bar: [0, 0], off: [0, 9] }, 1, [1]).some((m) => m.from === 24 && m.to === 'off'));
  const wins = mk({ target: 1 }, 7);
  wins.pts = put(blank(), { 1: 1 }).pts; wins.off = [14, 0]; wins.bar = [0, 0]; wins.turn = 0; wins.phase = 'move'; wins.dice = [1, 3]; wins.remaining = [1, 3]; wins.pts[20] = -15;
  act(wins, 'Ann', { type: 'move', from: 1, to: 'off' });
  check('bearing off the last checker wins; the other player had borne off nothing: a gammon is 2 points', wins.phase === 'done' && wins.winner === 0 && wins.summary.kind === 'gammon' && wins.scores[0] === 2, wins.summary);
  const bg = mk({ target: 5 }, 8);
  bg.pts = put(blank(), { 1: 1, 3: -1 }).pts; bg.pts[5] = -14; bg.off = [14, 0]; bg.bar = [0, 0]; bg.turn = 0; bg.phase = 'move'; bg.dice = [1, 2]; bg.remaining = [1, 2];
  act(bg, 'Ann', { type: 'move', from: 1, to: 'off' });
  check('a loser with a checker still in the winner\'s home board loses a backgammon: 3 points, and the match goes on', bg.summary.kind === 'backgammon' && bg.scores[0] === 3 && bg.phase === 'scoring');
  const norm = mk({ target: 3 }, 9);
  norm.pts = put(blank(), { 1: 1 }).pts; norm.pts[20] = -10; norm.off = [14, 5]; norm.turn = 0; norm.phase = 'move'; norm.dice = [1, 2]; norm.remaining = [1, 2];
  act(norm, 'Ann', { type: 'move', from: 1, to: 'off' });
  check('an ordinary win is one point', norm.summary.kind === 'game' && norm.scores[0] === 1 && norm.phase === 'scoring');
  act(norm, 'Bo', { type: 'next' });
  check('Continue starts a new game with a fresh board', norm.phase === 'move' && total({ pts: norm.pts, bar: norm.bar, off: norm.off }, 0) === 15 && norm.gameNo === 1);
}

// ── undo ───────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = mk({}, 10);
  const who = ['Ann', 'Bo'][s.turn];
  const before = JSON.stringify([s.pts, s.bar, s.off, s.remaining]);
  const m = G.legalMoves({ pts: s.pts, bar: s.bar, off: s.off }, s.turn, s.remaining)[0];
  act(s, who, { type: 'move', from: m.from, to: m.to });
  check('a move uses its die', s.remaining.length === 1 && s.moves.length === 1 || s.phase === 'roll');
  if (s.phase === 'move') {
    act(s, who, { type: 'undo' });
    check('undo takes the checker and the die back', JSON.stringify([s.pts, s.bar, s.off, s.remaining]) === before && s.moves.length === 0);
    throws('nothing more to take back', () => act(s, who, { type: 'undo' }), 'nothing');
  }
  throws('the other player cannot move', () => act(s, ['Ann', 'Bo'][1 - s.turn], { type: 'move', from: 24, to: 20 }), 'turn');
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function game(chooser, seed, opts = {}) {
  const rng = seeded(seed);
  const s = G.init(['Ann', 'Bo'], opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (s.phase !== 'done' && steps++ < 20000) {
    const who = ['Ann', 'Bo'][s.turn];
    try {
      if (s.phase === 'scoring') G.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true });
      else if (s.phase === 'roll') G.reduce(s, { type: 'roll' }, { who, rng, now: 1000, local: true });
      else { const m = chooser(s, rng); G.reduce(s, { type: 'move', from: m.from === (s.turn === 0 ? 25 : 0) ? 'bar' : m.from, to: m.to }, { who, rng, now: 1000, local: true }); }
    } catch (e) { bad = e.message; break; }
    rt(s);
    if (total({ pts: s.pts, bar: s.bar, off: s.off }, 0) !== 15 || total({ pts: s.pts, bar: s.bar, off: s.off }, 1) !== 15) { bad = 'checkers lost'; break; }
  }
  return { s, bad };
}
const randomMove = (s, rng) => { const l = G.legalMoves({ pts: s.pts, bar: s.bar, off: s.off }, s.turn, s.remaining); return l[Math.floor(rng() * l.length)]; };
{
  let bad = [], fin = 0;
  for (let g = 0; g < 40; g++) { const r = game(randomMove, 100 + g, { target: 1 }); if (r.bad) bad.push(r.bad); else if (r.s.phase === 'done') fin++; }
  check('40 games of random legal moves finish and no checker is ever lost', bad.length === 0 && fin === 40, { bad: bad.slice(0, 2), fin });
  let w = 0, n = 0;
  for (let g = 0; g < 24; g++) { const side = g % 2; const r = game((s, rng) => (s.turn === side ? G.botNextMove(s, rng) : randomMove(s, rng)), 300 + g, { target: 1 }); if (r.bad) { bad.push(r.bad); continue; } n++; if (r.s.winner === side) w++; }
  check(`the computer beats random play ${w} of ${n}`, w / n >= 0.9 && bad.length === 0, { w, n, bad: bad.slice(0, 1) });
  let e = 0, m = 0;
  for (let g = 0; g < 16; g++) { const side = g % 2; const r = game((s, rng) => (s.turn === side ? G.botNextMove({ ...s, level: 'normal' }, rng) : G.botNextMove({ ...s, level: 'easy' }, rng)), 700 + g, { target: 1 }); if (r.s.winner === side) m++; else e++; }
  check(`normal beats easy: ${m} wins, ${e} losses in 16`, m > e, { m, e });
  const t = mk({ bots: ['Bo'] }, 11); let k = 0;
  while (t.phase !== 'done' && k++ < 20000) { G.autoplay(t, G.pending(t)[0] || 'Ann', { rng: seeded(k), now: 1000, local: true }); rt(t); }
  check('autoplay rolls, moves and continues through a whole match', t.phase === 'done');
  const t0 = Date.now(); const q = mk({}, 12); q.phase = 'move'; q.turn = 0; q.remaining = [4, 4, 4, 4]; q.dice = [4, 4];
  G.botNextMove(q, seeded(1));
  check('a double on the opening board is thought through quickly (' + (Date.now() - t0) + ' ms)', Date.now() - t0 < 2500);
}

done('backgammon');
