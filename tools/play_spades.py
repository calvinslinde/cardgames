# py -3.11 tools/play_spades.py : Spades in real browsers: one person with three computers (a whole game), two people on one phone, and an online table with two computers.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
LEFT = {'x': 6, 'y': 12}

def open_game(p, tab='Pass & Play'):
    p.click_text('Card Classics'); p.page.get_by_role('button', name=re.compile(r'^Spades')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def step(p, bid=3):
    pg = p.page
    try:
        cov = pg.get_by_role('button', name=re.compile(r"^I'm "))
        if cov.count(): cov.first.click(timeout=1500); return 'cover'
        nxt = pg.get_by_role('button', name='Next hand')
        if nxt.count(): nxt.first.click(timeout=1500); return 'next'
        if pg.locator('.sp-bidgrid').count():
            pg.locator('.sp-bidgrid button', has_text=re.compile(r'^%d$' % bid)).first.click(timeout=1500); settle(60)
            pg.get_by_role('button', name=re.compile(r'^Bid ')).click(timeout=1500); return 'bid'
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
    a.page.get_by_role('button', name='300', exact=True).click(); settle(200)
    a.page.get_by_role('button', name='Start game').click(); settle(600)
    check('one person with computers: no cover, thirteen cards, the bid grid and a Bid button', a.page.locator('.ct-hand .pc').count() == 13 and a.page.locator('.sp-bidgrid button').count() in (13, 14) and a.page.get_by_role('button', name=re.compile(r'^Pick a bid|^Bid ')).count() == 1 or a.has('is bidding'), a.text()[:200])
    check('the page carries no rules text, only a ? button', a.page.get_by_role('button', name='How to play').count() == 1)
    a.shot('sp_start')
    seen = {}; t0 = time.time(); shot = False
    while time.time() - t0 < 300 and not a.has('win!'):
        r = step(a, bid=2 + int(time.time()) % 3); seen[r] = seen.get(r, 0) + 1
        settle(60 if r in ('idle', 'retry') else 30)
        if seen.get('play', 0) == 4 and not shot: a.shot('sp_play'); shot = True
    check('a whole game against three computers finishes', a.has('win!'), (seen, a.text()[:200]))
    check('the game bid, played and scored', seen.get('bid', 0) >= 1 and seen.get('play', 0) >= 13 and seen.get('next', 0) >= 1, seen)
    check('game over: standings and the buttons', a.page.locator('.podium-row').count() == 4 and a.page.get_by_role('button', name='Play again').count() == 1)
    a.shot('sp_over')
    check('single person: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    check('two people on one phone: a cover first', h.has('Pass the phone') and h.page.locator('.ct-hand button.pc').count() == 0)
    seen = {}; covers = 0; t0 = time.time(); bot_hands = 0
    while time.time() - t0 < 60 and seen.get('play', 0) < 6:
        st = json.loads(h.page.evaluate("() => JSON.stringify({ actor: window.__lh.local.actor, bots: window.__lh.local.bots })"))
        if st['actor'] in st['bots'] and h.page.locator('.ct-hand button.pc').count(): bot_hands += 1
        r = step(h); seen[r] = seen.get(r, 0) + 1
        if r == 'cover': covers += 1
        settle(50)
    check('both people bid and played behind covers', seen.get('bid', 0) >= 2 and seen.get('play', 0) >= 6 and covers >= 4, (seen, covers))
    check('nobody\'s hand shows while a computer plays', bot_hands == 0, bot_hands)
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name='300', exact=True).click(); settle(300)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.ct', timeout=10000)
    sa, sb = snap_view(ann), snap_view(bo)
    check('Ann and Bo are partners: seats 0 and 2, with two computers between them', [x['name'] for x in sa['players']][0] == 'Ann' and [x['name'] for x in sa['players']][2] == 'Bo' and sum(1 for x in sa['players'] if x['bot']) == 2, sa['players'])
    check('each phone is sent only its own cards', len(sa['myHand']) == 13 and len(sb['myHand']) == 13 and not set(sa['myHand']) & set(sb['myHand']) and 'hands' not in sa)
    seen = {}; t0 = time.time()
    while time.time() - t0 < 300 and not (ann.has('win!') and bo.has('win!')):
        for p in (ann, bo):
            r = step(p); seen[r] = seen.get(r, 0) + 1
        settle(50)
    check('an online game finishes and both people see the result', ann.has('win!') and bo.has('win!'), (seen, ann.text()[:120]))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nSpades browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
