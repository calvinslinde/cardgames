// node tools/test_seabattle.mjs: fleets, shots, sinking, the hidden grids, and the computer's aim, for the Sea Battle engine.
import * as B from '../js/engines/seabattle.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo'];
const fresh = (opts = {}, seed = 1) => B.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000, local: true });
const act = (s, who, a) => { B.reduce(s, a, { who, now: 1000, local: true }); rt(s); };
const FLEET_A = [{ id: 'carrier', r: 0, c: 0, dir: 'h' }, { id: 'battleship', r: 2, c: 0, dir: 'h' }, { id: 'cruiser', r: 4, c: 0, dir: 'h' }, { id: 'submarine', r: 6, c: 0, dir: 'h' }, { id: 'destroyer', r: 8, c: 0, dir: 'h' }];
const FLEET_B = [{ id: 'carrier', r: 0, c: 9, dir: 'v' }, { id: 'battleship', r: 0, c: 8, dir: 'v' }, { id: 'cruiser', r: 0, c: 7, dir: 'v' }, { id: 'submarine', r: 0, c: 6, dir: 'v' }, { id: 'destroyer', r: 0, c: 5, dir: 'v' }];

// ── fleets ─────────────────────────────────────────────────────────────────────────────────────────────────────
check('a good fleet passes', B.checkFleet(FLEET_A) === null && B.checkFleet(FLEET_B) === null);
check('missing a ship fails', B.checkFleet(FLEET_A.slice(0, 4)) !== null);
check('a ship running off the edge fails', /runs off/.test(B.checkFleet(FLEET_A.map((s) => (s.id === 'carrier' ? { ...s, c: 7 } : s)))));
check('overlapping ships fail', /overlap/.test(B.checkFleet(FLEET_A.map((s) => (s.id === 'battleship' ? { ...s, r: 0, c: 2 } : s)))));
check('the same ship twice fails', B.checkFleet(FLEET_A.map((s, i) => (i === 1 ? { ...s, id: 'carrier' } : s))) !== null);
check('touching is allowed', B.checkFleet(FLEET_A.map((s, i) => ({ ...s, r: i }))) === null);
check('a bad direction fails', B.checkFleet(FLEET_A.map((s) => ({ ...s, dir: 'x' }))) !== null);
{
  let ok = true;
  for (let g = 0; g < 200; g++) { const f = B.randomFleet(seeded(g)); if (B.checkFleet(f) !== null) ok = false; }
  check('200 random fleets are all legal', ok);
}

// ── the placing and the first shots ────────────────────────────────────────────────────────────────────────────
{
  const s = fresh();
  check('both players place first; the person who is up is asked', s.phase === 'place' && B.pending(s).length === 2 && B.actor(s) === 'Ann');
  throws('fire before the fleets are placed', () => act(s, 'Ann', { type: 'fire', r: 0, c: 0 }), 'not started');
  throws('a bad fleet is refused with the reason', () => act(s, 'Ann', { type: 'place', ships: FLEET_A.slice(1) }), 'all five');
  act(s, 'Ann', { type: 'place', ships: FLEET_A });
  throws('only once', () => act(s, 'Ann', { type: 'place', ships: FLEET_A }), 'already');
  check('the battle waits for the other fleet', s.phase === 'place' && B.view(s, 'Bo').ready.join() === 'true,false');
  check('Bo cannot see where Ann put her ships', B.view(s, 'Bo').theirs.length === 0 && !('fleets' in B.view(s, 'Bo')) && B.view(s, 'Ann').mine.length === 5);
  act(s, 'Bo', { type: 'place', ships: FLEET_B });
  check('with both fleets placed the battle begins, the first player to shoot', s.phase === 'battle' && s.turn === 0 && B.actor(s) === 'Ann');
  throws('Bo cannot shoot out of turn', () => act(s, 'Bo', { type: 'fire', r: 0, c: 0 }), "Ann's turn");
  throws('off the grid', () => act(s, 'Ann', { type: 'fire', r: 10, c: 0 }), 'grid');
  act(s, 'Ann', { type: 'fire', r: 5, c: 0 });
  check('a miss is recorded and the turn passes', s.last.result === 'miss' && s.shots[0][50] === 1 && s.turn === 1);
  throws('the same square twice is refused', () => { act(s, 'Bo', { type: 'fire', r: 0, c: 0 }); act(s, 'Ann', { type: 'fire', r: 5, c: 0 }); }, 'already fired');
}
{
  // sinking a ship and winning
  const s = fresh();
  act(s, 'Ann', { type: 'place', ships: FLEET_A }); act(s, 'Bo', { type: 'place', ships: FLEET_B });
  act(s, 'Ann', { type: 'fire', r: 0, c: 5 });                     // Bo's destroyer (column 5, rows 0-1)
  check('a hit', s.last.result === 'hit' && s.shots[0][5] === 2 && s.hits[1].destroyer === 1);
  act(s, 'Bo', { type: 'fire', r: 9, c: 9 });
  act(s, 'Ann', { type: 'fire', r: 1, c: 5 });
  check('the last square of a ship sinks it, and the sunk ship becomes visible to the attacker', s.last.result === 'sunk' && s.last.ship === 'destroyer' && s.sunk[1].includes('destroyer'));
  const v = B.view(s, 'Ann');
  check('only the sunk ship is revealed', v.theirs.length === 1 && v.theirs[0].id === 'destroyer' && v.theirs[0].len === 2 && v.out[5] === 2 && v.inc[99] === 1);
  check('the other player sees what has been shot at their grid and no more of their opponent\'s', B.view(s, 'Bo').inc[5] === 2 && B.view(s, 'Bo').theirs.length === 0);
  // sink the rest of Bo's fleet
  let n = 0;
  for (const sh of FLEET_B.filter((f) => f.id !== 'destroyer')) {
    const len = B.FLEET.find((f) => f.id === sh.id).len;
    for (let k = 0; k < len; k++) { if (s.phase === 'done') break; act(s, 'Bo', { type: 'fire', r: 1 + 2 * Math.floor(n / 10), c: n % 10 }); n++; act(s, 'Ann', { type: 'fire', r: sh.dir === 'v' ? sh.r + k : sh.r, c: sh.dir === 'v' ? sh.c : sh.c + k }); }
  }
  check('sinking the whole fleet wins and ends the game', s.phase === 'done' && s.winner === 0 && B.isDone(s) && B.standings(s)[0].name === 'Ann', { ph: s.phase, w: s.winner });
  check('at the end both fleets are shown', B.view(s, 'Bo').theirs.length === 5);
  throws('no shooting after the end', () => act(s, 'Bo', { type: 'fire', r: 0, c: 0 }), 'over');
}
{
  const s = fresh({ again: true });
  act(s, 'Ann', { type: 'place', ships: FLEET_A }); act(s, 'Bo', { type: 'place', ships: FLEET_B });
  act(s, 'Ann', { type: 'fire', r: 0, c: 9 });
  check('with "a hit earns another shot" the turn stays after a hit, and passes after a miss', s.turn === 0);
  act(s, 'Ann', { type: 'fire', r: 7, c: 7 });
  check('...and passes after a miss', s.turn === 1);
  const t = fresh();
  act(t, 'Ann', { type: 'place', ships: FLEET_A });
  act(t, 'Bo', { type: 'resign' });
  check('resigning before the fleets are placed ends the game and shows the fleets', t.phase === 'done' && t.winner === 0 && B.view(t, 'Ann').theirs.length === 5 && B.checkFleet(t.fleets[1]) === null);
}

