// node tools/test_checkers.mjs: rules (with published move counts), draws, the computer's strength, and whole random games for the Checkers engine.
import * as C from '../js/engines/checkers.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo'];
const fresh = (opts = {}, seed = 1) => C.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const move = (s, who, m) => { C.reduce(s, { type: 'move', from: m.from, path: m.path }, { who, now: 1000, local: true }); rt(s); };
const sq = (r, c) => r * 8 + c;
const put = (pieces) => { const b = new Array(64).fill(0); for (const [r, c, p] of pieces) b[sq(r, c)] = p; return b; };

// ── the board and the first moves ──────────────────────────────────────────────────────────────────────────────
{
  const s = fresh();
  const count = (p) => s.board.filter((x) => x === p).length;
  check('twelve men each, on the dark squares', count(1) === 12 && count(3) === 12 && s.board.every((p, i) => p === 0 || ((i >> 3) + (i & 7)) % 2 === 1));
  check('Dark moves first and has seven moves', s.turn === 0 && C.legalMoves(s.board, 0).length === 7 && C.actor(s) === 'Ann');
  throws('Light cannot move first', () => move(s, 'Bo', C.legalMoves(s.board, 1)[0]), 'turn');
  throws('a move that is not on the list is refused', () => move(s, 'Ann', { from: sq(2, 1), path: [sq(4, 3)] }), "can't move");
}
{
  // perft: the number of positions after n moves from the start, published for English draughts (a multiple jump is one move)
  const expect = [7, 49, 302, 1469, 7361, 36768, 179740];
  const perft = (b, side, d) => { if (d === 0) return 1; let n = 0; for (const m of C.legalMoves(b, side)) n += perft(C.applyMove(b, m), 1 - side, d - 1); return n; };
  const got = expect.map((_, i) => perft(C.startBoard(), 0, i + 1));
  check('move counts match the published perft numbers to seven plies: ' + got.join(', '), got.join() === expect.join(), got);
}

// ── captures ───────────────────────────────────────────────────────────────────────────────────────────────────
{
  const b = put([[3, 2, 1], [4, 3, 3], [6, 7, 3], [2, 5, 1]]);
  const mv = C.legalMoves(b, 0);
  check('a capture is compulsory: only the jump is on the list', mv.length === 1 && mv[0].from === sq(3, 2) && mv[0].captures.join() === String(sq(4, 3)) && mv[0].path.join() === String(sq(5, 4)), mv);
  const s = fresh(); s.board = b.slice();
  throws('a plain move is refused while a capture is on', () => move(s, 'Ann', { from: sq(2, 5), path: [sq(3, 4)] }), 'jump');
}
{
  // a double jump, and the same piece may not stop after the first
  const b = put([[1, 0, 1], [2, 1, 3], [4, 3, 3], [7, 6, 3]]);
  const mv = C.legalMoves(b, 0);
  check('a double jump is one move of two landings', mv.length === 1 && mv[0].path.length === 2 && mv[0].captures.length === 2, mv);
  const s = fresh(); s.board = b.slice(); s.turn = 0;
  throws('stopping after the first jump is refused', () => move(s, 'Ann', { from: sq(1, 0), path: [sq(3, 2)] }), 'jump');
  move(s, 'Ann', mv[0]);
  check('both captured pieces are gone and the piece lands on the end square', s.board[sq(2, 1)] === 0 && s.board[sq(4, 3)] === 0 && s.board[sq(5, 4)] === 1 && s.board[sq(1, 0)] === 0, s.board.join(''));
}
{
  // choice of routes: a piece can leave by either of two jump chains
  const b = put([[1, 2, 1], [2, 1, 3], [2, 3, 3], [4, 3, 3], [3, 4, 0]]);
  const mv = C.legalMoves(b, 0).filter((m) => m.from === sq(1, 2));
  check('a piece with two ways to jump has both on the list', mv.length >= 2, mv);
}
{
  // crowning ends the move
  const b = put([[5, 2, 1], [6, 3, 3], [7, 4, 0], [6, 5, 3], [4, 7, 3]]);
  const mv = C.legalMoves(b, 0);
  check('a man that reaches the far row in a jump is crowned and stops there, even if a king could go on', mv.length === 1 && mv[0].path.join() === String(sq(7, 4)), mv);
  const s = fresh(); s.board = b.slice();
  move(s, 'Ann', mv[0]);
  check('the piece is crowned', s.board[sq(7, 4)] === 2);
}
{
  // a king moves and captures both ways
  const b = put([[4, 3, 2], [3, 2, 3], [5, 4, 3]]);
  const mv = C.legalMoves(b, 0);
  check('a king can jump backwards and forwards', mv.length === 2 && mv.every((m) => m.captures.length === 1), mv);
  const b2 = put([[4, 3, 2]]);
  check('a king has four steps in the open', C.legalMoves(b2, 0).length === 4);
  const b3 = put([[4, 3, 1]]);
  check('a man only steps forward (dark steps down)', C.legalMoves(b3, 0).map((m) => m.path[0]).sort().join() === [sq(5, 2), sq(5, 4)].sort().join());
}
{
  // a king can go round a diamond of four pieces and finish on the square it started from, but cannot jump the same piece twice
  const b = put([[4, 3, 2], [3, 2, 3], [1, 2, 3], [1, 4, 3], [3, 4, 3]]);
  const mv = C.legalMoves(b, 0);
  const full = mv.find((m) => m.path.length === 4);
  check('a king can capture four pieces in a ring and finish on its own square', !!full && full.path[3] === sq(4, 3) && new Set(full.captures).size === 4, mv.map((m) => m.path.length));
}

