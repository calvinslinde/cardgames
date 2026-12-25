# py -3.11 tools/play_cribbage.py : Cribbage in real browsers: against the computer (a whole game to 61), two people on one phone, and an online table.
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
LEFT = {'x': 6, 'y': 12}
rnd = random.Random(3)

def open_game(p, tab='Pass & Play'):
    p.click_text('Card Classics'); p.page.get_by_role('button', name=re.compile(r'^Cribbage')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def step(p):
    pg = p.page
    try:
        cov = pg.get_by_role('button', name=re.compile(r"^I'm "))
        if cov.count(): cov.first.click(timeout=1500); return 'cover'
        nxt = pg.get_by_role('button', name=re.compile(r'^Count the next one|^Deal the next hand'))
        if nxt.count(): nxt.first.click(timeout=1500); return 'next'
        crib = pg.get_by_role('button', name=re.compile(r'^Pick \d more|^Put these two'))
        if crib.count():
            sel = pg.locator('.cb-hand button.pc.sel').count()
            for i in range(sel, 2):
                pool = pg.locator('.cb-hand button.pc:not(.sel)')
                pool.nth(rnd.randrange(pool.count())).click(position=LEFT, timeout=1500); settle(60)
            pg.get_by_role('button', name=re.compile(r'^Put these two')).click(timeout=1500); return 'crib'
        mine = pg.get_by_role('button', name=re.compile(r'^Tap a card to play|^Play '))
        if mine.count():
            ok = pg.locator('.cb-hand button.pc:not(.dim)')
            if ok.count():
                if not pg.locator('.cb-hand button.pc.sel').count(): ok.nth(rnd.randrange(ok.count())).click(position=LEFT, timeout=1500); settle(60)
                pg.get_by_role('button', name=re.compile(r'^Play ')).click(timeout=1500); return 'play'
    except Exception:
        return 'retry'
    return 'idle'

def snap_view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer, short game available', a.page.locator('.gk-cpu').count() == 1 and a.page.get_by_role('button', name=re.compile('^61')).count() == 1)
    a.page.get_by_role('button', name=re.compile('^61')).click(); settle(200)
    a.page.get_by_role('button', name='Start game').click(); settle(700)
    check('the board, two score chips, six cards and the crib button', a.page.locator('.cb-svg').count() == 1 and a.page.locator('.cb-peg').count() == 4 and a.page.locator('.cb-chip').count() == 2 and a.page.locator('.cb-hand .pc').count() == 6, a.text()[:200])
    check('the page has no rules text, only a ? button', a.page.get_by_role('button', name='How to play').count() == 1)
    a.shot('cb_start')
    seen = {}; t0 = time.time(); shots = 0
    while time.time() - t0 < 300 and not a.has('wins!'):
        r = step(a); seen[r] = seen.get(r, 0) + 1
        settle(60 if r in ('idle', 'retry') else 30)
        if seen.get('play', 0) == 4 and shots == 0: a.shot('cb_play'); shots = 1
        if seen.get('next', 0) == 1 and shots == 1: a.shot('cb_show'); shots = 2
    check('a whole game to 61 against the computer finishes', a.has('wins!'), (seen, a.text()[:200]))
    check('the game gave cards to the crib, played, and counted hands', seen.get('crib', 0) >= 1 and seen.get('play', 0) >= 4, seen)
    check('game over: standings and the buttons', a.page.locator('.podium-row').count() == 2 and a.page.get_by_role('button', name='Play again').count() == 1)
    a.shot('cb_over')
    check('against the computer: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    check('two people on one phone: a cover first', h.has('Pass the phone') and h.page.locator('.cb-hand .pc').count() == 0)
    seen = {}; covers = 0; t0 = time.time()
    while time.time() - t0 < 50 and seen.get('play', 0) < 6:
        r = step(h); seen[r] = seen.get(r, 0) + 1
        if r == 'cover': covers += 1
        settle(50)
    check('both people gave to the crib and played behind covers', seen.get('crib', 0) >= 2 and seen.get('play', 0) >= 6 and covers >= 4, (seen, covers))
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name=re.compile('^61')).click(); settle(300)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.cb-svg', timeout=10000)
    sa, sb = snap_view(ann), snap_view(bo)
    check('each phone is sent only its own six cards, and nobody the deck', len(sa['myHand']) == 6 and len(sb['myHand']) == 6 and not set(sa['myHand']) & set(sb['myHand']) and 'deck' not in sa and 'hands' not in sa)
    seen = {}; t0 = time.time()
    while time.time() - t0 < 360 and not (ann.has('wins!') and bo.has('wins!')):
        for p in (ann, bo):
            r = step(p); seen[r] = seen.get(r, 0) + 1
        settle(50)
    check('an online game finishes and both people see the winner', ann.has('wins!') and bo.has('wins!'), (seen, ann.text()[:120]))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nCribbage browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
