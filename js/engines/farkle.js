// Farkle rules engine. No DOM, no network: runs in the browser and in the room server.
//
// Six dice, first to 10,000 (everyone else then gets one last turn). On your turn: roll, set aside at least one
// scoring die, then either bank your points or roll the rest. If a roll has nothing that scores you Farkle and lose
// the turn's points. Use all six dice and you get "hot dice": roll all six again. You need 500 in one turn to get on the
// board. Optional house rule "piggyback": take over the last player's banked points and the dice they left unrolled.
import { EngineError, ensure, rollDie } from "./core.js";

export const meta = { id: "farkle", title: "Farkle", min: 1, max: 8, onlineMin: 2 };
export const TARGET = 10000;
export const ON_BOARD = 500;

export const defaults = { piggyback: true, dice: "virtual" };
export function sanitize(o = {}) {
  return { piggyback: o.piggyback !== false, dice: o.dice === "physical" ? "physical" : "virtual" };
}

// ── Scoring ──────────────────────────────────────────────────────────────────────────────────────────────────────
const tally = (vals) => { const c = [0, 0, 0, 0, 0, 0, 0]; for (const v of vals) c[v]++; return c; };

// Best score for `n` dice that all show `face`, using sets and (for 1s and 5s) singles; -1 if some can't score.
function faceScore(face, n) {
  if (n === 0) return 0;
  const single = face === 1 ? 100 : face === 5 ? 50 : 0;
  const triple = face === 1 ? 1000 : face * 100;
  let best = -1;
  for (const k of [0, 3, 4, 5, 6]) {
    if (k > n) continue;
    const rest = n - k;
    if (rest > 0 && single === 0) continue;
    let s = rest * single;
    if (k === 3) s += triple; else if (k === 4) s += 1000; else if (k === 5) s += 2000; else if (k === 6) s += 3000;
    best = Math.max(best, s);
  }
  return best;
}

function specialSix(vals) {
  if (vals.length !== 6) return null;
  const c = tally(vals);
  const faces = [1, 2, 3, 4, 5, 6].filter((f) => c[f] > 0);
  if (faces.length === 6) return { label: "Straight 1-6", score: 1500 };
  if (faces.length === 3 && faces.every((f) => c[f] === 2)) return { label: "Three pairs", score: 1500 };
  if (faces.length === 2 && faces.every((f) => c[f] === 3)) return { label: "Two triplets", score: 2500 };
  return null;
}

// Score of exactly these dice if every one of them counts; 0 when any die in the set is dead weight.
export function selectionScore(vals) {
  if (!vals.length) return 0;
  const c = tally(vals);
  let total = 0;
  for (let f = 1; f <= 6; f++) {
    if (!c[f]) continue;
    const b = faceScore(f, c[f]);
    if (b < 0) { total = -1; break; }
    total += b;
  }
  const sp = specialSix(vals);
  const best = Math.max(total, sp ? sp.score : -1);
  return best > 0 ? best : 0;
}

// Everything the UI and the autoplayer need to know about a roll: which dice can score, and the best set to keep.
export function analyze(dice) {
  const n = dice.length;
  const scoring = Array(n).fill(false);
  let best = { mask: 0, score: 0, count: 0 };
  for (let mask = 1; mask < (1 << n); mask++) {
    const picked = [];
    for (let i = 0; i < n; i++) if (mask & (1 << i)) picked.push(dice[i]);
    const s = selectionScore(picked);
    if (!s) continue;
    for (let i = 0; i < n; i++) if (mask & (1 << i)) scoring[i] = true;
    if (s > best.score || (s === best.score && picked.length < best.count)) best = { mask, score: s, count: picked.length };
  }
  const keep = [];
  for (let i = 0; i < n; i++) if (best.mask & (1 << i)) keep.push(i);
  return { any: best.score > 0, scoring, bestScore: best.score, bestKeep: keep };
}

