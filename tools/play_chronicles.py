# py -3.11 tools/play_chronicles.py : Cozy Chronicles in real browsers: three players on one phone, and three phones online.
import sys, os, time, re, json, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)
def settle(ms=300): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)
def open_game(p, tab='Pass & Play'):
    p.click_text('Creative'); p.page.get_by_role('button', name=re.compile('^Cozy Chronicles')).first.click(); p.wait_text('Pass & Play'); settle(300)
    if tab != 'Pass & Play': btn(p, tab, exact=True).click()
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(250); return True
    return False
def scribble(p):
    box = p.page.locator('.pad-canvas').bounding_box(); x, y, w, h = box['x'], box['y'], box['width'], box['height']
    p.page.mouse.move(x + w * 0.2, y + h * 0.5); p.page.mouse.down()
    for i in range(1, 9): p.page.mouse.move(x + w * (0.2 + 0.07 * i), y + h * (0.5 + 0.2 * ((i % 3) - 1) / 1.5))
    p.page.mouse.up(); settle(200)
def fill_words(p, tag):
    inputs = p.page.locator('.sb-field input')
    n = inputs.count()
    for i in range(n): inputs.nth(i).fill(f'{tag}{i}')
    settle(100); btn(p, 'Lock in my words').click(); settle(400)
    return n

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # ───────────── one phone ─────────────
    a = b.player('Ann'); open_game(a)
    check('setup: three player boxes and no instruction text on the page', a.page.locator('.gk-name-row input').count() == 3 and not re.search(r'blanks|storybook', a.text(), re.I), a.text()[:200])
    check('a ? help button holds the rules', btn(a, 'How to play').count() == 1)
    btn(a, 'Start game').click(); settle(500)
    check('the phone is covered before the first player', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 1')
    cover(a)
    check('each player is asked for a few words, with the kind of word named', a.page.locator('.sb-field').count() >= 3 and a.page.locator('.sb-label').first.inner_text().strip() != '' and btn(a, 'Lock in my words').is_disabled())
    a.shot('cc_words')
    n1 = fill_words(a, 'a')
    check('after locking in, the phone is covered for Player 2', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 2')
    cover(a); fill_words(a, 'b'); cover(a); fill_words(a, 'c')
    check('then Player 1 draws a page: the filled-in sentence, a pad and Hand it in', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 1')
    cover(a)
    sent = a.page.locator('.sb-sentence').first.inner_text()
    check("the sentence has the group's words in it and no leftover blanks", '{' not in sent and re.search(r'[abc]\d', sent) is not None, sent)
    check('the pad and Hand it in are there', a.page.locator('.pad-canvas').count() == 1 and btn(a, 'Hand it in').count() == 1)
    scribble(a); a.shot('cc_draw'); btn(a, 'Hand it in').click(); settle(400)
    cover(a); scribble(a); btn(a, 'Hand it in').click(); settle(400)
    cover(a); btn(a, 'Hand it in').click(); settle(300)
    check('a blank page asks first', a.has('blank page')); btn(a, 'Hand it in', exact=True).last.click(); settle(500)
    check('the storybook opens on page one with the picture, the sentence and who drew it', 'page 1 of 3' in a.text().lower() and 'illustrated by player 1' in a.text().lower() and a.page.locator('img.pad-picture').count() == 1 and a.page.locator('.sb-sentence.big').count() == 1)
    a.shot('cc_page')
    btn(a, 'Turn the page').click(); settle(500)
    check('turning the page shows the next one', 'page 2 of 3' in a.text().lower() and 'illustrated by player 2' in a.text().lower())
    btn(a, 'Turn the page').click(); settle(400)
    check('the last page closes the book', btn(a, 'Close the book').count() == 1)
    btn(a, 'Close the book').click(); settle(500)
    check('the end screen: The End, the story, Play again', a.has('The End') and btn(a, 'Play again').count() == 1)
    check('Chronicles local: no script errors', report([a]) == 0)

    # ───────────── three phones online ─────────────
    ann = b.player('Ann2'); bo = b.player('Bo2'); cy = b.player('Cy2')
    open_game(ann, 'Online Room'); btn(ann, 'Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    for g in (bo, cy):
        open_game(g, 'Online Room'); g.page.fill('#gk-code', code); btn(g, 'Join', exact=True).first.click(); g.wait_text('Waiting for Ann2')
    ann.wait_text('Cy2'); btn(ann, 'Start game').click()
    for p in (ann, bo, cy): p.page.wait_for_selector('.sb-field', timeout=10000)
    check('every phone asks for its own words', all(p.page.locator('.sb-field').count() >= 3 for p in (ann, bo, cy)))
    snap = bo.page.evaluate("() => JSON.stringify(__lh.snap)")
    leaked = [k for k in ('"template":', '"words":', '"sentences":', '"assign":', '"drawings":') if k in snap]
    ctx = [snap[max(0, snap.find(k) - 100): snap.find(k) + 100] for k in leaked]
    check("a phone is never sent the story or anyone else's words", not leaked, (leaked, ctx))
    fill_words(ann, 'x'); settle(300)
    check('after locking in a phone shows who it is waiting for', ann.has('Words are in') and ann.has('Waiting for Bo2, Cy2') or ann.has('Waiting for Cy2, Bo2'))
    fill_words(bo, 'y'); fill_words(cy, 'z'); settle(900)
    check('when the last words are in every phone is given its sentence to draw', all(p.page.locator('.sb-sentence').count() >= 1 and p.page.locator('.pad-canvas').count() == 1 for p in (ann, bo, cy)))
    sents = [p.page.locator('.sb-sentence').first.inner_text() for p in (ann, bo, cy)]
    check('each phone has a different sentence, and all of them have the words in', len(set(sents)) == 3 and all('{' not in s for s in sents) and any('x' in s for s in sents), sents)
    scribble(ann); btn(ann, 'Hand it in').click(); settle(500)
    check('a finished phone waits for the others', ann.has('Page handed in'))
    scribble(bo); btn(bo, 'Hand it in').click(); settle(300)
    scribble(cy); btn(cy, 'Hand it in').click(); settle(1000)
    check('the book opens on page one on every phone', all('page 1 of 3' in p.text().lower() for p in (ann, bo, cy)) and all(p.page.locator('img.pad-picture').count() == 1 for p in (ann, bo, cy)))
    check("only the page's illustrator (or the host) can turn it", btn(ann, 'Turn the page').count() == 1 and btn(bo, 'Turn the page').count() == 0 and bo.has('Waiting for Ann2'))
    btn(ann, 'Turn the page').click(); settle(700)
    check("page two is Bo's to turn, and the host can still do it", all('page 2 of 3' in p.text().lower() for p in (ann, bo, cy)) and btn(bo, 'Turn the page').count() == 1 and btn(ann, 'Turn the page').count() == 1 and btn(cy, 'Turn the page').count() == 0)
    btn(bo, 'Turn the page').click(); settle(600); btn(cy, 'Close the book').click(); settle(900)
    check('everyone sees the end, and only the host can play again', all(p.has('The End') for p in (ann, bo, cy)) and btn(ann, 'Play again').count() == 1 and btn(bo, 'Play again').count() == 0)
    g = json.loads(urllib.request.urlopen(f'http://127.0.0.1:{stack.wport}/gartic/gallery', timeout=10).read())
    check('the finished book is in the gallery, marked as Chronicles, with one page per player', len(g) == 1 and g[0].get('isChronicles') is True and len(g[0]['chains']) == 3 and g[0]['chains'][0][1]['type'] == 'draw' and g[0]['chains'][0][1]['content'].startswith('data:image'), json.dumps(g)[:240])
    check('Chronicles online: no script errors', report([ann, bo, cy]) == 0)

print('\nChronicles browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