// ── how a game ends ────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh();
  s.board = put([[2, 1, 1], [3, 2, 3], [5, 0, 1]]); s.turn = 0;
  const m = C.legalMoves(s.board, 0)[0];
  move(s, 'Ann', m);
  check('capturing the last piece wins the game', s.result && s.result.winner === 0 && s.result.why === 'no pieces' && C.isDone(s), s.result);
}
{
  const s = fresh();
  s.board = put([[0, 1, 3], [1, 0, 1], [1, 2, 1], [2, 1, 1]]); s.turn = 0;      // Light man in the corner, boxed in by Dark: after Dark moves, can Light still move?
  const s2 = fresh();
  s2.board = put([[7, 0, 3], [6, 1, 1], [5, 2, 1]]); s2.turn = 0;                 // Light's only man is blocked behind two Dark men that cannot be jumped: Light has no move
  s2.board[sq(0, 1)] = 1;
  const mv = C.legalMoves(s2.board, 0).find((m) => m.from === sq(0, 1));
  move(s2, 'Ann', mv);
  check('a player who cannot move loses', s2.result && s2.result.winner === 0 && s2.result.why === 'blocked', { r: s2.result, b: s2.board.join('') });
  const t = fresh();
  C.reduce(t, { type: 'resign' }, { who: 'Ann' });
  check('resigning gives the game to the other player', t.result.winner === 1 && t.result.why === 'resign' && C.standings(t)[0].name === 'Bo');
  throws('no moves after the game is over', () => move(t, 'Bo', { from: 0, path: [9] }), 'over');
}
{
  // draws: 80 plies of kings shuffling, and the same position three times
  const s = fresh();
  s.board = put([[0, 1, 2], [7, 6, 4], [2, 7, 1], [5, 0, 3]]); s.turn = 0; s.reps = {};
  let n = 0;
  // two kings walk back and forth on the long diagonals, never meeting; the men stay put
  const moves = [[sq(0, 1), sq(1, 0)], [sq(7, 6), sq(6, 7)], [sq(1, 0), sq(0, 1)], [sq(6, 7), sq(7, 6)]];
  while (!s.result && n < 200) { const [f, t] = moves[n % 4]; move(s, n % 2 === 0 ? 'Ann' : 'Bo', { from: f, path: [t] }); n++; }
  check('the same position three times is a draw', s.result && s.result.winner === null && s.result.why === 'repeat', { n, r: s.result });
  const t = fresh();
  t.board = put([[0, 1, 2], [7, 6, 4], [2, 7, 1], [5, 0, 3]]); t.turn = 0; t.reps = {}; t.noProgress = 79;
  move(t, 'Ann', { from: sq(0, 1), path: [sq(1, 2)] });
  check('80 moves with no capture and no man moved is a draw', t.result && t.result.why === 'fortymoves' && t.result.winner === null, t.result);
  check('a draw scores half a point each', C.standings(t).every((r) => r.score === 0.5));
}

