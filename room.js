// Room: one Durable Object per online table. It holds the game, runs the rules, and tells each player only what they
// are allowed to see. Players send intentions ("roll", "bid"), the room checks them against the rules and the turn, and
// every connected player is sent the new picture. Nobody's phone is the host of the game, so a player whose phone goes
// to sleep can come back to the same table, and a game never waits forever on someone who has dropped.
import { engines } from "./js/engines/index.js";
import { EngineError, clone, cleanName, sameName, botNames } from "./js/engines/core.js";

// Timings. The server can be started with FAST=1 (tests only) to make them short.
const TIMES = {
  ttl: 7 * 24 * 60 * 60 * 1000,   // a table is kept this long after its last move
  stale: 25000,                   // silent this long = the player's connection is dead
  awayAutoplay: 40000,            // a dropped player holding up the game gets played for after this
  lobbyGrace: 20000,              // a player who vanishes from the lobby is removed after this
  hostGrace: 12000,               // the host is replaced if they have been gone this long
  skipAnyone: 45000,              // any player may skip someone the game has waited on this long
  tick: 5000,
  botMin: 700, botSpread: 700,    // a computer player takes this long (plus up to the spread) before it moves
};
const FAST_TIMES = { ...TIMES, stale: 3000, awayAutoplay: 1500, lobbyGrace: 2500, hostGrace: 1500, skipAnyone: 2500, tick: 400, botMin: 60, botSpread: 60 };
// FAST=away (tests only): ordinary connection checks, but a player who has gone is dealt with quickly
const AWAY_TIMES = { ...TIMES, awayAutoplay: 4000, lobbyGrace: 6000, hostGrace: 4000, skipAnyone: 6000, tick: 1000, botMin: 150, botSpread: 100 };

const MAX_MSG = 300000;
const MAX_EPH = 150000;

const json = (o) => JSON.stringify(o);

// Durable Object values are limited in size, so the room is stored in pieces.
const CHUNK = 100000;
async function putBig(storage, key, obj, prevChunks) {
  const s = json(obj);
  const n = Math.max(1, Math.ceil(s.length / CHUNK));
  const entries = { [key + ":n"]: n };
  for (let i = 0; i < n; i++) entries[`${key}:${i}`] = s.slice(i * CHUNK, (i + 1) * CHUNK);
  await storage.put(entries);
  if (prevChunks && prevChunks > n) {
    const stale = [];
    for (let i = n; i < prevChunks; i++) stale.push(`${key}:${i}`);
    await storage.delete(stale);
  }
  return n;
}
async function getBig(storage, key) {
  const n = await storage.get(key + ":n");
  if (!n) return { value: null, chunks: 0 };
  const parts = await storage.get(Array.from({ length: n }, (_, i) => `${key}:${i}`));
  let s = "";
  for (let i = 0; i < n; i++) s += parts.get(`${key}:${i}`) || "";
  return { value: JSON.parse(s), chunks: n };
}

export class Room {
  constructor(state, env) {
    this.ctx = state;
    this.env = env;
    this.T = env.FAST === "1" ? FAST_TIMES : env.FAST === "away" ? AWAY_TIMES : TIMES;
    this.d = null;                 // persisted room
    this.chunks = 0;
    this.conns = new Map();        // lower-case name -> { ws, name, lastSeen, token }
    this.watchers = new Set();     // { ws, lastSeen }
    this.away = new Map();         // name -> when the game first started waiting on them while they were gone
    this.seenIds = [];             // recent action ids, so a retried action is never applied twice
    this.ctx.blockConcurrencyWhile(async () => {
      try {
        const { value, chunks } = await getBig(this.ctx.storage, "room");
        this.d = value; this.chunks = chunks;
      } catch (e) { console.error("room load failed", e); }
    });
  }

  // ── HTTP and WebSocket entry ───────────────────────────────────────────────────────────────────────────────────
  async fetch(request) {
    const url = new URL(request.url);
    if (url.pathname.endsWith("/info")) {
      const d = this.d;
      return new Response(json(d && !this.expired() ? {
        exists: true, game: d.game, phase: d.phase, host: d.host,
        players: d.roster.map((r) => ({ name: r.name, connected: this.isLive(r.name), ...(r.bot ? { bot: true } : {}) })),
      } : { exists: false }), { headers: { "Content-Type": "application/json", "Access-Control-Allow-Origin": "*" } });
    }
    if (request.headers.get("Upgrade") !== "websocket") return new Response("Expected a WebSocket.", { status: 426 });

    const q = url.searchParams;
    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    server.accept();
    try {
      await this.onConnect(server, {
        name: cleanName(q.get("name")),
        role: q.get("role") === "watch" ? "watch" : "play",
        create: q.get("create") === "1",
        game: String(q.get("game") || ""),
        code: String(q.get("code") || "").toUpperCase(),
        token: String(q.get("token") || "").slice(0, 64),
      });
    } catch (e) {
      console.error("connect failed", e);
      this.fatal(server, "server", "Something went wrong on the server. Try again.");
    }
    return new Response(null, { status: 101, webSocket: client });
  }

