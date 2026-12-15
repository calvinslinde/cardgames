# py -3.11 tools/play_scribble.py : Scribbl.io in real browsers: two players on one phone, and three phones online with live drawing.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)
def settle(ms=300): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)
def open_game(p, tab='Pass & Play'):
    p.click_text('Creative'); p.page.get_by_role('button', name=re.compile('^Scribbl')).first.click(); p.wait_text('Pass & Play'); settle(300)
    if tab != 'Pass & Play': btn(p, tab, exact=True).click()
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(200); return True
    return False
def scribble(p):
    box = p.page.locator('.pad-canvas').bounding_box(); x, y, w, h = box['x'], box['y'], box['width'], box['height']
    p.page.mouse.move(x + w * 0.2, y + h * 0.5); p.page.mouse.down()
    for i in range(1, 10): p.page.mouse.move(x + w * (0.2 + 0.06 * i), y + h * (0.5 + 0.2 * ((i % 3) - 1) / 1.5))
    p.page.mouse.up(); settle(200)
def ink(p, sel):
    return p.page.evaluate("(sel) => { const c = document.querySelector(sel); if (!c) return -1; const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++; return n; }", sel)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # ───────────── one phone ─────────────
    a = b.player('Ann'); open_game(a)
    t = a.text().lower()
    check('setup: player names, rounds and drawing time; no instructions on the page', a.page.locator('.gk-name-row input').count() == 2 and 'rounds' in t and 'drawing time' in t and not re.search(r'type guesses|secret word', t), a.text()[:200])
    check('a ? help button holds the rules', btn(a, 'How to play').count() == 1)
    btn(a, '1', exact=True).click(); settle(100)
    btn(a, 'Start game').click(); settle(500)
    check('the phone is covered before the first drawer', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 1')
    cover(a)
    check('three words to choose from', a.page.locator('.chain-choice').count() == 3 and a.has('Player 1: pick a word'))
    word = a.page.locator('.chain-choice').first.inner_text().strip()
    a.page.locator('.chain-choice').first.click(); settle(500)
    check('the drawing screen has the pad, a clock, a peek button and a "who guessed it" row; the word is hidden', a.page.locator('.pad-canvas').count() == 1 and a.page.locator('.cp-timer').count() == 1 and btn(a, 'Show the word').count() == 1 and word not in a.text() and btn(a, 'Player 2', exact=True).count() == 1)
    a.shot('sc_local_draw')
    scribble(a)
    btn(a, 'Show the word').click(); settle(400)
    check('peeking shows the word, then it hides again', word in a.text())
    settle(3400)
    check('and it hides on its own', word not in a.text())
    btn(a, 'Player 2', exact=True).click(); settle(500)
    check('picking who got it ends the turn: the word, the points and a Next button', a.has(word) and re.search(r'\+\d+', a.text()) is not None and btn(a, 'Next drawing').count() == 1, a.text()[:200])
    a.shot('sc_local_result')
    btn(a, 'Next drawing').click(); settle(400)
    check('then the phone is covered for Player 2', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 2')
    cover(a); a.page.locator('.chain-choice').nth(1).click(); settle(400)
    btn(a, 'Nobody got it').click(); settle(400)
    check('giving up shows the word and scores nothing', 'given up on' in a.text().lower() and a.page.locator('.sc-gain').count() == 0 and a.has('Nobody scored'))
    check('the last drawing says See the winner', btn(a, 'See the winner').count() == 1)
    btn(a, 'See the winner').click(); settle(500)
    check('the game ends with a winner, the podium and Play again', a.has('Player 2 wins!') and a.page.locator('.podium-row').count() == 2 and btn(a, 'Play again').count() == 1)
    check('Scribbl.io local: no script errors', report([a]) == 0)

    # ───────────── three phones online ─────────────
    ann = b.player('Ann2'); bo = b.player('Bo2'); cy = b.player('Cy2')
    open_game(ann, 'Online Room'); btn(ann, 'Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    for g in (bo, cy):
        open_game(g, 'Online Room'); g.page.fill('#gk-code', code); btn(g, 'Join', exact=True).first.click(); g.wait_text('Waiting for Ann2')
    ann.wait_text('Cy2')
    btn(ann, '1', exact=True).click(); settle(300)
    btn(ann, 'Start game').click()
    for p in (ann, bo, cy): p.page.wait_for_selector('.turn-banner', timeout=10000)
    check('the drawer picks a word; the others wait', ann.page.locator('.chain-choice').count() == 3 and bo.has('Ann2 is choosing') and cy.page.locator('.chain-choice').count() == 0)
    wo = ann.page.locator('.chain-choice').nth(2).inner_text().strip()
    ann.page.locator('.chain-choice').nth(2).click(); settle(900)
    check('the drawer gets the pad and sees the word', ann.page.locator('.pad-canvas').count() == 1 and ann.has(wo))
    check('the guessers get a canvas, the shape of the word and a guess box, but not the word', bo.page.locator('.pad-canvas.view').count() == 1 and bo.page.locator('.sc-mask').count() == 1 and bo.page.locator('input[data-keep="sc-guess"]').count() == 1 and wo not in bo.text() and wo not in cy.text())
    snap = bo.page.evaluate("() => JSON.stringify(__lh.snap)")
    check("a guesser's phone is never sent the word", wo not in snap and '"choices":[' not in snap, snap[:200])
    check('the mask has one blank per letter', bo.page.locator('.sc-mask').inner_text().count('_') == len(re.sub(r'[^A-Za-z0-9]', '', wo)), (bo.page.locator('.sc-mask').inner_text(), wo))
    scribble(ann); settle(900)
    check("a stroke drawn by the drawer shows on the guessers' canvases", ink(bo, '.pad-canvas.view') > 100 and ink(cy, '.pad-canvas.view') > 100, (ink(bo, '.pad-canvas.view'), ink(cy, '.pad-canvas.view')))
    bo.page.fill('input[data-keep="sc-guess"]', 'completely wrong'); btn(bo, 'Guess').click(); settle(700)
    check('a wrong guess shows in everybody\'s chat', all(p.has('completely wrong') for p in (ann, bo, cy)))
    # redraws (the chat arrived) must not wipe the canvas
    check("and the guessers' canvas survives the redraw", ink(bo, '.pad-canvas.view') > 100 and ink(ann, '.pad-canvas') > 100)
    bo.page.fill('input[data-keep="sc-guess"]', wo.lower()); btn(bo, 'Guess').click(); settle(800)
    check('a right guess says so without giving the word away', all(p.has('Bo2 got it!') for p in (ann, bo, cy)) and wo not in cy.text() and bo.has('You got it'))
    cy.page.fill('input[data-keep="sc-guess"]', wo); btn(cy, 'Guess').click(); settle(900)
    check('when everyone has it the answer and the points show on every phone', all(p.has(wo) and p.page.locator('.sc-gain').count() >= 2 for p in (ann, bo, cy)) and all('everyone got it!' in p.text().lower() for p in (ann, bo, cy)), [p.text()[:120] for p in (ann, bo, cy)])
    btn(bo, 'Next drawing').click(); settle(800)
    check('then Bo picks next, on every phone', bo.page.locator('.chain-choice').count() == 3 and ann.has('Bo2 is choosing'))
    bo.page.locator('.chain-choice').first.click(); settle(700)
    btn(bo, 'Give up on this word').click(); settle(800)
    check('a drawer can give up on a word', all('given up on' in p.text().lower() for p in (ann, bo, cy)))
    btn(ann, 'Next drawing').click(); settle(700)
    cy.page.locator('.chain-choice').first.click(); settle(600)
    btn(cy, 'Give up on this word').click(); settle(700)
    check('the last drawing says See the winner', btn(ann, 'See the winner').count() == 1)
    btn(ann, 'See the winner').click(); settle(800)
    check('everyone sees the winner, Play again is for the host only', all(('wins!' in p.text().lower() or 'a tie' in p.text().lower()) for p in (ann, bo, cy)) and btn(ann, 'Play again').count() == 1 and btn(bo, 'Play again').count() == 0)
    check('Scribbl.io online: no script errors', report([ann, bo, cy]) == 0)

print('\nScribbl.io browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