// ── the computer ───────────────────────────────────────────────────────────────────────────────────────────────
function random(s, rng) { const mv = C.legalMoves(s.board, s.turn); return mv[Math.floor(rng() * mv.length)]; }
function game(chooser, seed, maxPlies = 400) {
  const rng = seeded(seed);
  const s = C.init(NAMES, {}, { rng, now: 1000, local: true });
  let bad = null;
  while (!s.result && s.ply < maxPlies) {
    const m = chooser(s, rng);
    try { C.reduce(s, { type: 'move', from: m.from, path: m.path }, { who: s.players[s.turn].name, rng, now: 1000, local: true }); } catch (e) { bad = e.message; break; }
    rt(s);
    const dark = s.board.filter((p) => p === 1 || p === 2).length, light = s.board.filter((p) => p === 3 || p === 4).length;
    if (dark > 12 || light > 12) { bad = 'too many pieces'; break; }
  }
  return { s, bad };
}
{
  let bad = [], finished = 0, draws = 0;
  for (let g = 0; g < 80; g++) { const r = game(random, 100 + g, 600); if (r.bad) bad.push(r.bad); else if (r.s.result) { finished++; if (r.s.result.winner === null) draws++; } }
  check('80 games of random legal moves are never refused and almost always finish', bad.length === 0 && finished >= 70, { bad: bad.slice(0, 2), finished, draws });
}
{
  const level = (lv) => (s, rng) => C.bestMove(s.board, s.turn, lv, rng);
  const botVsRandom = (lv, n) => {
    let w = 0, l = 0, d = 0;
    for (let g = 0; g < n; g++) {
      const botSide = g % 2;                       // alternate colours
      const r = game((s, rng) => (s.turn === botSide ? C.bestMove(s.board, s.turn, lv, rng) : random(s, rng)), 300 + g, 300);
      if (r.bad) return { bad: r.bad };
      const res = r.s.result;
      if (!res || res.winner === null) d++; else if (res.winner === botSide) w++; else l++;
    }
    return { w, l, d };
  };
  let r = botVsRandom('normal', 20);
  check(`the normal computer beats random play: ${r.w} wins, ${r.l} losses, ${r.d} draws in 20`, !r.bad && r.w >= 18 && r.l === 0, r);
  r = botVsRandom('easy', 20);
  check(`the easy computer beats random play most of the time: ${r.w} wins, ${r.l} losses, ${r.d} draws in 20`, !r.bad && r.w >= 12 && r.l <= 3, r);
  // normal against easy: the stronger level should win more than it loses
  let nw = 0, nl = 0;
  for (let g = 0; g < 12; g++) {
    const normalSide = g % 2;
    const rr = game((s, rng) => C.bestMove(s.board, s.turn, s.turn === normalSide ? 'normal' : 'easy', rng), 700 + g, 300);
    const res = rr.s.result; if (res && res.winner === normalSide) nw++; else if (res && res.winner !== null) nl++;
  }
  check(`normal beats easy: ${nw} wins, ${nl} losses in 12`, nw > nl, { nw, nl });
  let hw = 0, hl = 0;
  for (let g = 0; g < 12; g++) {
    const hs = g % 2;
    const rr = game((s, rng) => C.bestMove(s.board, s.turn, s.turn === hs ? 'hard' : 'normal', rng), 900 + g, 300);
    const res = rr.s.result; if (res && res.winner === hs) hw++; else if (res && res.winner !== null) hl++;
  }
  check(`hard holds its own against normal: ${hw} wins, ${hl} losses in 12 (most games are drawn)`, hw + 2 >= hl, { hw, hl });
  const t0 = Date.now(); const s = fresh();
  for (let i = 0; i < 6; i++) { const m = C.bestMove(s.board, s.turn, 'hard', seeded(i)); C.reduce(s, { type: 'move', from: m.from, path: m.path }, { who: s.players[s.turn].name, now: 1000, local: true }); }
  check('hard answers fast enough for a phone (6 opening moves in ' + (Date.now() - t0) + ' ms)', Date.now() - t0 < 4000);
}
{
  const s = fresh({ youFirst: false, bots: ['Bo'] });
  check('with "you move first" off, the computer takes Dark', s.players[0].name === 'Bo' && s.players[0].bot === true && C.actor(s) === 'Bo');
  const t = fresh({ bots: ['Bo'] });
  check('by default the person takes Dark', t.players[0].name === 'Ann' && t.players[1].bot === true);
  let n = 0; const u = fresh({ bots: ['Bo'] });
  while (!C.isDone(u) && n++ < 500) { C.autoplay(u, u.players[u.turn].name, { rng: seeded(n), now: 1000 }); rt(u); }
  check('autoplay plays both sides to the end of a game', C.isDone(u) && u.ply > 10, u.ply);
  check('the view says which seat is yours and hides the history', C.view(t, 'Bo').me === 1 && !('reps' in C.view(t, 'Bo')));
  check('sanitize keeps only sensible options', C.sanitize({ level: 'insane', youFirst: 0 }).level === 'normal' && C.sanitize({ level: 'hard' }).level === 'hard');
}

done('checkers');