// ── whole games ────────────────────────────────────────────────────────────────────────────────────────────────
function game(opts, chooser, seed) {
  const rng = seeded(seed);
  const s = B.init(NAMES, opts, { rng, now: 1000, local: true });
  act(s, 'Ann', { type: 'place', ships: B.randomFleet(rng) }); act(s, 'Bo', { type: 'place', ships: B.randomFleet(rng) });
  let bad = null;
  while (s.phase === 'battle' && s.count[0] + s.count[1] < 400) {
    const seat = s.turn;
    const cell = chooser(s, seat, rng);
    try { B.reduce(s, { type: 'fire', r: Math.floor(cell / 10), c: cell % 10 }, { who: NAMES[seat], now: 1000, local: true }); } catch (e) { bad = e.message; break; }
    rt(s);
  }
  return { s, bad };
}
const randomShot = (s, seat, rng) => { const free = []; for (let i = 0; i < 100; i++) if (s.shots[seat][i] === 0) free.push(i); return free[Math.floor(rng() * free.length)]; };
{
  let bad = [], fin = 0;
  for (let g = 0; g < 40; g++) { const r = game({ again: g % 2 === 0 }, randomShot, 100 + g); if (r.bad) bad.push(r.bad); else if (r.s.phase === 'done') fin++; }
  check('40 games of random shots finish without a refused move', bad.length === 0 && fin === 40, { bad: bad.slice(0, 2), fin });
  const botVsRandom = (lv, n) => { let w = 0, shots = 0; for (let g = 0; g < n; g++) { const side = g % 2; const r = game({ level: lv }, (s, seat, rng) => (seat === side ? B.botShot(s, seat, rng) : randomShot(s, seat, rng)), 300 + g); if (r.s.winner === side) w++; shots += r.s.count[side]; } return { w, avg: shots / n }; };
  let r = botVsRandom('normal', 30);
  check(`the normal computer beats random shooting ${r.w} times in 30, needing ${r.avg.toFixed(0)} shots on average`, r.w >= 29, r);
  r = botVsRandom('hard', 30);
  check(`the hard computer wins ${r.w} of 30 against random, ${r.avg.toFixed(0)} shots on average`, r.w >= 29 && r.avg < 62, r);
  r = botVsRandom('easy', 30);
  check(`the easy computer still beats random shooting most of the time: ${r.w} in 30, ${r.avg.toFixed(0)} shots`, r.w >= 24, r);
  const aim = (lv) => { let shots = 0; const n = 30; for (let g = 0; g < n; g++) { const rng = seeded(500 + g); const s = B.init(NAMES, { level: lv }, { rng, now: 1000, local: true }); act(s, 'Ann', { type: 'place', ships: B.randomFleet(rng) }); act(s, 'Bo', { type: 'place', ships: B.randomFleet(rng) }); while (s.phase === 'battle' && s.count[0] < 100) { s.turn = 0; const cell = B.botShot(s, 0, rng); B.reduce(s, { type: 'fire', r: Math.floor(cell / 10), c: cell % 10 }, { who: 'Ann', now: 1000, local: true }); rt(s); } shots += s.count[0]; } return shots / n; };
  const normal = aim('normal'), easy = aim('easy');
  check(`a computer alone clears a fleet in ${normal.toFixed(1)} shots (easy ${easy.toFixed(1)}): the density method is much better than hunting`, normal < 55 && normal < easy - 3, { normal, easy });
}
{
  const t = fresh({ bots: ['Bo'] }, 4);
  let n = 0;
  while (!B.isDone(t) && n++ < 1000) { B.autoplay(t, B.pending(t)[0], { rng: seeded(n), now: 1000, local: true }); rt(t); }
  check('autoplay places the fleets and plays the whole battle', B.isDone(t) && t.winner !== null);
  const u = fresh({ youFirst: false, bots: ['Bo'] });
  check('with "you start" off the computer is the first shooter', u.players[0].name === 'Bo' && u.players[0].bot);
}

done('seabattle');
