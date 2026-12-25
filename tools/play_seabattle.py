# py -3.11 tools/play_seabattle.py : Sea Battle in real browsers: placing a fleet by hand, a whole game against the computer, two people on one phone, and an online table.
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
rnd = random.Random(9)

def open_game(p, tab='Pass & Play'):
    p.click_text('Board Classics'); p.page.get_by_role('button', name=re.compile(r'^Sea Battle')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def over(p): return p.has('Victory') or p.has(' wins')

def view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

def ready_up(p):
    pg = p.page
    pg.get_by_role('button', name='Shuffle').click(); settle(100)
    pg.get_by_role('button', name='Ready for battle').click(); settle(300)

def fire(p):
    pg = p.page
    try:
        cells = pg.locator('.sb-grid.target button.sb-sq')
        n = cells.count()
        if not n: return False
        cells.nth(rnd.randrange(n)).click(timeout=1500); settle(60)
        pg.get_by_role('button', name=re.compile(r'^Fire at')).click(timeout=1500)
        return True
    except Exception:
        return False

def step(p):
    pg = p.page
    try:
        cov = pg.get_by_role('button', name=re.compile(r"^I'm "))
        if cov.count(): cov.first.click(timeout=1500); return 'cover'
        if pg.get_by_role('button', name='Ready for battle').count() or pg.get_by_role('button', name=re.compile(r'^Place \d more')).count(): ready_up(p); return 'ready'
        if fire(p): return 'fire'
    except Exception:
        return 'retry'
    return 'idle'

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer; skill, house rule and who-starts', a.page.locator('.gk-cpu').count() == 1 and a.page.get_by_role('button', name='Hard', exact=True).count() == 1)
    a.page.get_by_role('button', name='Start game').click(); settle(800)
    check('placing: a tray of five ships, a grid, Rotate, Shuffle and Clear; Ready is off', a.page.locator('.sb-chip').count() == 5 and a.page.locator('.sb-sq').count() == 100 and a.page.get_by_role('button', name=re.compile(r'^Place 5 more')).is_disabled(), a.text()[:200])
    check('the page carries no rules text, only a ? button', a.page.get_by_role('button', name='How to play').count() == 1 and not re.search(r'carrier \(5|can.t overlap', a.text(), re.I))
    a.shot('sb_place')
    sq = lambda i: a.page.locator(f'.sb-sq[data-i="{i}"]')
    # five ships by hand: the carrier across row 1, the others standing up
    sq(10).click(); settle(80)
    check('the first ship lands where you tap and the next ship is picked', a.page.locator('.sb-ship').count() == 1 and a.page.locator('.sb-chip.sel').inner_text().startswith('Battleship'), a.page.locator('.sb-chip.sel').inner_text())
    a.page.get_by_role('button', name=re.compile('^Rotate')).click(); settle(80)
    sq(2).click(); settle(80)          # standing up from (0,2) the battleship would run into the carrier: refused
    check('a ship on top of another is refused', a.page.locator('.sb-ship').count() == 1)
    sq(9).click(); settle(80)          # battleship down from (0,9)
    sq(25).click(); settle(80)         # cruiser down from (2,5)
    sq(77).click(); settle(80)         # submarine down from (7,7): rows 7-9
    sq(40).click(); settle(80)         # destroyer down from (4,0)
    check('five ships placed, Ready is on', a.page.locator('.sb-ship').count() == 5 and a.page.get_by_role('button', name='Ready for battle').is_enabled(), a.page.locator('.sb-ship').count())
    a.page.locator('.sb-sq[data-i="25"]').click(); settle(100)
    check('tapping a placed ship picks it up again', a.page.locator('.sb-ship').count() == 4)
    a.page.locator('.sb-sq[data-i="25"]').click(); settle(100)
    a.page.get_by_role('button', name='Ready for battle').click(); settle(1500)
    check('the battle begins: their waters on top, your fleet below, a Fire button that waits for a square', a.page.locator('.sb-grid.target').count() == 1 and a.page.locator('.sb-grid.mine').count() == 1 and a.page.locator('.sb-grid.mine .sb-ship').count() == 5 and a.page.get_by_role('button', name='Tap a square to aim').is_disabled(), a.text()[:200])
    a.shot('sb_battle')
    shots = 0; t0 = time.time()
    while time.time() - t0 < 240 and not over(a):
        if fire(a): shots += 1
        settle(120)
    check('a whole battle against the computer finishes', over(a), (shots, a.text()[:160]))
    check('hits and misses were marked on both grids', a.page.locator('.sb-grid.target .sb-sq.hit').count() >= 1 and a.page.locator('.sb-grid.target .sb-sq.miss').count() >= 1 and a.page.locator('.sb-grid.mine .sb-sq.hit, .sb-grid.mine .sb-sq.miss').count() >= 1)
    a.shot('sb_over')
    check('the end offers Play again', a.page.get_by_role('button', name='Play again').count() == 1)
    check('against the computer: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    seen = {}; covers = 0; t0 = time.time()
    while time.time() - t0 < 60 and seen.get('fire', 0) < 4:
        r = step(h); seen[r] = seen.get(r, 0) + 1
        if r == 'cover': covers += 1
        settle(100)
    check('two people on one phone: each places behind a cover, then they alternate shots behind covers', seen.get('ready', 0) >= 2 and seen.get('fire', 0) >= 4 and covers >= 5, (seen, covers))
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.sb-chip', timeout=10000)
    ready_up(ann); settle(500)
    check('after Ann is ready she waits for Bo', ann.has('Fleet ready') and ann.has('Waiting for Bo'), ann.text()[:160])
    ready_up(bo); settle(1200)
    for p in (ann, bo): p.page.wait_for_selector('.sb-grid.target', timeout=10000)
    va, vb = view(ann), view(bo)
    check('each phone is sent only its own fleet: no enemy ship before it sinks', len(va['mine']) == 5 and len(vb['mine']) == 5 and va['theirs'] == [] and vb['theirs'] == [] and 'fleets' not in va and 'hits' not in va, (va.get('theirs'), 'fleets' in va))
    raw = ann.page.evaluate("() => JSON.stringify(window.__lh.snap)")
    check('Bo\'s ship positions appear nowhere in Ann\'s data', json.dumps(vb['mine']).replace(' ', '') not in raw.replace(' ', ''))
    check('only the player to shoot has aimable squares', ann.page.locator('.sb-grid.target button.sb-sq').count() == 100 and bo.page.locator('.sb-grid.target button.sb-sq').count() == 0)
    fire(ann); settle(900)
    check('Bo sees where Ann fired on his grid, and it is his turn', bo.page.locator('.sb-grid.mine .sb-sq.hit, .sb-grid.mine .sb-sq.miss').count() == 1 and bo.page.locator('.sb-grid.target button.sb-sq').count() >= 99)
    for i in range(30):
        for p in (ann, bo):
            if p.page.locator('.sb-grid.target button.sb-sq').count(): fire(p); settle(150)
        if over(ann) or over(bo): break
    ann.shot('sb_online')
    if not over(ann):
        bo.page.get_by_role('button', name='Resign').click(); settle(300)
        bo.page.get_by_role('button', name='Resign', exact=True).last.click(); settle(800)
    check('the game ends and both phones show the result', over(ann) and over(bo), (ann.text()[:100], bo.text()[:100]))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nSea Battle browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
