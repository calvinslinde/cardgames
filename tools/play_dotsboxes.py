# py -3.11 tools/play_dotsboxes.py : Dots and Boxes in real browsers: a whole game against the computer, two people on one phone, and an online table of two people and a computer.
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
rnd = random.Random(6)

def open_game(p, tab='Pass & Play'):
    p.click_text('Board Classics'); p.page.get_by_role('button', name=re.compile(r'^Dots and Boxes')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def over(p): return p.has(' wins') or p.has('A draw')

def draw(p):
    pg = p.page
    try:
        hits = pg.locator('.db-line .hit')
        n = hits.count()
        if not n: return False
        hits.nth(rnd.randrange(n)).dispatch_event('click')
        return True
    except Exception:
        return False

def view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer; board size, skill, who starts', a.page.locator('.gk-cpu').count() == 1 and a.page.get_by_role('button', name='6', exact=True).count() >= 1)
    a.page.get_by_role('button', name='3', exact=True).first.click(); settle(100)
    a.page.get_by_role('button', name='Start game').click(); settle(700)
    check('a 3 by 3 board: 16 dots, 24 lines to draw, the page has only a ? button for the rules', a.page.locator('.db-dot').count() == 16 and a.page.locator('.db-line .hit').count() == 24 and a.page.get_by_role('button', name='How to play').count() == 1, a.page.locator('.db-line .hit').count())
    a.shot('db_start')
    seen = 0; t0 = time.time()
    while time.time() - t0 < 200 and not over(a):
        if draw(a): seen += 1
        settle(120)
    check('a whole game against the computer finishes', over(a), (seen, a.text()[:160]))
    v = view(a)
    check('the boxes add up to nine and all 24 lines are drawn', sum(v['scores']) == 9 and v['drawn'] == 24, v['scores'])
    check('every box shows its owner\'s letter', a.page.locator('.db-init').count() == 9)
    a.shot('db_over')
    check('the end offers Play again', a.page.get_by_role('button', name='Play again').count() == 1)
    check('against the computer: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name=re.compile('^Remove Ruth')).click(); settle(150)       # two people, no computer
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    n = 0
    for i in range(10):
        if draw(h): n += 1
        settle(150)
    settle(400)
    check('two people take turns on one phone', n >= 10 and view(h)['drawn'] == 10 and h.page.locator('.db-line.drawn').count() == 10, (n, view(h)['drawn'], h.page.locator('.db-line.drawn').count(), h.text()[:120]))
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name='+ Add computer').click(); settle(500)
    ann.page.get_by_role('button', name='3', exact=True).first.click(); settle(300)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.db-svg', timeout=10000)
    check('only the player to move can draw: Ann has lines to tap, Bo has none', ann.page.locator('.db-line .hit').count() == 24 and bo.page.locator('.db-line .hit').count() == 0)
    t0 = time.time()
    while time.time() - t0 < 200 and not (over(ann) and over(bo)):
        for p in (ann, bo): draw(p)
        settle(200)
    check('three players (two people and a computer) finish a game and both people see the result', over(ann) and over(bo), (ann.text()[:100], bo.text()[:100]))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nDots and Boxes browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
