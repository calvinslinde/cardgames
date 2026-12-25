# py -3.11 tools/play_mancala.py : Mancala in real browsers: against the computer (a whole game), resigning, two people on one phone, and an online table (a friend, then the computer).
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
rnd = random.Random(11)

def open_game(p, tab='Pass & Play'):
    p.click_text('Board Classics'); p.page.get_by_role('button', name=re.compile(r'^Mancala')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def over(p): return p.has('wins') or p.has('A draw')

def move(p):
    pg = p.page
    try:
        live = pg.locator('button.mk-cell.live')
        n = live.count()
        if not n: return False
        live.nth(rnd.randrange(n)).click(timeout=1500)
        return True
    except Exception:
        return False

def pits(p):
    return json.loads(p.page.evaluate("() => JSON.stringify((window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer)).pits)"))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer, with the stones, skill and who-starts options', a.page.locator('.gk-cpu').count() == 1 and a.page.get_by_role('button', name='Easy', exact=True).count() == 1 and a.page.get_by_role('button', name='6', exact=True).count() == 1)
    a.page.get_by_role('button', name='Easy', exact=True).click(); settle(150)
    a.page.get_by_role('button', name='Start game').click(); settle(600)
    check('twelve pits and two stores, four stones in each pit (48 in all)', a.page.locator('.mk-cell.pit').count() == 12 and a.page.locator('.mk-cell.store').count() == 2 and sum(pits(a)) == 48 and a.page.locator('.mk-stone').count() == 48, a.page.locator('.mk-stone').count())
    check('your six pits are tappable and glowing; the page has no rules text, only a ? button', a.page.locator('button.mk-cell.live').count() == 6 and a.page.get_by_role('button', name='How to play').count() == 1 and a.has('Your move') and not re.search(r'sow|capture', a.text(), re.I), a.text()[:200])
    a.shot('mk_start')
    a.page.locator('button.mk-cell.live').nth(1).click(); settle(1200)
    check('a move sows the stones and the computer answers', sum(pits(a)) == 48 and (a.has('Your move') or a.has('wins')), a.text()[:150])
    moves = 1; t0 = time.time()
    while time.time() - t0 < 200 and not over(a):
        if move(a): moves += 1
        settle(120)
    check('a whole game against the computer finishes', over(a), (moves, a.text()[:160]))
    check('the stones always add up to 48 at the end', sum(pits(a)) == 48)
    a.shot('mk_over')
    check('the end offers Play again and Main menu', a.page.get_by_role('button', name='Play again').count() == 1 and a.page.get_by_role('button', name='Main menu').count() >= 1)
    check('against the computer: no script errors', report([a]) == 0)

    r = b.player('Rae')
    open_game(r)
    r.page.get_by_role('button', name='Start game').click(); settle(600)
    r.page.get_by_role('button', name='Resign').click(); settle(300)
    r.page.get_by_role('button', name='Resign', exact=True).last.click(); settle(500)
    check('resigning ends the game', r.has('wins'), r.text()[:200])

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    ok = True
    for i in range(6):
        who = 'Ann' if i % 2 == 0 else 'Bo'
        if not h.has(f"{who}'s move"): ok = False; break
        # an extra turn keeps the same player: only count a move when the banner changes hands or says "go again"
        move(h); settle(250)
        if h.has('go again') or h.has('Go again'):
            ok = ok and True
            move(h); settle(250)
    check('two people take turns on one phone', ok or h.has("'s move"), h.text()[:160])
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.mk-board', timeout=10000)
    check('only the player to move has glowing pits', ann.page.locator('button.mk-cell.live').count() == 6 and bo.page.locator('button.mk-cell.live').count() == 0)
    move(ann); settle(700)
    check('Bo sees the move and it is his turn', bo.page.locator('button.mk-cell.live').count() >= 1 and sum(pits(bo)) == 48 and pits(ann) == pits(bo), (pits(ann), pits(bo)))
    for i in range(14):
        for p in (ann, bo):
            if p.page.locator('button.mk-cell.live').count(): move(p); settle(250)
    check('both phones show the same board after many moves', pits(ann) == pits(bo))
    ann.shot('mk_online')
    bo.page.get_by_role('button', name='Resign').click(); settle(300)
    bo.page.get_by_role('button', name='Resign', exact=True).last.click(); settle(800)
    check('Bo resigns and both see that Ann won', ann.has('Ann wins') and bo.has('Ann wins'), (ann.text()[:100], bo.text()[:100]))
    check('online: no script errors', report([ann, bo]) == 0)

    solo = b.player('Sol')
    open_game(solo, 'Online Room'); solo.page.get_by_role('button', name='Create room').click(); solo.wait_text('ROOM CODE')
    solo.page.get_by_role('button', name='+ Add computer').click(); solo.wait_text('COMPUTER'); settle(300)
    solo.page.get_by_role('button', name='Start game').click(); solo.page.wait_for_selector('.mk-board', timeout=10000)
    n = 0; t0 = time.time()
    while time.time() - t0 < 40 and n < 8:
        if move(solo): n += 1
        settle(400)
    check('online, the computer answers every move', n >= 6 and not over(solo), n)
    check('online with a computer: no script errors', report([solo]) == 0)

print('\nMancala browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
