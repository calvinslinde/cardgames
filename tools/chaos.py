# py -3.11 tools/chaos.py [--phones N] [game ...]
# The worst a table goes through, for every online game. N phones (default 3) start a game; then
#   A. one phone's connection is cut,
#   B. another phone reloads the page and rejoins from the home screen,
#   C. a player who is up leaves the table (the game must play on for them),
#   D. the host reloads and rejoins.
# After each, every phone still there must agree on the state of the table (same revision, same host, game still on, connection open),
# and nobody may hit a script error. Nothing is played to the end, so no results are written. Runs against a local worker started with
# FAST=away (waits for absent players are seconds, not minutes).
import sys, os, re, time, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers

GAMES = {
    'yahtzee': ('Dice & Scoreboards', 'Yahtzee'),
    'farkle': ('Dice & Scoreboards', 'Farkle'),
    'liars': ('Dice & Scoreboards', "Liar's Dice"),
    'hearts': ('Card Classics', 'Hearts'),
    'spades': ('Card Classics', 'Spades'),
    'euchre': ('Card Classics', 'Euchre'),
    'ohhell': ('Card Classics', 'Oh Hell'),
    'crazyeights': ('Card Classics', 'Crazy Eights'),
    'checkers': ('Board Classics', 'Checkers'),
    'ginrummy': ('Card Classics', 'Gin Rummy'),
    'cribbage': ('Card Classics', 'Cribbage'),
    'mancala': ('Board Classics', 'Mancala'),
    'codebreaker': ('Board Classics', 'Code Breaker'),
    'seabattle': ('Board Classics', 'Sea Battle'),
    'dominoes': ('Board Classics', 'Dominoes'),
    'backgammon': ('Board Classics', 'Backgammon'),
    'dotsboxes': ('Board Classics', 'Dots and Boxes'),
    'cabin_fever': ('Cozy Card Games', 'Cabin Fever'),
    'most_likely_to': ('Cozy Card Games', 'Cabin Most Likely To'),
    'would_you_rather': ('Cozy Card Games', 'Cabin Would You Rather'),
    'red_green': ('Cozy Card Games', 'Cabin Red'),
    'truth_or_dare': ('Cozy Card Games', 'Cabin Truth or Dare'),
    'roasts': ('Cozy Card Games', 'Cabin Roasts'),
    'blank_slate': ('Party Words', 'Blank Slate'),
    'quiplash': ('Party Words', 'Quiplash'),
    'catchphrase': ('Party Words', 'Catchphrase'),
    'heads_up': ('Party Words', 'Heads Up'),
    'charades': ('Party Words', 'Charades'),
    'telestrations': ('Creative', 'Telestrations'),
    'telephone_doodles': ('Creative', 'Telephone Doodles'),
    'scribblio': ('Creative', 'Scribbl'),
    'chronicles': ('Creative', 'Cozy Chronicles'),
}
NAMES = ['Ann', 'Bo', 'Cy', 'Di', 'Ed', 'Flo', 'Gus', 'Hal']

args = sys.argv[1:]
N = 3
if '--phones' in args:
    i = args.index('--phones'); N = int(args[i + 1]); args = args[:i] + args[i + 2:]
chosen = args or list(GAMES)

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)

JS_SNAP = """() => { const L = window.__lh; const s = L && L.snap; if (!s) return null;
  return { rev: s.rev, phase: s.phase, host: s.host, you: s.you, actor: s.actor, pending: s.pending || [],
           roster: (s.roster || []).map(r => ({ name: r.name, connected: r.connected, left: !!r.left })),
           status: L.client ? L.client.status : null, mode: L.mode }; }"""
def snap(p):
    try: return p.page.evaluate(JS_SNAP)
    except Exception: return None

def until(fn, timeout=12, every=0.3):
    t0 = time.time()
    while time.time() - t0 < timeout:
        try:
            v = fn()
            if v: return v
        except Exception:
            pass
        time.sleep(every)
    return None

def agree(phones, timeout=14):
    """every phone sees the same revision and host, the game is on, and the connection is open"""
    def ok():
        ss = [snap(p) for p in phones]
        if any(s is None for s in ss): return False
        return len({s['rev'] for s in ss}) == 1 and len({s['host'] for s in ss}) == 1 and all(s['phase'] == 'play' and s['status'] == 'open' for s in ss)
    return bool(until(ok, timeout))

