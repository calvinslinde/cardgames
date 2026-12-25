# Shared test harness for the Lake House games (runs on the desktop with `py -3.11`).
import sys
try: sys.stdout.reconfigure(encoding='utf-8')
except Exception: pass
#
#   with Stack() as stack:                  # starts the real worker (wrangler dev) and a static file server
#       with Browsers(stack) as b:          # one Chromium, muted
#           a = b.player('Ann'); c = b.player('Bo')   # each player is its own browser context (own storage)
#
# The real relay (worker.js, Durable Objects) runs locally through wrangler dev, so tests exercise the same code
# that runs in production. Sound is muted in every page. Service workers are blocked so a test never sees a
# stale cached file.
import os, socket, subprocess, sys, threading, time, urllib.request, json, functools
from http.server import ThreadingHTTPServer, SimpleHTTPRequestHandler

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
OUT = os.path.join(ROOT, 'tools', 'out')
os.makedirs(OUT, exist_ok=True)


import re
# index.html clears old caches once per release and reloads; tests pre-set the marker so they never hit that reload.
CLEARED_V = (re.search(r'var V="([^"]+)"', open(os.path.join(ROOT, 'index.html'), encoding='utf-8').read()) or [None, '0'])[1]


def free_port():
    s = socket.socket(); s.bind(('127.0.0.1', 0)); p = s.getsockname()[1]; s.close(); return p


class QuietHandler(SimpleHTTPRequestHandler):
    def log_message(self, *a): pass
    def end_headers(self):
        self.send_header('Cache-Control', 'no-store')
        super().end_headers()


class Stack:
    """The worker on 127.0.0.1:<wport> and the static client on 127.0.0.1:<sport>."""
    def __init__(self, with_worker=True, fast=None):
        self.with_worker = with_worker; self.fast = fast      # fast='away': a player who has gone is dealt with in seconds, not minutes
        self.wport = free_port(); self.sport = free_port()
        self.proc = None; self.httpd = None
        self.state_dir = os.path.join(ROOT, '.wr_state_' + str(self.wport))

    @property
    def base(self): return f'http://127.0.0.1:{self.sport}/'
    @property
    def server_host(self): return f'127.0.0.1:{self.wport}'
    @property
    def http(self): return f'http://127.0.0.1:{self.wport}'
    @property
    def ws(self): return f'ws://127.0.0.1:{self.wport}'

    def __enter__(self):
        handler = functools.partial(QuietHandler, directory=ROOT)
        self.httpd = ThreadingHTTPServer(('127.0.0.1', self.sport), handler)
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()
        if self.with_worker:
            logf = open(os.path.join(OUT, 'wrangler.log'), 'w')
            npx = 'npx.cmd' if os.name == 'nt' else 'npx'
            self.proc = subprocess.Popen(
                [npx, 'wrangler', 'dev', '--port', str(self.wport), '--inspector-port', str(free_port()),
                 '--persist-to', self.state_dir, '--ip', '127.0.0.1'] + (['--var', f'FAST:{self.fast}'] if self.fast else []),
                cwd=ROOT, stdout=logf, stderr=subprocess.STDOUT)
            t0 = time.time()
            while time.time() - t0 < 90:
                try:
                    urllib.request.urlopen(self.http + '/', timeout=2).read(); break
                except Exception:
                    time.sleep(0.5)
            else:
                self.close(); raise RuntimeError('wrangler dev did not start; see tools/out/wrangler.log')
        return self

    def close(self):
        if self.proc:
            try:
                if os.name == 'nt':
                    subprocess.run(['taskkill', '/F', '/T', '/PID', str(self.proc.pid)], capture_output=True)
                else:
                    self.proc.terminate()
            except Exception:
                pass
            self.proc = None
        if self.httpd:
            self.httpd.shutdown(); self.httpd = None
        try:
            import shutil; shutil.rmtree(self.state_dir, ignore_errors=True)
        except Exception:
            pass

    def __exit__(self, *a): self.close()

    def get(self, path):
        return json.loads(urllib.request.urlopen(self.http + path, timeout=10).read())


class Player:
    def __init__(self, page, name, ctx):
        self.page = page; self.name = name; self.ctx = ctx
        self.errors = []
        page.on('pageerror', lambda e: self.errors.append('pageerror: ' + str(e)))
        page.on('console', lambda m: self.errors.append('console.error: ' + m.text) if m.type == 'error' else None)

    # -- small helpers the tests share --
    def text(self): return self.page.inner_text('body')
    def has(self, s): return s in self.text()
    def click_text(self, s, exact=False, timeout=4000):
        self.page.get_by_text(s, exact=exact).first.click(timeout=timeout)
    def btn(self, s, timeout=4000):
        self.page.get_by_role('button', name=s).first.click(timeout=timeout)
    def wait_text(self, s, timeout=8000):
        self.page.wait_for_function('s => document.body.innerText.includes(s)', arg=s, timeout=timeout)
    def shot(self, tag):
        self.page.screenshot(path=os.path.join(OUT, f'{tag}_{self.name}.png'))


class Browsers:
    def __init__(self, stack, headless=True, viewport=None):
        # LH_VIEWPORT=844x390 runs a whole suite with the phone held sideways
        self.stack = stack; self.headless = headless
        self.viewport = viewport or tuple(int(x) for x in os.environ.get('LH_VIEWPORT', '390x844').split('x'))
        self.players = []

    def __enter__(self):
        from playwright.sync_api import sync_playwright
        self._pw = sync_playwright().start()
        self.browser = self._pw.chromium.launch(headless=self.headless, args=['--mute-audio', '--autoplay-policy=user-gesture-required'])
        return self

    def player(self, name, game_path='', viewport=None, wait=True):
        vp = viewport or self.viewport
        ctx = self.browser.new_context(viewport={'width': vp[0], 'height': vp[1]}, service_workers='block', is_mobile=min(vp) < 600, has_touch=min(vp) < 600)
        ctx.add_init_script(f"""
            localStorage.setItem('lh_cleared', {json.dumps(CLEARED_V)});
            localStorage.setItem('lh_fast_bots', '1');
            localStorage.setItem('lakehouse.playerName', {json.dumps(name)});
            try {{ window.__muteAudio = true; }} catch (e) {{}}
        """)
        # nothing outside this machine is needed (fonts, the private deck worker): abort it so loads never hang
        ctx.route('**/*', lambda route: route.continue_() if route.request.url.startswith(('http://127.0.0.1', 'http://localhost', 'data:', 'blob:')) else route.abort())
        page = ctx.new_page()
        p = Player(page, name, ctx)
        url = self.stack.base + game_path
        sep = '&' if '?' in url else '?'
        if self.stack.with_worker:
            url += f'{sep}server={self.stack.server_host}'
        page.goto(url, wait_until='domcontentloaded')
        if wait: page.wait_for_selector('#app .fade-in', timeout=10000)
        self.players.append(p)
        return p

    def __exit__(self, *a):
        try: self.browser.close()
        except Exception: pass
        try: self._pw.stop()
        except Exception: pass


def report(players):
    bad = 0
    for p in players:
        for e in p.errors:
            # a failed font fetch in a sandbox is not a game bug
            if 'fonts.g' in e or 'ERR_NAME_NOT_RESOLVED' in e or 'Failed to load resource' in e: continue
            print(f'  [{p.name}] {e}'); bad += 1
    return bad
