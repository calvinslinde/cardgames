// node tools/probe_checkers_strength.mjs [games]: how the levels do against each other, and how long a move takes. For tuning, not a test.
import * as C from '../js/engines/checkers.js';
import { seeded } from '../js/engines/core.js';
const N = Number(process.argv[2] || 24);
function play(levelFor, seed) {
  const rng = seeded(seed);
  const s = C.init(['A', 'B'], {}, { rng, now: 0, local: true });
  let maxMs = 0;
  while (!s.result && s.ply < 300) {
    const lv = levelFor(s.turn);
    const t0 = Date.now();
    const m = C.bestMove(s.board, s.turn, lv, rng);
    maxMs = Math.max(maxMs, Date.now() - t0);
    C.reduce(s, { type: 'move', from: m.from, path: m.path }, { who: s.players[s.turn].name, rng, now: 0, local: true });
  }
  return { s, maxMs };
}
for (const [a, b] of [['hard', 'normal'], ['normal', 'easy'], ['hard', 'easy']]) {
  let w = 0, l = 0, d = 0, worst = 0, plies = 0;
  for (let g = 0; g < N; g++) {
    const aSide = g % 2;
    const r = play((side) => (side === aSide ? a : b), 1000 + g);
    worst = Math.max(worst, r.maxMs); plies += r.s.ply;
    const res = r.s.result;
    if (!res || res.winner === null) d++; else if (res.winner === aSide) w++; else l++;
  }
  console.log(`${a} vs ${b}: ${w} wins, ${l} losses, ${d} draws in ${N}; slowest move ${worst} ms; ${(plies / N).toFixed(0)} plies a game`);
}
