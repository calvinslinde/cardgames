// node tools/test_hearts.mjs: rules, scoring and fuzz tests for the Hearts engine, and a check that the computer plays better than chance.
import * as H from '../js/engines/hearts.js';
import { seeded } from '../js/engines/core.js';
import { check, throws, done, rt } from './lib_test.mjs';

const NAMES = ['Ann', 'Bo', 'Cy', 'Di'];
const rng0 = seeded(7);
const fresh = (opts = {}, seed = 1) => H.init(NAMES, { ...opts }, { rng: seeded(seed), now: 1000 });
const act = (s, who, a, extra = {}) => { H.reduce(s, a, { who, rng: seeded(5), now: 1000, ...extra }); rt(s); };
const allCards = (s) => [].concat(...s.hands);

// ── set-up ─────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh();
  check('four players, thirteen cards each, 52 different cards', s.hands.every((h) => h.length === 13) && new Set(allCards(s)).size === 52);
  check('the first hand is a passing hand to the left', s.phase === 'pass' && s.passDir === 'left');
  check('everyone is waited on during the pass; the actor is the first person (not a computer)', H.pending(s).length === 4 && H.actor(s) === 'Ann');
  throws('three players cannot start', () => H.init(['a', 'b', 'c'], {}, {}), 'four');
  const nopass = H.init(NAMES, { passing: false }, { rng: seeded(2) });
  check('with passing off the play starts at once, with the holder of the two of clubs', nopass.phase === 'play' && nopass.hands[nopass.turn].includes('2C') && H.actor(nopass) === NAMES[nopass.turn]);
  const withBots = H.init(NAMES, { bots: ['Ann', 'Bo'] }, { rng: seeded(3) });
  check('computers are flagged, and the actor skips them during the pass', withBots.players[0].bot && withBots.players[1].bot && !withBots.players[2].bot && H.actor(withBots) === 'Cy');
  check('sanitize keeps only sensible options', JSON.stringify(H.sanitize({ target: 77, passing: 0, jd: 1 })) === JSON.stringify({ target: 100, passing: true, jd: true }) && H.sanitize({ target: 50 }).target === 50);
}

// ── passing ────────────────────────────────────────────────────────────────────────────────────────────────────
{
  const s = fresh({}, 11);
  const before = s.hands.map((h) => h.slice());
  const picks = before.map((h) => h.slice(0, 3));
  throws('you cannot pass cards you do not hold', () => act(s, 'Ann', { type: 'pass', cards: [before[1][0], before[1][1], before[1][2]] }), 'hand');
  throws('you must pass exactly three', () => act(s, 'Ann', { type: 'pass', cards: picks[0].slice(0, 2) }), 'three');
  throws('three different cards', () => act(s, 'Ann', { type: 'pass', cards: [picks[0][0], picks[0][0], picks[0][1]] }), 'different');
  throws('a play before the pass is done is refused', () => act(s, 'Ann', { type: 'play', card: before[0][0] }), 'no card');
  act(s, 'Ann', { type: 'pass', cards: picks[0] });
  throws('only one pass each', () => act(s, 'Ann', { type: 'pass', cards: picks[0] }), 'already');
  const v = H.view(s, 'Bo');
  check('others cannot see who passed what, only that Ann has passed', v.passed[0] === true && v.passed[1] === false && v.myPass === null && !('hands' in v) && !('pass' in v));
  check('Ann sees her own pending pass', H.view(s, 'Ann').myPass.join() === picks[0].join());
  act(s, 'Bo', { type: 'pass', cards: picks[1] }); act(s, 'Cy', { type: 'pass', cards: picks[2] }); act(s, 'Di', { type: 'pass', cards: picks[3] });
  check('after the last pass the play begins', s.phase === 'play' && s.trick.length === 0 && s.trickNo === 0);
  check('passing left: each seat received the three cards of the seat before it', [0, 1, 2, 3].every((i) => s.received[(i + 1) % 4].join() === picks[i].join()));
  check('hands are thirteen again and hold what was passed', s.hands.every((h, i) => h.length === 13 && s.received[i].every((c) => h.includes(c)) && picks[i].every((c) => !h.includes(c) || s.received[i].includes(c))));
  check('everything still adds up to the deck', new Set(allCards(s)).size === 52);
  check('the two of clubs leads', s.hands[s.turn].includes('2C') && H.legalPlays(s.hands[s.turn], [], { first: true }).join() === '2C');
  check('the player sees what they were passed', H.view(s, NAMES[0]).myReceived.join() === picks[3].join());
}
{
  // directions: left, right, across, none, then left again
  const s = fresh({}, 21);
  const dirs = [];
  for (let hand = 0; hand < 5; hand++) {
    dirs.push(s.passDir);
    // play the hand out with the computer so we can move on
    let guard = 0;
    while ((s.phase === 'pass' || s.phase === 'play') && guard++ < 200) { const who = H.pending(s)[0]; H.autoplay(s, who, { rng: rng0, now: 1000 }); rt(s); }
    if (s.phase === 'scoring') act(s, 'Ann', { type: 'next' });
  }
  check('the pass goes left, right, across, none, and then round again', dirs.join() === 'left,right,across,none,left', dirs);
}

