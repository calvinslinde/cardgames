// Yahtzee rules engine (standard and Triple Yahtzee). No DOM, no network: runs in the browser and in the room server.
//
// A turn is: roll the five dice, then roll again up to twice more while keeping any dice you like, then pick ONE box
// on the scorecard. The box scores whatever the dice are worth for it, and 0 if they don't fit, so there is no
// separate "enter 0" step. Official rules are followed, including the Yahtzee bonus and the Joker rule.
import { EngineError, ensure, rollDie } from "./core.js";

export const meta = { id: "yahtzee", title: "Yahtzee", min: 1, max: 6, onlineMin: 2 };

export const CATS = [
  { id: "ones",        name: "Aces",            section: "upper", face: 1, hint: "Add up the 1s" },
  { id: "twos",        name: "Twos",            section: "upper", face: 2, hint: "Add up the 2s" },
  { id: "threes",      name: "Threes",          section: "upper", face: 3, hint: "Add up the 3s" },
  { id: "fours",       name: "Fours",           section: "upper", face: 4, hint: "Add up the 4s" },
  { id: "fives",       name: "Fives",           section: "upper", face: 5, hint: "Add up the 5s" },
  { id: "sixes",       name: "Sixes",           section: "upper", face: 6, hint: "Add up the 6s" },
  { id: "three_kind",  name: "3 of a Kind",     section: "lower", hint: "Three match: add all five dice" },
  { id: "four_kind",   name: "4 of a Kind",     section: "lower", hint: "Four match: add all five dice" },
  { id: "full_house",  name: "Full House",      section: "lower", hint: "Three and two: 25" },
  { id: "sm_straight", name: "Small Straight",  section: "lower", hint: "Four in a row: 30" },
  { id: "lg_straight", name: "Large Straight",  section: "lower", hint: "Five in a row: 40" },
  { id: "yahtzee",     name: "YAHTZEE",         section: "lower", hint: "Five match: 50" },
  { id: "chance",      name: "Chance",          section: "lower", hint: "Add all five dice" },
];
export const CAT = Object.fromEntries(CATS.map((c) => [c.id, c]));
const UPPER = CATS.filter((c) => c.section === "upper");
const LOWER = CATS.filter((c) => c.section === "lower");
const UPPER_BY_FACE = Object.fromEntries(UPPER.map((c) => [c.face, c.id]));

export const UPPER_BONUS_AT = 63;
export const UPPER_BONUS = 35;
export const YAHTZEE_BONUS = 100;

export const defaults = { variant: "standard", dice: "virtual" };
export function sanitize(o = {}) {
  return {
    variant: o.variant === "triple" ? "triple" : "standard",
    dice: o.dice === "physical" ? "physical" : "virtual",
  };
}

// ── Scoring ──────────────────────────────────────────────────────────────────────────────────────────────────────
const tally = (dice) => { const c = [0, 0, 0, 0, 0, 0, 0]; for (const d of dice) c[d]++; return c; };
const sum = (dice) => dice.reduce((a, b) => a + b, 0);

export function isYahtzee(dice) {
  return dice.length === 5 && dice[0] > 0 && dice.every((d) => d === dice[0]);
}

function hasRun(c, len) {
  for (let start = 1; start + len - 1 <= 6; start++) {
    let ok = true;
    for (let f = start; f < start + len; f++) if (c[f] === 0) { ok = false; break; }
    if (ok) return true;
  }
  return false;
}

// What the dice are worth in a box. `joker` is true when this is an extra Yahtzee dropped into an already-filled
// Yahtzee box: Full House, Small Straight and Large Straight then score their full value.
export function scoreFor(cat, dice, joker = false) {
  const c = tally(dice);
  const total = sum(dice);
  const def = CAT[cat];
  if (!def) throw new EngineError("Unknown scorecard box.");
  if (def.face) return c[def.face] * def.face;
  switch (cat) {
    case "three_kind": return c.some((n) => n >= 3) ? total : 0;
    case "four_kind":  return c.some((n) => n >= 4) ? total : 0;
    case "full_house": return joker || (c.some((n) => n === 3) && c.some((n) => n === 2)) ? 25 : 0;
    case "sm_straight": return joker || hasRun(c, 4) ? 30 : 0;
    case "lg_straight": return joker || hasRun(c, 5) ? 40 : 0;
    case "yahtzee":    return c.some((n) => n === 5) ? 50 : 0;
    case "chance":     return total;
    default: return 0;
  }
}

