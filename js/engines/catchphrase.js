// Catchphrase engine: two teams, one phrase at a time, and a clock that is the hot potato. No DOM, no network.
//
// A team describes the phrase to its own side without saying it. When they guess it the phone goes to the other team,
// which gets the next phrase. When the round's clock runs out, the team holding the phone loses the round and the other
// team scores. First team to the target score wins. A skip costs 2 seconds.
//
// On one phone ("local") the two teams are the two players and the clock never stops, so the phone is passed fast and the
// next phrase stays covered until the receiving team taps. Online, each team has players on their own phones: one
// describer at a time (in turn, and they can pass to a teammate), only the describer is sent the phrase, and the clock
// waits while the next describer gets ready. The server keeps the clock.
import { EngineError, ensure, shuffle, cleanName, sameName } from "./core.js";

export const meta = { id: "catchphrase", title: "Catchphrase", min: 2, max: 12, onlineMin: 2 };
export const CATEGORIES = ["family", "online", "adult"];
export const SKIP_PENALTY_MS = 2000;
export const TEAM_NAMES = ["Team Blue", "Team Green"];
export const defaults = { target: 7, seconds: 45, category: "family", teams: {} };

const clamp = (n, lo, hi, dflt) => { n = Math.round(Number(n)); return Number.isFinite(n) ? Math.min(hi, Math.max(lo, n)) : dflt; };

export function sanitize(o = {}) {
  const teams = {};
  if (o.teams && typeof o.teams === "object") {
    for (const [k, v] of Object.entries(o.teams).slice(0, 24)) if (v === 1 || v === 2) teams[cleanName(k)] = v;
  }
  return { target: clamp(o.target, 3, 20, 7), seconds: clamp(o.seconds, 15, 120, 45), category: CATEGORIES.includes(o.category) ? o.category : "family", teams };
}

export function sanitizePayload(p) {
  const words = Array.isArray(p && p.words) ? p.words : [];
  return { words: words.slice(0, 3000).map((w) => String(w || "").replace(/\s+/g, " ").trim().slice(0, 80)).filter(Boolean) };
}

