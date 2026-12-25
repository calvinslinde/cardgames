# py -3.11 tools/play_checkers.py : Checkers in real browsers: against the computer (a whole game), resigning, two people on one phone, and an online table (a friend, then the computer).
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
rnd = random.Random(5)

def open_game(p, tab='Pass & Play'):
    p.click_text('Board Classics'); p.page.get_by_role('button', name=re.compile(r'^Checkers')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def over(p): return p.has('wins') or p.has('A draw')

def human_move(p):
    """tap a piece that can move, then its landing squares until the move goes through; returns False when there is nothing to tap"""
    pg = p.page
    try:
        mv = pg.locator('.ck-sq.movable')
        n = mv.count()
        if not n: return False
        jump = pg.locator('.ck-sq.movable.jump')
        pick = jump.nth(rnd.randrange(jump.count())) if jump.count() else mv.nth(rnd.randrange(n))
        pick.click(timeout=1500); settle(40)
        for _ in range(8):
            d = pg.locator('.ck-sq.dest')
            if not d.count(): break
            d.nth(rnd.randrange(d.count())).click(timeout=1500); settle(60)
            if not pg.locator('.ck-sq.sel').count(): break
        return True
    except Exception:
        return False

def seq(p):
    try: return p.page.evaluate("() => { const L = window.__lh; return L.snap ? L.snap.view.seq : L.local.state.seq; }")
    except Exception: return -1

def first_sq(p): return int(p.page.locator('.ck-sq.dk').first.get_attribute('data-sq'))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    # ───────── one person against the computer ─────────
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer by default, with skill and who-starts options', a.page.locator('.gk-cpu').count() == 1 and a.page.get_by_role('button', name='Easy', exact=True).count() == 1, a.text()[:200])
    a.page.get_by_role('button', name='Easy', exact=True).click(); settle(200)
    a.shot('ck_setup')
    a.page.get_by_role('button', name='Start game').click(); settle(500)
    check('the board has twelve red and twelve white pieces', a.page.locator('.ck-pc.red').count() == 12 and a.page.locator('.ck-pc.white').count() == 12, a.page.locator('.ck-pc').count())
    check('it says whose move it is, and the page carries no rules text, only a ? button', a.has('Your move') and a.page.get_by_role('button', name='How to play').count() == 1 and not re.search(r'diagonal|compulsory', a.text(), re.I), a.text()[:200])
    check('the red pieces that can move are marked', a.page.locator('.ck-sq.movable').count() == 4)
    a.page.locator('.ck-sq.movable').first.click(); settle(150)
    check('tapping a piece shows where it can go', a.page.locator('.ck-sq.sel').count() == 1 and a.page.locator('.ck-sq.dest').count() >= 1)
    a.shot('ck_selected')
    a.page.locator('.ck-sq.dest').first.click(); settle(900)
    check('the move happens and the computer answers on its own', a.page.locator('.ck-sq.last').count() >= 2 and a.has('Your move'), a.text()[:200])
    moves = 1; t0 = time.time(); idle = 0
    while time.time() - t0 < 240 and not over(a):
        s0 = seq(a)
        if human_move(a): moves += 1; idle = 0
        else: idle += 1
        settle(60)
        if idle > 200: break
    check('a whole game against the computer finishes', over(a), (moves, a.text()[:160]))
    a.shot('ck_over')
    check('the end of the game offers Play again and Main menu', a.page.get_by_role('button', name='Play again').count() == 1 and a.page.get_by_role('button', name='Main menu').count() >= 1)
    check('against the computer: no script errors', report([a]) == 0)

    # ───────── resign, and the computer going first ─────────
    r = b.player('Rae')
    open_game(r)
    r.page.get_by_role('button', name='Easy', exact=True).click(); settle(100)
    r.page.locator('.gk-toggle').first.click(); settle(200)
    r.page.get_by_role('button', name='Start game').click(); settle(1500)
    check('with "you start" off the computer plays Red first and then it is your move as White', r.page.locator('.ck-pc.red').count() == 12 and r.has('Your move') and int(r.page.locator('.ck-sq.dk').first.get_attribute('data-sq')) == 62, r.text()[:200])
    r.page.get_by_role('button', name='Resign').click(); settle(300)
    r.page.get_by_role('button', name='Resign', exact=True).last.click(); settle(500)
    check('resigning ends the game in the computer\'s favour', r.has('Ruth wins') or r.has('wins'), r.text()[:200])
    check('resign: no script errors', report([r]) == 0)

    # ───────── two people on one phone ─────────
    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    check('adding a second person replaces the computer', h.page.locator('.gk-cpu').count() == 0)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    ok = True
    for i in range(6):
        who = 'Ann' if i % 2 == 0 else 'Bo'
        if not h.has(f"{who}'s move"): ok = False; break
        human_move(h); settle(200)
    check('the two people take turns on one board, with no cover and no flipping', ok and h.page.locator('.ck-sq.dk').first.get_attribute('data-sq') == '1', h.text()[:160])
    check('shared phone: no script errors', report([h]) == 0)

    # ───────── online: a friend ─────────
    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    check('the host can add a computer to a two-seat table only when there is room (none here)', ann.page.get_by_role('button', name='+ Add computer').count() == 0)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.ck-board', timeout=10000)
    check('Ann is Red at the bottom; Bo sees the board turned round so White is at the bottom', first_sq(ann) == 1 and first_sq(bo) == 62, (first_sq(ann), first_sq(bo)))
    check('only the player to move has marked pieces', ann.page.locator('.ck-sq.movable').count() == 4 and bo.page.locator('.ck-sq.movable').count() == 0)
    human_move(ann); settle(600)
    check('Bo sees Ann\'s move and it is his turn', bo.has('Your move') and bo.page.locator('.ck-sq.last').count() >= 2 and bo.page.locator('.ck-sq.movable').count() > 0, bo.text()[:160])
    for i in range(10):
        for p in (ann, bo):
            if p.page.locator('.ck-sq.movable').count(): human_move(p); settle(250)
    ann.shot('ck_online')
    bo.page.get_by_role('button', name='Resign').click(); settle(300)
    bo.page.get_by_role('button', name='Resign', exact=True).last.click(); settle(800)
    check('Bo resigns and both see that Ann won', ann.has('Ann wins') and bo.has('Ann wins'), (ann.text()[:100], bo.text()[:100]))
    check('Play again is for the host', ann.page.get_by_role('button', name='Play again').count() == 1 and bo.page.get_by_role('button', name='Play again').count() == 0)
    check('online: no script errors', report([ann, bo]) == 0)

    # ───────── online against the computer ─────────
    solo = b.player('Sol')
    open_game(solo, 'Online Room'); solo.page.get_by_role('button', name='Create room').click(); solo.wait_text('ROOM CODE')
    check('a table with one person can add a computer', solo.page.get_by_role('button', name='+ Add computer').count() == 1)
    solo.page.get_by_role('button', name='+ Add computer').click(); solo.wait_text('COMPUTER'); settle(300)
    check('the computer sits down and the Start button is ready', solo.page.locator('.roster-row.bot').count() == 1 and solo.page.get_by_role('button', name='Start game').is_enabled())
    solo.page.get_by_role('button', name='Start game').click(); solo.page.wait_for_selector('.ck-board', timeout=10000)
    n = 0; t0 = time.time()
    while time.time() - t0 < 40 and n < 8:
        if solo.page.locator('.ck-sq.movable').count() and human_move(solo): n += 1
        settle(300)
    check('the computer answers every move in an online game', n >= 6 and not over(solo), n)
    check('online with a computer: no script errors', report([solo]) == 0)

print('\nCheckers browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
