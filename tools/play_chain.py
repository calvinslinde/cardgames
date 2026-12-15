# py -3.11 tools/play_chain.py : Telestrations on one phone, and Telephone Doodles on three phones online, with real drawing.
import sys, os, time, re, json, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)
def settle(ms=300): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)
def open_game(p, tile, tab='Pass & Play'):
    p.click_text('Creative'); p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); p.wait_text('Pass & Play'); settle(300)
    if tab != 'Pass & Play': btn(p, tab, exact=True).click()
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(200); return True
    return False
def scribble(p):
    box = p.page.locator('.pad-canvas').bounding_box()
    x, y, w, h = box['x'], box['y'], box['width'], box['height']
    p.page.mouse.move(x + w * 0.2, y + h * 0.3); p.page.mouse.down()
    for i in range(1, 9): p.page.mouse.move(x + w * (0.2 + 0.07 * i), y + h * (0.3 + 0.05 * (i % 3)))
    p.page.mouse.up(); settle(150)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # ───────────── Telestrations, one phone, three players ─────────────
    a = b.player('Ann'); open_game(a, 'Telestrations')
    t = a.text().lower()
    check('setup: three player boxes, no clocks (one phone has no shared clock), and no instructions on the page', a.page.locator('.gk-name-row input').count() == 3 and 'timer' not in t and not re.search(r'booklet|secret phrase', t), a.text()[:240])
    check('a ? help button holds the rules', btn(a, 'How to play').count() == 1)
    btn(a, 'How to play').click(); settle(200)
    check('the ? explains the rotation', a.has('How to play Telestrations') and a.has('rotate one seat'))
    btn(a, 'Got it').click(); settle(150)
    btn(a, 'Start game').click(); settle(500)
    check('the phone is covered before the first player', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 1')
    cover(a)
    check('step 1: three secret phrases to choose from, or write your own', a.page.locator('.chain-choice').count() == 3 and a.page.locator('input[data-keep="chain-own"]').count() == 1 and a.has('Pick your secret phrase') and a.has('Step 1 of 3'))
    a.shot('ch_choose')
    first = a.page.locator('.chain-choice').first.inner_text().strip()
    a.page.locator('.chain-choice').first.click(); settle(300)
    check('after a pick the phone is covered for the next player', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 2')
    cover(a); a.page.fill('input[data-keep="chain-own"]', 'a very damp canoe'); btn(a, 'Use mine').click(); settle(300)
    cover(a); a.page.locator('.chain-choice').nth(1).click(); settle(400)
    check('step 2 begins with Player 1 drawing what Player 3 chose (the chain moves one seat)', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 1')
    cover(a)
    check('the drawing step shows the phrase, a pad with colours and tools, and one Hand it in button', a.page.locator('.chain-phrase-text').count() == 1 and a.page.locator('.pad-canvas').count() == 1 and a.page.locator('.pad-swatch').count() >= 8 and btn(a, 'Hand it in').count() == 1 and a.page.locator('.pad-tool').count() >= 3, a.text()[:200])
    a.shot('ch_draw')
    scribble(a)
    btn(a, 'Hand it in').click(); settle(300)
    cover(a)
    # a blank drawing asks first
    btn(a, 'Hand it in').click(); settle(300)
    check('handing in a blank drawing asks first', a.has('blank drawing'))
    btn(a, 'Keep drawing').click(); settle(200); scribble(a); btn(a, 'Hand it in').click(); settle(300)
    cover(a); scribble(a); btn(a, 'Hand it in').click(); settle(400)
    # step 3: guess
    cover(a)
    check('step 3: the drawing is shown and the player writes what it is', a.page.locator('img.pad-picture').count() == 1 and a.page.locator('input[data-keep="chain-text"]').count() == 1 and a.has('Step 3 of 3'))
    a.shot('ch_guess')
    for i, g in enumerate(['a boat?', 'a river thing', 'soggy toast']):
        if i: cover(a)
        a.page.fill('input[data-keep="chain-text"]', g); btn(a, 'Hand it in').click(); settle(350)
    check('then the booklets are shown, one at a time, starting with Player 1\'s', a.has("Player 1's chain") and '1 of 3' in a.text().lower() and a.page.locator('.chain-entry').count() == 1)
    a.shot('ch_reveal1')
    btn(a, 'Next').click(); settle(500)
    check('each tap shows the next entry with who made it', a.page.locator('.chain-entry').count() == 2 and a.page.locator('.chain-author').nth(1).inner_text().strip().lower() == 'player 2' and a.page.locator('.chain-entry img.pad-picture').count() == 1)
    btn(a, 'Next').click(); settle(400)
    check('after the last entry the next booklet is offered', btn(a, 'Next chain').count() == 1)
    btn(a, 'Next chain').click(); settle(300); btn(a, 'Next').click(); settle(300); btn(a, 'Next').click(); settle(300); btn(a, 'Next chain').click(); settle(300); btn(a, 'Next').click(); settle(300); btn(a, 'Next').click(); settle(300)
    check('the last booklet ends with Finish', btn(a, 'Finish').count() == 1)
    btn(a, 'Finish').click(); settle(500)
    check('and the game ends with Play again and Home', a.has("That's every chain") and btn(a, 'Play again').count() == 1)
    check('Telestrations local: no script errors', report([a]) == 0)

    # ───────────── Telephone Doodles, three phones ─────────────
    ann = b.player('Ann2'); bo = b.player('Bo2'); cy = b.player('Cy2')
    open_game(ann, 'Telephone Doodles', 'Online Room'); btn(ann, 'Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    for g in (bo, cy):
        open_game(g, 'Telephone Doodles', 'Online Room'); g.page.fill('#gk-code', code); btn(g, 'Join', exact=True).first.click(); g.wait_text('Waiting for Ann2')
    ann.wait_text('Cy2')
    tl = ann.text().lower()
    check('the lobby offers the clocks, twists, chaos and blur, with clocks on by default', 'drawing twist' in tl and 'chaos' in tl and 'blur drawings' in tl and 'read aloud' in tl and ann.page.locator('.gk-seg button.on', has_text='60s').count() >= 1 and ann.page.locator('.gk-seg button.on', has_text='90s').count() >= 1, ann.text()[:300])
    check('guests see the same settings but cannot change them', bo.page.locator('.gk-seg button:disabled').count() >= 8)
    btn(ann, '30s', exact=True).click(); settle(300)
    btn(ann, 'Start game').click()
    for p in (ann, bo, cy): p.page.wait_for_selector('.turn-banner', timeout=10000)
    check('step 1: everyone is asked to write a phrase, with a clock', all(p.has('Write a phrase') and p.page.locator('.chain-clock').count() == 1 for p in (ann, bo, cy)))
    cl = ann.page.locator('.chain-clock').inner_text().strip()
    check('the clock counts down from what the host chose', cl.endswith('s') and 25 <= int(cl[:-1]) <= 30, cl)
    phrases = {ann: 'a fish on a bicycle', bo: 'a polite thundercloud', cy: 'the moon in a hat'}
    for p, ph in phrases.items():
        p.page.fill('input[data-keep="chain-text"]', ph); btn(p, 'Hand it in').click(); settle(150)
    settle(700)
    check('after step 1 every phone is asked to draw the phrase of the player before them', all('draw' in p.text().lower() and p.page.locator('.chain-phrase-text').count() == 1 for p in (ann, bo, cy)))
    check("Ann draws Cy's phrase, Bo draws Ann's, Cy draws Bo's", ann.page.locator('.chain-phrase-text').inner_text().strip() == 'the moon in a hat' and bo.page.locator('.chain-phrase-text').inner_text().strip() == 'a fish on a bicycle' and cy.page.locator('.chain-phrase-text').inner_text().strip() == 'a polite thundercloud')
    snap = bo.page.evaluate("() => JSON.stringify(__lh.snap)")
    check("a phone is never sent the other chains while the game is on", '"chains"' not in snap and 'polite thundercloud' not in snap and 'moon in a hat' not in snap, snap[:240])
    scribble(ann); btn(ann, 'Hand it in').click(); settle(400)
    check('after handing in, a phone shows who it is waiting for', ann.has('Handed in') and ann.has('Waiting for Bo2, Cy2') and ann.page.locator('.chain-dot.on').count() == 1)
    # a redraw while drawing must not wipe the drawing: Bo draws, then Cy hands in
    scribble(bo); settle(200)
    scribble(cy); btn(cy, 'Hand it in').click(); settle(700)
    pix = bo.page.evaluate("() => { const c = document.querySelector('.pad-canvas'); const d = c.getContext('2d').getImageData(0, 0, c.width, c.height).data; let n = 0; for (let i = 0; i < d.length; i += 4) if (d[i] < 200) n++; return n; }")
    check("another player handing in does not wipe the drawing you are making", pix > 200, pix)
    btn(bo, 'Hand it in').click(); settle(800)
    check('step 3: everyone gets a drawing to describe', all(p.page.locator('img.pad-picture').count() == 1 and p.has('What is this?') for p in (ann, bo, cy)))
    sub = {ann: 'a cat?', bo: 'two clouds', cy: 'a worm'}
    for p, g in sub.items():
        p.page.fill('input[data-keep="chain-text"]', g); btn(p, 'Hand it in').click(); settle(150)
    settle(900)
    check('the reveal starts on every phone with the first chain', all(p.has("Ann2's chain") for p in (ann, bo, cy)))
    check('only the chain\'s starter (or the host) has the Next button', btn(ann, 'Next').count() == 1 and btn(bo, 'Next').count() == 0 and bo.has('Waiting for Ann2'))
    btn(ann, 'Next').click(); settle(600)
    check('every phone shows the second entry', all(p.page.locator('.chain-entry').count() == 2 for p in (ann, bo, cy)))
    btn(ann, 'Next').click(); settle(400); btn(ann, 'Next chain').click(); settle(600)
    check("Bo's chain is Bo's to read out, and the host can still move it on", bo.has("Bo2's chain") and btn(bo, 'Next').count() == 1 and btn(ann, 'Next').count() == 1)
    btn(bo, 'Next').click(); settle(400); btn(ann, 'Next').click(); settle(400); btn(bo, 'Next chain').click(); settle(500)
    btn(cy, 'Next').click(); settle(300); btn(cy, 'Next').click(); settle(300)
    check('the last chain ends with Finish', btn(cy, 'Finish').count() == 1)
    btn(cy, 'Finish').click(); settle(800)
    check('everyone sees the end, and only the host can play again', all(p.has("That's every chain") for p in (ann, bo, cy)) and btn(ann, 'Play again').count() == 1 and btn(bo, 'Play again').count() == 0)
    g = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{stack.wport}/gartic/gallery', timeout=10).read())
    check('the finished game was saved to the doodle gallery with its three chains', len(g) == 1 and len(g[0]['chains']) == 3 and g[0]['players'] == ['Ann2', 'Bo2', 'Cy2'] and g[0]['chains'][0][0]['content'] == 'a fish on a bicycle' and g[0]['chains'][0][1]['type'] == 'draw', json.dumps(g)[:300])
    check('Telephone Doodles online: no script errors', report([ann, bo, cy]) == 0)

print('\nDrawing chain browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