// ── who may play what ──────────────────────────────────────────────────────────────────────────────────────────
{
  const L = H.legalPlays;
  check('must follow suit', L(['3S', '9S', 'KH', '4C'], [{ seat: 0, card: '7S' }]).join() === '3S,9S');
  check('void in the suit led: anything goes', L(['KH', '4C'], [{ seat: 0, card: '7S' }]).join() === 'KH,4C');
  check('a heart cannot be led before hearts are broken', L(['KH', '4C', '9D'], []).join() === '4C,9D');
  check('only hearts left: you may lead one', L(['KH', '2H'], []).join() === 'KH,2H');
  check('after hearts are broken, a heart may be led', L(['KH', '4C'], [], { broken: true }).join() === 'KH,4C');
  check('the queen of spades may be led any time', L(['QS', '4C'], []).join() === 'QS,4C');
  check('the first trick is led with the two of clubs', L(['2C', '9C', 'KD'], [], { first: true }).join() === '2C');
  check('first trick, no clubs: no hearts, no queen of spades', L(['QS', 'KH', '9D'], [{ seat: 0, card: '2C' }], { first: true }).join() === '9D');
  check('first trick, nothing but points: they may be played', L(['QS', 'KH'], [{ seat: 0, card: '2C' }], { first: true }).join() === 'QS,KH');
  check('first trick, with clubs: must follow', L(['QS', '9C'], [{ seat: 0, card: '2C' }], { first: true }).join() === '9C');
}
{
  // a hand with no passing: play the first trick by the rules, with refusals
  const s = H.init(NAMES, { passing: false }, { rng: seeded(31), now: 1000 });
  const lead = s.turn;
  const leader = NAMES[lead];
  throws('only the player on turn can play', () => act(s, NAMES[(lead + 1) % 4], { type: 'play', card: s.hands[(lead + 1) % 4][0] }), 'turn');
  throws('the first card must be the two of clubs', () => { const other = s.hands[lead].find((c) => c !== '2C'); act(s, leader, { type: 'play', card: other }); }, 'two of clubs');
  throws('a card you do not hold is refused', () => act(s, leader, { type: 'play', card: s.hands[(lead + 1) % 4][0] }), 'not in your hand');
  act(s, leader, { type: 'play', card: '2C' });
  check('after the lead the turn moves clockwise', s.turn === (lead + 1) % 4 && s.trick.length === 1);
  const next = s.turn;
  const hand = s.hands[next];
  const clubs = hand.filter((c) => c[1] === 'C');
  if (clubs.length) {
    const off = hand.find((c) => c[1] !== 'C');
    if (off) throws('following suit is enforced', () => act(s, NAMES[next], { type: 'play', card: off }), 'follow suit');
  }
}

