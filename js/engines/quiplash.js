// Quiplash engine. No DOM, no network.
//
// Rounds 1 and 2: every prompt goes to two players, who each write a funny answer in secret (so everyone answers two
// prompts). Then, prompt by prompt, everyone else votes for the answer they like better. Each vote is worth 100 points in
// round 1 and 200 in round 2, and an answer that gets every vote is a QUIPLASH (+150). Round 3 is the Last Lash: one prompt
// for all, everyone answers, everyone votes for their favourite (not their own) at 300 points a vote.
import { EngineError, ensure, shuffle } from "./core.js";

export const meta = { id: "quiplash", title: "Quiplash", min: 3, max: 8, onlineMin: 3 };
export const defaults = {};
export const sanitize = () => ({});
export const QUIPLASH_BONUS = 150;
const MAX_ANSWER = 90;

export function sanitizePayload(p) {
  const prompts = Array.isArray(p && p.prompts) ? p.prompts : [];
  return { prompts: prompts.slice(0, 2000).map((x) => String(x || "").slice(0, 200)).filter(Boolean) };
}

const idx = (s, name) => s.players.findIndex((x) => x === name);
const clean = (t) => String(t == null ? "" : t).replace(/\s+/g, " ").trim().slice(0, MAX_ANSWER);

export function init(players, options = {}, ctx = {}) {
  ensure(players.length >= meta.min && players.length <= meta.max, `Quiplash is for ${meta.min} to ${meta.max} players.`);
  const rng = ctx.rng || Math.random;
  const { prompts } = sanitizePayload(options.payload);
  ensure(prompts.length >= players.length * 2 + 1, "There aren't enough prompts in the deck.");
  const s = {
    game: "quiplash",
    players: players.slice(),
    scores: Object.fromEntries(players.map((n) => [n, 0])),
    pool: shuffle(prompts, rng),
    round: 1,
    phase: "write",
    tasks: [],
    matchups: [],
    cur: 0,
    reveal: null,
    last: null,
    seq: 0,
  };
  startWriting(s, rng);
  return s;
}

function startWriting(s, rng) {
  const n = s.players.length;
  s.tasks = [];
  s.matchups = [];
  s.cur = 0;
  s.reveal = null;
  s.last = null;
  s.phase = "write";
  if (s.round < 3) {
    for (let m = 0; m < n; m++) {
      const prompt = s.pool.pop() || "A funny prompt.";
      s.tasks.push({ matchup: m, player: m, prompt, answer: null });
      s.tasks.push({ matchup: m, player: (m + 1) % n, prompt, answer: null });
    }
  } else {
    const prompt = s.pool.pop() || "The ultimate final prompt.";
    for (let i = 0; i < n; i++) s.tasks.push({ matchup: 0, player: i, prompt, answer: null });
  }
  s.tasks = shuffle(s.tasks, rng);
  s.tasks.forEach((t, i) => { t.id = i; });
}

function startVoting(s, rng) {
  if (s.round < 3) {
    const byMatch = new Map();
    for (const t of s.tasks) { if (!byMatch.has(t.matchup)) byMatch.set(t.matchup, []); byMatch.get(t.matchup).push(t); }
    s.matchups = shuffle([...byMatch.values()].map((pair) => ({ prompt: pair[0].prompt, p1: pair[0].player, p2: pair[1].player, a1: pair[0].answer, a2: pair[1].answer, votes: {} })), rng);
    s.cur = 0;
    s.phase = "vote";
  } else {
    s.last = { prompt: s.tasks[0].prompt, answers: shuffle(s.tasks.map((t) => ({ player: t.player, text: t.answer })), rng), votes: {} };
    s.phase = "last_vote";
  }
}

// Who may vote on the current matchup: everyone except the two who wrote the answers.
function eligible(s) {
  if (s.phase === "vote") { const m = s.matchups[s.cur]; return s.players.map((_, i) => i).filter((i) => i !== m.p1 && i !== m.p2); }
  if (s.phase === "last_vote") return s.players.map((_, i) => i);
  return [];
}

