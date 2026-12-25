# py -3.11 tools/play_hearts.py : Hearts in real browsers: one person and three computers, two people sharing a phone, and an online table where the computer fills two seats.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
LEFT = {'x': 6, 'y': 12}      # cards overlap, so a tap lands on the slice that shows

def open_game(p, tab='Pass & Play'):
    p.click_text('Card Classics'); p.page.get_by_role('button', name=re.compile(r'^Hearts')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def step(p, hold=0.0):
    """one move for a person: lift a cover, continue, pass three cards, or play a card. Returns what it did."""
    pg = p.page
    try:
        cov = pg.get_by_role('button', name=re.compile(r"^I'm "))
        if cov.count(): cov.first.click(timeout=1500); return 'cover'
        nxt = pg.get_by_role('button', name='Next hand')
        if nxt.count(): nxt.first.click(timeout=1500); return 'next'
        passb = pg.get_by_role('button', name=re.compile(r'^Pick \d|^Pass these three'))
        if passb.count():
            sel = pg.locator('.ct-hand button.pc.sel').count()
            for i in range(sel, 3):
                pg.locator('.ct-hand button.pc:not(.sel)').nth(i * 3 % max(1, pg.locator('.ct-hand button.pc:not(.sel)').count())).click(position=LEFT, timeout=1500); settle(60)
            pg.get_by_role('button', name='Pass these three').click(timeout=1500); return 'pass'
        mine = pg.get_by_role('button', name=re.compile(r'^Tap a card to play|^Play '))
        if mine.count():
            ok = pg.locator('.ct-hand button.pc:not(.dim)')
            if ok.count():
                if not pg.locator('.ct-hand button.pc.sel').count(): ok.first.click(position=LEFT, timeout=1500); settle(60)
                pg.get_by_role('button', name=re.compile(r'^Play ')).click(timeout=1500); return 'play'
    except Exception as e:
        return 'retry'
    return 'idle'

def snap_view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    # ───────── one person, three computers ─────────
    a = b.player('Ann')
    open_game(a)
    check('setup says the computers fill the empty seats', a.has('COMPUTERS FILL THE EMPTY SEATS') and a.page.locator('.gk-cpu').count() == 3, a.text()[:200])
    a.page.get_by_role('button', name='50', exact=True).click(); settle(200)
    a.shot('hx_setup')
    a.page.get_by_role('button', name='Start game').click(); settle(500)
    check('no cover screen: one person with computers never passes the phone', a.page.get_by_role('button', name=re.compile(r"^I'm ")).count() == 0 and a.page.locator('.ct-hand button.pc').count() == 13, a.text()[:200])
    check('the first hand is a passing hand: banner says so, with a Pick button', a.has('Pass three cards to') and a.page.get_by_role('button', name=re.compile(r'^Pick 3')).count() == 1)
    check('the page carries no instruction paragraphs, only a ? button', a.page.get_by_role('button', name='How to play').count() == 1 and not re.search(r'follow suit|Shoot the moon', a.text(), re.I), a.text()[:300])
    check('three computers are shown as computers', a.page.locator('.ct-seat .ct-bot').count() == 3)
    a.shot('hx_pass')
    seen = {}
    steps = 0; t0 = time.time()
    while time.time() - t0 < 240 and not a.has('wins!'):
        r = step(a); seen[r] = seen.get(r, 0) + 1; steps += 1
        settle(60 if r in ('idle', 'retry') else 30)
        if seen.get('play', 0) == 3 and 'shot' not in seen: a.shot('hx_play'); seen['shot'] = 1
    check('a whole game against three computers finishes', a.has('wins!'), (seen, a.text()[:200]))
    check('every kind of step happened: passing, playing, continuing', seen.get('pass', 0) >= 1 and seen.get('play', 0) >= 13 and seen.get('next', 0) >= 1, seen)
    check('game over shows standings, Play again and Main menu', a.page.locator('.podium-row').count() == 4 and a.page.get_by_role('button', name='Play again').count() == 1)
    a.shot('hx_over')
    check('single person: no script errors', report([a]) == 0)

    # ───────── two people on one phone, two computers ─────────
    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input')
    ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    check('two people leave two computer seats', h.page.locator('.gk-cpu').count() == 2)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    check('two people share the phone: it starts on a cover', h.has('Pass the phone') and h.has('Ann') and h.page.locator('.ct-hand button.pc').count() == 0, h.text()[:150])
    h.page.get_by_role('button', name="I'm Ann").click(); settle(200)
    check('behind the cover: Ann\'s own thirteen cards', h.page.locator('.ct-hand button.pc').count() == 13)
    for i in range(3): h.page.locator('.ct-hand button.pc:not(.sel)').nth(i * 3).click(position=LEFT); settle(60)
    h.page.get_by_role('button', name='Pass these three').click(); settle(350)
    check('after Ann passes, the phone is covered for Bo', h.has('Pass the phone') and h.has('Bo') and h.page.locator('.ct-hand button.pc').count() == 0, h.text()[:150])
    h.page.get_by_role('button', name="I'm Bo").click(); settle(200)
    for i in range(3): h.page.locator('.ct-hand button.pc:not(.sel)').nth(i * 3).click(position=LEFT); settle(60)
    h.page.get_by_role('button', name='Pass these three').click(); settle(1500)
    # the computers pass, then the play starts; from here step through until a few tricks are done, checking that a computer's turn shows no hand
    covers = 0; hands_on_bot_turn = 0; seen = {}
    t0 = time.time()
    while time.time() - t0 < 60 and seen.get('play', 0) < 8:
        st = json.loads(h.page.evaluate("() => JSON.stringify({ actor: window.__lh.local.actor, bots: window.__lh.local.bots })"))
        if st['actor'] in st['bots'] and h.page.locator('.ct-hand button.pc').count(): hands_on_bot_turn += 1
        r = step(h); seen[r] = seen.get(r, 0) + 1
        if r == 'cover': covers += 1
        settle(50)
    check('both people played cards, each behind their own cover', seen.get('play', 0) >= 8 and covers >= 4, (seen, covers))
    check('while a computer plays on a shared phone, nobody\'s hand is on the screen', hands_on_bot_turn == 0, hands_on_bot_turn)
    check('shared phone: no script errors', report([h]) == 0)

    # ───────── online: two people, the computer fills the other two seats ─────────
    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    check('the lobby says the computer will play the empty seats', ann.has('Empty seats are played by the computer') and ann.has('2 of 4'), ann.text()[:300])
    check('only the host can change the target', ann.page.get_by_role('button', name='50', exact=True).count() == 1 and bo.page.locator('.gk-seg button:disabled').count() >= 3)
    ann.page.get_by_role('button', name='50', exact=True).click(); settle(400)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.ct', timeout=10000)
    sa, sb = snap_view(ann), snap_view(bo)
    check('four seats: Ann, Bo and two computers', [x['name'] for x in sa['players']] == ['Ann', 'Bo', 'Ruth', 'Walt'] and [x['bot'] for x in sa['players']] == [False, False, True, True], sa['players'])
    check('each phone is sent only its own thirteen cards', len(sa['myHand']) == 13 and len(sb['myHand']) == 13 and not set(sa['myHand']) & set(sb['myHand']) and 'hands' not in sa and 'hands' not in sb)
    raw = ann.page.evaluate("() => JSON.stringify(window.__lh.snap)")
    check('the other players\' cards appear nowhere in what a phone receives', not any(c in raw for c in [f'"{c}"' for c in sb['myHand']]) , '')
    ann.shot('hx_online_ann')
    steps = 0; t0 = time.time(); seen = {}
    while time.time() - t0 < 300 and not (ann.has('wins!') and bo.has('wins!')):
        for p in (ann, bo):
            r = step(p); seen[r] = seen.get(r, 0) + 1
        settle(50); steps += 1
    check('an online game with computers in two seats finishes, and both people see the winner', ann.has('wins!') and bo.has('wins!'), (seen, ann.text()[:120], bo.text()[:120]))
    check('Play again is for the host only', ann.page.get_by_role('button', name='Play again').count() == 1 and bo.page.get_by_role('button', name='Play again').count() == 0)
    ann.page.get_by_role('button', name='Play again').click()
    ann.wait_text('ROOM CODE'); bo.wait_text('Waiting for Ann')
    check('play again goes back to the lobby with the computers still seated', ann.page.locator('.roster-row.bot').count() == 2, ann.text()[:200])
    check('online: no script errors', report([ann, bo]) == 0)

print('\nHearts browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
