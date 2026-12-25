// Sea Battle (the hidden-fleets game) rules engine. No DOM, no network: runs in the browser and in the room server.
//
// Each player secretly places a fleet on their own 10 by 10 grid: a carrier (5 squares), battleship (4), cruiser (3), submarine (3) and destroyer (2),
// in straight lines, not overlapping (touching is fine). Then you take turns calling a shot at one square of the other grid. The answer is miss, hit,
// or "you sank my ...". Sink the whole fleet to win. Option: a hit earns another shot.
import { EngineError, ensure, seeded } from "./core.js";

export const meta = { id: "seabattle", title: "Sea Battle", min: 2, max: 2, onlineMin: 2, bots: true };
export const SIZE = 10;
export const FLEET = [
  { id: "carrier", name: "Carrier", len: 5 }, { id: "battleship", name: "Battleship", len: 4 }, { id: "cruiser", name: "Cruiser", len: 3 },
  { id: "submarine", name: "Submarine", len: 3 }, { id: "destroyer", name: "Destroyer", len: 2 },
];
export const defaults = { again: false, level: "normal", youFirst: true };
export function sanitize(o = {}) { return { again: !!o.again, level: ["easy", "normal", "hard"].includes(o.level) ? o.level : "normal", youFirst: o.youFirst !== false }; }

export const cellsOf = (ship) => Array.from({ length: ship.len }, (_, k) => (ship.dir === "v" ? (ship.r + k) * SIZE + ship.c : ship.r * SIZE + ship.c + k));

// Is this a legal fleet? Returns an error message or null.
export function checkFleet(ships) {
  if (!Array.isArray(ships) || ships.length !== FLEET.length) return "Place all five ships.";
  const used = new Set();
  const seen = new Set();
  for (const sh of ships) {
    const def = FLEET.find((f) => f.id === (sh && sh.id));
    if (!def || seen.has(def.id)) return "The fleet must have each ship once.";
    seen.add(def.id);
    if (!Number.isInteger(sh.r) || !Number.isInteger(sh.c) || (sh.dir !== "h" && sh.dir !== "v")) return "A ship is not placed properly.";
    const end = sh.dir === "v" ? sh.r + def.len - 1 : sh.c + def.len - 1;
    if (sh.r < 0 || sh.c < 0 || sh.r >= SIZE || sh.c >= SIZE || end >= SIZE) return `The ${def.name} runs off the grid.`;
    for (const cell of cellsOf({ ...sh, len: def.len })) { if (used.has(cell)) return "Ships can't overlap."; used.add(cell); }
  }
  return null;
}

export function randomFleet(rng = Math.random) {
  for (;;) {
    const used = new Set(), out = [];
    let ok = true;
    for (const def of FLEET) {
      let placed = false;
      for (let tries = 0; tries < 200 && !placed; tries++) {
        const dir = rng() < 0.5 ? "h" : "v";
        const r = Math.floor(rng() * (dir === "v" ? SIZE - def.len + 1 : SIZE)), c = Math.floor(rng() * (dir === "h" ? SIZE - def.len + 1 : SIZE));
        const cells = cellsOf({ r, c, dir, len: def.len });
        if (cells.some((x) => used.has(x))) continue;
        cells.forEach((x) => used.add(x)); out.push({ id: def.id, r, c, dir }); placed = true;
      }
      if (!placed) { ok = false; break; }
    }
    if (ok) return out;
  }
}

const seatOf = (s, name) => s.players.findIndex((p) => p.name === name);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length === 2, "Sea Battle is for two players.");
  const o = sanitize({ ...defaults, ...options });
  const bots = (options.bots || []).filter((n) => players.includes(n));
  let order = players.slice();
  if (bots.length === 1 && !o.youFirst && bots[0] === order[1]) order = [order[1], order[0]];
  return {
    game: "seabattle", again: o.again, level: o.level,
    players: order.map((name) => ({ name, bot: bots.includes(name) })),
    phase: "place", fleets: [null, null], hits: [{}, {}],            // hits[i]: ship id -> number of hits taken by seat i's ship
    shots: [new Array(100).fill(0), new Array(100).fill(0)],         // shots[i]: what seat i has fired at the other grid: 0 none, 1 miss, 2 hit
    sunk: [[], []],                                                  // sunk[i]: the ids of seat i's ships that have gone down
    turn: 0, last: null, winner: null, count: [0, 0], seq: 0,
  };
}

