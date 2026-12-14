// Cloudflare Worker — real-time WebSocket multiplayer + permanent custom card sync + gartic gallery + open room browser.
// Deploy: npx wrangler deploy
//
// Two kinds of online table live here:
//   /ws/v2/...  "Room": the server runs the game (see room.js and js/engines). Used by the games that have been rebuilt.
//   /ws/...     "RoomLobby": the older relay that just passes messages between phones. Used by the rest, for now.
import { Room } from "./room.js";
export { Room };

const CORS = {
  "Access-Control-Allow-Origin": "*",
  "Access-Control-Allow-Methods": "GET, POST, OPTIONS",
  "Access-Control-Allow-Headers": "Content-Type",
};

export default {
  async fetch(request, env) {
    const url = new URL(request.url);
    const path = url.pathname;

    if (request.method === "OPTIONS") {
      return new Response(null, { status: 204, headers: CORS });
    }

    // ── HTTP API (no WebSocket upgrade) ───────────────────────────────────────
    if (request.headers.get("Upgrade") !== "websocket") {
      const store = env.GLOBAL_STORE.get(env.GLOBAL_STORE.idFromName("global"));

      // ── Custom card sync ───────────────────────────────────────────────────
      if (path === "/sync/pull-all" && request.method === "GET") {
        try {
          const res  = await store.fetch("http://global/pull-all");
          const data = await res.text();
          return new Response(data, { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return json({ error: String(e) }, 500);
        }
      }

      if (path === "/sync/push" && request.method === "POST") {
        try {
          const body = await request.json();
          const res  = await store.fetch("http://global/push", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return json({ error: String(e) }, 500);
        }
      }

      // ── Is there a table with this code, and what is it playing? ───────────
      if (path === "/room/info" && request.method === "GET") {
        const code = (url.searchParams.get("code") || "").toUpperCase().trim();
        if (!/^[A-Z]{4}$/.test(code)) return json({ exists: false });
        try {
          const res = await env.ROOM.get(env.ROOM.idFromName(code)).fetch("https://room/info");
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return json({ exists: false });
        }
      }

      // ── Game history + cross-device rejoin ─────────────────────────────────
      if (path === "/results/list" && request.method === "GET") {
        try {
          const res = await store.fetch(`http://global/results-list?name=${encodeURIComponent(url.searchParams.get("name") || "")}&limit=${encodeURIComponent(url.searchParams.get("limit") || "50")}`);
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return new Response("[]", { headers: { ...CORS, "Content-Type": "application/json" } });
        }
      }

      if (path === "/session/lookup" && request.method === "GET") {
        try {
          const res = await store.fetch(`http://global/session-lookup?name=${encodeURIComponent(url.searchParams.get("name") || "")}`);
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return new Response("null", { headers: { ...CORS, "Content-Type": "application/json" } });
        }
      }

      // ── Gartic gallery ─────────────────────────────────────────────────────
      if (path === "/gartic/gallery" && request.method === "GET") {
        try {
          const res  = await store.fetch("http://global/gartic-gallery");
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return new Response("[]", { headers: { ...CORS, "Content-Type": "application/json" } });
        }
      }

      if (path === "/gartic/save" && request.method === "POST") {
        try {
          const body = await request.json();
          const res  = await store.fetch("http://global/gartic-save", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return json({ error: String(e) }, 500);
        }
      }

      // ── Shared Decks ───────────────────────────────────────────────────────
      if (path === "/decks/list" && request.method === "GET") {
        try {
          const res  = await store.fetch("http://global/decks-list");
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return new Response("[]", { headers: { ...CORS, "Content-Type": "application/json" } });
        }
      }

      if (path === "/decks/upload" && request.method === "POST") {
        try {
          const body = await request.json();
          const res  = await store.fetch("http://global/decks-upload", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return json({ error: String(e) }, 500);
        }
      }

      // ── Open room browser ──────────────────────────────────────────────────
      if (path === "/rooms/list" && request.method === "GET") {
        const game = url.searchParams.get("game") || "";
        try {
          const res  = await store.fetch(`http://global/rooms-list?game=${encodeURIComponent(game)}`);
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return new Response("[]", { headers: { ...CORS, "Content-Type": "application/json" } });
        }
      }

      if (path === "/rooms/register" && request.method === "POST") {
        try {
          const body = await request.json();
          const res  = await store.fetch("http://global/rooms-register", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return json({ error: String(e) }, 500);
        }
      }

      if (path === "/rooms/heartbeat" && request.method === "POST") {
        try {
          const body = await request.json();
          const res  = await store.fetch("http://global/rooms-heartbeat", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return json({ error: String(e) }, 500);
        }
      }

      if (path === "/rooms/unregister" && request.method === "POST") {
        try {
          const body = await request.json();
          const res  = await store.fetch("http://global/rooms-unregister", {
            method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body),
          });
          return new Response(await res.text(), { headers: { ...CORS, "Content-Type": "application/json" } });
        } catch (e) {
          return json({ error: String(e) }, 500);
        }
      }

      return new Response("Lake House Card Games — server active.", {
        status: 200, headers: { ...CORS, "Content-Type": "text/plain" }
      });
    }

    // ── WebSocket: server-run tables ──────────────────────────────────────────
    if (url.pathname.startsWith("/ws/v2/")) {
      const create = url.pathname.endsWith("/create");
      let code = (url.searchParams.get("code") || "").toUpperCase().trim();
      if (create) code = generateRoomCode();
      if (!/^[A-Z]{4}$/.test(code)) return new Response("Invalid room code.", { status: 400 });
      const u = new URL(request.url);
      u.searchParams.set("code", code);
      u.searchParams.set("create", create ? "1" : "0");
      return env.ROOM.get(env.ROOM.idFromName(code)).fetch(new Request(u.toString(), request));
    }

    // ── WebSocket multiplayer (older relay) ───────────────────────────────────
    if (url.pathname.startsWith("/ws/")) {
      let code = (url.searchParams.get("code") || "").toUpperCase().trim();
      const type = url.pathname.includes("create") ? "create" : "join";
      if (type === "create") {
        code = generateRoomCode();
        const newUrl = new URL(request.url);
        newUrl.searchParams.set("code", code);
        request = new Request(newUrl.toString(), request);
      }
      if (!code || (type === "join" && code.length !== 4)) {
        return new Response("Invalid room code.", { status: 400 });
      }
      const doId = env.ROOM_LOBBY.idFromName(code);
      return env.ROOM_LOBBY.get(doId).fetch(request);
    }

    return new Response("Not Found", { status: 404 });
  }
};

function json(data, status = 200) {
  return new Response(JSON.stringify(data), {
    status, headers: { ...CORS, "Content-Type": "application/json" }
  });
}

function generateRoomCode() {
  const chars = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
  let code = "";
  for (let i = 0; i < 4; i++) code += chars[Math.floor(Math.random() * chars.length)];
  return code;
}

// ── GlobalStore Durable Object ────────────────────────────────────────────────
export class GlobalStore {
  constructor(state) { this.state = state; }

  async fetch(request) {
    const url = new URL(request.url);

    // ── Custom card sync ───────────────────────────────────────────────────────
    if (url.pathname === "/pull-all") {
      const GAME_IDS = ["family","roasts","cam","cabin","rizz","wyr","flags","truths","catchphrase"];
      const result = {};
      for (const game of GAME_IDS) {
        const cards   = await this.state.storage.get(`cards_${game}`)   || [];
        const prompts = await this.state.storage.get(`prompts_${game}`) || [];
        result[game] = { cards, prompts };
      }
      return new Response(JSON.stringify(result), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/push" && request.method === "POST") {
      const { game, cards: newCards = [], prompts: newPrompts = [] } = await request.json();
      if (!game) return new Response("Missing game", { status: 400 });
      let ac = 0, ap = 0;
      if (newCards.length) {
        const ex = await this.state.storage.get(`cards_${game}`) || [];
        for (const c of newCards) { if (typeof c === "string" && c.trim() && !ex.includes(c)) { ex.push(c); ac++; } }
        if (ac) await this.state.storage.put(`cards_${game}`, ex);
      }
      if (newPrompts.length) {
        const ex = await this.state.storage.get(`prompts_${game}`) || [];
        const seen = new Set(ex.map(p => p.text));
        for (const p of newPrompts) { if (p?.text && !seen.has(p.text)) { ex.push(p); seen.add(p.text); ap++; } }
        if (ap) await this.state.storage.put(`prompts_${game}`, ex);
      }
      return new Response(JSON.stringify({ success: true, addedCards: ac, addedPrompts: ap }), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/get") {
      const game  = url.searchParams.get("game") || "cam";
      const cards = await this.state.storage.get(`cards_${game}`) || [];
      return new Response(JSON.stringify(cards), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/add") {
      const card = url.searchParams.get("card");
      const game = url.searchParams.get("game") || "cam";
      if (card?.trim()) {
        const key   = `cards_${game}`;
        const cards = await this.state.storage.get(key) || [];
        if (!cards.includes(card.trim())) { cards.push(card.trim()); await this.state.storage.put(key, cards); }
        return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } });
      }
      return new Response("Missing card", { status: 400 });
    }

    // ── Gartic gallery (UNLIMITED — no cap) ───────────────────────────────────
    // ── Permanent game results ────────────────────────────────────────────────
    // Stored under a "result:" prefix, one key per game, so the history grows
    // without ever rewriting a single huge value. Never expired.
    if (url.pathname === "/results-save" && request.method === "POST") {
      const rec = await request.json();
      if (!rec || !rec.code) return new Response("Missing result", { status: 400 });
      const at = rec.at || Date.now();
      // Zero-padded timestamp keeps storage.list() in chronological order.
      const key = `result:${String(at).padStart(15, "0")}:${rec.code}`;
      if (await this.state.storage.get(key)) {
        return new Response(JSON.stringify({ ok: true, duplicate: true }), { headers: { "Content-Type": "application/json" } });
      }
      await this.state.storage.put(key, { ...rec, at });
      return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/results-list") {
      const who   = (url.searchParams.get("name") || "").trim().toLowerCase();
      const limit = Math.min(parseInt(url.searchParams.get("limit") || "50", 10) || 50, 200);
      const map   = await this.state.storage.list({ prefix: "result:", reverse: true, limit: who ? 500 : limit });
      let out = [...map.values()];
      if (who) {
        out = out.filter(r => Array.isArray(r.players) &&
          r.players.some(p => String(p && p.name != null ? p.name : p).trim().toLowerCase() === who));
        out = out.slice(0, limit);
      }
      return new Response(JSON.stringify(out), { headers: { "Content-Type": "application/json" } });
    }

    // ── Cross-device rejoin index: name -> the room that player is in ─────────
    if (url.pathname === "/session-track" && request.method === "POST") {
      const { name, code, game } = await request.json();
      if (!name || !code) return new Response("Missing", { status: 400 });
      await this.state.storage.put(`active:${String(name).trim().toLowerCase()}`, {
        name, code, game: game || "", at: Date.now()
      });
      return new Response(JSON.stringify({ ok: true }), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/session-lookup") {
      const who = (url.searchParams.get("name") || "").trim().toLowerCase();
      const rec = who ? await this.state.storage.get(`active:${who}`) : null;
      const fresh = rec && (Date.now() - (rec.at || 0)) < ROOM_STATE_TTL_MS;
      return new Response(JSON.stringify(fresh ? rec : null), { headers: { "Content-Type": "application/json" } });
    }

    // The doodle gallery. One value in storage can't be bigger than 2 MB, and a finished game with a dozen drawings can be, so
    // each game is stored as a small "meta" record plus one record per chain. Games saved before this (one big list under
    // "gartic_games") are still read, after the newer ones.
    if (url.pathname === "/gartic-gallery") {
      const limit = Math.min(parseInt(url.searchParams.get("limit") || "40", 10) || 40, 100);
      const metas = await this.state.storage.list({ prefix: "gmeta:", reverse: true, limit });
      const fresh = [];
      for (const [key, meta] of metas) {
        const gk = key.slice("gmeta:".length);
        const keys = Array.from({ length: meta.chainCount || 0 }, (_, i) => `gchain:${gk}:${i}`);
        const got = keys.length ? await this.state.storage.get(keys) : new Map();
        fresh.push({ ...meta, chains: keys.map((k) => got.get(k) || []) });
      }
      let games = fresh;
      if (fresh.length < limit) {
        const old = await this.state.storage.get("gartic_games") || [];
        games = fresh.concat(old.slice(0, limit - fresh.length));
      }
      return new Response(JSON.stringify(games), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/gartic-save" && request.method === "POST") {
      const game = await request.json();
      if (!game?.id || !Array.isArray(game.chains)) return new Response("Missing id", { status: 400 });
      const at = Date.parse(game.date) || Date.now();
      const gk = `${String(at).padStart(15, "0")}-${String(game.id).replace(/[^a-z0-9]/gi, "").slice(0, 12)}`;
      if (await this.state.storage.get(`gmeta:${gk}`)) return new Response(JSON.stringify({ success: true, duplicate: true }), { headers: { "Content-Type": "application/json" } });
      const { chains, ...meta } = game;
      const puts = { [`gmeta:${gk}`]: { ...meta, chainCount: chains.length } };
      chains.forEach((c, i) => { puts[`gchain:${gk}:${i}`] = c; });
      await this.state.storage.put(puts);
      return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } });
    }

    // ── Shared Decks ──────────────────────────────────────────────────────────
    if (url.pathname === "/decks-list") {
      const decks = await this.state.storage.get("shared_decks") || [];
      return new Response(JSON.stringify(decks), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/decks-upload" && request.method === "POST") {
      try {
        const deck = await request.json();
        if (deck && deck.gameId && deck.name) {
          const decks = await this.state.storage.get("shared_decks") || [];
          const clean = decks.filter(d => d.id !== deck.id && !(d.name === deck.name && d.gameId === deck.gameId));
          clean.push(deck);
          await this.state.storage.put("shared_decks", clean);
          return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } });
        }
      } catch (e) {}
      return new Response(JSON.stringify({ error: "Failed to save shared deck" }), { status: 500, headers: { "Content-Type": "application/json" } });
    }

    // ── Open room browser ─────────────────────────────────────────────────────
    // Rooms stored as: { code, host, playerCount, game, private, lastPing }
    // Stale = lastPing older than 12 seconds

    if (url.pathname === "/rooms-list") {
      const gameFilter = url.searchParams.get("game") || "";
      const now   = Date.now();
      const rooms = await this.state.storage.get("open_rooms") || [];
      const live  = rooms.filter(r => (now - r.lastPing) < 12000 && (!gameFilter || r.game === gameFilter));
      return new Response(JSON.stringify(live), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/rooms-register" && request.method === "POST") {
      const room  = await request.json();
      const rooms = await this.state.storage.get("open_rooms") || [];
      // Remove stale + any existing with same code
      const now    = Date.now();
      const clean  = rooms.filter(r => r.code !== room.code && (now - r.lastPing) < 12000);
      clean.push({ ...room, lastPing: now });
      await this.state.storage.put("open_rooms", clean);
      return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/rooms-heartbeat" && request.method === "POST") {
      const { code, playerCount } = await request.json();
      const rooms = await this.state.storage.get("open_rooms") || [];
      const now   = Date.now();
      const idx   = rooms.findIndex(r => r.code === code);
      if (idx !== -1) { rooms[idx].lastPing = now; rooms[idx].playerCount = playerCount || rooms[idx].playerCount; }
      await this.state.storage.put("open_rooms", rooms);
      return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } });
    }

    if (url.pathname === "/rooms-unregister" && request.method === "POST") {
      const { code } = await request.json();
      const rooms = await this.state.storage.get("open_rooms") || [];
      await this.state.storage.put("open_rooms", rooms.filter(r => r.code !== code));
      return new Response(JSON.stringify({ success: true }), { headers: { "Content-Type": "application/json" } });
    }

    return new Response("Not Found", { status: 404 });
  }
}

// ── RoomLobby Durable Object ──────────────────────────────────────────────────
// How long a room's last known state is kept after everyone has gone.
// Previously state lived only in Durable Object memory, so once the last
// socket closed the DO was evicted and the game was unrecoverable.
// Pull a small {name, score} list out of whatever shape a game uses, so a
// permanently-stored result never carries drawings or other bulky state.
function summarisePlayers(state) {
  if (!state || typeof state !== "object") return [];
  const out = [];
  const src = Array.isArray(state.players) ? state.players : [];
  src.forEach((p, i) => {
    if (p == null) return;
    if (typeof p === "string") {
      // Parallel score arrays used by the dice games.
      let score = null;
      if (Array.isArray(state.states) && state.states[i] && typeof state.states[i].total === "number") score = state.states[i].total;
      else if (state.scores && typeof state.scores === "object" && !Array.isArray(state.scores) && typeof state.scores[p] === "number") score = state.scores[p];
      else if (Array.isArray(state.scores) && typeof state.scores[i] === "number") score = state.scores[i];
      out.push(score == null ? { name: p } : { name: p, score });
    } else if (typeof p === "object") {
      const rec = { name: String(p.name != null ? p.name : "") };
      if (typeof p.score === "number") rec.score = p.score;
      else if (typeof p.sus === "number") rec.score = p.sus;
      else if (typeof p.total === "number") rec.score = p.total;
      out.push(rec);
    }
  });
  return out.slice(0, 24);
}

const ROOM_STATE_TTL_MS = 7 * 24 * 60 * 60 * 1000; // 7 days — long enough to come back from a crash, a dead battery or a new phone

export class RoomLobby {
  constructor(state, env) {
    this.state = state;
    this.env = env;
    this.sessions = new Map();
    this.lastState = null;
    this.lastStateSender = null;
    // Rehydrate from durable storage before serving anything, so a room that
    // emptied out (or a DO that was evicted) can still replay its game.
    this.state.blockConcurrencyWhile(async () => {
      try {
        const saved = await this.state.storage.get("lastState");
        if (saved && saved.action && (Date.now() - (saved.at || 0)) < ROOM_STATE_TTL_MS) {
          this.lastState = saved.action;
          this.lastStateSender = saved.sender || null;
        }
      } catch (e) { console.error("DO: state rehydrate failed:", e); }
    });
  }

  // Fires ROOM_STATE_TTL_MS after the last state write; clears the stale room.
  async alarm() {
    try { await this.state.storage.deleteAll(); } catch (e) { console.error("DO: alarm cleanup failed:", e); }
    this.lastState = null;
    this.lastStateSender = null;
  }

  async fetch(request) {
    const url  = new URL(request.url);
    const code = url.searchParams.get("code") || generateRoomCode();
    const name = url.searchParams.get("name") || "Guest";
    const game = url.searchParams.get("game") || "cam";
    const type = url.pathname.includes("create") ? "create" : "join";

    const pair = new WebSocketPair();
    const [client, server] = Object.values(pair);
    await this.handleSession(server, code, name, game, type);
    return new Response(null, { status: 101, webSocket: client });
  }

  async handleSession(ws, code, name, game, type) {
    ws.accept();
    this.sessions.set(ws, { name });

    // Index this player so any device can find the room again by name alone.
    // Doing it here covers every game at once — no per-game wiring needed.
    if (name && !name.startsWith("__")) {
      try {
        const gid = this.env.GLOBAL_STORE.idFromName("global");
        // Awaited on purpose: an un-awaited subrequest can be cancelled when the
        // handler returns, silently losing the index this feature depends on.
        await this.env.GLOBAL_STORE.get(gid).fetch("http://global/session-track", {
          method: "POST",
          headers: { "Content-Type": "application/json" },
          body: JSON.stringify({ name, code, game })
        });
      } catch (e) { console.error("DO: session track failed:", e); }
    }

    let customCards = [];
    try {
      const id    = this.env.GLOBAL_STORE.idFromName("global");
      const store = this.env.GLOBAL_STORE.get(id);
      const res   = await store.fetch(`http://global/get?game=${encodeURIComponent(game)}`);
      customCards = await res.json();
    } catch (e) { console.error("DO: GlobalStore fetch failed:", e); }

    if (type === "create") {
      ws.send(JSON.stringify({ type: "created", code, players: [name], customCards }));
    } else {
      const playerNames = [];
      this.sessions.forEach(s => {
        if (!s.name.startsWith("__")) {
          playerNames.push(s.name);
        }
      });
      this.broadcast(JSON.stringify({ type: "player_joined", code, name, players: playerNames, customCards }));
    }

    // PLAYBACK: Play back the last cached state relay if it exists
    if (this.lastState) {
      ws.send(JSON.stringify({
        type: "relay",
        sender: this.lastStateSender || "Host",
        action: this.lastState
      }));
    }

    ws.addEventListener("message", async (msg) => {
      try {
        const data = JSON.parse(msg.data);
        if (data.type !== "relay") return;

        if (data.action?.type === "ADD_CUSTOM_CARD") {
          const cardText = data.action.card;
          if (cardText?.trim()) {
            try {
              const id    = this.env.GLOBAL_STORE.idFromName("global");
              const store = this.env.GLOBAL_STORE.get(id);
              await store.fetch(`http://global/add?game=${encodeURIComponent(game)}&card=${encodeURIComponent(cardText.trim())}`);
            } catch (e) { console.error("DO: Failed to save custom card:", e); }
          }
        }

        // CACHE state relays:
        if (data.action && (data.action.state || data.action.type?.startsWith("QUIPLASH") || data.action.type === "start_game" || data.action.type === "start_round" || data.action.type === "state_update" || data.action.type === "STATE_SYNC")) {
          this.lastState = data.action;
          this.lastStateSender = data.sender || name;
          // Persist so the game survives everyone disconnecting, and push the
          // expiry out on every update.
          try {
            await this.state.storage.put("lastState", {
              action: this.lastState,
              sender: this.lastStateSender,
              at: Date.now()
            });
            await this.state.storage.setAlarm(Date.now() + ROOM_STATE_TTL_MS);
          } catch (e) { console.error("DO: state persist failed:", e); }
        }

        // A game finishing is visible right here, for every game at once, so
        // results are archived centrally instead of in 15 client code paths.
        const aType  = String(data.action?.type || "");
        const aPhase = data.action?.state?.phase;
        const isStart = /start_game|START|_NEXT_ROUND/i.test(aType);
        if (isStart) this.resultSaved = false;
        const terminal = /game_?over/i.test(aType) ||
          ["done", "gameover", "game_over", "over", "final"].includes(String(aPhase || "").toLowerCase());
        if (terminal && !this.resultSaved) {
          this.resultSaved = true;
          const players = summarisePlayers(data.action?.state);
          if (players.length) {
            try {
              const gid = this.env.GLOBAL_STORE.idFromName("global");
              // Awaited: dropping this write would silently lose a permanent result.
              await this.env.GLOBAL_STORE.get(gid).fetch("http://global/results-save", {
                method: "POST",
                headers: { "Content-Type": "application/json" },
                body: JSON.stringify({ code, game, players, at: Date.now() })
              });
            } catch (e) { console.error("DO: result save failed:", e); }
          }
        }

        const payload = JSON.stringify({ type: "relay", sender: data.sender || name, action: data.action });
        this.broadcast(payload, ws);
      } catch (err) { console.error("DO: Message parse error:", err); }
    });

    const onClose = () => {
      this.sessions.delete(ws);
      if (this.sessions.size > 0) {
        const remaining = [];
        this.sessions.forEach(s => {
          if (!s.name.startsWith("__")) {
            remaining.push(s.name);
          }
        });
        this.broadcast(JSON.stringify({ type: "player_left", name, players: remaining }));
      }
    };
    ws.addEventListener("close", onClose);
    ws.addEventListener("error", onClose);
  }

  broadcast(message, excludeWs = null) {
    this.sessions.forEach((session, ws) => {
      if (ws !== excludeWs) {
        try { ws.send(message); } catch (e) { this.sessions.delete(ws); }
      }
    });
  }
}