  expired() { return !this.d || Date.now() - (this.d.lastActive || 0) > this.T.ttl; }
  eng() { return this.d ? engines[this.d.game] : null; }

  send(ws, msg) { try { ws.send(json(msg)); } catch (_) { /* the socket is gone; its close handler cleans up */ } }
  fatal(ws, code, msg, extra = {}) {
    this.send(ws, { t: "err", code, msg, fatal: true, ...extra });
    try { ws.close(1000, code); } catch (_) {}
  }

  isBot(name) {
    const r = this.d && this.d.roster.find((x) => sameName(x.name, name));
    return !!(r && r.bot);
  }

  isLive(name) {
    if (this.isBot(name)) return true;             // a computer player is always at the table
    const c = this.conns.get(name.toLowerCase());
    return !!c && Date.now() - c.lastSeen < this.T.stale;
  }

  // The next free computer name (never one a person at the table already has).
  botName() { return botNames(1, this.d.roster.map((r) => r.name))[0]; }

  // ── Connecting ────────────────────────────────────────────────────────────────────────────────────────────────
  async onConnect(ws, p) {
    if (p.role === "watch") return this.attachWatcher(ws, p);

    if (!p.name) return this.fatal(ws, "bad_name", "Enter a name first.");
    if (p.name.startsWith("__")) return this.fatal(ws, "bad_name", "That name isn't allowed.");

    if (p.create) {
      if (this.d && !this.expired()) return this.fatal(ws, "code_taken", "That room code is taken; trying another.");
      if (!engines[p.game]) return this.fatal(ws, "bad_game", "That game isn't available online yet.");
      const eng = engines[p.game];
      const now = Date.now();
      this.d = {
        code: p.code, game: p.game, created: now, lastActive: now,
        host: p.name, phase: "lobby", roster: [], options: { ...(eng.defaults || {}) }, rev: 0, gs: null, resultSaved: false,
      };
    } else {
      if (!this.d || this.expired()) return this.fatal(ws, "no_room", "No room with that code. Check the letters and try again.");
      if (p.game && p.game !== this.d.game) return this.fatal(ws, "wrong_game", `That room is playing a different game.`, { game: this.d.game });
    }

    const d = this.d;
    const eng = this.eng();
    const key = p.name.toLowerCase();
    let seat = d.roster.find((r) => sameName(r.name, p.name));

    if (seat) {
      const old = this.conns.get(key);
      if (old && old.ws !== ws && Date.now() - old.lastSeen < this.T.stale && old.token && p.token && old.token !== p.token) {
        return this.fatal(ws, "name_taken", `${seat.name} is already at this table on another device.`);
      }
      if (old && old.ws !== ws) {
        this.send(old.ws, { t: "err", code: "replaced", msg: "Opened on another device.", fatal: true });
        try { old.ws.close(1000, "replaced"); } catch (_) {}
      }
    } else {
      if (d.phase !== "lobby") return this.fatal(ws, "in_progress", "That game has already started.", { canWatch: true });
      if (d.roster.length >= eng.meta.max) return this.fatal(ws, "full", "That table is full.");
      seat = { name: p.name, joined: Date.now() };
      d.roster.push(seat);
    }

    this.conns.set(key, { ws, name: seat.name, lastSeen: Date.now(), token: p.token });
    this.away.delete(seat.name);
    this.bindSocket(ws, { kind: "player", name: seat.name });
    delete seat.offlineSince;
    if (!d.roster.some((r) => sameName(r.name, d.host))) d.host = seat.name;
    this.ensureHost();
    d.lastActive = Date.now();

    await this.track(seat.name);
    await this.commit();
  }

  attachWatcher(ws, p) {
    if (!this.d || this.expired()) return this.fatal(ws, "no_room", "No room with that code.");
    const w = { ws, lastSeen: Date.now() };
    this.watchers.add(w);
    this.bindSocket(ws, { kind: "watch", w });
    this.send(ws, this.snapshot(null));
  }