// ── tricks and scoring ─────────────────────────────────────────────────────────────────────────────────────────
{
  // hand-built state: Ann leads 9S, Bo plays 3S, Cy KS, Di AH (void in spades) -> Cy wins (highest spade); hearts get broken by the discard
  const s = H.init(NAMES, { passing: false }, { rng: seeded(41), now: 1000 });
  s.hands = [['9S', '2C', '5D', '8H', '9D', '4D', '6D', '7D', '3D', '2D', '5H', '4H', '3H'], ['3S', '8C', 'QD', 'JD', 'TD', 'KH', 'QH', 'JH', 'TH', '9H', '7H', '6H', '2H'],
    ['KS', '4C', '5C', '6C', '7C', '9C', 'TC', 'JC', 'QC', 'KC', 'AC', '3C', 'AD'], ['AH', '8D', 'KD', 'JC', 'TC', '9C', '8C', '7C', '6C', '5C', '4C', '3C', '2C']];
  s.turn = 0; s.trickNo = 1; s.broken = false; s.trick = [];
  act(s, 'Ann', { type: 'play', card: '9S' }); act(s, 'Bo', { type: 'play', card: '3S' }); act(s, 'Cy', { type: 'play', card: 'KS' }); act(s, 'Di', { type: 'play', card: 'AH' });
  check('the highest card of the suit led takes the trick and leads next', s.lastTrick.winner === 2 && s.turn === 2 && s.trick.length === 0);
  check('the winner keeps the point cards (the ace of hearts)', s.taken[2].join() === 'AH');
  check('a heart played on a trick breaks hearts', s.broken === true);
  throws('the winner must be the one to lead', () => act(s, 'Ann', { type: 'play', card: '2C' }), 'turn');
}
{
  const taken = [['QS', '2H', '3H'], ['4H'], [], ['5H', '6H', '7H', '8H', '9H', 'TH', 'JH', 'QH', 'KH', 'AH']];
  const r = H.scoreHand(taken);
  check('hearts are 1 and the queen of spades is 13', r.points.join() === '15,1,0,10' && r.gain.join() === '15,1,0,10' && r.moon === null);
  const hearts = ['2H', '3H', '4H', '5H', '6H', '7H', '8H', '9H', 'TH', 'JH', 'QH', 'KH', 'AH'];
  const moon = H.scoreHand([[], hearts.concat(['QS']), [], []]);
  check('shooting the moon: 0 for the shooter, 26 for each of the others', moon.moon === 1 && moon.gain.join() === '26,0,26,26', moon);
  const almost = H.scoreHand([['QS'], hearts, [], []]);
  check('all the hearts without the queen is not the moon', almost.moon === null && almost.gain.join() === '13,13,0,0');
  const jd = H.scoreHand([['JD', '3H'], [], [], []], true);
  check('the jack of diamonds is worth -10 when the option is on', jd.points[0] === -9, jd);
  check('and nothing when it is off', H.scoreHand([['3H'], [], [], []], false).points[0] === 1);
}
{
  // the end of a game: the lowest score wins, a tie for the lowest plays on
  const s = H.init(NAMES, { passing: false, target: 50 }, { rng: seeded(51), now: 1000, local: true });
  s.scores = [49, 10, 30, 20];
  s.hands = [['2C'], ['3C'], ['4C'], ['5C']]; s.turn = 0; s.trickNo = 12; s.trick = [];
  s.taken = [['QS', '2H', '3H', '4H', '5H', '6H', '7H', '8H', '9H'], ['TH', 'JH', 'QH', 'KH'], [], ['AH']];
  s.history = [];
  act(s, 'Ann', { type: 'play', card: '2C' }, { local: true }); act(s, 'Bo', { type: 'play', card: '3C' }, { local: true });
  act(s, 'Cy', { type: 'play', card: '4C' }, { local: true }); act(s, 'Di', { type: 'play', card: '5C' }, { local: true });
  check('someone past the target ends the game; the lowest score wins', s.phase === 'done' && s.winner === 'Bo' && H.isDone(s), s.scores);
  check('standings run lowest first', H.standings(s).map((r) => r.name).join() === 'Bo,Di,Cy,Ann', H.standings(s));
}
{
  const s = H.init(NAMES, { passing: false, target: 50 }, { rng: seeded(52), now: 1000, local: true });
  s.scores = [60, 5, 5, 40];
  s.hands = [['2C'], ['3C'], ['4C'], ['5C']]; s.turn = 0; s.trickNo = 12; s.trick = []; s.taken = [[], [], [], []];
  act(s, 'Ann', { type: 'play', card: '2C' }, { local: true }); act(s, 'Bo', { type: 'play', card: '3C' }, { local: true });
  act(s, 'Cy', { type: 'play', card: '4C' }, { local: true }); act(s, 'Di', { type: 'play', card: '5C' }, { local: true });
  check('a tie for the lowest score plays another hand', s.phase === 'scoring' && s.winner === null);
}

