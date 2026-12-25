// node tools/test_room_bots.mjs: computer players in the room server (Hearts is the game that uses them): seats are filled at the start, the
// computers play after a moment's thought, they never hold up the table, they stay for a rematch, and they are not counted as people.
import { startWorker, Client, sleep } from './stack.mjs';
import { check, done } from './lib_test.mjs';
import * as H from '../js/engines/hearts.js';

const stack = await startWorker({ fast: true });
const all = [];
const open = async (opt, wait = true) => { const c = new Client(stack, opt); all.push(c); await c.open(wait); return c; };
const finish = (label) => { for (const c of all) c.close(); stack.stop(); done(label); };
try {
  const ann = await open({ name: 'Ann', game: 'hearts', create: true, token: 'tA' });
  const code = ann.snap.code;
  check('a Hearts table: min and max in the snapshot say one person can start', ann.snap.min === 1 && ann.snap.max === 4, [ann.snap.min, ann.snap.max]);
  ann.send({ t: 'addbot' });
  await ann.until((s) => s.roster.length === 2);
  check('the host can add a computer; it is flagged and always connected', ann.snap.roster[1].bot === true && ann.snap.roster[1].connected === true && ann.snap.roster[1].name === 'Ruth', ann.snap.roster);
  const rooms = await stack.json('/rooms/list?game=hearts');
  check('computers are not counted as people in the open-rooms list', rooms.some((r) => r.code === code && r.playerCount === 1), rooms);
  ann.send({ t: 'kick', name: 'Ruth' });
  await ann.until((s) => s.roster.length === 1);
  check('the host can send a computer away', ann.snap.roster.length === 1);
  const bo = await open({ name: 'Bo', game: 'hearts', code, token: 'tB' });
  bo.send({ t: 'addbot' }); await sleep(200);
  check('only the host can add a computer', ann.snap.roster.length === 2 && ann.snap.roster.every((r) => !r.bot));

  // start with two people: the computer fills the other two seats
  ann.send({ t: 'options', options: { target: 50 } });
  ann.send({ t: 'start' });
  await bo.until((s) => s.phase === 'play');
  check('the computer fills the empty seats at the start (Ann, Bo, Ruth, Walt)', ann.snap.view.players.map((p) => p.name).join() === 'Ann,Bo,Ruth,Walt' && ann.snap.view.players.map((p) => !!p.bot).join() === 'false,false,true,true', ann.snap.view.players);
  check('people are waited on during the pass; a computer is waited on too, but it plays by itself', ann.snap.pending.length === 4 && ann.snap.view.phase === 'pass');
  const hand = (c) => c.snap.view.myHand;
  ann.act({ type: 'pass', cards: hand(ann).slice(0, 3) });
  bo.act({ type: 'pass', cards: hand(bo).slice(0, 3) });
  await ann.until((s) => s.view.phase === 'play', 8000);
  check('the computers pass on their own, then the play begins', ann.snap.view.phase === 'play' && ann.snap.view.counts.every((n) => n === 13));
  check('a computer\'s cards never reach the people', ann.snap.view.myHand.length === 13 && !('hands' in ann.snap.view));

  // play a whole hand: the people play the first legal card, the computers play themselves
  const t0 = Date.now(); let plays = 0;
  while (Date.now() - t0 < 60000 && ann.snap.view.phase !== 'scoring' && ann.snap.phase === 'play') {
    for (const c of [ann, bo]) {
      const v = c.snap.view;
      if (v.phase === 'play' && v.players[v.turn].name === c.name) {
        const legal = H.legalPlays(v.myHand, v.trick, { broken: v.broken, first: v.trickNo === 0 });
        c.act({ type: 'play', card: legal[0] }); plays++;
      }
    }
    await sleep(40);
  }
  check('a whole hand is played with two computers in the game', ann.snap.view.phase === 'scoring' || ann.snap.view.handNo >= 1, { phase: ann.snap.view.phase, plays });
  check('the hand has 26 points between the four, or the moon', ann.snap.view.summary && (ann.snap.view.summary.points.reduce((a, b) => a + b, 0) === 26 || ann.snap.view.summary.moon !== null), ann.snap.view.summary);
  check('the score screen has a deadline (nobody is held up forever)', ann.snap.view.deadline > Date.now() - 5000);
  ann.send({ t: 'act', id: 'n1', a: { type: 'next' } });
  await ann.until((s) => s.view.phase === 'pass' || s.view.phase === 'play');
  check('Continue deals the next hand', ann.snap.view.handNo === 1 && ann.snap.view.counts.every((n) => n === 13));

  // Bo stops talking: the table plays on, his seat is played for him after a wait, the computers carry on
  bo.mute();
  const before = ann.snap.view.trickNo + ann.snap.view.handNo * 13;
  await ann.until((s) => !s.roster.find((r) => r.name === 'Bo').connected, 8000);
  const t1 = Date.now();
  while (Date.now() - t1 < 25000) {
    const v = ann.snap.view;
    if (v.phase === 'pass' && !v.passed[0]) ann.act({ type: 'pass', cards: v.myHand.slice(0, 3) });
    if (v.phase === 'play' && v.players[v.turn].name === 'Ann') {
      const legal = H.legalPlays(v.myHand, v.trick, { broken: v.broken, first: v.trickNo === 0 });
      ann.act({ type: 'play', card: legal[0] });
    }
    if (v.phase === 'scoring') ann.act({ type: 'next' });
    if (v.handNo >= 2) break;
    await sleep(40);
  }
  check('with a person gone silent the game still moves on (their seat and the computers are played)', ann.snap.view.handNo + ann.snap.view.trickNo / 13 > before / 13 + 0.5, { handNo: ann.snap.view.handNo, trickNo: ann.snap.view.trickNo });
  bo.close();

  // a rematch keeps the computers
  ann.send({ t: 'leave' }); await sleep(300);
  const solo = await open({ name: 'Cy', game: 'hearts', create: true, token: 'tC' });
  solo.send({ t: 'options', options: { target: 50, passing: false } });
  solo.send({ t: 'start' });
  await solo.until((s) => s.phase === 'play');
  check('one person alone starts a game against three computers', solo.snap.view.players.filter((p) => p.bot).length === 3 && solo.snap.view.phase === 'play');
  // play the whole game to the end with first-legal-card play
  const t2 = Date.now();
  while (Date.now() - t2 < 120000 && solo.snap.phase !== 'done') {
    const v = solo.snap.view;
    if (v.phase === 'play' && v.players[v.turn].name === 'Cy') {
      const legal = H.legalPlays(v.myHand, v.trick, { broken: v.broken, first: v.trickNo === 0 });
      solo.act({ type: 'play', card: legal[0] });
    }
    if (v.phase === 'scoring') solo.act({ type: 'next' });
    await sleep(30);
  }
  check('the game ends with a winner and the table is "done"', solo.snap.phase === 'done' && !!solo.snap.view.winner, { phase: solo.snap.phase });
  const res = await stack.json('/results/list?limit=5');
  check('the result is saved with all four names', res.some((r) => r.code === solo.snap.code && r.players.length === 4), res.slice(0, 2));
  solo.send({ t: 'again' });
  await solo.until((s) => s.phase === 'lobby');
  check('play again returns to the lobby with the three computers still seated', solo.snap.roster.length === 4 && solo.snap.roster.filter((r) => r.bot).length === 3, solo.snap.roster);
  solo.send({ t: 'leave' }); await sleep(500);
  finish('room bots');
} catch (e) {
  console.log('TEST CRASHED:', e.stack || e.message);
  for (const c of all) console.log('  client', c.name, 'closed=' + c.closed, 'errs=' + JSON.stringify(c.errs.map((x) => x.code + ':' + x.msg)), 'snap=' + JSON.stringify(c.snap && { phase: c.snap.phase, actor: c.snap.actor, rev: c.snap.rev, vphase: c.snap.view && c.snap.view.phase }));
  console.log(stack.log().slice(-1800));
  for (const c of all) c.close(); stack.stop();
  process.exit(1);
}
