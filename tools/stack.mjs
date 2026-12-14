// Starts the real worker (wrangler dev) for node tests and gives a tiny WebSocket client for talking to a room.
import { spawn, execSync } from 'node:child_process';
import net from 'node:net';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import WebSocket from 'ws';

const ROOT = path.dirname(path.dirname(fileURLToPath(import.meta.url)));
export const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

export function freePort() {
  return new Promise((res) => { const s = net.createServer(); s.listen(0, '127.0.0.1', () => { const p = s.address().port; s.close(() => res(p)); }); });
}

export async function startWorker({ fast = true } = {}) {
  const port = await freePort();
  const win = process.platform === 'win32';
  const args = ['wrangler', 'dev', '--port', String(port), '--inspector-port', String(await freePort()), '--persist-to', `.wr_state_${port}`, '--ip', '127.0.0.1'];
  if (fast) args.push('--var', 'FAST:1');
  const proc = spawn(win ? 'npx.cmd' : 'npx', args, { cwd: ROOT, stdio: ['ignore', 'pipe', 'pipe'], shell: win });
  let log = '';
  proc.stdout.on('data', (d) => { log += d; }); proc.stderr.on('data', (d) => { log += d; });
  const http = `http://127.0.0.1:${port}`;
  const t0 = Date.now();
  for (;;) {
    try { const r = await fetch(http + '/'); if (r.ok) break; } catch (_) {}
    if (Date.now() - t0 > 90000) { proc.kill(); throw new Error('wrangler dev did not start:\n' + log.slice(-2000)); }
    await sleep(400);
  }
  return {
    port, http, ws: `ws://127.0.0.1:${port}`, log: () => log,
    stop() { try { if (win) execSync(`taskkill /F /T /PID ${proc.pid}`, { stdio: 'ignore' }); else proc.kill(); } catch (_) {} },
    async json(p) { return (await fetch(http + p)).json(); },
  };
}

let idc = 0;
export class Client {
  constructor(stack, opt) {
    this.stack = stack; this.opt = opt; this.snap = null; this.errs = []; this.msgs = []; this.ephs = []; this.fatal = null; this.closed = false;
    this.name = opt.name; this.history = [];
  }
  url() {
    const o = this.opt;
    const q = new URLSearchParams({ name: o.name || '', game: o.game || '' });
    if (o.code) q.set('code', o.code);
    if (o.token) q.set('token', o.token);
    if (o.role) q.set('role', o.role);
    return `${this.stack.ws}/ws/v2/${o.create ? 'create' : 'join'}?${q}`;
  }
  async open(wait = true) {
    this.ws = new WebSocket(this.url());
    this.ws.on('message', (d) => {
      const m = JSON.parse(String(d));
      this.msgs.push(m);
      if (m.t === 'room') { this.snap = m; this.history.push(m); this.code = m.code; }
      else if (m.t === 'err') { this.errs.push(m); if (m.fatal) this.fatal = m; }
      else if (m.t === 'eph') this.ephs.push(m);
    });
    this.ws.on('close', () => { this.closed = true; clearInterval(this.pinger); });
    // a real client pings every few seconds; the test server (FAST=1) expects a sign of life about every 3 seconds
    this.pinger = setInterval(() => { if (!this.muted && this.ws.readyState === 1) this.ws.send('{"t":"ping"}'); }, 800);
    this.ws.on('error', () => {});
    await new Promise((res, rej) => { this.ws.on('open', res); this.ws.on('error', rej); });
    if (wait) await this.until((s) => !!s, 6000, true);
    return this;
  }
  send(m) { this.ws.send(JSON.stringify(m)); }
  act(a, id) { const i = id || ('a' + (++idc)); this.send({ t: 'act', id: i, a }); return i; }
  async until(pred, ms = 6000, orFatal = false) {
    const t0 = Date.now();
    for (;;) {
      if (this.snap && pred(this.snap)) return this.snap;
      if (orFatal && this.fatal) return null;
      if (Date.now() - t0 > ms) throw new Error(`${this.name}: timed out waiting; last=${JSON.stringify(this.snap && { phase: this.snap.phase, actor: this.snap.actor, rev: this.snap.rev })} errs=${JSON.stringify(this.errs.slice(-2))}`);
      await sleep(25);
    }
  }
  async nextErr(ms = 3000) {
    const n = this.errs.length; const t0 = Date.now();
    while (this.errs.length === n) { if (Date.now() - t0 > ms) throw new Error(this.name + ': no error came'); await sleep(20); }
    return this.errs[this.errs.length - 1];
  }
  mute() { this.muted = true; }
  close() { clearInterval(this.pinger); try { this.ws.close(); } catch (_) {} }
  kill() { clearInterval(this.pinger); try { this.ws.terminate(); } catch (_) {} }
}
