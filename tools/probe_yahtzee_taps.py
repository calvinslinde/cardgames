# py -3.11 tools/probe_yahtzee_taps.py : do the dice you tap to keep always stay kept? (his 12/15 report: "sometimes it wouldnt save dice across rolls")
# Drives the page the way a fast player does: taps dice the moment they land, taps while the screen redraws under the finger, reloads in the
# middle of a turn, rolls twice in a row on a slow connection, and then plays a lot of random turns and checks the one thing that matters:
# a die you meant to keep is never rolled again.
import sys, os, time, re, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab='Pass & Play'):
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name='Yahtzee').first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def kept(p):
    return p.page.evaluate("() => [...document.querySelectorAll('.yz-roller .die')].map(d => d.classList.contains('kept') ? 1 : 0)")

def faces(p):
    return p.page.evaluate("() => [...document.querySelectorAll('.yz-roller .die')].map(d => d.querySelectorAll('.pip').length)")

def state(p):
    return p.page.evaluate("() => { const g = window.__lh; const v = g && (g.local ? g.local.state : (g.snap && g.snap.view)); return v ? { dice: v.dice.slice(), held: v.held.slice(), rollsLeft: v.rollsLeft, rollSeq: v.rollSeq, rolled: v.rolled } : null; }")

def centres(p):
    out = []
    for i in range(5):
        b = p.page.locator('.yz-roller .die').nth(i).bounding_box()
        out.append((b['x'] + b['width'] / 2, b['y'] + b['height'] / 2))
    return out

def tap(p, c, i):
    p.page.touchscreen.tap(c[i][0], c[i][1])

def wait_until(t0, secs):
    d = t0 + secs - time.time()
    if d > 0: time.sleep(d)

def new_local(b, name):
    p = b.player(name); open_game(p)
    p.page.get_by_role('button', name='Start game').click(); time.sleep(0.4)
    return p

def roll_first(p):
    c = centres(p)
    t0 = time.time()
    p.page.get_by_role('button', name='Roll', exact=True).click()
    return c, t0

