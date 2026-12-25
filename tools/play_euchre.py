# py -3.11 tools/play_euchre.py : Euchre in real browsers: one person with three computers (a whole game), two people on one phone, and an online table with two computers.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
LEFT = {'x': 6, 'y': 12}
count = {'n': 0}

def open_game(p, tab='Pass & Play'):
    p.click_text('Card Classics'); p.page.get_by_role('button', name=re.compile(r'^Euchre')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def step(p):
    pg = p.page
    try:
        cov = pg.get_by_role('button', name=re.compile(r"^I'm "))
        if cov.count(): cov.first.click(timeout=1500); return 'cover'
        nxt = pg.get_by_role('button', name='Next hand')
        if nxt.count(): nxt.first.click(timeout=1500); return 'next'
        order = pg.get_by_role('button', name=re.compile(r'^Order it up$|^Pick it up$'))
        if order.count():
            count['n'] += 1
            if count['n'] % 3 == 0: order.first.click(timeout=1500); return 'order'
            pg.get_by_role('button', name='Pass', exact=True).click(timeout=1500); return 'pass'
        suits = pg.locator('.eu-suit:not(:disabled)')
        if suits.count():
            passb = pg.get_by_role('button', name='Pass', exact=True)
            count['n'] += 1
            if passb.count() and passb.is_enabled() and count['n'] % 2: passb.click(timeout=1500); return 'pass2'
            suits.first.click(timeout=1500); return 'call'
        disc = pg.get_by_role('button', name=re.compile(r'^Pick a card to discard|^Discard '))
        if disc.count():
            if not pg.locator('.ct-hand button.pc.sel').count(): pg.locator('.ct-hand button.pc').first.click(position=LEFT, timeout=1500); settle(60)
            pg.get_by_role('button', name=re.compile(r'^Discard ')).click(timeout=1500); return 'discard'
        mine = pg.get_by_role('button', name=re.compile(r'^Tap a card to play|^Play '))
        if mine.count():
            ok = pg.locator('.ct-hand button.pc:not(.dim)')
            if ok.count():
                if not pg.locator('.ct-hand button.pc.sel').count(): ok.first.click(position=LEFT, timeout=1500); settle(60)
                pg.get_by_role('button', name=re.compile(r'^Play ')).click(timeout=1500); return 'play'
    except Exception:
        return 'retry'
    return 'idle'

def snap_view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: three computers fill the seats', a.page.locator('.gk-cpu').count() == 3)
    a.page.get_by_role('button', name='5', exact=True).click(); settle(200)
    a.page.get_by_role('button', name='Start game').click(); settle(700)
    check('the first screen: five cards in the hand and the turned-up card in the middle', a.page.locator('.ct-hand .pc').count() == 5 and a.page.locator('.eu-up').count() == 1, a.text()[:200])
    a.shot('eu_start')
    seen = {}; t0 = time.time(); shot = False
    while time.time() - t0 < 300 and not a.has('win!'):
        r = step(a); seen[r] = seen.get(r, 0) + 1
        settle(60 if r in ('idle', 'retry') else 30)
        if seen.get('play', 0) == 3 and not shot: a.shot('eu_play'); shot = True
    check('a whole game against three computers finishes', a.has('win!'), (seen, a.text()[:200]))
    check('the game bid, played and scored', seen.get('play', 0) >= 5 and seen.get('next', 0) >= 1 and (seen.get('order', 0) + seen.get('call', 0) + seen.get('pass', 0) + seen.get('pass2', 0)) >= 1, seen)
    check('game over: standings and the buttons', a.page.locator('.podium-row').count() == 4 and a.page.get_by_role('button', name='Play again').count() == 1)
    a.shot('eu_over')
    check('single person: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    check('two people on one phone: a cover first', h.has('Pass the phone') and h.page.locator('.ct-hand button.pc').count() == 0)
    seen = {}; covers = 0; t0 = time.time(); bot_hands = 0
    while time.time() - t0 < 80 and seen.get('play', 0) < 6:
        st = json.loads(h.page.evaluate("() => JSON.stringify({ actor: window.__lh.local.actor, bots: window.__lh.local.bots })"))
        if st['actor'] in st['bots'] and h.page.locator('.ct-hand button.pc').count(): bot_hands += 1
        r = step(h); seen[r] = seen.get(r, 0) + 1
        if r == 'cover': covers += 1
        settle(50)
    check('both people took their turns behind covers', seen.get('play', 0) >= 6 and covers >= 3, (seen, covers))
    check('nobody\'s hand shows while a computer plays', bot_hands == 0, bot_hands)
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name='5', exact=True).click(); settle(300)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.ct', timeout=10000)
    sa, sb = snap_view(ann), snap_view(bo)
    names = [x['name'] for x in sa['players']]
    check('Ann and Bo are partners (seats 0 and 2)', names[0] == 'Ann' and names[2] == 'Bo' and sum(1 for x in sa['players'] if x['bot']) == 2, names)
    check('each phone is sent only its own five cards (and nobody gets the kitty)', len(sa['myHand']) == 5 and len(sb['myHand']) == 5 and not set(sa['myHand']) & set(sb['myHand']) and 'hands' not in sa and 'kitty' not in sa)
    seen = {}; t0 = time.time()
    while time.time() - t0 < 300 and not (ann.has('win!') and bo.has('win!')):
        for p in (ann, bo):
            r = step(p); seen[r] = seen.get(r, 0) + 1
        settle(50)
    check('an online game finishes and both people see the result', ann.has('win!') and bo.has('win!'), (seen, ann.text()[:120]))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nEuchre browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
