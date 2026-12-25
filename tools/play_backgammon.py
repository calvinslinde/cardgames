# py -3.11 tools/play_backgammon.py : Backgammon in real browsers: a one-point game against the computer, taking a move back, two people on one phone, and an online table.
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
rnd = random.Random(4)

def open_game(p, tab='Pass & Play'):
    p.click_text('Board Classics'); p.page.get_by_role('button', name=re.compile(r'^Backgammon')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def over(p): return p.has('wins the match') or p.has('wins the game')

def turn(p):
    pg = p.page
    try:
        roll = pg.get_by_role('button', name='Roll the dice')
        if roll.count(): roll.first.click(timeout=1500); return 'roll'
        nxt = pg.get_by_role('button', name='Next game')
        if nxt.count(): nxt.first.click(timeout=1500); return 'next'
        src = pg.locator('button.bg-pt.src, button.bg-bar.src')
        if src.count():
            src.nth(rnd.randrange(src.count())).click(timeout=1500); settle(50)
            dest = pg.locator('button.bg-pt.dest, button.bg-tray.dest')
            if dest.count(): dest.nth(rnd.randrange(dest.count())).click(timeout=1500); return 'move'
    except Exception:
        return 'retry'
    return 'idle'

def view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

def checkers_total(v, side):
    sg = 1 if side == 0 else -1
    return v['bar'][side] + v['off'][side] + sum(max(0, v['pts'][p] * sg) for p in range(1, 25))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer; match length, skill and who-starts', a.page.locator('.gk-cpu').count() == 1 and a.page.get_by_role('button', name='Easy', exact=True).count() == 1)
    a.page.get_by_role('button', name='1', exact=True).click(); settle(100)
    a.page.get_by_role('button', name='Easy', exact=True).click(); settle(100)
    a.page.get_by_role('button', name='Start game').click(); settle(1500)
    v = view(a)
    check('the board: 24 points, fifteen checkers each, the bar and two trays', a.page.locator('.bg-pt').count() == 24 and checkers_total(v, 0) == 15 and checkers_total(v, 1) == 15 and a.page.locator('.bg-tray').count() == 2 and a.page.locator('.bg-bar').count() == 2)
    check('the page carries no rules text, only a ? button', a.page.get_by_role('button', name='How to play').count() == 1 and not re.search(r'bear off|a gammon|your checker in', a.text(), re.I), a.text()[:200])
    check('the opening roll has been made and someone is to move', v['phase'] in ('move', 'roll'), v['phase'])
    a.shot('bg_start')
    # play a whole game
    seen = {}; t0 = time.time(); undone = False
    while time.time() - t0 < 420 and not over(a):
        r = turn(a); seen[r] = seen.get(r, 0) + 1
        if r == 'move' and not undone and a.page.get_by_role('button', name='Undo').count():
            before = json.dumps(view(a)['pts'])
            a.page.get_by_role('button', name='Undo').click(); settle(300)
            after = json.dumps(view(a)['pts'])
            check('Undo takes the move back', before != after and a.page.get_by_role('button', name='Undo').count() == 0, (before == after))
            undone = True
        if r == 'move' and seen['move'] == 4: a.shot('bg_play')
        settle(60 if r in ('idle', 'retry') else 40)
    check('a whole game against the computer finishes', over(a), (seen, a.text()[:200]))
    v = view(a)
    check('no checker was lost: fifteen each, on the board, the bar or borne off', checkers_total(v, 0) == 15 and checkers_total(v, 1) == 15)
    a.shot('bg_over')
    check('the end offers Play again', a.page.get_by_role('button', name='Play again').count() == 1)
    check('against the computer: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(800)
    moves = 0; t0 = time.time()
    while time.time() - t0 < 40 and moves < 8:
        r = turn(h)
        if r == 'move': moves += 1
        settle(100)
    check('two people take turns on one board', moves >= 8, moves)
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.bg-board', timeout=10000)
    settle(800)
    va, vb = view(ann), view(bo)
    check('both phones agree on the opening roll and the board', va['opening'] == vb['opening'] and va['pts'] == vb['pts'] and va['turn'] == vb['turn'])
    check('Bo sees the board from his own side: his home board is at the bottom right (point 1 for Black is displayed as point 1)', bo.page.locator('.bg-pt[data-q="1"]').get_attribute('data-abs') == '24' and ann.page.locator('.bg-pt[data-q="1"]').get_attribute('data-abs') == '1')
    moves = 0; t0 = time.time()
    while time.time() - t0 < 60 and moves < 10:
        for p in (ann, bo):
            r = turn(p)
            if r == 'move': moves += 1
        settle(120)
    check('turns alternate between the two phones', moves >= 10 and view(ann)['pts'] == view(bo)['pts'], moves)
    ann.shot('bg_online')
    bo.page.get_by_role('button', name='Resign').click(); settle(300)
    bo.page.get_by_role('button', name='Resign', exact=True).last.click(); settle(800)
    check('resigning ends the match for both', over(ann) and over(bo), (ann.text()[:100], bo.text()[:100]))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nBackgammon browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