  bindSocket(ws, who) {
    ws.addEventListener("message", (ev) => {
      this.onMessage(ws, who, ev).catch((e) => { console.error("message failed", e); this.send(ws, { t: "err", code: "server", msg: "Something went wrong." }); });
    });
    const gone = () => this.onGone(ws, who);
    ws.addEventListener("close", gone);
    ws.addEventListener("error", gone);
  }

  onGone(ws, who) {
    if (who.kind === "watch") { this.watchers.delete(who.w); return; }
    const key = who.name.toLowerCase();
    const c = this.conns.get(key);
    if (!c || c.ws !== ws) return;               // already replaced by a newer connection
    this.conns.delete(key);
    this.afterPresenceChange().catch((e) => console.error(e));
  }

  async afterPresenceChange() {
    if (!this.d) return;
    this.ensureHost();
    await this.commit();
  }

  // Remember when each seat went quiet, so brief drops (a phone switching apps) don't cost anyone their seat or the host role.
  markPresence(now = Date.now()) {
    for (const r of this.d.roster) {
      if (r.bot) continue;
      if (this.isLive(r.name)) delete r.offlineSince;
      else if (!r.offlineSince) r.offlineSince = now;
    }
  }

  ensureHost(now = Date.now()) {
    const d = this.d;
    if (!d.roster.length) return;
    this.markPresence(now);
    const host = d.roster.find((r) => sameName(r.name, d.host) && !r.bot);
    if (host && (this.isLive(host.name) || now - (host.offlineSince || now) < this.T.hostGrace)) return;
    const next = d.roster.find((r) => !r.bot && this.isLive(r.name));
    if (next) d.host = next.name;
  }

