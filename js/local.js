// A pass-and-play game: the same rules engine the online server uses, run right here on the one phone.
// The game is saved after every move, so closing the app (or the phone sleeping) never loses it.
import { clone } from "./engines/core.js";
import { store } from "./ui.js";

export class LocalGame {
  // `payload` is anything a game needs only to set itself up (the card decks); it lives in the state, not in the saved options.
  // `bots` are the names of computer players: they play their own turns after a moment's thought.
  constructor(engine, players, options, key, payload, bots = []) {
    this.engine = engine;
    this.players = players;
    this.bots = bots;
    this.options = options;
    this.key = key;
    this.state = engine.init(players, { ...options, ...(payload === undefined ? {} : { payload }), bots }, { rng: Math.random, now: Date.now(), local: true });
    this.listeners = [];
    this.viewer = this.humans[0] || players[0];
    this.save();
    this.scheduleClock();
    this.scheduleBots();
  }

  static resume(engine, key) {
    const saved = store.get(key, null);
    if (!saved || !saved.state || !saved.players) return null;
    const g = Object.create(LocalGame.prototype);
    Object.assign(g, { engine, players: saved.players, bots: saved.bots || [], options: saved.options || {}, key, state: saved.state, listeners: [] });
    if (engine.isDone(g.state)) return null;
    g.viewer = g.humans[0] || g.players[0];
    g.scheduleClock();
    g.scheduleBots();
    return g;
  }

  static peek(key) {
    const saved = store.get(key, null);
    return saved && saved.state ? saved : null;
  }

  get done() { return this.engine.isDone(this.state); }
  get actor() { return this.engine.actor(this.state); }
  get humans() { return this.players.filter((n) => !this.bots.includes(n)); }
  isBot(name) { return this.bots.includes(name); }
  // With computers at the table, the phone shows the person at the phone: whoever last moved (or the only person there is).
  view(who) { return this.engine.view(this.state, who === undefined ? this.actor : who); }

  // Returns null on success, or the reason the move was refused.
  act(action, who) {
    const work = clone(this.state);
    // On one shared phone, a moment with no particular actor (a reveal anyone can move on from) is just "a player".
    const by = who !== undefined ? who : (this.engine.actor(this.state) || this.players[0]);
    try {
      this.engine.reduce(work, action, { who: by, host: this.players[0], rng: Math.random, now: Date.now(), local: true });
    } catch (e) {
      if (e && e.name === "EngineError") return e.message;
      throw e;
    }
    this.state = work;
    if (by && !this.isBot(by) && this.players.includes(by)) this.viewer = by;
    this.save();
    this.scheduleClock();
    this.scheduleBots();
    for (const f of this.listeners) f();
    return null;
  }

  // A computer player takes its turn after a short think, then the next one is scheduled.
  scheduleBots() {
    clearTimeout(this.botTimer);
    if (!this.bots.length || this.done) return;
    const waiting = this.engine.pending(this.state).filter((n) => this.isBot(n));
    if (!waiting.length) return;
    // (tests set lh_fast_bots so a whole game against the computer takes seconds, not minutes)
    const fast = typeof localStorage !== "undefined" && localStorage.getItem("lh_fast_bots");
    this.botTimer = setTimeout(() => this.botMove(waiting[0]), fast ? 25 : 650 + Math.random() * 600);
  }
  botMove(name) {
    if (this.done || !this.engine.pending(this.state).includes(name)) { this.scheduleBots(); return; }
    const work = clone(this.state);
    try { this.engine.autoplay(work, name, { rng: Math.random, now: Date.now(), local: true, bot: true }); }
    catch (e) { console.error("computer move failed", e); return; }
    this.state = work;
    this.save();
    this.scheduleClock();
    this.scheduleBots();
    for (const f of this.listeners) f();
  }

  // Play the current player's turn for them (the "skip" button in pass-and-play).
  autoplay() {
    const work = clone(this.state);
    try { this.engine.autoplay(work, this.engine.actor(this.state), { rng: Math.random, now: Date.now() }); }
    catch (e) { return e.message; }
    this.state = work;
    this.save();
    this.scheduleBots();
    for (const f of this.listeners) f();
    return null;
  }

  // Games with a clock (a turn timer) ask for a timeout call when their deadline passes; the server does this online.
  scheduleClock() {
    clearTimeout(this.clock);
    const dl = this.engine.deadline ? this.engine.deadline(this.state) : null;
    if (!dl) return;
    this.clock = setTimeout(() => this.tick(), Math.max(0, dl - Date.now()) + 25);
  }
  tick() {
    const work = clone(this.state);
    try { this.engine.reduce(work, { type: "timeout" }, { who: null, host: this.players[0], rng: Math.random, now: Date.now(), local: true }); } catch (_) { return; }
    this.state = work;
    this.save();
    this.scheduleClock();
    this.scheduleBots();
    for (const f of this.listeners) f();
  }
  dispose() { clearTimeout(this.clock); clearTimeout(this.botTimer); }

  onChange(fn) { this.listeners.push(fn); }
  save() { store.set(this.key, { players: this.players, bots: this.bots, options: this.options, state: this.state, at: Date.now() }); }
  clear() { store.del(this.key); }
}