// ── the score screen between hands ─────────────────────────────────────────────────────────────────────────────
{
  const s = H.init(NAMES, { passing: false }, { rng: seeded(61), now: 5000 });
  s.hands = [['2C'], ['3C'], ['4C'], ['5C']]; s.turn = 0; s.trickNo = 12; s.trick = []; s.taken = [[], [], [], []];
  for (const [n, c] of [['Ann', '2C'], ['Bo', '3C'], ['Cy', '4C'], ['Di', '5C']]) act(s, n, { type: 'play', card: c }, { now: 5000 });
  check('online, the score screen has a deadline', s.phase === 'scoring' && s.deadline === 5000 + H.NEXT_HAND_MS && H.deadline(s) === s.deadline && H.pending(s).length === 0);
  H.reduce(s, { type: 'timeout' }, { who: null, now: 6000 }); rt(s);
  check('an early timeout changes nothing', s.phase === 'scoring');
  H.reduce(s, { type: 'timeout' }, { who: null, now: 5000 + H.NEXT_HAND_MS + 1, rng: seeded(9) }); rt(s);
  check('after the deadline the next hand is dealt (no passing in this game, so play starts at once)', s.phase === 'play' && s.handNo === 1 && s.passDir === 'none' && s.hands.every((h) => h.length === 13) && s.hands[s.turn].includes('2C'));
  throws('a stranger cannot continue', () => { const t = H.init(NAMES, { passing: false }, { rng: seeded(62) }); t.phase = 'scoring'; H.reduce(t, { type: 'next' }, { who: 'Zed' }); }, 'players');
}