// ── State helpers ─────────────────────────────────────────────────────────────────────────────────────────────────
const emptyCard = (cols) => Object.fromEntries(CATS.map((c) => [c.id, Array(cols).fill(null)]));

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= 1 && players.length <= meta.max, `Yahtzee is for 1 to ${meta.max} players.`);
  const triple = options.variant === "triple";
  const cols = triple ? 3 : 1;
  return {
    game: "yahtzee",
    triple,
    physical: options.dice === "physical",
    cols,
    players: players.slice(),
    cells: players.map(() => emptyCard(cols)),
    bonus: players.map(() => Array(cols).fill(0)),
    turn: 0,
    rollsLeft: 3,
    rolled: false,
    dice: [0, 0, 0, 0, 0],
    held: [false, false, false, false, false],
    rollSeq: 0,
    seq: 0,
    last: null,
    phase: "play",
  };
}

export const actor = (s) => (s.phase === "play" ? s.players[s.turn] : null);
export const pending = (s) => (s.phase === "play" ? [s.players[s.turn]] : []);
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export const view = (s) => s;

export function openCells(s, p) {
  const out = [];
  for (const c of CATS) for (let col = 0; col < s.cols; col++) if (s.cells[p][c.id][col] === null) out.push({ cat: c.id, col });
  return out;
}

// Is the extra-Yahtzee Joker rule in play for this column right now?
export function jokerFor(s, col = 0) {
  return s.rolled && isYahtzee(s.dice) && s.cells[s.turn].yahtzee[col] !== null;
}

// The boxes the active player may pick right now. Standard Yahtzee forces the Joker: an extra Yahtzee has to go in
// the matching upper box if it is open, otherwise in any open lower box, otherwise (as a zero) in any open upper box.
export function legalCells(s) {
  if (s.phase !== "play" || !s.rolled) return [];
  const open = openCells(s, s.turn);
  if (!s.triple && jokerFor(s, 0)) {
    const upper = UPPER_BY_FACE[s.dice[0]];
    const matching = open.filter((c) => c.cat === upper);
    if (matching.length) return matching;
    const lower = open.filter((c) => CAT[c.cat].section === "lower");
    if (lower.length) return lower;
  }
  return open;
}

// What a cell would score with the current dice (for the previews on the card).
export function valueFor(s, cat, col = 0) {
  return scoreFor(cat, s.dice, jokerFor(s, col));
}

// ── Totals ───────────────────────────────────────────────────────────────────────────────────────────────────────
export function totals(s, p) {
  const cols = [];
  for (let col = 0; col < s.cols; col++) {
    const card = s.cells[p];
    const upper = UPPER.reduce((a, c) => a + (card[c.id][col] || 0), 0);
    const upperBonus = upper >= UPPER_BONUS_AT ? UPPER_BONUS : 0;
    const lower = LOWER.reduce((a, c) => a + (card[c.id][col] || 0), 0);
    const yahtzeeBonus = YAHTZEE_BONUS * s.bonus[p][col];
    const total = upper + upperBonus + lower + yahtzeeBonus;
    const mult = s.triple ? col + 1 : 1;
    cols.push({ upper, upperBonus, lower, yahtzeeBonus, total, mult, scaled: total * mult });
  }
  return { cols, grand: cols.reduce((a, c) => a + c.scaled, 0) };
}

export function standings(s) {
  return s.players
    .map((name, p) => ({ name, score: totals(s, p).grand }))
    .sort((a, b) => b.score - a.score);
}

const allFilled = (s) => s.cells.every((card) => CATS.every((c) => card[c.id].every((v) => v !== null)));

// ── Actions ──────────────────────────────────────────────────────────────────────────────────────────────────────
function requireTurn(s, ctx) {
  ensure(s.phase === "play", "The game is over.");
  ensure(ctx.who !== null && ctx.who === s.players[s.turn], `It is ${s.players[s.turn]}'s turn.`);
}

function normaliseKeep(keep) {
  if (!Array.isArray(keep) || keep.length !== 5) return [false, false, false, false, false];
  return keep.map(Boolean);
}