  // ── Messages ──────────────────────────────────────────────────────────────────────────────────────────────────
  async onMessage(ws, who, ev) {
    const raw = typeof ev.data === "string" ? ev.data : "";
    if (!raw || raw.length > MAX_MSG) return;
    let m;
    try { m = JSON.parse(raw); } catch (_) { return; }
    if (!m || typeof m.t !== "string") return;
    const now = Date.now();

    if (who.kind === "watch") { who.w.lastSeen = now; if (m.t === "ping") this.send(ws, { t: "pong", now }); return; }

    const c = this.conns.get(who.name.toLowerCase());
    if (!c || c.ws !== ws) return;
    const wasStale = now - c.lastSeen >= this.T.stale;
    c.lastSeen = now;
    if (m.t === "ping") { this.send(ws, { t: "pong", now }); if (wasStale) await this.afterPresenceChange(); return; }

    const d = this.d;
    if (!d) return;
    const eng = this.eng();
    const me = who.name;
    const isHost = sameName(d.host, me);

    switch (m.t) {
      case "act": {
        if (d.phase !== "play") return this.send(ws, { t: "err", code: "not_playing", msg: "The game isn't running.", id: m.id });
        if (m.id) {
          const k = me + ":" + m.id;
          if (this.seenIds.includes(k)) return;
          this.seenIds.push(k); if (this.seenIds.length > 80) this.seenIds.shift();
        }
        const work = clone(d.gs);
        try { eng.reduce(work, m.a, { who: me, host: d.host, rng: Math.random, now }); }
        catch (e) {
          if (e instanceof EngineError) return this.send(ws, { t: "err", code: e.code || "rule", msg: e.message, id: m.id });
          throw e;
        }
        d.gs = work;
        await this.afterMove();
        return;
      }

      case "start": {
        if (!isHost) return this.send(ws, { t: "err", code: "not_host", msg: "Only the host can start the game." });
        if (d.phase !== "lobby") return;
        d.roster = d.roster.filter((r) => r.bot || this.isLive(r.name));
        // Card games with a fixed number of seats: whoever is not here is played by the computer.
        if (eng.meta.fill) while (d.roster.length < eng.meta.fill) d.roster.push({ name: this.botName(), bot: true, joined: now });
        if (d.roster.length < (eng.meta.onlineMin || eng.meta.min)) {
          return this.send(ws, { t: "err", code: "rule", msg: `Need at least ${eng.meta.onlineMin || eng.meta.min} players to start.` });
        }
        // Some games (the card games) are handed their decks by the host's device when they start; the deck never goes out to players.
        const payload = eng.sanitizePayload ? eng.sanitizePayload(m.payload) : undefined;
        const bots = d.roster.filter((r) => r.bot).map((r) => r.name);
        try { d.gs = eng.init(d.roster.map((r) => r.name), { ...d.options, payload, bots }, { rng: Math.random, now }); }
        catch (e) { return this.send(ws, { t: "err", code: "rule", msg: e.message }); }
        d.phase = "play";
        d.resultSaved = false;
        this.botDue = 0;
        await this.afterMove(true);
        return;
      }

      case "addbot": {
        if (!isHost || d.phase !== "lobby" || !eng.meta.bots) return;
        if (d.roster.length >= eng.meta.max) return this.send(ws, { t: "err", code: "full", msg: "That table is full." });
        d.roster.push({ name: this.botName(), bot: true, joined: now });
        d.lastActive = now;
        await this.commit();
        return;
      }

      case "options": {
        if (!isHost || d.phase !== "lobby") return;
        d.options = eng.sanitize ? eng.sanitize({ ...d.options, ...(m.options || {}) }) : d.options;
        d.lastActive = now;
        await this.commit();
        return;
      }

      case "kick": {
        if (!isHost || d.phase !== "lobby") return;
        const target = d.roster.find((r) => sameName(r.name, String(m.name || "")));
        if (!target || sameName(target.name, me)) return;
        d.roster = d.roster.filter((r) => r !== target);
        const tc = this.conns.get(target.name.toLowerCase());
        if (tc) { this.send(tc.ws, { t: "err", code: "kicked", msg: "The host removed you from the table.", fatal: true }); try { tc.ws.close(1000, "kicked"); } catch (_) {} this.conns.delete(target.name.toLowerCase()); }
        await this.commit();
        return;
      }

      case "skip": {
        // The host (or, after a long wait, anyone) plays a move for someone who is away or not responding, so the table never stalls.
        if (d.phase !== "play") return;
        if (!isHost && now - (d.lastActive || now) < this.T.skipAnyone) {
          return this.send(ws, { t: "err", code: "not_host", msg: "Only the host can skip a player right away." });
        }
        const target = String(m.name || "");
        if (!eng.pending(d.gs).some((n) => sameName(n, target))) return this.send(ws, { t: "err", code: "rule", msg: `The game isn't waiting on ${target}.` });
        const name = eng.pending(d.gs).find((n) => sameName(n, target));
        const work = clone(d.gs);
        try { eng.autoplay(work, name, { rng: Math.random, now }); }
        catch (e) { return this.send(ws, { t: "err", code: "rule", msg: e.message }); }
        d.gs = work;
        await this.afterMove();
        return;
      }

      case "again": {
        if (!isHost || d.phase !== "done") return;
        d.phase = "lobby"; d.gs = null; d.resultSaved = false;
        d.roster = d.roster.filter((r) => r.bot || this.isLive(r.name));
        this.botDue = 0;
        await this.afterMove(true);
        return;
      }

      case "leave": {
        d.roster = d.roster.filter((r) => !sameName(r.name, me));
        this.conns.delete(me.toLowerCase());
        try { ws.close(1000, "left"); } catch (_) {}
        if (d.phase === "lobby") { this.ensureHost(); await this.commit(); }
        else {
          // their seat is played for them from now on
          this.away.set(me, 0);
          const seat = d.roster.find((r) => sameName(r.name, me));
          if (seat) seat.left = true;
          const changed = this.playAbsent(now);
          if (d.phase === "play" && eng.isDone(d.gs)) { d.phase = "done"; await this.saveResult(); }
          await this.afterMoveLeave(me, changed);
        }
        return;
      }

      case "eph": {
        // Short-lived messages (a drawing stroke, a pointer) are passed on to everyone else and never stored.
        if (d.phase !== "play" || raw.length > MAX_EPH) return;
        const out = json({ t: "eph", from: me, data: m.data });
        for (const cc of this.conns.values()) if (cc.ws !== ws) { try { cc.ws.send(out); } catch (_) {} }
        for (const w of this.watchers) { try { w.ws.send(out); } catch (_) {} }
        return;
      }
    }
  }

  // A player who leaves mid-game stays in the roster (their seat is played for them) unless the game is already over.
  async afterMoveLeave(name) {
    const d = this.d;
    if (d.phase === "done") d.roster = d.roster.filter((r) => !sameName(r.name, name));
    this.ensureHost();
    await this.commit();
  }

  async afterMove(force) {
    const d = this.d;
    d.lastActive = Date.now();
    const eng = this.eng();
    if (d.phase === "play" && eng.isDone(d.gs)) {
      d.phase = "done";
      await this.saveResult();
    }
    await this.commit(force);
  }

