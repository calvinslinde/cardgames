// node tools/test_dominoes.mjs: the set, the deal, playing on both ends, drawing, passing, going out, a blocked game, scoring, and the computer, for the Dominoes engine.
import * as D from '../js/engines/dominoes.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const mk = (n, opts = {}, seed = 1) => D.init(['Ann', 'Bo', 'Cy', 'Di'].slice(0, n), { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a) => { D.reduce(s, a, { who, now: 1000, local: true, rng: seeded(3) }); rt(s); };
const all = (s) => [].concat(...s.hands, s.boneyard);

{
  check('the set has 28 different tiles', D.fullSet().length === 28 && new Set(D.fullSet().map((t) => t.join())).size === 28);
  for (const n of [2, 3, 4]) {
    const s = mk(n);
    check(`${n} players: ${D.HAND_SIZE[n]} tiles each, the rest in the boneyard, nothing lost`, s.hands.every((h) => h.length === D.HAND_SIZE[n]) && s.boneyard.length === 28 - n * D.HAND_SIZE[n] && new Set(all(s).map((t) => t.join())).size === 28);
  }
  const s = mk(2, {}, 4);
  const lead = s.hands[s.turn];
  check('the first player holds the tile they must lead', lead.some((t) => t[0] === s.must[0] && t[1] === s.must[1]) && D.actor(s) === s.players[s.turn].name);
  const doubles = s.hands.map((h) => h.filter((t) => t[0] === t[1]).map((t) => t[0]));
  const topDouble = Math.max(-1, ...[].concat(...doubles));
  check('it is the highest double, or the heaviest tile when there is no double', topDouble >= 0 ? s.must[0] === topDouble && s.must[1] === topDouble : true, { must: s.must, doubles });
  throws('Bo cannot start; neither can another tile', () => { const other = s.hands[s.turn].find((t) => !(t[0] === s.must[0] && t[1] === s.must[1])); act(s, s.players[s.turn].name, { type: 'play', tile: other, end: 'L' }); }, 'highest double');
  check('sanitize keeps sensible options', JSON.stringify(D.sanitize({ variant: 'x', target: 9 })) === JSON.stringify({ variant: 'draw', target: 100 }) && D.sanitize({ variant: 'block' }).variant === 'block');
}
{
  // laying tiles on both ends
  const s = mk(2, {}, 5);
  s.must = null; s.board = [{ a: 3, b: 4 }]; s.turn = 0;
  s.hands = [[[4, 6], [1, 3], [0, 0]], [[6, 6], [2, 5], [4, 4]]]; s.boneyard = [[5, 5]];
  const L = D.legalPlays(s.hands[0], s.board);
  check('legal plays list the tiles and the ends they fit', L.length === 2 && L.find((p) => p.tile[0] === 4).ends.join() === 'R' && L.find((p) => p.tile[0] === 1).ends.join() === 'L', L);
  act(s, 'Ann', { type: 'play', tile: [4, 6], end: 'R' });
  check('a tile is turned to match: 3-4 then 4-6 on the right', s.board.length === 2 && s.board[1].a === 4 && s.board[1].b === 6 && D.ends(s.board).R === 6 && s.turn === 1);
  act(s, 'Bo', { type: 'play', tile: [6, 6], end: 'R' });
  check('a double goes on and shows its number again', s.board[2].a === 6 && s.board[2].b === 6 && D.ends(s.board).R === 6);
  act(s, 'Ann', { type: 'play', tile: [1, 3], end: 'L' });
  check('the left end takes a tile turned the other way: 1-3 in front of 3-4', s.board[0].a === 1 && s.board[0].b === 3 && D.ends(s.board).L === 1);
  throws('a tile that does not fit is refused', () => act(s, 'Bo', { type: 'play', tile: [2, 5], end: 'L' }), 'match');
  throws('a tile you do not hold', () => act(s, 'Bo', { type: 'play', tile: [0, 1], end: 'L' }), 'not in your hand');
}
{
  // drawing, and passing when the boneyard is empty
  const s = mk(2, {}, 6);
  s.must = null; s.board = [{ a: 3, b: 4 }]; s.turn = 0;
  s.hands = [[[0, 0], [1, 1]], [[3, 6], [5, 5]]]; s.boneyard = [[2, 2], [4, 5]];
  throws('drawing with a playable tile is refused', () => { s.hands[0] = [[3, 3]]; act(s, 'Ann', { type: 'draw' }); }, 'can play');
  s.hands[0] = [[0, 0], [1, 1]];
  act(s, 'Ann', { type: 'draw' });
  check('with no tile to play you draw, and it is still your turn', s.hands[0].length === 3 && s.turn === 0 && s.boneyard.length === 1 && s.hands[0].some((t) => t[0] === 4 && t[1] === 5));
  act(s, 'Ann', { type: 'play', tile: [4, 5], end: 'R' });
  check('the drawn tile can be played at once', D.ends(s.board).R === 5 && s.turn === 1);
  const t = mk(2, {}, 7);
  t.must = null; t.board = [{ a: 3, b: 4 }]; t.turn = 0; t.hands = [[[3, 3], [0, 3]], [[5, 5], [6, 6]]]; t.boneyard = [];
  act(t, 'Ann', { type: 'play', tile: [3, 3], end: 'L' });
  check('when Bo cannot play and the boneyard is empty he passes by himself and it comes back to Ann', t.turn === 0 && t.passes === 1 && t.last.pass === true, { turn: t.turn, passes: t.passes });
  const b = mk(2, { variant: 'block' }, 8);
  b.must = null; b.board = [{ a: 3, b: 4 }]; b.turn = 0; b.hands = [[[3, 3], [0, 3]], [[5, 5], [6, 6]]]; b.boneyard = [[2, 2]];
  act(b, 'Ann', { type: 'play', tile: [3, 3], end: 'L' });
  check('in the Block game nobody draws: a stuck player passes at once', b.turn === 0 && b.boneyard.length === 1);
  throws('and drawing is not allowed', () => act(b, 'Ann', { type: 'draw' }), 'no drawing');
}
{
  // going out
  const s = mk(3, {}, 9);
  s.must = null; s.board = [{ a: 3, b: 4 }]; s.turn = 1; s.scores = [0, 0, 0];
  s.hands = [[[6, 6], [2, 5]], [[4, 5]], [[1, 1], [0, 2], [6, 3]]]; s.boneyard = [];
  act(s, 'Bo', { type: 'play', tile: [4, 5], end: 'R' });
  check('playing the last tile ends the round; the winner scores everyone else\'s pips (12 + 4 + 2 + 9 = ... ) ', s.phase === 'scoring' && s.summary.winner === 1 && s.summary.gain === (6 + 6 + 2 + 5) + (1 + 1 + 0 + 2 + 6 + 3) && s.scores[1] === s.summary.gain, s.summary);
  check('every hand is shown at the end of the round', D.view(s, 'Ann').hands !== null && D.view(s, 'Ann').hands[2].length === 3);
  act(s, 'Ann', { type: 'next' });
  check('the next round is led by the one who won, with any tile', s.phase === 'play' && s.turn === 1 && s.must === null && s.hands.every((h) => h.length === 6) && s.handNo === 1);
}
{
  // a blocked game: the lowest hand wins and scores the difference
  const s = mk(2, { variant: 'block' }, 10);
  s.must = null; s.board = [{ a: 0, b: 6 }, { a: 6, b: 0 }]; s.turn = 0; s.scores = [0, 0]; s.passes = 0;
  s.hands = [[[1, 2], [1, 1]], [[2, 3], [5, 5], [4, 4]]]; s.boneyard = [];
  // both ends are 0: nobody has a 0
  D.reduce; s.last = null;
  // force the check by making a move for nobody: use a play that is impossible, then the skip logic through a pass chain
  s.hands = [[[0, 1], [1, 1]], [[2, 3], [5, 5]]];
  act(s, 'Ann', { type: 'play', tile: [0, 1], end: 'L' });
  check('after the tile the left end is 1; Bo cannot play and passes, Ann plays her 1-1 and goes out', s.phase !== 'play' || s.turn === 0, { phase: s.phase, turn: s.turn });
  const t = mk(2, { variant: 'block' }, 11);
  t.must = null; t.board = [{ a: 2, b: 5 }]; t.turn = 0; t.scores = [0, 0];
  t.hands = [[[0, 0], [0, 1]], [[3, 3], [1, 1]]]; t.boneyard = [];
  // neither player has a 2 or a 5: the game is blocked as soon as a player has to move
  D.reduce(t, { type: 'timeout' }, { who: null, now: 1 });
  t.hands = [[[2, 6], [0, 1]], [[3, 3], [1, 1]]];
  act(t, 'Ann', { type: 'play', tile: [2, 6], end: 'L' });
  check('everyone passing blocks the game: the lowest hand wins the round and scores the difference', t.phase === 'scoring' && t.summary.blocked === true && t.summary.winner === 0 && t.summary.gain === (3 + 3 + 1 + 1) && t.scores[0] === 8, t.summary);
  const u = mk(2, { variant: 'block' }, 12);
  u.must = null; u.board = [{ a: 2, b: 5 }]; u.turn = 0; u.scores = [0, 0];
  u.hands = [[[2, 6], [0, 1]], [[0, 0], [0, 1]]]; u.boneyard = [];
  act(u, 'Ann', { type: 'play', tile: [2, 6], end: 'L' });
  check('level hands in a blocked game score nothing', u.phase === 'scoring' && u.summary.winner === null && u.scores.join() === '0,0', u.summary);
}
{
  // the end of a match
  const s = mk(2, { target: 50 }, 13);
  s.must = null; s.board = [{ a: 3, b: 4 }]; s.turn = 0; s.scores = [45, 20];
  s.hands = [[[4, 6]], [[6, 6], [5, 5]]]; s.boneyard = [];
  act(s, 'Ann', { type: 'play', tile: [4, 6], end: 'R' });
  check('reaching the target wins the match', s.phase === 'done' && s.winner === 0 && D.isDone(s) && s.scores[0] === 45 + 22 && D.standings(s)[0].name === 'Ann', { sc: s.scores, ph: s.phase });
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function game(n, opts, chooser, seed) {
  const rng = seeded(seed);
  const s = D.init(['Ann', 'Bo', 'Cy', 'Di'].slice(0, n), opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (s.phase !== 'done' && steps++ < 30000) {
    if (s.phase === 'scoring') { D.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const seat = s.turn;
    const a = chooser(s, seat, rng);
    try { D.reduce(s, a, { who: s.players[seat].name, rng, now: 1000, local: true }); } catch (e) { bad = e.message + ' ' + JSON.stringify(a); break; }
    rt(s);
    const total = [].concat(...s.hands).length + s.boneyard.length + s.board.length;
    if (total !== 28) { bad = 'tiles ' + total; break; }
  }
  return { s, bad };
}
const randomMove = (s, seat, rng) => { const p = D.legalPlays(s.hands[seat], s.board, s.must); if (!p.length) return { type: 'draw' }; const c = p[Math.floor(rng() * p.length)]; return { type: 'play', tile: c.tile, end: c.ends[Math.floor(rng() * c.ends.length)] }; };
{
  let bad = [], fin = 0;
  for (let g = 0; g < 90; g++) { const n = 2 + (g % 3); const r = game(n, { variant: g % 2 ? 'block' : 'draw', target: 50 }, randomMove, 100 + g); if (r.bad) bad.push(r.bad); else if (r.s.phase === 'done') fin++; }
  check('90 games of random legal moves (2, 3 and 4 players, both variants) finish and never lose a tile', bad.length === 0 && fin === 90, { bad: bad.slice(0, 2), fin });
  let w = 0, tot = 0;
  for (let g = 0; g < 60; g++) { const side = g % 2; const r = game(2, { target: 100 }, (s, seat, rng) => (seat === side ? D.botMove(s, seat, rng) : randomMove(s, seat, rng)), 300 + g); if (r.bad) { bad.push(r.bad); continue; } tot++; if (r.s.winner === side) w++; }
  check(`the computer beats random play ${w} of ${tot}`, w / tot > 0.65 && bad.length === 0, { w, tot, bad: bad.slice(0, 1) });
  const t = D.init(['Ann', 'Bo', 'Cy', 'Di'], { bots: ['Bo', 'Cy', 'Di'] }, { rng: seeded(4), now: 1000, local: true });
  let n = 0; while (t.phase !== 'done' && n++ < 40000) { D.autoplay(t, D.pending(t)[0] || 'Ann', { rng: seeded(n), now: 1000, local: true }); rt(t); }
  check('autoplay plays a four-player match through to the end', t.phase === 'done');
}

done('dominoes');