// ── whole games with random legal moves ────────────────────────────────────────────────────────────────────────
function randomLegal(s, rng) {
  if (s.phase === 'pass') {
    const who = H.pending(s)[0]; const i = NAMES.indexOf(who);
    const h = s.hands[i].slice(); const cards = [];
    for (let k = 0; k < 3; k++) cards.push(h.splice(Math.floor(rng() * h.length), 1)[0]);
    return [who, { type: 'pass', cards }];
  }
  const i = s.turn; const legal = H.legalPlays(s.hands[i], s.trick, { broken: s.broken, first: s.trickNo === 0 });
  return [NAMES[i], { type: 'play', card: legal[Math.floor(rng() * legal.length)] }];
}
function playGame(opts, chooser, seed) {
  const rng = seeded(seed);
  const s = H.init(NAMES, opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (!H.isDone(s) && steps++ < 4000) {
    if (s.phase === 'scoring') { const sum = s.summary.points.reduce((a, b) => a + b, 0); if (!opts.jd && s.summary.moon === null && sum !== 26) bad = 'hand points ' + sum; H.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const [who, a] = chooser(s, rng);
    try { H.reduce(s, a, { who, rng, now: 1000, local: true }); } catch (e) { bad = 'refused: ' + e.message + ' ' + JSON.stringify(a); break; }
    rt(s);
    if (s.phase === 'play') {
      const n = s.hands.reduce((x, h) => x + h.length, 0) + s.trick.length + 4 * s.trickNo;
      if (n !== 52) { bad = 'card count ' + n; break; }
      if (new Set(allCards(s).concat(s.trick.map((t) => t.card))).size !== allCards(s).length + s.trick.length) { bad = 'duplicate card'; break; }
    }
  }
  return { s, steps, bad };
}
{
  let ok = 0, tot = 0, problems = [], hands = 0;
  for (let g = 0; g < 60; g++) {
    const r = playGame({ target: 50, jd: g % 3 === 0, passing: g % 5 !== 0 }, randomLegal, 100 + g);
    tot++;
    if (r.bad) problems.push(`game ${g}: ${r.bad}`);
    else if (H.isDone(r.s)) { ok++; hands += r.s.handNo; if (Math.min(...r.s.scores) !== r.s.scores[r.s.players.findIndex((p) => p.name === r.s.winner)]) problems.push('winner is not the lowest'); }
  }
  check('60 random games (all options) finish, every card is always accounted for, hand points add up', ok === tot && problems.length === 0, problems.slice(0, 3));
  check('games run a sensible number of hands', hands / ok > 3 && hands / ok < 40, hands / ok);
}

// ── the computer ───────────────────────────────────────────────────────────────────────────────────────────────
const botChoose = (s, rng) => { const who = H.pending(s)[0]; return [who, null, who]; };
function botGame(opts, seed, seats) {         // seats: which seats the computer plays (the rest play at random)
  const rng = seeded(seed);
  const s = H.init(NAMES, opts, { rng, now: 1000, local: true });
  let steps = 0, bad = null;
  while (!H.isDone(s) && steps++ < 6000) {
    if (s.phase === 'scoring') { H.reduce(s, { type: 'next' }, { who: 'Ann', rng, now: 1000, local: true }); rt(s); continue; }
    const who = H.pending(s)[0]; const i = NAMES.indexOf(who);
    try {
      if (seats.includes(i)) H.autoplay(s, who, { rng, now: 1000, local: true });
      else { const [w, a] = randomLegal(s, rng); H.reduce(s, a, { who: w, rng, now: 1000, local: true }); }
    } catch (e) { bad = e.message; break; }
    rt(s);
  }
  return { s, steps, bad };
}
{
  let fin = 0, errs = [];
  for (let g = 0; g < 40; g++) { const r = botGame({ target: 100, jd: g % 4 === 0 }, 200 + g, [0, 1, 2, 3]); if (r.bad) errs.push(r.bad); else if (H.isDone(r.s)) fin++; }
  check('four computers play 40 whole games without a refused move', fin === 40 && errs.length === 0, errs.slice(0, 2));
  // one computer against three random players, one hand at a time: it should take far fewer points than chance (6.5 a seat)
  let botPts = 0, rndPts = 0, hands = 0, moons = 0;
  for (let g = 0; g < 80; g++) {
    const r = botGame({ target: 150 }, 300 + g, [0]);
    for (const gain of r.s.history) { botPts += gain[0]; rndPts += (gain[1] + gain[2] + gain[3]) / 3; hands++; }
    moons += r.s.history.filter((h) => h.filter((v) => v === 26).length === 3).length;
  }
  const bm = botPts / hands, rm = rndPts / hands;
  check(`the computer averages ${bm.toFixed(2)} points a hand against ${rm.toFixed(2)} for random players`, bm < 4.8 && bm < rm * 0.7, { bm, rm });
}
{
  // a computer filling in for a seat skipped mid-hand never throws, in any phase
  const s = H.init(NAMES, {}, { rng: seeded(77), now: 1000 });
  let n = 0; let ok = true;
  while (!H.isDone(s) && n++ < 3000 && ok) {
    try {
      if (s.phase === 'scoring') H.autoplay(s, 'Cy', { rng: rng0, now: 1000 });       // "skip" on the score screen is just Continue
      else H.autoplay(s, H.pending(s)[Math.floor(rng0() * H.pending(s).length)], { rng: rng0, now: 1000 });
    } catch (e) { ok = false; console.log('autoplay threw', e.message, s.phase); }
    rt(s);
  }
  check('autoplay works in every phase (pass, play, score screen) until the game is over', ok && H.isDone(s), { n, phase: s.phase });
}
{
  const s = fresh({}, 99);
  const v = H.view(s, null);
  check('a spectator sees no cards at all, only counts', v.myHand === null && v.counts.join() === '13,13,13,13' && !('hands' in v));
  const strangers = H.view(s, 'Zed');
  check('someone not at the table is a spectator', strangers.myHand === null && strangers.me === -1);
}

done('hearts');
