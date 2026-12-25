# py -3.11 tools/play_codebreaker.py : Code Breaker in real browsers: cracking the computer's code, the computer cracking yours, two people on one phone, and an online table.
import sys, os, time, re, json, random
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
rnd = random.Random(2)

def open_game(p, tab='Pass & Play'):
    p.click_text('Board Classics'); p.page.get_by_role('button', name=re.compile(r'^Code Breaker')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def view(p):
    return json.loads(p.page.evaluate("() => JSON.stringify(window.__lh.snap ? window.__lh.snap.view : window.__lh.local.view(window.__lh.local.viewer))"))

def fill(p, colours=None):
    """tap colours into the open row, then press the main button (Guess or Lock in the code); returns what the button said"""
    pg = p.page
    pal = pg.locator('.cbk-pal')
    n = pal.count()
    pegs = pg.locator('.cbk-row.active .cbk-peg, .cbk-code .cbk-slot .cbk-peg').count() or 4
    for i in range(4 if colours is None else len(colours)):
        c = rnd.randrange(n) if colours is None else colours[i]
        pal.nth(c).click(timeout=1500); settle(40)
    btn = pg.get_by_role('button', name=re.compile(r'^Guess$|^Lock in the code$'))
    label = btn.first.inner_text()
    btn.first.click(timeout=1500)
    return label

def over(p): return p.has('wins!') or p.has('A draw')

def step(p):
    pg = p.page
    try:
        nxt = pg.get_by_role('button', name=re.compile(r'^Next round|^See the result'))
        if nxt.count(): nxt.first.click(timeout=1500); return 'next'
        cov = pg.get_by_role('button', name=re.compile(r"^I'm "))
        if cov.count(): cov.first.click(timeout=1500); return 'cover'
        if pg.locator('.cbk-pal').count(): fill(p); return 'fill'
    except Exception:
        return 'retry'
    return 'idle'

with Stack(with_worker=True, fast='away') as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    check('setup: one person and one computer; pegs, colours, guesses and rounds are choosable', a.page.locator('.gk-cpu').count() == 1 and a.page.get_by_role('button', name='12', exact=True).count() >= 1)
    a.page.get_by_role('button', name='Start game').click(); settle(700)
    check('round one: the person guesses; a palette of six colours, ten empty rows, a hidden code', a.page.locator('.cbk-pal').count() == 6 and a.page.locator('.cbk-row').count() == 10 and a.page.locator('.cbk-peg.hidden').count() == 4 and a.has('Guess the code'), a.text()[:200])
    check('the page carries no rules text, only a ? button', a.page.get_by_role('button', name='How to play').count() == 1 and not re.search(r'black pin|white pin', a.text(), re.I))
    a.shot('cbk_start')
    check('the Guess button is off until the row is full', a.page.get_by_role('button', name='Fill every peg').is_disabled())
    fill(a); settle(500)
    check('a guess adds a row with pins to the board', a.page.locator('.cbk-row:not(.empty):not(.active)').count() == 1 and a.page.locator('.cbk-pin').count() >= 4 and a.has('9 guesses left'), a.text()[:200])
    a.page.locator('.cbk-pal').first.click(); settle(80)
    a.page.locator('.cbk-row.active .cbk-slot').first.click(); settle(80)
    check('tapping a peg in the open row takes it out again', a.page.locator('.cbk-row.active .cbk-peg.hole').count() == 4)
    t0 = time.time(); steps = 0
    while time.time() - t0 < 120 and not a.page.get_by_role('button', name=re.compile(r'^Next round|^See the result')).count():
        if a.page.locator('.cbk-pal').count(): fill(a); steps += 1
        settle(150)
    check('the round ends (cracked or out of guesses) and shows the code and the score', a.page.get_by_role('button', name=re.compile(r'^Next round')).count() == 1 and a.page.locator('.cbk-code.open').count() == 1 and a.has('scores'), a.text()[:240])
    a.shot('cbk_roundover')
    a.page.get_by_role('button', name=re.compile(r'^Next round')).click(); settle(1500)
    check('round two: the person sets the code and the computer breaks it', a.has('Make your secret code') or a.has('is guessing') or a.has('is thinking'), a.text()[:200])
    if a.page.locator('.cbk-pal').count(): fill(a)
    t0 = time.time()
    while time.time() - t0 < 120 and not over(a): settle(300)
    check('the computer cracks the code and the match ends with a winner (or a draw), both rounds listed, and the buttons', over(a) and a.page.locator('.cbk-h').count() == 2 and a.page.get_by_role('button', name='Play again').count() == 1, a.text()[:240])
    a.shot('cbk_over')
    check('against the computer: no script errors', report([a]) == 0)

    h = b.player('Hot')
    open_game(h)
    h.page.get_by_role('button', name='+ Add player').click(); settle(150)
    ins = h.page.locator('.gk-name-row input'); ins.nth(0).fill('Ann'); ins.nth(1).fill('Bo'); settle(100)
    h.page.get_by_role('button', name='Start game').click(); settle(500)
    check('two people on one phone: a cover for the one making the code', h.has('Pass the phone') and h.has('Bo'))
    seen = {}; t0 = time.time()
    while time.time() - t0 < 40 and seen.get('fill', 0) < 4:
        r = step(h); seen[r] = seen.get(r, 0) + 1; settle(120)
    check('the code is made behind a cover, then the other person guesses behind theirs', seen.get('cover', 0) >= 2 and seen.get('fill', 0) >= 3, seen)
    check('shared phone: no script errors', report([h]) == 0)

    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click(); bo.wait_text('Waiting for Ann')
    ann.wait_text('Bo')
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo): p.page.wait_for_selector('.cbk-board', timeout=10000)
    check('Bo (second) sets the code, Ann waits', bo.has('Make your secret code') and ann.has('is making a code'), (bo.text()[:100], ann.text()[:100]))
    fill(bo, [0, 1, 2, 3]); settle(800)
    sa, sb = view(ann), view(bo)
    check('Ann never receives the code; Bo does', sa['secret'] is None and sb['secret'] == [0, 1, 2, 3] and 'secret' in sb, (sa.get('secret'), sb.get('secret')))
    raw = ann.page.evaluate("() => JSON.stringify(window.__lh.snap)")
    check('the code appears nowhere in what Ann\'s phone receives', '"secret":null' in raw.replace(' ', ''), raw[:300])
    fill(ann, [0, 1, 2, 3]); settle(800)
    check('a correct guess ends the round for both', ann.page.get_by_role('button', name=re.compile(r'^Next round')).count() == 1 and bo.page.get_by_role('button', name=re.compile(r'^Next round')).count() == 1 and bo.has('cracked it in 1'))
    bo.shot('cbk_online')
    check('online: no script errors', report([ann, bo]) == 0)

print('\nCode Breaker browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