export function reduce(s, a, ctx) {
  switch (a && a.type) {
    case "roll": {
      requireTurn(s, ctx);
      ensure(!s.physical, "This game uses real dice: enter what you rolled.");
      // `at` is the roll count the player was looking at when they pressed Roll. A roll that was meant for an earlier moment of the turn
      // (a double tap, a message that arrives late, the same player on two phones) is refused, so it can never throw away dice that were kept.
      ensure(a.at === undefined || a.at === s.rollSeq, "That roll was already made.", "stale");
      ensure(s.rollsLeft > 0, "No rolls left: pick a box on the scorecard.");
      if (!s.rolled) {
        s.dice = s.dice.map(() => rollDie(ctx.rng));
        s.held = [false, false, false, false, false];
      } else {
        const keep = normaliseKeep(a.keep);
        ensure(!keep.every(Boolean), "Every die is kept: let at least one go to roll again.");
        s.dice = s.dice.map((d, i) => (keep[i] ? d : rollDie(ctx.rng)));
        s.held = keep;
      }
      s.rollsLeft--;
      s.rolled = true;
      s.rollSeq++;
      s.seq++;
      return;
    }

    case "set_dice": {
      requireTurn(s, ctx);
      ensure(s.physical, "This game rolls the dice for you.");
      ensure(Array.isArray(a.dice) && a.dice.length === 5 && a.dice.every((d) => Number.isInteger(d) && d >= 1 && d <= 6),
        "Enter all five dice, 1 to 6.");
      s.dice = a.dice.slice();
      s.held = [false, false, false, false, false];
      s.rolled = true;
      s.seq++;
      return;
    }

    case "score": {
      requireTurn(s, ctx);
      ensure(s.rolled, s.physical ? "Enter your five dice first." : "Roll the dice first.");
      const col = Number.isInteger(a.col) ? a.col : 0;
      ensure(CAT[a.cat] && col >= 0 && col < s.cols, "Pick a box on the scorecard.");
      const p = s.turn;
      ensure(s.cells[p][a.cat][col] === null, "That box is already used.");
      const legal = legalCells(s);
      if (!legal.some((c) => c.cat === a.cat && c.col === col)) {
        throw new EngineError(`Joker rule: with an extra Yahtzee you must use ${CAT[UPPER_BY_FACE[s.dice[0]]].name} (or an open lower box).`);
      }
      const joker = jokerFor(s, col);
      const value = scoreFor(a.cat, s.dice, joker);
      const gotBonus = isYahtzee(s.dice) && a.cat !== "yahtzee" && s.cells[p].yahtzee[col] === 50;
      s.cells[p][a.cat][col] = value;
      if (gotBonus) s.bonus[p][col]++;
      s.last = { by: s.players[p], cat: a.cat, col, value, bonus: gotBonus ? YAHTZEE_BONUS : 0, joker, dice: s.dice.slice(), seq: ++s.seq };
      s.rollsLeft = 3;
      s.rolled = false;
      s.dice = [0, 0, 0, 0, 0];
      s.held = [false, false, false, false, false];
      if (allFilled(s)) s.phase = "done";
      else s.turn = (s.turn + 1) % s.players.length;
      return;
    }

    case "timeout":
      return;

    default:
      throw new EngineError("Unknown action.");
  }
}

// ── Playing for someone who dropped or was skipped ───────────────────────────────────────────────────────────────
// Rough value of leaving each box open (used to decide which box to burn a bad roll on).
const EXPECTED = { ones: 2.1, twos: 4.2, threes: 6.3, fours: 8.4, fives: 10.5, sixes: 12.6, three_kind: 21.7, four_kind: 13.1,
  full_house: 22.6, sm_straight: 29.5, lg_straight: 32.7, yahtzee: 16.9, chance: 22 };

function keepMask(dice) {
  const c = tally(dice);
  let best = 6;
  for (let f = 6; f >= 1; f--) if (c[f] > c[best] || (c[f] === c[best] && f > best)) best = f;
  return dice.map((d) => d === best);
}

export function autoplay(s, who, ctx) {
  ensure(s.phase === "play" && s.players[s.turn] === who, "Not their turn.");
  const c = { who, rng: ctx.rng, now: ctx.now };
  if (s.physical) {
    if (!s.rolled) reduce(s, { type: "set_dice", dice: [0, 0, 0, 0, 0].map(() => rollDie(ctx.rng)) }, c);
  } else {
    if (!s.rolled) reduce(s, { type: "roll" }, c);
    while (s.rollsLeft > 0) {
      const keep = keepMask(s.dice);
      if (keep.every(Boolean)) break;
      reduce(s, { type: "roll", keep }, c);
    }
  }
  let best = null;
  for (const cell of legalCells(s)) {
    const gain = valueFor(s, cell.cat, cell.col) - EXPECTED[cell.cat];
    if (!best || gain > best.gain) best = { ...cell, gain };
  }
  reduce(s, { type: "score", cat: best.cat, col: best.col }, c);
}