export function actor(s) {
  if (s.phase === "write") { const t = s.tasks.find((x) => x.answer === null); return t ? s.players[t.player] : null; }
  if (s.phase === "vote") { const i = eligible(s).find((k) => s.matchups[s.cur].votes[k] === undefined); return i === undefined ? null : s.players[i]; }
  if (s.phase === "last_vote") { const i = eligible(s).find((k) => s.last.votes[k] === undefined); return i === undefined ? null : s.players[i]; }
  return null;
}
export function pending(s) {
  if (s.phase === "write") return [...new Set(s.tasks.filter((t) => t.answer === null).map((t) => s.players[t.player]))];
  if (s.phase === "vote") return eligible(s).filter((k) => s.matchups[s.cur].votes[k] === undefined).map((k) => s.players[k]);
  if (s.phase === "last_vote") return eligible(s).filter((k) => s.last.votes[k] === undefined).map((k) => s.players[k]);
  return [];
}
export const isDone = (s) => s.phase === "done";
export const deadline = () => null;
export function standings(s) { return s.players.map((name) => ({ name, score: s.scores[name] })).sort((a, b) => b.score - a.score); }

export function view(s, who) {
  const me = idx(s, who);
  const v = {
    game: "quiplash", seq: s.seq, phase: s.phase, round: s.round,
    players: s.players.map((name) => ({ name, score: s.scores[name] })),
    myTasks: me >= 0 && s.phase === "write" ? s.tasks.filter((t) => t.player === me).map((t) => ({ id: t.id, prompt: t.prompt, answered: t.answer !== null, answer: t.answer })) : null,
    written: s.phase === "write" ? s.players.filter((_, i) => s.tasks.filter((t) => t.player === i).every((t) => t.answer !== null)) : null,
    matchup: null, lastVote: null, reveal: null,
    totalMatchups: s.matchups.length, cur: s.cur,
  };
  if (s.phase === "vote") {
    const m = s.matchups[s.cur];
    const el = eligible(s);
    v.matchup = {
      prompt: m.prompt, a1: m.a1, a2: m.a2,
      mine: me === m.p1 || me === m.p2,
      canVote: me >= 0 && el.includes(me) && m.votes[me] === undefined,
      myVote: me >= 0 && m.votes[me] !== undefined ? m.votes[me] : null,
      voted: el.filter((k) => m.votes[k] !== undefined).map((k) => s.players[k]),
      voters: el.map((k) => s.players[k]),
    };
  }
  if (s.phase === "last_vote") {
    const el = eligible(s);
    v.lastVote = {
      prompt: s.last.prompt,
      answers: s.last.answers.map((a, i) => ({ text: a.text, mine: a.player === me, i })),
      canVote: me >= 0 && s.last.votes[me] === undefined,
      myVote: me >= 0 && s.last.votes[me] !== undefined ? s.last.votes[me] : null,
      voted: el.filter((k) => s.last.votes[k] !== undefined).map((k) => s.players[k]),
    };
  }
  if (s.phase === "reveal" || s.phase === "board" || s.phase === "last_reveal" || s.phase === "done") v.reveal = s.reveal;
  return v;
}

