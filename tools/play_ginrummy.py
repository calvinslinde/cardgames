# py -3.11 tools/play_ginrummy.py : Gin Rummy in real browsers: against the computer (a whole game), two people on one phone, and an online table.
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
LAST_ERR = ''
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
LEFT = {'x': 6, 'y': 12}
rnd = random.Random(7)

def open_game(p, tab='Pass & Play'):
    p.click_text('Card Classics'); p.page.get_by_role('button', name=re.compile(r'^Gin Rummy')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

BEST = """async () => { const G = await import('/js/engines/ginrummy.js'); const v = window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer); const hand = v.myHand; let best = null; for (const c of hand) { if (c === v.taken) continue; const d = G.deadwoodOf(hand.filter(x => x !== c)); if (!best || d < best.d) best = { d, c }; } return best; }"""

def step(p, smart=False):
    pg = p.page
    try:
        cov = pg.get_by_role('button', name=re.compile(r"^I'm "))
        if cov.count(): cov.first.click(timeout=1500); return 'cover'
        nxt = pg.get_by_role('button', name='Next hand')
        if nxt.count(): nxt.first.click(timeout=1500); return 'next'
        passb = pg.get_by_role('button', name='Pass', exact=True)
        live_stock = pg.locator('.gin-pile.stock.live')
        live_disc = pg.locator('.gin-pile.disc.live')
        if passb.count() and live_disc.count():                       # the first card is on offer
            if rnd.random() < 0.5: live_disc.first.click(timeout=1500); return 'take'
            passb.first.click(timeout=1500); return 'pass'
        if live_stock.count():                                         # time to draw
            if live_disc.count() and rnd.random() < 0.35: live_disc.first.click(timeout=1500); return 'drawdisc'
            live_stock.first.click(timeout=1500); return 'drawstock'
        discard = pg.get_by_role('button', name=re.compile(r'^Pick a card to discard|^Discard |^You just took'))
        if discard.count():
            if not pg.locator('.gin-hand button.pc.sel').count():
                if smart:                                              # discard the card that leaves the least deadwood, so hands end in knocks
                    best = pg.evaluate(BEST)
                    pg.locator('.gin-hand button.pc[data-card="%s"]' % best['c']).first.click(position=LEFT, timeout=1500); settle(60)
                else:
                    pool = pg.locator('.gin-hand button.pc:not(.marked)')
                    pool.nth(rnd.randrange(pool.count())).click(position=LEFT, timeout=1500); settle(60)
            knock = pg.get_by_role('button', name=re.compile(r'^Knock$|^Gin!$'))
            if knock.count() and rnd.random() < 0.9: knock.first.click(timeout=1500); return 'knock'
            pg.get_by_role('button', name=re.compile(r'^Discard ')).click(timeout=1500); return 'discard'
    except Exception as e:
        global LAST_ERR; LAST_ERR = str(e)[:300]
        return 'retry'
    return 'idle'

def snap_view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer', a.page.locator('.gk-cpu').count() == 1)
    a.page.get_by_role('button', name='50', exact=True).click(); settle(200)
    a.page.get_by_role('button', name='Start game').click(); settle(700)
    check('the table shows the stock, the discard pile and a ten-card hand laid out in groups', a.page.locator('.gin-pile').count() == 2 and a.page.locator('.gin-hand .pc').count() == 10 and a.page.locator('.gin-group').count() >= 1, a.text()[:200])
    check('the page has no rules text, only a ? button', a.page.get_by_role('button', name='How to play').count() == 1)
    a.shot('gin_start')
    seen = {}; t0 = time.time(); shot = False
    while time.time() - t0 < 300 and not a.has('wins!'):
        r = step(a); seen[r] = seen.get(r, 0) + 1
        settle(60 if r in ('idle', 'retry') else 30)
        if seen.get('drawstock', 0) == 3 and not shot: a.shot('gin_play'); shot = True
    check('a whole game against the computer finishes', a.has('wins!'), (seen, a.text()[:200]))
    check('the game drew, discarded and went out', seen.get('drawstock', 0) + seen.get('drawdisc', 0) >= 2 and seen.get('discard', 0) + seen.get('knock', 0) >= 2, seen)
    check('game over: standings and the buttons', a.page.locator('.podium-row').count() == 2 and a.page.get_by_role('button', name='Play again').count() == 1)
    a.shot('gin_over')
    check('against the computer: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    check('two people on one phone: a cover first, then only that person\'s cards', h.has('Pass the phone') and h.page.locator('.gin-hand .pc').count() == 0)
    seen = {}; covers = 0; t0 = time.time()
    while time.time() - t0 < 40 and sum(seen.get(k, 0) for k in ('discard', 'knock')) < 4:
        r = step(h); seen[r] = seen.get(r, 0) + 1
        if r == 'cover': covers += 1
        settle(50)
    check('both people took turns behind covers', covers >= 3 and sum(seen.get(k, 0) for k in ('discard', 'knock')) >= 4, (seen, covers))
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name='50', exact=True).click(); settle(300)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.gin-pile', timeout=10000)
    sa, sb = snap_view(ann), snap_view(bo)
    check('each phone is sent only its own ten cards and the top of the pile; nobody gets the stock', len(sa['myHand']) == 10 and len(sb['myHand']) == 10 and not set(sa['myHand']) & set(sb['myHand']) and 'stock' not in sa and 'hands' not in sa and sa['stockCount'] == 31)
    seen = {}; t0 = time.time()
    while time.time() - t0 < 360 and not (ann.has('wins!') and bo.has('wins!')):
        for p in (ann, bo):
            r = step(p, smart=True); seen[r] = seen.get(r, 0) + 1
        settle(50)
    check('an online game finishes and both people see the winner', ann.has('wins!') and bo.has('wins!'), (seen, ann.text()[:120], LAST_ERR))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nGin Rummy browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
