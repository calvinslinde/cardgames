# py -3.11 tools/play_dominoes.py : Dominoes in real browsers: against the computer (a match to 50), two people on one phone, and an online table of two people with a computer.
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
rnd = random.Random(21)

def open_game(p, tab='Pass & Play'):
    p.click_text('Board Classics'); p.page.get_by_role('button', name=re.compile(r'^Dominoes')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def over(p): return p.has('wins!')

def step(p):
    pg = p.page
    try:
        cov = pg.get_by_role('button', name=re.compile(r"^I'm "))
        if cov.count(): cov.first.click(timeout=1500); return 'cover'
        nxt = pg.get_by_role('button', name='Next round')
        if nxt.count(): nxt.first.click(timeout=1500); return 'next'
        bone = pg.locator('button.dm-bone.live')
        if bone.count(): bone.first.click(timeout=1500); return 'draw'
        ok = pg.locator('button.dm-tile:not(.dim)')
        if ok.count():
            ok.nth(rnd.randrange(ok.count())).click(timeout=1500); settle(60)
            btns = pg.locator('.dm-actions .btn:not([disabled])')
            if btns.count(): btns.nth(rnd.randrange(btns.count())).click(timeout=1500)
            return 'play'
    except Exception:
        return 'retry'
    return 'idle'

def view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer by default; Draw or Block; a target', a.page.locator('.gk-cpu').count() == 1 and a.page.get_by_role('button', name='Block', exact=True).count() == 1)
    a.page.get_by_role('button', name='50', exact=True).click(); settle(150)
    a.page.get_by_role('button', name='Start game').click(); settle(900)
    check('seven tiles in your hand, the table, the boneyard and score chips', a.page.locator('.dm-hand .dm-tile').count() == 7 and a.page.locator('.dm-chip').count() == 2 and a.page.locator('.dm-bone').count() == 1, a.text()[:200])
    check('the page carries no rules text, only a ? button', a.page.get_by_role('button', name='How to play').count() == 1 and not re.search(r'boneyard is empty|domino!', a.text(), re.I))
    a.shot('dm_start')
    seen = {}; t0 = time.time(); shot = False
    while time.time() - t0 < 300 and not over(a):
        r = step(a); seen[r] = seen.get(r, 0) + 1
        settle(80 if r in ('idle', 'retry') else 40)
        if seen.get('play', 0) == 5 and not shot: a.shot('dm_play'); shot = True
    check('a whole match against the computer finishes', over(a), (seen, a.text()[:200]))
    check('it played tiles and scored (a match can end in one round)', seen.get('play', 0) >= 4 and (seen.get('next', 0) >= 1 or over(a)), seen)
    a.shot('dm_over')
    check('game over: standings and the buttons', a.page.locator('.podium-row').count() == 2 and a.page.get_by_role('button', name='Play again').count() == 1)
    check('against the computer: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    check('two people on one phone: a cover first', h.has('Pass the phone') and h.page.locator('.dm-hand .dm-tile').count() == 0)
    seen = {}; covers = 0; t0 = time.time()
    while time.time() - t0 < 40 and seen.get('play', 0) < 6:
        r = step(h); seen[r] = seen.get(r, 0) + 1
        if r == 'cover': covers += 1
        settle(80)
    check('they take turns behind covers', seen.get('play', 0) >= 6 and covers >= 4, (seen, covers))
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    check('the host can add a computer to make three', ann.page.get_by_role('button', name='+ Add computer').count() == 1)
    ann.page.get_by_role('button', name='+ Add computer').click(); settle(500)
    ann.page.get_by_role('button', name='50', exact=True).click(); settle(300)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.dm-table', timeout=10000)
    va, vb = view(ann), view(bo)
    check('three at the table; six tiles each; each phone only gets its own', len(va['players']) == 3 and len(va['myHand']) == 6 and len(vb['myHand']) == 6 and 'boneyard' not in va and va['hands'] is None, (len(va['players']), len(va['myHand'])))
    seen = {}; t0 = time.time()
    while time.time() - t0 < 300 and not (over(ann) and over(bo)):
        for p in (ann, bo):
            r = step(p); seen[r] = seen.get(r, 0) + 1
        settle(80)
    check('an online match with a computer finishes and both people see the winner', over(ann) and over(bo), (seen, ann.text()[:120]))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nDominoes browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