export const actor = (s) => (s.phase === "battle" ? s.players[s.turn].name : s.phase === "place" ? (() => { const p = s.players.find((pl, i) => !s.fleets[i] && !pl.bot); return p ? p.name : null; })() : null);
export const pending = (s) => (s.phase === "battle" ? [s.players[s.turn].name] : s.phase === "place" ? s.players.filter((_, i) => !s.fleets[i]).map((p) => p.name) : []);
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export function standings(s) { return s.players.map((p, i) => ({ name: p.name, score: s.winner === i ? 1 : 0 })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  const i = seatOf(s, who);
  const v = { ...s, me: i };
  const full = s.phase === "done";
  delete v.fleets; delete v.hits;
  v.ready = s.fleets.map((f) => !!f);
  // you see your own fleet; the other fleet is only known where ships have been sunk (and in full at the end)
  v.mine = i >= 0 ? s.fleets[i] : null;
  v.theirs = [];
  if (i >= 0 && s.fleets[1 - i]) v.theirs = s.fleets[1 - i].filter((sh) => full || s.sunk[1 - i].includes(sh.id)).map((sh) => ({ ...sh, len: FLEET.find((f) => f.id === sh.id).len }));
  v.mineHits = i >= 0 ? s.hits[i] : {};
  v.out = i >= 0 ? s.shots[i] : new Array(100).fill(0);         // my shots at them
  v.inc = i >= 0 ? s.shots[1 - i] : new Array(100).fill(0);      // their shots at me
  delete v.shots;
  return v;
}

function fire(s, by, r, c) {
  const target = 1 - by;
  const cell = r * SIZE + c;
  const ship = s.fleets[target].find((sh) => cellsOf({ ...sh, len: FLEET.find((f) => f.id === sh.id).len }).includes(cell));
  s.count[by]++;
  if (!ship) { s.shots[by][cell] = 1; return { result: "miss", cell }; }
  s.shots[by][cell] = 2;
  s.hits[target][ship.id] = (s.hits[target][ship.id] || 0) + 1;
  const def = FLEET.find((f) => f.id === ship.id);
  if (s.hits[target][ship.id] >= def.len) {
    s.sunk[target].push(ship.id);
    if (s.sunk[target].length === FLEET.length) return { result: "sunk", ship: ship.id, cell, won: true };
    return { result: "sunk", ship: ship.id, cell };
  }
  return { result: "hit", cell };
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "place": {
      ensure(s.phase === "place", "The fleets are already placed.");
      const i = seatOf(s, ctx.who);
      ensure(i >= 0, "You are not at this table.");
      ensure(!s.fleets[i], "Your fleet is already placed.");
      const err = checkFleet(a.ships);
      ensure(!err, err || "");
      s.fleets[i] = a.ships.map((sh) => ({ id: sh.id, r: sh.r, c: sh.c, dir: sh.dir }));
      if (s.fleets.every(Boolean)) s.phase = "battle";
      s.seq++;
      return;
    }
    case "fire": {
      ensure(s.phase !== "done", "The game is over.");
      ensure(s.phase === "battle", "The battle has not started.");
      const i = seatOf(s, ctx.who);
      ensure(i === s.turn, `It is ${s.players[s.turn].name}'s turn.`);
      ensure(Number.isInteger(a.r) && Number.isInteger(a.c) && a.r >= 0 && a.r < SIZE && a.c >= 0 && a.c < SIZE, "Pick a square on the grid.");
      ensure(s.shots[i][a.r * SIZE + a.c] === 0, "You already fired there.");
      const res = fire(s, i, a.r, a.c);
      s.last = { by: i, r: a.r, c: a.c, result: res.result, ship: res.ship || null };
      if (res.won) { s.phase = "done"; s.winner = i; }
      else if (!(s.again && res.result !== "miss")) s.turn = 1 - s.turn;
      s.seq++;
      return;
    }
    case "resign": {
      ensure(s.phase !== "done", "The game is over.");
      const i = seatOf(s, ctx.who);
      ensure(i >= 0, "Only the players can resign.");
      s.phase = "done"; s.winner = 1 - i; s.last = { by: i, resign: true };
      for (const k of [0, 1]) if (!s.fleets[k]) s.fleets[k] = randomFleet(seeded(s.seq * 7 + k + 1));       // (the fleets are only shown at the end)
      s.seq++;
      return;
    }
    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

// ── The computer ────────────────────────────────────────────────────────────────────────────────────────────────
// It fires using only what its own shots have told it, and which of the other fleet's ships have been sunk.

export function botShot(s, seat, rng = Math.random) {
  const shots = s.shots[seat];
  const target = 1 - seat;
  const sunkIds = s.sunk[target];
  const lens = FLEET.filter((f) => !sunkIds.includes(f.id)).map((f) => f.len);
  const sunkCells = new Set();
  for (const sh of s.fleets[target]) if (sunkIds.includes(sh.id)) cellsOf({ ...sh, len: FLEET.find((f) => f.id === sh.id).len }).forEach((x) => sunkCells.add(x));
  const openHits = []; for (let i = 0; i < 100; i++) if (shots[i] === 2 && !sunkCells.has(i)) openHits.push(i);
  const free = []; for (let i = 0; i < 100; i++) if (shots[i] === 0) free.push(i);
  if (s.level === "easy") {
    const near = free.filter((i) => openHits.some((h) => (Math.abs((h >> 0) % 10 - i % 10) + Math.abs(Math.floor(h / 10) - Math.floor(i / 10))) === 1));
    const pool = near.length ? near : free;
    return pool[Math.floor(rng() * pool.length)];
  }
  const weight = new Array(100).fill(0);
  for (const len of lens) {
    for (const dir of ["h", "v"]) {
      for (let r = 0; r < (dir === "v" ? SIZE - len + 1 : SIZE); r++) for (let c = 0; c < (dir === "h" ? SIZE - len + 1 : SIZE); c++) {
        const cells = cellsOf({ r, c, dir, len });
        if (cells.some((x) => shots[x] === 1 || sunkCells.has(x))) continue;
        const covered = cells.filter((x) => shots[x] === 2).length;
        const w = covered ? Math.pow(12, covered) : 1;
        for (const x of cells) if (shots[x] === 0) weight[x] += w;
      }
    }
  }
  let best = -1, pool = [];
  for (const i of free) {
    const w = weight[i] + (s.level === "hard" && !openHits.length ? ((Math.floor(i / 10) + (i % 10)) % 2 === 0 ? 0.01 : 0) : 0);
    if (w > best + 1e-9) { best = w; pool = [i]; } else if (Math.abs(w - best) <= 1e-9) pool.push(i);
  }
  return pool[Math.floor(rng() * pool.length)];
}

export function autoplay(s, who, ctx = {}) {
  const rng = ctx.rng || Math.random;
  const i = seatOf(s, who);
  ensure(i >= 0, "Not at this table.");
  const c = { who, rng, now: ctx.now, local: ctx.local };
  if (s.phase === "place") { ensure(!s.fleets[i], "Already placed."); reduce(s, { type: "place", ships: randomFleet(rng) }, c); }
  else if (s.phase === "battle") { ensure(i === s.turn, "Not their turn."); const cell = botShot(s, i, rng); reduce(s, { type: "fire", r: Math.floor(cell / 10), c: cell % 10 }, c); }
  else throw new EngineError("Nothing to play.");
}
