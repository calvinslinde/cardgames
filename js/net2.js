// The browser side of a server-run table (see room.js).
//
// The server owns the game; this just keeps a connection to it alive. If the phone sleeps, the Wi-Fi blips, or the app is
// switched away from, the connection comes back by itself and the server hands over the table as it now stands, so
// nobody is thrown out of a game.
import { WS_BASE, HTTP_BASE } from "./ui.js";

const rand = (n) => Array.from({ length: n }, () => "abcdefghjkmnpqrstuvwxyz23456789"[Math.floor(Math.random() * 31)]).join("");

// One id per device, so a table can tell "the same phone coming back" from "someone else using my name".
export function deviceToken() {
  try {
    let t = localStorage.getItem("lakehouse.device");
    if (!t) { t = rand(20); localStorage.setItem("lakehouse.device", t); }
    return t;
  } catch (_) { return rand(20); }
}

const PING_MS = 8000;
const DEAD_MS = 22000;

export class RoomClient {
  constructor({ game, name, code = "", create = false, role = "play" }) {
    this.game = game; this.name = name; this.code = (code || "").toUpperCase();
    this.create = create; this.role = role;
    this.snap = null;
    this.status = "connecting";           // connecting | open | reconnecting | closed
    this.fatal = null;
    this.listeners = {};
    this.attempt = 0;
    this.createTries = 0;
    this.closedByUs = false;
    this.lastMsg = 0;
    this.everOpen = false;
    this._onVisible = () => this.wake();
    document.addEventListener("visibilitychange", this._onVisible);
    window.addEventListener("online", this._onVisible);
    window.addEventListener("pageshow", this._onVisible);
  }

  on(ev, fn) { (this.listeners[ev] = this.listeners[ev] || []).push(fn); return this; }
  emit(ev, arg) { for (const f of this.listeners[ev] || []) { try { f(arg); } catch (e) { console.error(e); } } }
  setStatus(s) { if (this.status !== s) { this.status = s; this.emit("status", s); } }

  connect() {
    if (this.closedByUs) return this;
    this.setStatus(this.everOpen ? "reconnecting" : "connecting");
    const joining = !(this.create && !this.code);
    const q = new URLSearchParams({ name: this.name, game: this.game, token: deviceToken() });
    if (joining) q.set("code", this.code);
    if (this.role === "watch") q.set("role", "watch");
    let ws;
    try { ws = new WebSocket(`${WS_BASE}/ws/v2/${joining ? "join" : "create"}?${q}`); }
    catch (e) { this.scheduleReconnect(); return this; }
    this.ws = ws;
    this.lastMsg = Date.now();
    ws.onopen = () => { this.attempt = 0; this.startPing(); };
    ws.onmessage = (ev) => {
      this.lastMsg = Date.now();
      let m; try { m = JSON.parse(ev.data); } catch (_) { return; }
      if (m.t === "room") {
        this.code = m.code; this.create = false; this.createTries = 0;
        this.snap = m; this.everOpen = true;
        this.setStatus("open");
        this.emit("room", m);
      } else if (m.t === "err") {
        if (m.fatal) this.onFatal(m); else this.emit("err", m);
      } else if (m.t === "eph") this.emit("eph", m);
    };
    ws.onclose = () => {
      this.stopPing();
      if (ws !== this.ws) return;
      if (this.closedByUs || this.fatal) return;
      this.scheduleReconnect();
    };
    ws.onerror = () => { /* onclose follows */ };
    return this;
  }

  onFatal(m) {
    // Two new tables picked the same code at the same moment: just try again with a fresh one.
    if (m.code === "code_taken" && this.create && this.createTries < 6) { this.createTries++; this.code = ""; this.reopen(); return; }
    this.fatal = m;
    this.closedByUs = true;
    this.stopPing();
    this.setStatus("closed");
    this.emit("fatal", m);
  }

  reopen() { this.stopPing(); try { this.ws.onclose = null; this.ws.close(); } catch (_) {} this.connect(); }

  scheduleReconnect() {
    if (this.closedByUs) return;
    this.setStatus(this.everOpen ? "reconnecting" : "connecting");
    // Never got in at all after several tries: the server is unreachable.
    if (!this.everOpen && this.attempt >= 4) {
      this.onFatal({ code: "offline", msg: "Can't reach the game server. Check your connection and try again.", fatal: true });
      return;
    }
    const delay = Math.min(300 * Math.pow(2, this.attempt), 4000);
    this.attempt++;
    clearTimeout(this.retryTimer);
    this.retryTimer = setTimeout(() => this.connect(), delay);
  }

  // The app came back to the front or the network returned: don't wait for the next retry.
  wake() {
    if (this.closedByUs || document.visibilityState === "hidden") return;
    const open = this.ws && this.ws.readyState === 1;
    if (!open) { clearTimeout(this.retryTimer); this.attempt = 0; this.connect(); return; }
    this.send({ t: "ping" });
    const sentAt = Date.now();
    setTimeout(() => { if (!this.closedByUs && this.lastMsg < sentAt && this.ws) { try { this.ws.close(); } catch (_) {} } }, 4000);
  }

  startPing() {
    this.stopPing();
    this.pinger = setInterval(() => {
      if (!this.ws || this.ws.readyState !== 1) return;
      if (Date.now() - this.lastMsg > DEAD_MS) { try { this.ws.close(); } catch (_) {} return; }
      this.send({ t: "ping" });
    }, PING_MS);
  }
  stopPing() { clearInterval(this.pinger); }

  get open() { return !!this.ws && this.ws.readyState === 1; }

  send(m) {
    if (!this.open) return false;
    try { this.ws.send(JSON.stringify(m)); return true; } catch (_) { return false; }
  }

  act(a) { return this.send({ t: "act", id: rand(8), a }); }
  start(payload) { return this.send(payload === undefined ? { t: "start" } : { t: "start", payload }); }
  setOptions(options) { return this.send({ t: "options", options }); }
  skip(name) { return this.send({ t: "skip", name }); }
  kick(name) { return this.send({ t: "kick", name }); }
  addBot() { return this.send({ t: "addbot" }); }
  again() { return this.send({ t: "again" }); }
  eph(data) { return this.send({ t: "eph", data }); }

  leave() { this.send({ t: "leave" }); this.close(); }

  close() {
    this.closedByUs = true;
    clearTimeout(this.retryTimer);
    this.stopPing();
    document.removeEventListener("visibilitychange", this._onVisible);
    window.removeEventListener("online", this._onVisible);
    window.removeEventListener("pageshow", this._onVisible);
    try { if (this.ws) { this.ws.onclose = null; this.ws.close(); } } catch (_) {}
    this.setStatus("closed");
  }
}

// Open tables of one game, for the "Browse rooms" list.
export async function listRooms(game) {
  const res = await fetch(`${HTTP_BASE}/rooms/list?game=${encodeURIComponent(game)}`, { signal: AbortSignal.timeout(6000) });
  const rows = await res.json();
  return rows.filter((r) => !r.private);
}

export async function roomInfo(code) {
  const res = await fetch(`${HTTP_BASE}/room/info?code=${encodeURIComponent(code)}`, { signal: AbortSignal.timeout(6000) });
  return res.json();
}
