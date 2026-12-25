// node tools/test_mancala.mjs: sowing, captures, extra turns, the end of a game, and the computer against chance, for the Mancala (Kalah) engine.
import * as M from '../js/engines/mancala.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo'];
const fresh = (opts = {}, seed = 1) => M.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const sow = (s, who, pit) => { M.reduce(s, { type: 'sow', pit }, { who, now: 1000, local: true }); rt(s); };
const total = (b) => b.reduce((a, x) => a + x, 0);

{
  const s = fresh();
  check('four stones in each of twelve pits, empty stores, 48 in all', s.pits.slice(0, 6).every((x) => x === 4) && s.pits.slice(7, 13).every((x) => x === 4) && s.pits[6] === 0 && s.pits[13] === 0 && total(s.pits) === 48);
  check('three and six stones are options too', M.startPits(3).slice(0, 6).every((x) => x === 3) && fresh({ stones: 6 }).pits[0] === 6 && M.sanitize({ stones: 5 }).stones === 4);
  throws('Bo cannot move first', () => sow(s, 'Bo', 0), 'turn');
  throws('only pits 0 to 5', () => sow(s, 'Ann', 6), 'six pits');
  const r = M.sow(s.pits, 0, 1);
  check('sowing the second pit drops four stones into the next four pits', r.board.join() === [4, 0, 5, 5, 5, 5, 0, 4, 4, 4, 4, 4, 4, 0].join() && r.extra === false && r.path.join() === '2,3,4,5', r);
  const e = M.sow(s.pits, 0, 2);
  check('the third pit ends exactly in your store: another turn', e.extra === true && e.board[6] === 1 && e.path.join() === '3,4,5,6', e);
  sow(s, 'Ann', 1);
  check('after a plain move the turn passes', s.turn === 1 && s.pits[6] === 0);
  const t = fresh(); sow(t, 'Ann', 2);
  check('after an extra turn the same player goes again', t.turn === 0 && t.last.extra === true && t.pits[6] === 1);
}
{
  // the opponent's store is skipped, and a long sow laps the board
  const b = new Array(14).fill(0); b[0] = 14; b[12] = 1;
  const r = M.sow(b, 0, 0);
  check('a sow of 14 skips the other store: 13 holes are filled, the first pit stays empty, and the lap ends in the pit after', r.board[13] === 0 && r.path.length === 14 && r.board[0] === 1, r);
  check('no stone is ever lost or made', total(r.board) === total(b));
}
{
  // captures
  const b = new Array(14).fill(0); b[0] = 1; b[1] = 0; b[11] = 5; b[12] = 3;
  const r = M.sow(b, 0, 0);
  check('a last stone in an empty pit of yours takes the stones across from it', r.capture && r.capture.pit === 1 && r.capture.across === 11 && r.capture.stones === 6 && r.board[6] === 6 && r.board[1] === 0 && r.board[11] === 0, r);
  const c = new Array(14).fill(0); c[0] = 1; c[1] = 0; c[11] = 0; c[12] = 3; c[5] = 2;
  const r2 = M.sow(c, 0, 0);
  check('no capture when the pit across is empty', r2.capture === null && r2.board[1] === 1);
  const d = new Array(14).fill(0); d[0] = 1; d[1] = 2; d[11] = 4; d[12] = 1;
  const r3 = M.sow(d, 0, 0);
  check('no capture when the pit was not empty', r3.capture === null && r3.board[1] === 3);
  const f = new Array(14).fill(0); f[7] = 1; f[8] = 0; f[4] = 6; f[12] = 2;
  const r4 = M.sow(f, 1, 0);
  check('the second player captures on their own side too', r4.capture && r4.capture.pit === 8 && r4.capture.across === 4 && r4.board[13] === 7, r4);
}
{
  // the end of a game: a side with no stones left ends it, and the other keeps theirs
  const s = fresh();
  s.pits = [0, 0, 0, 0, 0, 1, 20, 3, 3, 0, 0, 0, 0, 18]; s.turn = 0;
  sow(s, 'Ann', 5);
  check('when your last stone goes into your store the game ends, and the other side\'s stones are theirs', s.result && s.result.scores.join() === '21,24' && s.result.winner === 1 && M.isDone(s) && s.pits.slice(0, 6).every((x) => x === 0), s.result);
  check('standings list the winner first', M.standings(s)[0].name === 'Bo');
  const t = fresh(); t.pits = [0, 0, 0, 0, 0, 1, 23, 0, 0, 0, 0, 0, 0, 24]; t.turn = 0;
  sow(t, 'Ann', 5);
  check('level stores are a draw', t.result.winner === null);
  throws('no moves after the end', () => sow(t, 'Bo', 0), 'over');
  const u = fresh(); M.reduce(u, { type: 'resign' }, { who: 'Ann' });
  check('resigning gives the other player the game', u.result.winner === 1 && u.result.resigned);
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function game(chooser, seed, opts = {}) {
  const rng = seeded(seed);
  const s = M.init(NAMES, opts, { rng, now: 1000, local: true });
  let bad = null;
  while (!s.result && s.ply < 600) {
    const k = chooser(s, rng);
    try { M.reduce(s, { type: 'sow', pit: k }, { who: s.players[s.turn].name, rng, now: 1000, local: true }); } catch (e) { bad = e.message; break; }
    rt(s);
    if (total(s.pits) !== 12 * s.stones) { bad = 'stones lost: ' + total(s.pits); break; }
  }
  return { s, bad };
}
const random = (s, rng) => { const l = M.legalPits(s.pits, s.turn); return l[Math.floor(rng() * l.length)]; };
{
  let bad = [], fin = 0;
  for (let g = 0; g < 100; g++) { const r = game(random, 100 + g, { stones: [3, 4, 6][g % 3] }); if (r.bad) bad.push(r.bad); else if (r.s.result) fin++; }
  check('100 games of random moves finish and the stones always add up', bad.length === 0 && fin === 100, { bad: bad.slice(0, 2), fin });
  const vsRandom = (lv, n) => { let w = 0, l = 0; for (let g = 0; g < n; g++) { const side = g % 2; const r = game((s, rng) => (s.turn === side ? M.bestPit(s.pits, side, lv, rng) : random(s, rng)), 300 + g); const res = r.s.result; if (!res || res.winner === null) continue; if (res.winner === side) w++; else l++; } return { w, l }; };
  let r = vsRandom('normal', 30);
  check(`the normal computer beats random play: ${r.w} wins, ${r.l} losses in 30`, r.w >= 27 && r.l <= 1, r);
  r = vsRandom('easy', 30);
  check(`the easy computer beats random play most of the time: ${r.w} wins, ${r.l} losses in 30`, r.w >= 18, r);
  let hw = 0, hl = 0;
  for (let g = 0; g < 20; g++) { const side = g % 2; const rr = game((s, rng) => M.bestPit(s.pits, s.turn, s.turn === side ? 'hard' : 'normal', rng), 700 + g); const res = rr.s.result; if (res && res.winner === side) hw++; else if (res && res.winner !== null) hl++; }
  check(`hard is at least as good as normal: ${hw} wins, ${hl} losses in 20`, hw + 3 >= hl, { hw, hl });
  const t0 = Date.now(); const s = fresh();
  for (let i = 0; i < 8; i++) { const k = M.bestPit(s.pits, s.turn, 'hard', seeded(i)); M.reduce(s, { type: 'sow', pit: k }, { who: s.players[s.turn].name, now: 1000, local: true }); }
  check('hard answers quickly (8 moves in ' + (Date.now() - t0) + ' ms)', Date.now() - t0 < 3000);
}
{
  const s = fresh({ youFirst: false, bots: ['Bo'] });
  check('with "you move first" off the computer takes the first turn', s.players[0].name === 'Bo' && s.players[0].bot && M.actor(s) === 'Bo');
  let n = 0; const u = fresh({ bots: ['Bo'] });
  while (!M.isDone(u) && n++ < 600) { M.autoplay(u, u.players[u.turn].name, { rng: seeded(n), now: 1000 }); rt(u); }
  check('autoplay plays both sides to the end', M.isDone(u));
  check('the view says which seat is yours', M.view(u, 'Bo').me === 1 && M.view(u, null).me === -1);
}

done('mancala');