def open_game(p, cat, tile):
    p.click_text(cat)
    p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click()
    p.wait_text('Pass & Play'); settle(200)
    btn(p, 'Online Room', exact=True).click(); settle(200)

def rejoin(p):
    p.page.reload(wait_until='domcontentloaded')
    p.page.wait_for_selector('#app > div', timeout=15000); settle(600)
    b = p.page.get_by_role('button', name='Rejoin My Game')
    until(lambda: b.count() > 0, 8)
    if not b.count(): return False
    b.first.click(); settle(500)
    return True

def script_errors(phones):
    bad = []
    for p in phones:
        for e in p.errors:
            if 'WebSocket' in e or 'Failed to load resource' in e or 'ERR_NAME_NOT_RESOLVED' in e or 'fonts.g' in e: continue
            bad.append(f'[{p.name}] {e[:160]}')
    return bad

def run_game(b, key):
    cat, tile = GAMES[key]
    phones = [b.player(NAMES[i]) for i in range(N)]
    host = phones[0]
    try:
        open_game(host, cat, tile); btn(host, 'Create room').click(); host.wait_text('ROOM CODE')
        code = host.page.locator('.lc-code').inner_text().strip()
        for g in phones[1:]:
            open_game(g, cat, tile); g.page.fill('#gk-code', code); btn(g, 'Join', exact=True).first.click(); g.wait_text('Waiting for ' + host.name)
        host.wait_text(phones[-1].name)
        btn(host, 'Start game').click()
        started = until(lambda: all((snap(p) or {}).get('phase') == 'play' for p in phones), 15)
        check(f'{key}: {N} phones start a game', bool(started))
        if not started: return
        settle(800)
        check(f'{key}: every phone agrees at the start', agree(phones, 10))

        # A. a cut connection
        g1 = phones[1]
        g1.page.evaluate("() => __lh.client.ws.close()")
        check(f'{key}: a cut connection comes back on its own and the table agrees', agree(phones))

        # B. a reload and a rejoin
        g2 = phones[2] if len(phones) > 2 else phones[1]
        ok = rejoin(g2)
        check(f'{key}: a reload offers "Rejoin My Game"', ok)
        if ok: check(f'{key}: the rejoined phone is back at the table and everyone agrees', agree(phones))

        # C. a player who is up leaves: the game plays on for them
        s = snap(host) or {}
        cands = [p for p in phones[1:] if p.name == s.get('actor')] or [p for p in phones[1:] if p.name in s.get('pending', [])] or [phones[1]]
        leaver = cands[0]
        was_up = leaver.name == s.get('actor') or leaver.name in s.get('pending', [])
        btn(leaver, 'Leave', exact=True).first.click(); settle(300)
        try: btn(leaver, 'Leave table').click(timeout=3000)
        except Exception: pass
        settle(600)
        left_ok = bool(until(lambda: cat in leaver.page.inner_text('body') and leaver.page.get_by_text('Leave table').count() == 0, 6))
        rest = [p for p in phones if p is not leaver]
        check(f'{key}: leaving takes you home', left_ok, leaver.page.inner_text('body')[:160].replace(chr(10), ' | '))
        check(f'{key}: the others still agree and the game is on', agree(rest))
        if was_up:
            # the table must stop waiting on them: their seat is played for them
            def not_waiting():
                q = snap(host) or {}
                return leaver.name not in q.get('pending', []) and q.get('actor') != leaver.name
            moved = until(not_waiting, 16)
            check(f'{key}: the game plays on for the player who left', bool(moved), snap(host))
            check(f'{key}: the others agree after it did', agree(rest))

        # D. the host reloads and rejoins
        ok = rejoin(host)
        check(f'{key}: the host can reload and rejoin', ok)
        if ok:
            check(f'{key}: everyone agrees after the host came back', agree(rest))
            hosts = [p.name for p in rest if (snap(p) or {}).get('host') == p.name]
            check(f'{key}: exactly one phone is the host', len(hosts) == 1, hosts)

        errs = script_errors(phones)
        check(f'{key}: no script errors on any phone', not errs, errs[:3])
    finally:
        for p in phones:
            try: p.ctx.close()
            except Exception: pass

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    for key in chosen:
        t0 = time.time()
        try: run_game(b, key)
        except Exception as e:
            check(f'{key}: ran to the end', False, repr(e)[:300])
        print(f'  ({key}: {time.time() - t0:.0f}s)', flush=True)

print('\nChaos test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