LAND = [0.76 + 0.038 * i for i in range(5)]       # when each die comes to rest after a roll (ROLL_MS + STAGGER_MS * i)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # ── 1. taps the moment each die has landed (the screen used to ignore every tap for the first second) ───────────
    p = new_local(b, 'Early')
    c, t0 = roll_first(p)
    for i in range(4):
        wait_until(t0, LAND[i] + 0.05); tap(p, c, i)
    wait_until(t0, 1.7)
    k = kept(p)
    check('dice tapped as they land are kept', k == [1, 1, 1, 1, 0], k)
    before = faces(p)
    p.page.get_by_role('button', name=re.compile(r'^Roll')).click(); time.sleep(1.5)
    after = faces(p); k2 = kept(p)
    check('those dice keep their faces on the next roll', after[:4] == before[:4], (before, after))
    check('and are still marked for the roll after that', k2 == [1, 1, 1, 1, 0], k2)
    check('early taps: no script errors', report([p]) == 0)

    # ── 2. a tap while the screen is redrawn under the finger ────────────────────────────────────────────────────────
    p = new_local(b, 'Redraw')
    c, t0 = roll_first(p); wait_until(t0, 1.6)
    p.page.mouse.move(c[2][0], c[2][1]); p.page.mouse.down()
    p.page.evaluate("() => window.__lh.drawLocal()")        # what an update from the table or the end of an animation does
    time.sleep(0.08)
    p.page.mouse.up(); time.sleep(0.4)
    k = kept(p)
    check('a tap that is interrupted by a redraw still keeps the die', k[2] == 1, k)
    p.page.touchscreen.tap(c[4][0], c[4][1]); time.sleep(0.2)
    check('a plain tap keeps the die too', kept(p)[4] == 1, kept(p))
    check('and a tap on a kept die lets it go', (tap(p, c, 4), time.sleep(0.2), kept(p)[4])[2] == 0)
    check('redraw tap: no script errors', report([p]) == 0)

    # ── 3. the redraw that ends the roll animation lands just as a finger goes down ──────────────────────────────────
    hits = 0; runs = 5
    for r in range(runs):
        q = new_local(b, f'End{r}')
        c, t0 = roll_first(q)
        wait_until(t0, 0.90 + 0.025 * r)                      # press right where the roll settles and the screen redraws
        q.page.mouse.move(c[1][0], c[1][1]); q.page.mouse.down(); time.sleep(0.12); q.page.mouse.up()
        wait_until(t0, 1.8)
        if kept(q)[1] == 1: hits += 1
        else: print('   missed run', r, faces(q), kept(q))
    check('a tap that starts as the roll settles is never lost', hits == runs, f'{hits}/{runs}')

    # ── 4. marks survive a reload in the middle of a turn ────────────────────────────────────────────────────────────
    p = new_local(b, 'Reload')
    c, t0 = roll_first(p); wait_until(t0, 1.6)
    tap(p, c, 0); tap(p, c, 3); time.sleep(0.2)
    pre = (faces(p), kept(p))
    p.page.reload(wait_until='domcontentloaded'); p.page.wait_for_selector('#app .fade-in'); time.sleep(0.4)
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name='Yahtzee').first.click(); p.wait_text('Game in progress')
    p.page.get_by_role('button', name='Resume game').click(); time.sleep(1.0)
    post = (faces(p), kept(p))
    check('after a reload the dice and the marks you had put on them are back', post == pre and pre[1] == [1, 0, 0, 1, 0], (pre, post))
    check('reload: no script errors', report([p]) == 0)

    # ── 5. many random turns: a die you meant to keep is never rolled again ───────────────────────────────────────────
    rnd = random.Random(1215)
    p = new_local(b, 'Fuzz')
    bad = []; rolls_checked = 0; turns = 0
    t_start = time.time()
    while turns < 14 and time.time() - t_start < 170:
        c, t0 = roll_first(p)
        base = [False] * 5                            # what is marked when the roll lands: the dice kept for that roll stay kept for the next one
        for roll_no in range(2):                      # after the first roll: tap some dice, roll again (up to twice)
            st0 = state(p)
            intend = base[:]
            t = rnd.choice([0.80, 0.90, 1.0, 1.1, 1.3])
            order = list(range(5)); rnd.shuffle(order)
            for i in order[:rnd.randint(0, 4)]:
                wait_until(t0, max(t, LAND[i] + 0.04)); tap(p, c, i); intend[i] = not intend[i]
                t += rnd.choice([0.0, 0.05, 0.15, 0.3])
            wait_until(t0, max(t + 0.15, 1.2))
            shown = kept(p)
            if shown != [int(x) for x in intend]: bad.append(('marks', turns, roll_no, intend, shown))
            if intend.count(True) == 5: break
            btn = p.page.get_by_role('button', name=re.compile(r'^Roll'))
            if btn.count() == 0: break
            t0 = time.time(); btn.click()
            st1 = state(p); rolls_checked += 1
            for i in range(5):
                if intend[i] and st1['dice'][i] != st0['dice'][i]: bad.append(('rerolled', turns, roll_no, i, intend, st0['dice'], st1['dice']))
            if st1['held'] != intend: bad.append(('held', turns, roll_no, intend, st1['held']))
            base = st1['held']
            if st1['rollsLeft'] == 0: break
        wait_until(t0, 1.5)
        cell = p.page.locator('button.score-cell.preview-score').first
        if cell.count():
            cell.click(); p.page.locator('.yz-confirm .btn').click(); time.sleep(0.25)
        turns += 1
        if p.has('wins!') or p.has('A tie'): break
    check(f'random play: marks always show what was tapped and no kept die is rolled again ({rolls_checked} rolls over {turns} turns)', not bad and rolls_checked > 8, (len(bad), bad[:3]))
    check('random play: no script errors', report([p]) == 0)

    # ── 6. online, two phones: the same things over the real room server ──────────────────────────────────────────────
    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click()
    ann.wait_text('Bo'); bo.wait_text('Waiting for Ann')
    ann.page.get_by_role('button', name='Start game').click(); ann.wait_text('Your turn'); bo.wait_text("Ann's turn")
    c = centres(ann)
    ann.page.get_by_role('button', name='Roll', exact=True).click()
    ann.page.wait_for_function("() => document.querySelectorAll('.yz-roller .die.tumbling').length > 0", timeout=8000)
    t0 = time.time()                                   # the roll has arrived and the dice are in the air
    for i in range(4):
        wait_until(t0, LAND[i] + 0.05); tap(ann, c, i)
    wait_until(t0, 1.7)
    check('online: dice tapped as they land are kept', kept(ann) == [1, 1, 1, 1, 0], kept(ann))
    before = state(ann)
    # the same Roll arriving twice (a double tap on a slow connection): the table rolls once and says nothing
    ann.page.evaluate("() => { const v = __lh.snap.view; const a = { type: 'roll', keep: [true, true, true, true, false], at: v.rollSeq }; __lh.client.act(a); __lh.client.act(a); }")
    time.sleep(2.0)
    after = state(ann)
    check('online: a roll sent twice rolls once and keeps the kept dice', after['rollsLeft'] == before['rollsLeft'] - 1 and after['dice'][:4] == before['dice'][:4], (before, after))
    toast = ann.page.evaluate("() => { const t = document.getElementById('toast'); return t && t.classList.contains('show') ? t.textContent : ''; }")
    check('online: the repeat is ignored without an error message', 'already' not in toast.lower(), toast)
    check('online: the other phone sees the same dice with the same dice kept', faces(bo) == after['dice'] and kept(bo) == [1, 1, 1, 1, 0], (faces(bo), kept(bo), after))
    # a mark tapped and not rolled yet, then a reload and rejoin
    tap(ann, c, 0); time.sleep(0.3)
    check('online: letting a die go shows at once', kept(ann) == [0, 1, 1, 1, 0], kept(ann))
    ann.page.reload(wait_until='domcontentloaded'); ann.page.wait_for_selector('#app .fade-in'); time.sleep(0.4)
    ann.page.get_by_role('button', name='Rejoin My Game').click(); ann.wait_text('Your turn', 8000); time.sleep(1.3)
    check('online: after a reload and rejoin the marks tapped but not rolled yet are back', kept(ann) == [0, 1, 1, 1, 0], kept(ann))
    # an update from the table arrives while a finger is down on a die
    ann.page.mouse.move(c[4][0], c[4][1]); ann.page.mouse.down()
    ann.page.evaluate("() => window.__lh.redrawOnline()")
    time.sleep(0.08); ann.page.mouse.up(); time.sleep(0.4)
    check('online: a tap that an update from the table interrupted still counts', kept(ann)[4] == 1, kept(ann))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nYahtzee tap probe:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