  // ── Out to everyone ───────────────────────────────────────────────────────────────────────────────────────────
  snapshot(forName) {
    const d = this.d;
    const eng = this.eng();
    return {
      t: "room",
      code: d.code, game: d.game, rev: d.rev, phase: d.phase, host: d.host, you: forName,
      now: Date.now(),
      roster: d.roster.map((r) => (r.bot ? { name: r.name, connected: true, bot: true } : { name: r.name, connected: this.isLive(r.name) })),
      options: d.options,
      min: eng.meta.onlineMin || eng.meta.min, max: eng.meta.max,
      view: d.gs ? eng.view(d.gs, forName) : null,
      actor: d.gs ? eng.actor(d.gs) : null,
      pending: d.gs ? eng.pending(d.gs) : [],
    };
  }

  // A game can ask the server to do something outside the table (for now: remember a winning custom card for good).
  async effects() {
    const gs = this.d && this.d.gs;
    if (!gs || !Array.isArray(gs.effects) || !gs.effects.length) return;
    const fx = gs.effects.splice(0);
    for (const e of fx) {
      try {
        if (e.type === "custom_card" && e.text) await this.global().fetch(`http://global/add?game=${encodeURIComponent(this.d.game)}&card=${encodeURIComponent(String(e.text).slice(0, 200))}`);
        else if (e.type === "gallery" && e.game) await this.global().fetch("http://global/gartic-save", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(e.game) });
      } catch (err) { console.error("effect failed", err); }
    }
  }

  async commit() {
    const d = this.d;
    await this.effects();
    d.rev++;
    this.markPresence();
    this.chunks = await putBig(this.ctx.storage, "room", d, this.chunks);
    for (const c of this.conns.values()) this.send(c.ws, this.snapshot(c.name));
    for (const w of this.watchers) this.send(w.ws, this.snapshot(null));
    const sig = `${d.phase}|${d.host}|${d.roster.filter((r) => !r.bot && this.isLive(r.name)).length}`;
    if (sig !== this.regSig) { this.regSig = sig; await this.registry(); }
    await this.schedule();
  }

  async schedule() {
    const d = this.d;
    if (!d) return;
    const now = Date.now();
    let at = (d.lastActive || now) + this.T.ttl;
    const live = this.conns.size > 0 || this.watchers.size > 0;
    if (live) at = Math.min(at, now + this.T.tick);
    else if (d.phase === "lobby") at = Math.min(at, now + this.T.lobbyGrace);
    const eng = this.eng();
    if (d.gs && d.phase === "play") {
      const dl = eng.deadline(d.gs);
      if (dl) at = Math.min(at, Math.max(dl, now + 250));
      if (!live && eng.pending(d.gs).some((n) => !this.isBot(n))) at = Math.min(at, now + this.T.awayAutoplay);
      if (this.botsPending().length) {
        if (!this.botDue) this.botDue = now + this.T.botMin + Math.random() * this.T.botSpread;
        at = Math.min(at, Math.max(this.botDue, now + 30));
      }
    }
    await this.ctx.storage.setAlarm(at);
  }

  // The tick: connection checks, the game's own clock, and playing for people who have dropped.
  async alarm() {
    const d = this.d;
    if (!d) return;
    const now = Date.now();
    if (now - (d.lastActive || 0) > this.T.ttl) {
      await this.ctx.storage.deleteAll();
      this.d = null; this.chunks = 0;
      return;
    }
    let changed = false;
    const eng = this.eng();

    // 1. connections that went silent
    for (const [key, c] of [...this.conns]) {
      if (now - c.lastSeen >= this.T.stale) { try { c.ws.close(1000, "stale"); } catch (_) {} this.conns.delete(key); changed = true; }
    }
    for (const w of [...this.watchers]) if (now - w.lastSeen >= this.T.stale * 2) { try { w.ws.close(1000, "stale"); } catch (_) {} this.watchers.delete(w); }

    // 2. lobby seats whose owners vanished
    this.markPresence(now);
    if (d.phase === "lobby") {
      const before = d.roster.length;
      d.roster = d.roster.filter((r) => r.bot || this.isLive(r.name) || now - (r.offlineSince || now) < this.T.lobbyGrace);
      if (!d.roster.some((r) => !r.bot)) d.roster = [];          // nobody but computers left: the table closes
      if (d.roster.length !== before) changed = true;
    }
    this.ensureHost(now);

    // 3. the game's own clock
    if (d.phase === "play") {
      const dl = eng.deadline(d.gs);
      if (dl && now >= dl) {
        const work = clone(d.gs);
        try { eng.reduce(work, { type: "timeout" }, { who: null, rng: Math.random, now }); d.gs = work; changed = true; }
        catch (e) { console.error("timeout failed", e); }
      }
      // 4. play for people the game is waiting on who are not here, and for the computers
      if (this.playAbsent(now)) changed = true;
      if (this.playBots(now)) changed = true;
      if (eng.isDone(d.gs)) { d.phase = "done"; await this.saveResult(); changed = true; }
    }

    if (changed) { d.lastActive = now; await this.commit(); }
    else { if (d.phase === "lobby") await this.registry(); await this.schedule(); }
  }

  // Computer players the game is waiting on right now.
  botsPending() {
    const d = this.d;
    if (!d || d.phase !== "play" || !d.gs) return [];
    const eng = this.eng();
    if (eng.isDone(d.gs)) return [];
    return eng.pending(d.gs).filter((n) => this.isBot(n));
  }

  // A computer plays one move once it has "thought" for a moment (so the table can follow what is happening).
  playBots(now) {
    const waiting = this.botsPending();
    if (!waiting.length) { this.botDue = 0; return false; }
    if (!this.botDue) { this.botDue = now + this.T.botMin + Math.random() * this.T.botSpread; return false; }
    if (now < this.botDue) return false;
    const d = this.d;
    const work = clone(d.gs);
    try { this.eng().autoplay(work, waiting[0], { rng: Math.random, now, bot: true }); d.gs = work; }
    catch (e) { console.error("computer move failed", e); this.botDue = now + 5000; return false; }
    this.botDue = 0;
    return true;
  }

  // Plays a move for each player the game is waiting on who has been gone long enough (or who left the table).
  playAbsent(now) {
    const d = this.d;
    const eng = this.eng();
    let changed = false;
    for (let guard = 0; guard < 12 && d.phase === "play" && !eng.isDone(d.gs); guard++) {
      const waiting = eng.pending(d.gs).filter((n) => !this.isLive(n) || (d.roster.find((r) => sameName(r.name, n)) || {}).left);
      for (const n of [...this.away.keys()]) if (!waiting.includes(n)) this.away.delete(n);
      let acted = false;
      for (const n of waiting) {
        if (!this.away.has(n)) this.away.set(n, now);
        if (now - this.away.get(n) >= this.T.awayAutoplay) {
          const work = clone(d.gs);
          try { eng.autoplay(work, n, { rng: Math.random, now }); d.gs = work; acted = true; changed = true; this.away.delete(n); break; }
          catch (e) { console.error("autoplay failed", e); this.away.delete(n); }
        }
      }
      if (!acted) break;
    }
    return changed;
  }

  // ── The wider world: the open-rooms list, "rejoin my game", the results history ───────────────────────────────
  global() { return this.env.GLOBAL_STORE.get(this.env.GLOBAL_STORE.idFromName("global")); }

  async registry() {
    const d = this.d;
    if (!d) return;
    try {
      const live = d.roster.filter((r) => !r.bot && this.isLive(r.name)).length;
      if (d.phase === "lobby" && live > 0) {
        await this.global().fetch("http://global/rooms-register", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: json({ code: d.code, host: d.host, playerCount: live, game: d.game, private: false, v: 2, lastPing: Date.now() }),
        });
      } else {
        await this.global().fetch("http://global/rooms-unregister", {
          method: "POST", headers: { "Content-Type": "application/json" }, body: json({ code: d.code }),
        });
      }
    } catch (e) { console.error("registry failed", e); }
  }

  async track(name) {
    try {
      await this.global().fetch("http://global/session-track", {
        method: "POST", headers: { "Content-Type": "application/json" },
        body: json({ name, code: this.d.code, game: this.d.game }),
      });
    } catch (e) { console.error("session track failed", e); }
  }

  async saveResult() {
    const d = this.d;
    if (d.resultSaved) return;
    d.resultSaved = true;
    try {
      const eng = this.eng();
      const rows = eng.standings ? eng.standings(d.gs) : null;
      if (rows && rows.length) {
        await this.global().fetch("http://global/results-save", {
          method: "POST", headers: { "Content-Type": "application/json" },
          body: json({ code: d.code, game: d.game, players: rows, at: Date.now() }),
        });
      }
    } catch (e) { console.error("result save failed", e); }
  }
}
