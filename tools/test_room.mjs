// node tools/test_room.mjs: the room server, end to end, over real WebSockets against the real worker.
import { startWorker, Client, sleep } from './stack.mjs';
import { check, done } from './lib_test.mjs';

const stack = await startWorker({ fast: true });
const all = [];
const open = async (opt, wait = true) => { const c = new Client(stack, opt); all.push(c); await c.open(wait); return c; };
const finish = (label) => { for (const c of all) c.close(); stack.stop(); done(label); };
try {
  // ── a table: create, join, lobby rules ─────────────────────────────────────────────────────────────────────────
  const ann = await open({ name: 'Ann', game: 'yahtzee', create: true, token: 'tokA' });
  check('creating a table returns a code and a lobby with the creator as host', /^[A-Z]{4}$/.test(ann.snap.code) && ann.snap.phase === 'lobby' && ann.snap.host === 'Ann' && ann.snap.roster.length === 1);
  const code = ann.snap.code;
  const rooms = await stack.json('/rooms/list?game=yahtzee');
  check('the open lobby is listed for browsing', rooms.some((r) => r.code === code && r.playerCount === 1));
  const info = await stack.json('/room/info?code=' + code);
  check('room info says what is being played', info.exists && info.game === 'yahtzee' && info.phase === 'lobby');
  check('room info for a bad code says no', (await stack.json('/room/info?code=ZZZZ')).exists === false);

  const bo = await open({ name: 'Bo', game: 'yahtzee', code, token: 'tokB' });
  await ann.until((s) => s.roster.length === 2);
  check('both seats are connected and Bo is not host', ann.snap.roster.every((r) => r.connected) && bo.snap.host === 'Ann' && bo.snap.you === 'Bo');
  check('options are the game\'s defaults', ann.snap.options.variant === 'standard' && ann.snap.options.dice === 'virtual');

  bo.send({ t: 'start' });
  check('a non-host cannot start', (await bo.nextErr()).code === 'not_host');
  bo.send({ t: 'options', options: { variant: 'triple' } }); await sleep(150);
  check('a non-host cannot change options', ann.snap.options.variant === 'standard');
  ann.send({ t: 'options', options: { variant: 'triple', dice: 'virtual', evil: 'x' } });
  await bo.until((s) => s.options.variant === 'triple');
  check('the host\'s options reach everyone, unknown keys are dropped', bo.snap.options.evil === undefined);
  ann.send({ t: 'options', options: { variant: 'standard' } }); await bo.until((s) => s.options.variant === 'standard');

  // a stranger with the same name from another device is refused; the same device takes over
  const dup = await open({ name: 'ann', game: 'yahtzee', code, token: 'someoneElse' }, false);
  await dup.until(() => dup.fatal, 4000, true).catch(() => {});
  check('the same name on another device is refused while the first is live', dup.fatal && dup.fatal.code === 'name_taken');
  const wrong = await open({ name: 'Cy', game: 'farkle', code }, false); await wrong.until(() => wrong.fatal, 3000, true).catch(() => {});
  check('joining with the wrong game says so', wrong.fatal && wrong.fatal.code === 'wrong_game');
  const nope = await open({ name: 'Cy', game: 'yahtzee', code: 'ZZZZ' }, false); await nope.until(() => nope.fatal, 3000, true).catch(() => {});
  check('joining a code that does not exist says so', nope.fatal && nope.fatal.code === 'no_room');

  // ── play ───────────────────────────────────────────────────────────────────────────────────────────────────────
  ann.send({ t: 'start' });
  await bo.until((s) => s.phase === 'play');
  check('start puts both in the game, Ann to act', ann.snap.actor === 'Ann' && bo.snap.view.players.join() === 'Ann,Bo' && bo.snap.view.turn === 0);
  const after = await stack.json('/rooms/list?game=yahtzee');
  check('a started game is no longer listed as open', !after.some((r) => r.code === code));

  bo.act({ type: 'roll' });
  check('moving out of turn is refused with the reason', (await bo.nextErr()).msg.includes("Ann's turn"));
  const revBefore = ann.snap.rev;
  const id = ann.act({ type: 'roll' });
  await bo.until((s) => s.view.rollSeq === 1);
  check('both players see the same dice after a roll', ann.snap.view.dice.join() === bo.snap.view.dice.join() && ann.snap.view.rollsLeft === 2);
  ann.act({ type: 'roll' }, id);        // the same action sent again (a retry) must not roll twice
  await sleep(250);
  check('a retried action id is applied once', ann.snap.view.rollSeq === 1);
  ann.act({ type: 'roll', keep: [true, true, true, true, true] });
  check('a refused move says why and changes nothing', (await ann.nextErr()).msg.toLowerCase().includes('kept') && ann.snap.view.rollSeq === 1);

  // a player reconnects mid-game and is handed the table as it stands
  bo.kill(); await ann.until((s) => !s.roster.find((r) => r.name === 'Bo').connected, 4000);
  check('a dropped player shows as disconnected to the others', true);
  const bo2 = await open({ name: 'Bo', game: 'yahtzee', code, token: 'tokB' });
  check('reconnecting returns the live game', bo2.snap.phase === 'play' && bo2.snap.view.rollSeq === 1 && bo2.snap.view.dice.join() === ann.snap.view.dice.join());
  await ann.until((s) => s.roster.find((r) => r.name === 'Bo').connected);

  // someone new cannot join mid-game, but can watch
  const late = await open({ name: 'Dee', game: 'yahtzee', code }, false); await late.until(() => late.fatal, 3000, true).catch(() => {});
  check('a new player cannot join a game in progress', late.fatal && late.fatal.code === 'in_progress' && late.fatal.canWatch === true);
  const tv = await open({ name: 'tv', game: 'yahtzee', code, role: 'watch' });
  check('a watcher (TV) sees the public picture', tv.snap.phase === 'play' && tv.snap.you === null && tv.snap.view.rollSeq === 1);

  // Ann scores; the turn passes; Bo can now roll
  ann.act({ type: 'score', cat: 'chance' });
  await bo2.until((s) => s.actor === 'Bo');
  check('scoring passes the turn to Bo with fresh dice', bo2.snap.view.rolled === false && bo2.snap.view.cells[0].chance[0] > 0);

  // host skips a stuck player
  ann.send({ t: 'skip', name: 'Bo' });
  await ann.until((s) => s.actor === 'Ann');
  check('the host can play a move for a stuck player', ann.snap.view.cells[1].chance[0] !== null || Object.values(ann.snap.view.cells[1]).some((v) => v[0] !== null));
  bo2.send({ t: 'skip', name: 'Ann' });
  check('a player cannot skip right away', (await bo2.nextErr()).code === 'not_host');

  // ── a player who goes silent is played for ─────────────────────────────────────────────────────────────────────
  ann.act({ type: 'roll' });
  await bo2.until((s) => s.view.rollSeq >= 1 && s.view.rolled && s.actor === 'Ann');
  // Ann's socket stays open but stops talking; the server declares her gone and plays her turn
  const annSnapRound = ann.snap.view.cells[0];
  ann.mute();                    // she stops pinging, as a phone that has gone to sleep would
  await bo2.until((s) => !s.roster.find((r) => r.name === 'Ann').connected, 8000);
  check('a silent player is shown as disconnected', true);
  await bo2.until((s) => s.actor === 'Bo', 8000);
  check('after a short wait the game plays Ann\'s turn so nobody is stuck', bo2.snap.view.cells[0] && Object.values(bo2.snap.view.cells[0]).filter((v) => v[0] !== null).length >= 2);
  check('the host passes to someone who is still here', bo2.snap.host === 'Bo');

  // ── the rest of the game, with Bo and a fresh Ann, ending with the results saved ──────────────────────────────
  const ann2 = await open({ name: 'Ann', game: 'yahtzee', code, token: 'tokA2' });
  check('Ann comes back from another device once her old connection is dead', ann2.snap.phase === 'play');
  let guard = 0;
  while (guard++ < 40 && bo2.snap.phase === 'play') {
    const who = bo2.snap.actor === 'Bo' ? bo2 : ann2;
    const left = who.snap.view.rollsLeft;
    who.send({ t: 'skip', name: who.name });                // the host (Bo) can autoplay anyone; Ann is refused until the wait passes
    await sleep(60);
    if (who === ann2 && bo2.snap.actor === 'Ann') { bo2.send({ t: 'skip', name: 'Ann' }); }
    await sleep(60);
    if (bo2.snap.phase === 'play' && who === bo2) { /* host skipped self */ }
  }
  await bo2.until((s) => s.phase === 'done', 20000).catch(() => {});
  check('the game finishes and everyone sees game over', bo2.snap.phase === 'done');
  await sleep(300);
  const res = await stack.json('/results/list?limit=5');
  check('the result is saved to the history', res.some((r) => r.code === code && r.players.length === 2 && typeof r.players[0].score === 'number'));
  const mine = await stack.json('/session/lookup?name=Bo');
  check('"rejoin my game" can find Bo', mine && mine.code === code && mine.game === 'yahtzee');

  bo2.send({ t: 'again' }); await bo2.until((s) => s.phase === 'lobby');
  check('the host can send everyone back to the lobby for another game', bo2.snap.roster.length >= 1 && bo2.snap.view === null);
  finish('room server');
} catch (e) {
  console.log('TEST CRASHED:', e.message);
  for (const c of all) console.log('  client', c.name, 'closed=' + c.closed, 'errs=' + JSON.stringify(c.errs.map((x) => x.code + ':' + x.msg)), 'snap=' + JSON.stringify(c.snap && { phase: c.snap.phase, actor: c.snap.actor, rev: c.snap.rev, rolled: c.snap.view && c.snap.view.rolled, rollSeq: c.snap.view && c.snap.view.rollSeq }));
  console.log(stack.log().slice(-1500));
  for (const c of all) c.close(); stack.stop();
  process.exit(1);
}