// A readable list of what a set of dice is worth (for the "this scores" line under the dice).
export function describe(vals) {
  const sp = specialSix(vals);
  if (sp && sp.score >= selectionScore(vals)) return [sp];
  const c = tally(vals);
  const out = [];
  for (let f = 1; f <= 6; f++) {
    const n = c[f];
    if (!n) continue;
    const single = f === 1 ? 100 : f === 5 ? 50 : 0;
    const triple = f === 1 ? 1000 : f * 100;
    if (n >= 3) {
      const asKind = n === 3 ? triple : n === 4 ? 1000 : n === 5 ? 2000 : 3000;
      const asParts = triple + (n - 3) * single;
      if (asKind >= asParts) out.push({ label: n === 3 ? `Three ${f}s` : `${["", "", "Two", "Three", "Four", "Five", "Six"][n]} of a kind (${f}s)`, score: asKind });
      else { out.push({ label: `Three ${f}s`, score: triple }); if (n > 3) out.push({ label: `${n - 3} single ${f}${n - 3 > 1 ? "s" : ""}`, score: (n - 3) * single }); }
    } else if (single) out.push({ label: `${n} single ${f}${n > 1 ? "s" : ""}`, score: n * single });
  }
  return out;
}

// ── State ────────────────────────────────────────────────────────────────────────────────────────────────────────
const freshTurn = () => ({ score: 0, left: 6, dice: [], set: [], rolled: false, piggy: false });

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= 1 && players.length <= meta.max, `Farkle is for 1 to ${meta.max} players.`);
  return {
    game: "farkle",
    physical: options.dice === "physical",
    piggyRule: options.piggyback !== false && options.dice !== "physical",
    players: players.slice(),
    totals: players.map(() => 0),
    onBoard: players.map(() => false),
    history: players.map(() => []),
    turn: 0,
    t: freshTurn(),
    last: null,          // { name, score, left }: the points and dice the next player may piggyback on
    finalFrom: null,     // set when someone crosses the target: the game ends when play comes back to them
    event: null,         // { seq, type, by, ... } the latest thing worth announcing
    rollSeq: 0,
    seq: 0,
    phase: "play",
  };
}

export const actor = (s) => (s.phase === "play" ? s.players[s.turn] : null);
export const pending = (s) => (s.phase === "play" ? [s.players[s.turn]] : []);
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export const view = (s) => s;

export function standings(s) {
  return s.players.map((name, i) => ({ name, score: s.totals[i] })).sort((a, b) => b.score - a.score);
}

export function canPiggyback(s) {
  return s.phase === "play" && s.piggyRule && !s.physical && !!s.last && !s.t.rolled && s.last.name !== s.players[s.turn];
}

function requireTurn(s, ctx) {
  ensure(s.phase === "play", "The game is over.");
  ensure(ctx.who !== null && ctx.who === s.players[s.turn], `It is ${s.players[s.turn]}'s turn.`);
}

function announce(s, ev) { s.event = { seq: ++s.seq, ...ev }; }

function endTurn(s) {
  const next = (s.turn + 1) % s.players.length;
  s.t = freshTurn();
  if (s.finalFrom !== null && next === s.finalFrom) { s.phase = "done"; return; }
  s.turn = next;
}

function noteFinal(s, p) {
  if (s.totals[p] >= TARGET && s.finalFrom === null) {
    s.finalFrom = p;
    if (s.players.length > 1) announce(s, { type: "final", by: s.players[p] });
  }
}

function checkedKeep(s, keep) {
  ensure(Array.isArray(keep) && keep.length > 0, "Set aside at least one scoring die first.");
  const idx = [...new Set(keep)].filter((i) => Number.isInteger(i) && i >= 0 && i < s.t.dice.length).sort((x, y) => x - y);
  ensure(idx.length === new Set(keep).size, "Pick dice from the roll.");
  const vals = idx.map((i) => s.t.dice[i]);
  const score = selectionScore(vals);
  ensure(score > 0, "Every die you set aside has to score.");
  return { idx, vals, score };
}

