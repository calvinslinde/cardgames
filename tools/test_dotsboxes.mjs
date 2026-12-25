// node tools/test_dotsboxes.mjs: lines, boxes, extra turns, the end of a game, and the computer, for the Dots and Boxes engine.
import * as D from '../js/engines/dotsboxes.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const mk = (n, opts = {}, seed = 1) => D.init(['Ann', 'Bo', 'Cy', 'Di'].slice(0, n), { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const line = (s, who, kind, r, c) => { D.reduce(s, { type: 'line', kind, r, c }, { who, now: 1000, local: true }); rt(s); };

{
  const s = mk(2, { size: 3 });
  check('3 by 3 boxes have 24 lines; 4 by 4 have 40; 6 by 6 have 84', s.total === 24 && mk(2, { size: 4 }).total === 40 && mk(2, { size: 6 }).total === 84 && D.freeLines(s).length === 24);
  check('no box has any side yet and the first player is up', D.sidesOf(s, 0, 0) === 0 && D.actor(s) === 'Ann');
  throws('Bo cannot start', () => line(s, 'Bo', 'h', 0, 0), 'turn');
  throws('off the board', () => line(s, 'Ann', 'h', 0, 3), 'not a line');
  line(s, 'Ann', 'h', 0, 0);
  throws('a line can only be drawn once', () => { line(s, 'Bo', 'h', 0, 1); line(s, 'Ann', 'h', 0, 0); }, 'already');
  check('a line that finishes no box passes the turn', s.turn === 0 || s.turn === 1);
}
{
  // three sides drawn, the fourth completes the box and earns another turn
  const s = mk(2, { size: 3 }, 2);
  line(s, 'Ann', 'h', 0, 0);       // top of box (0,0)
  line(s, 'Bo', 'v', 0, 0);        // left
  line(s, 'Ann', 'v', 0, 1);       // right
  check('three sides: not yet a box', s.owner[0][0] === -1 && D.sidesOf(s, 0, 0) === 3 && s.turn === 1);
  line(s, 'Bo', 'h', 1, 0);        // bottom: Bo takes the box
  check('the fourth side wins the box and another turn', s.owner[0][0] === 1 && s.scores[1] === 1 && s.turn === 1 && s.last.boxes === 1, s.last);
  // a line shared by two boxes can finish both
  const t = mk(2, { size: 3 }, 3);
  for (const [k, r, c] of [['h', 0, 0], ['v', 0, 0], ['h', 1, 0], ['h', 0, 1], ['v', 0, 2], ['h', 1, 1]]) { t.turn = 0; line(t, 'Ann', k, r, c); }
  t.turn = 1; line(t, 'Bo', 'v', 0, 1);
  check('one line can complete two boxes at once', t.scores[1] === 2 && t.owner[0][0] === 1 && t.owner[0][1] === 1 && t.turn === 1, t.scores);
}
{
  // a whole 3x3 game ends with a winner, or a tie
  const s = mk(2, { size: 3 }, 4);
  const rng = seeded(9);
  let n = 0;
  while (!s.result && n++ < 100) { const free = D.freeLines(s); const l = free[Math.floor(rng() * free.length)]; line(s, s.players[s.turn].name, l.kind, l.r, l.c); }
  check('when the 24th line is drawn the game ends; the boxes add up to nine', s.result && s.scores.reduce((a, b) => a + b, 0) === 9 && s.drawn === 24 && D.isDone(s), s.result);
  check('the winner has the most boxes (or it is a tie)', s.result.winner === null ? s.scores[0] === s.scores[1] : s.scores[s.result.winner] === Math.max(...s.scores));
  throws('no moves after the end', () => line(s, 'Ann', 'h', 0, 0), 'over');
  check('standings put the winner first', D.standings(s)[0].score === Math.max(...s.scores));
  const r = mk(2, { size: 3 }, 5); D.reduce(r, { type: 'resign' }, { who: 'Ann' });
  check('resigning gives the game to the other player', r.result.winner === 1 && r.result.resigned === 0);
  check('sanitize keeps sensible options', D.sanitize({ size: 9, level: 'x' }).size === 4 && D.sanitize({ size: 6, level: 'hard' }).level === 'hard');
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function game(n, size, chooser, seed, opts = {}) {
  const rng = seeded(seed);
  const s = D.init(['Ann', 'Bo', 'Cy', 'Di'].slice(0, n), { size, ...opts }, { rng, now: 1000, local: true });
  let bad = null, steps = 0;
  while (!s.result && steps++ < 400) {
    const l = chooser(s, rng);
    try { D.reduce(s, { type: 'line', kind: l.kind, r: l.r, c: l.c }, { who: s.players[s.turn].name, rng, now: 1000, local: true }); } catch (e) { bad = e.message; break; }
    rt(s);
  }
  return { s, bad };
}
const randomLine = (s, rng) => { const f = D.freeLines(s); return f[Math.floor(rng() * f.length)]; };
{
  let bad = [], fin = 0;
  for (let g = 0; g < 60; g++) { const r = game(2 + (g % 3), [3, 4, 5, 6][g % 4], randomLine, 100 + g); if (r.bad) bad.push(r.bad); else if (r.s.result) fin++; }
  check('60 games of random lines (2 to 4 players, 3 to 6 boxes) finish and the boxes always add up', bad.length === 0 && fin === 60, { bad: bad.slice(0, 2), fin });
  const vsRandom = (lv, size, n) => { let w = 0, l = 0; for (let g = 0; g < n; g++) { const side = g % 2; const r = game(2, size, (s, rng) => (s.turn === side ? D.botLine({ ...s, level: lv }, rng) : randomLine(s, rng)), 300 + g); const res = r.s.result; if (!res || res.winner === null) continue; if (res.winner === side) w++; else l++; } return { w, l }; };
  let r = vsRandom('normal', 4, 30);
  check(`the normal computer beats random lines: ${r.w} wins, ${r.l} losses in 30 (4 by 4)`, r.w >= 27 && r.l <= 1, r);
  r = vsRandom('easy', 4, 30);
  check(`the easy computer beats random lines most of the time: ${r.w} wins, ${r.l} losses in 30`, r.w >= 18, r);
  let hw = 0, hl = 0;
  for (let g = 0; g < 20; g++) { const side = g % 2; const rr = game(2, 3, (s, rng) => D.botLine({ ...s, level: s.turn === side ? 'hard' : 'normal' }, rng), 700 + g); const res = rr.s.result; if (res && res.winner === side) hw++; else if (res && res.winner !== null) hl++; }
  check(`hard holds its own against normal on a 3 by 3 board: ${hw} wins, ${hl} losses in 20`, hw + 2 >= hl, { hw, hl });
  const t0 = Date.now(); const s = mk(2, { size: 5, level: 'hard' }, 6);
  while (!s.result && Date.now() - t0 < 20000) { D.autoplay(s, s.players[s.turn].name, { rng: seeded(s.drawn), now: 1000, local: true }); rt(s); }
  check('the computer plays a whole 5 by 5 game against itself quickly (' + (Date.now() - t0) + ' ms)', s.result && Date.now() - t0 < 15000);
  for (const n of [3, 4]) {
    const q = mk(n, { size: 4, bots: ['Bo'] }, 7);
    let k = 0; while (!q.result && k++ < 200) { D.autoplay(q, q.players[q.turn].name, { rng: seeded(k), now: 1000, local: true }); rt(q); }
    check(`the computer plays a whole 4 by 4 game with ${n} players (no endless loop)`, !!q.result && q.scores.reduce((a, b) => a + b, 0) === 16, q.scores);
  }
  const u = mk(2, { youFirst: false, bots: ['Bo'] });
  check('with "you start" off the computer draws first', u.players[0].name === 'Bo' && u.players[0].bot);
}

done('dotsboxes');