// Which team (0 or 1) each player is on: the host's choices first, everyone else alternating by seat. Neither team is ever empty.
export function assignTeams(players, teams = {}) {
  const side = players.map((p, i) => {
    const key = Object.keys(teams).find((k) => sameName(k, p));
    return key ? teams[key] - 1 : i % 2;
  });
  if (players.length >= 2) {
    if (!side.includes(0)) side[side.length - 1] = 0;
    if (!side.includes(1)) side[side.length - 1] = 1;
  }
  return side;
}

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `This game is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const opt = sanitize(options);
  const { words } = sanitizePayload(options.payload);
  ensure(words.length >= 10, "There aren't enough phrases in the deck.");
  const local = !!ctx.local;
  let teams;
  if (local) {
    ensure(players.length === 2, "Two teams play on one phone.");
    teams = players.map((name) => ({ name, members: [name], score: 0, turn: 0 }));
  } else {
    const side = assignTeams(players, opt.teams);
    teams = TEAM_NAMES.map((name, k) => ({ name, members: players.filter((_, i) => side[i] === k), score: 0, turn: 0 }));
  }
  const s = {
    game: "catchphrase", local, teams, target: opt.target, seconds: opt.seconds, category: opt.category,
    words: shuffle(words, rng), idx: 0, round: 1, active: 0,
    phase: "claim",                       // claim | describing | buzzed | done
    cur: null,                            // online: the describer, or the teammate who is up next
    left: opt.seconds * 1000,             // ms on the clock while it is stopped
    deadline: null,                       // epoch ms the clock runs out, while it is running
    shown: false,                         // local: is the phrase uncovered
    last: null,                           // { caught, scorer } for the round just ended
    seq: 0,
  };
  s.cur = local ? null : teams[0].members[s.teams[0].turn];
  return s;
}

const describerFor = (s, k) => (s.local ? null : s.teams[k].members[s.teams[k].turn % s.teams[k].members.length]);

export const actor = (s) => (!s.local && (s.phase === "claim" || s.phase === "describing") ? s.cur : null);
export const pending = (s) => (!s.local && s.phase === "claim" ? [s.cur] : []);
export const isDone = (s) => s.phase === "done";
export const deadline = (s) => (s.phase === "describing" ? s.deadline : null);
export function standings(s) { return s.teams.map((t) => ({ name: t.name, score: t.score })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  // the phrase goes only to whoever is describing it (or, on one phone, to the phone while it is uncovered)
  const sees = s.phase === "describing" && (s.local ? s.shown : who !== null && who === s.cur);
  return {
    game: "catchphrase", seq: s.seq, local: s.local, phase: s.phase, round: s.round, target: s.target, seconds: s.seconds,
    teams: s.teams.map((t) => ({ name: t.name, members: t.members.slice(), score: t.score })),
    active: s.active, cur: s.cur,
    mine: s.local || who === null ? -1 : s.teams.findIndex((t) => t.members.includes(who)),
    word: sees ? s.words[s.idx] : null,
    deadline: s.phase === "describing" ? s.deadline : null,
    left: s.left, shown: s.shown, last: s.last,
  };
}

function nextWord(s, rng) {
  s.idx++;
  if (s.idx >= s.words.length) { s.words = shuffle(s.words, rng); s.idx = 0; }
}

// The clock ran out: the team holding the phone loses the round and the other team scores.
function buzz(s) {
  const caught = s.active, scorer = 1 - caught;
  s.teams[scorer].score++;
  s.last = { caught, scorer };
  s.phase = "buzzed";
  s.deadline = null;
  s.shown = false;
  s.seq++;
}

function mustBeDescriber(s, ctx) {
  if (!s.local) ensure(ctx.who !== null && ctx.who === s.cur, `It's ${s.cur}'s turn to describe.`);
}

export function reduce(s, a, ctx) {
  const now = ctx.now === undefined ? Date.now() : ctx.now;
  const rng = ctx.rng || Math.random;
  switch (a && a.type) {
    case "start": {
      if (s.phase !== "claim" && a.round === s.round) return;               // a second tap on the same button
      ensure(s.phase === "claim", "The clock is already running.");
      mustBeDescriber(s, ctx);
      s.phase = "describing";
      s.deadline = now + s.left;
      s.shown = true;
      if (!s.local) { const t = s.teams[s.active]; t.turn = (t.turn + 1) % t.members.length; }
      s.seq++;
      return;
    }
    case "pass": {                                                            // the describer hands the turn to a teammate
      ensure(s.phase === "claim" && !s.local, "Not now.");
      mustBeDescriber(s, ctx);
      const t = s.teams[s.active];
      if (t.members.length > 1) { t.turn = (t.turn + 1) % t.members.length; s.cur = t.members[t.turn]; s.seq++; }
      return;
    }
    case "guessed": {
      if (s.phase !== "describing") return;                                   // a tap that landed after the buzzer
      mustBeDescriber(s, ctx);
      if (now >= s.deadline) { buzz(s); return; }
      nextWord(s, rng);
      s.active = 1 - s.active;
      if (s.local) s.shown = false;                                           // the clock keeps running, the phrase is covered
      else {
        s.left = Math.max(1000, s.deadline - now);
        s.deadline = null;
        s.phase = "claim";
        s.cur = describerFor(s, s.active);
      }
      s.seq++;
      return;
    }
    case "skip": {
      if (s.phase !== "describing") return;
      mustBeDescriber(s, ctx);
      if (now >= s.deadline) { buzz(s); return; }
      nextWord(s, rng);
      s.deadline -= SKIP_PENALTY_MS;
      if (now >= s.deadline) { buzz(s); return; }
      s.seq++;
      return;
    }
    case "reveal": {
      if (s.phase !== "describing" || !s.local) return;
      s.shown = true;
      s.seq++;
      return;
    }
    case "timeout": {
      if (s.phase === "describing" && now >= s.deadline) buzz(s);
      return;
    }
    case "next": {
      if (a.round !== undefined && (a.round !== s.round || s.phase !== "buzzed")) return;   // a second tap on the same button
      ensure(s.phase === "buzzed", "The round isn't over.");
      const scorer = s.last.scorer;
      if (s.teams[scorer].score >= s.target) { s.phase = "done"; s.seq++; return; }
      s.round++;
      s.active = scorer;                                                      // the team that scored starts the next round
      s.left = s.seconds * 1000;
      s.deadline = null;
      s.phase = "claim";
      s.shown = false;
      s.cur = describerFor(s, s.active);
      s.last = null;
      s.seq++;
      return;
    }
    default: throw new EngineError("Unknown action.");
  }
}

// A describer who is gone: the turn passes to a teammate, and a team with nobody else forfeits the round.
export function autoplay(s, who) {
  ensure(!s.local && s.phase === "claim" && s.cur === who, "Nothing to play for them.");
  const t = s.teams[s.active];
  if (t.members.length > 1) { t.turn = (t.turn + 1) % t.members.length; s.cur = t.members[t.turn]; s.seq++; }
  else buzz(s);
}