export function reduce(s, a, ctx) {
  const rng = ctx.rng || Math.random;
  const me = idx(s, ctx.who);
  switch (a && a.type) {
    case "answer": {
      ensure(s.phase === "write", "Answers aren't being collected right now.");
      ensure(me >= 0, "You're not in this game.");
      const t = s.tasks.find((x) => x.id === a.task);
      ensure(t && t.player === me, "That prompt isn't yours.");
      ensure(t.answer === null, "You've already answered that one.");
      const text = clean(a.text);
      ensure(text, "Write an answer first.");
      t.answer = text;
      s.seq++;
      if (s.tasks.every((x) => x.answer !== null)) startVoting(s, rng);
      return;
    }

    case "vote": {
      ensure(s.phase === "vote", "No voting right now.");
      ensure(me >= 0 && eligible(s).includes(me), "You wrote one of these answers, so you sit this vote out.");
      const m = s.matchups[s.cur];
      ensure(m.votes[me] === undefined, "You've already voted.");
      ensure(a.choice === 1 || a.choice === 2, "Pick one of the two answers.");
      m.votes[me] = a.choice;
      s.seq++;
      if (eligible(s).every((k) => m.votes[k] !== undefined)) {
        const c1 = Object.values(m.votes).filter((x) => x === 1).length;
        const c2 = Object.values(m.votes).filter((x) => x === 2).length;
        const mult = s.round * 100;
        const q1 = c1 > 0 && c2 === 0, q2 = c2 > 0 && c1 === 0;
        const pts1 = c1 * mult + (q1 ? QUIPLASH_BONUS : 0), pts2 = c2 * mult + (q2 ? QUIPLASH_BONUS : 0);
        s.scores[s.players[m.p1]] += pts1;
        s.scores[s.players[m.p2]] += pts2;
        s.reveal = { kind: "duel", prompt: m.prompt, answers: [
          { player: s.players[m.p1], text: m.a1, votes: c1, pts: pts1, quiplash: q1 },
          { player: s.players[m.p2], text: m.a2, votes: c2, pts: pts2, quiplash: q2 },
        ] };
        s.phase = "reveal";
      }
      return;
    }

    case "last_vote": {
      ensure(s.phase === "last_vote", "No voting right now.");
      ensure(me >= 0, "You're not in this game.");
      ensure(s.last.votes[me] === undefined, "You've already voted.");
      ensure(Number.isInteger(a.index) && a.index >= 0 && a.index < s.last.answers.length, "Pick one of the answers.");
      ensure(s.last.answers[a.index].player !== me, "You can't vote for your own answer.");
      s.last.votes[me] = a.index;
      s.seq++;
      if (s.players.every((_, k) => s.last.votes[k] !== undefined)) {
        const tallies = s.last.answers.map(() => 0);
        for (const k of Object.keys(s.last.votes)) tallies[s.last.votes[k]]++;
        s.reveal = { kind: "last", prompt: s.last.prompt, answers: s.last.answers.map((x, i) => {
          const pts = tallies[i] * 300;
          s.scores[s.players[x.player]] += pts;
          return { player: s.players[x.player], text: x.text, votes: tallies[i], pts };
        }).sort((x, y) => y.votes - x.votes) };
        s.phase = "last_reveal";
      }
      return;
    }

    case "next": {
      ensure(ctx.who === null || me >= 0, "Only players can continue.");
      if (s.phase === "reveal") {
        if (s.cur + 1 < s.matchups.length) { s.cur++; s.phase = "vote"; s.reveal = null; }
        else s.phase = "board";
        s.seq++;
        return;
      }
      if (s.phase === "board") {
        s.round++;
        startWriting(s, rng);
        s.seq++;
        return;
      }
      if (s.phase === "last_reveal") { s.phase = "done"; s.seq++; return; }
      throw new EngineError("Nothing to continue.");
    }

    case "timeout": return;
    default: throw new EngineError("Unknown action.");
  }
}

// A player who has dropped answers "(no answer)" and votes at random.
export function autoplay(s, who, ctx) {
  const rng = ctx.rng || Math.random;
  const me = idx(s, who);
  const c = { who, rng, now: ctx.now };
  if (s.phase === "write") {
    const t = s.tasks.find((x) => x.player === me && x.answer === null);
    ensure(t, "Nothing to play for them.");
    reduce(s, { type: "answer", task: t.id, text: "(no answer)" }, c);
    return;
  }
  if (s.phase === "vote" && eligible(s).includes(me) && s.matchups[s.cur].votes[me] === undefined) { reduce(s, { type: "vote", choice: rng() < 0.5 ? 1 : 2 }, c); return; }
  if (s.phase === "last_vote" && s.last.votes[me] === undefined) {
    const opts = s.last.answers.map((x, i) => i).filter((i) => s.last.answers[i].player !== me);
    reduce(s, { type: "last_vote", index: opts[Math.floor(rng() * opts.length)] }, c);
    return;
  }
  throw new EngineError("Nothing to play for them.");
}