function rollTable(s, ctx) {
  s.t.dice = Array.from({ length: s.t.left }, () => rollDie(ctx.rng)).sort((a, b) => a - b);
  s.t.rolled = true;
  s.rollSeq++;
  s.seq++;
  if (!analyze(s.t.dice).any) {
    // Farkle: nothing scores. The turn's points are lost and the turn passes on.
    const p = s.turn;
    s.history[p].push(0);
    s.last = null;
    announce(s, { type: "farkle", by: s.players[p], dice: s.t.dice.slice(), set: s.t.set.slice(), lost: s.t.score });
    endTurn(s);
  }
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "roll": {
      requireTurn(s, ctx);
      ensure(!s.physical, "This game uses real dice: log the turn's points instead.");
      const p = s.turn;
      if (!s.t.rolled) {
        if (a.piggy) {
          ensure(canPiggyback(s), "There is nothing to piggyback on.");
          s.t.score = s.last.score;
          s.t.left = s.last.left;
          s.t.piggy = true;
        }
        rollTable(s, ctx);
        return;
      }
      const { idx, vals, score } = checkedKeep(s, a.keep);
      s.t.score += score;
      s.t.set.push(...vals);
      s.t.left -= idx.length;
      if (s.t.left === 0) {
        s.t.left = 6;
        s.t.set = [];
        announce(s, { type: "hot", by: s.players[p] });
      }
      rollTable(s, ctx);
      return;
    }

    case "bank": {
      requireTurn(s, ctx);
      ensure(!s.physical, "This game uses real dice: log the turn's points instead.");
      ensure(s.t.rolled, "Roll first.");
      const p = s.turn;
      // Banking ends the turn, so every die on the table that scores comes with you whether you tapped it or not:
      // leaving points behind could never help. (Rolling on still uses only the dice you pick.)
      const info = analyze(s.t.dice);
      const kept = info.bestKeep;
      const total = s.t.score + info.bestScore;
      const left = s.t.left - kept.length;
      ensure(total > 0, "Set aside a scoring die before you bank.");
      ensure(s.onBoard[p] || total >= ON_BOARD, `You need ${ON_BOARD} in one turn to get on the board.`);
      s.totals[p] += total;
      s.onBoard[p] = true;
      s.history[p].push(total);
      const unrolled = left === 0 ? 6 : left;
      s.last = s.piggyRule && unrolled >= 1 && unrolled <= 5 ? { name: s.players[p], score: total, left: unrolled } : null;
      announce(s, { type: "bank", by: s.players[p], score: total, dice: s.t.dice.slice(), kept, set: s.t.set.slice(), pot: s.t.score });
      noteFinal(s, p);
      endTurn(s);
      return;
    }

    case "log": {
      // Real dice: the player says what the turn was worth (0 = Farkle).
      requireTurn(s, ctx);
      ensure(s.physical, "This game rolls the dice for you.");
      const pts = a.points;
      ensure(Number.isInteger(pts) && pts >= 0 && pts <= 20000 && pts % 50 === 0, "Scores come in steps of 50.");
      const p = s.turn;
      if (pts === 0) {
        s.history[p].push(0);
        announce(s, { type: "farkle", by: s.players[p], dice: [], lost: 0 });
      } else {
        ensure(s.onBoard[p] || pts >= ON_BOARD, `You need ${ON_BOARD} in one turn to get on the board.`);
        s.totals[p] += pts;
        s.onBoard[p] = true;
        s.history[p].push(pts);
        announce(s, { type: "bank", by: s.players[p], score: pts });
        noteFinal(s, p);
      }
      endTurn(s);
      return;
    }

    case "timeout":
      return;

    default:
      throw new EngineError("Unknown action.");
  }
}

// ── Playing for someone who dropped or was skipped ───────────────────────────────────────────────────────────────
export function autoplay(s, who, ctx) {
  ensure(s.phase === "play" && s.players[s.turn] === who, "Not their turn.");
  const c = { who, rng: ctx.rng, now: ctx.now };
  const p = s.turn;
  if (s.physical) { reduce(s, { type: "log", points: 0 }, c); return; }
  if (!s.t.rolled) reduce(s, { type: "roll" }, c);
  let guard = 0;
  while (s.phase === "play" && s.turn === p && guard++ < 30) {
    const info = analyze(s.t.dice);
    const total = s.t.score + info.bestScore;
    const leftAfter = s.t.left - info.bestKeep.length;
    const canBank = s.onBoard[p] || total >= ON_BOARD;
    const hot = leftAfter === 0;           // all six scored: always roll six fresh dice
    const stop = !hot && canBank && (total >= 400 || leftAfter <= 2);
    if (stop) reduce(s, { type: "bank", keep: info.bestKeep }, c);
    else reduce(s, { type: "roll", keep: info.bestKeep }, c);
  }
}
