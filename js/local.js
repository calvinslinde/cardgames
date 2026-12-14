// A pass-and-play game: the same rules engine the online server uses, run right here on the one phone.
// The game is saved after every move, so closing the app (or the phone sleeping) never loses it.
import { clone } from "./engines/core.js";
import { store } from "./ui.js";

export class LocalGame {
  // `payload` is anything a game needs only to set itself up (the card decks); it lives in the state, not in the saved options.
  constructor(engine, players, options, key, payload) {
    this.engine = engine;
    this.players = players;
    this.options = options;
    this.key = key;
    this.state = engine.init(players, payload === undefined ? options : { ...options, payload }, { rng: Math.random, now: Date.now(), local: true });
    this.listeners = [];
    this.save();
    this.scheduleClock();
  }

  static resume(engine, key) {
    const saved = store.get(key, null);
    if (!saved || !saved.state || !saved.players) return null;
    const g = Object.create(LocalGame.prototype);
    Object.assign(g, { engine, players: saved.players, options: saved.options || {}, key, state: saved.state, listeners: [] });
    if (engine.isDone(g.state)) return null;
    g.scheduleClock();
    return g;
  }

  static peek(key) {
    const saved = store.get(key, null);
    return saved && saved.state ? saved : null;
  }

  get done() { return this.engine.isDone(this.state); }
  get actor() { return this.engine.actor(this.state); }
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
    this.save();
    this.scheduleClock();
    for (const f of this.listeners) f();
    return null;
  }

  // Play the current player's turn for them (the "skip" button in pass-and-play).
  autoplay() {
    const work = clone(this.state);
    try { this.engine.autoplay(work, this.engine.actor(this.state), { rng: Math.random, now: Date.now() }); }
    catch (e) { return e.message; }
    this.state = work;
    this.save();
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
    for (const f of this.listeners) f();
  }
  dispose() { clearTimeout(this.clock); }

  onChange(fn) { this.listeners.push(fn); }
  save() { store.set(this.key, { players: this.players, options: this.options, state: this.state, at: Date.now() }); }
  clear() { store.del(this.key); }
}
