# py -3.11 tools/shots4.py : screenshots of Scribbl.io, Cozy Chronicles and the doodle gallery, after the entrance animations settle.
import sys, os, time, re, json, urllib.request
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

def settle(ms=1300): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(1300); return True
    return False
def scribble(p, sel='.pad-canvas', y0=0.6):
    box = p.page.locator(sel).first.bounding_box(); x, y, w, h = box['x'], box['y'], box['width'], box['height']
    p.page.mouse.move(x + w * 0.15, y + h * y0); p.page.mouse.down()
    for i in range(1, 14): p.page.mouse.move(x + w * (0.15 + 0.055 * i), y + h * (y0 - 0.25 * ((i % 4) / 3)))
    p.page.mouse.up(); settle(250)
    p.page.mouse.move(x + w * 0.3, y + h * 0.15); p.page.mouse.down()
    for i in range(1, 10): p.page.mouse.move(x + w * (0.3 + 0.045 * i), y + h * (0.15 + 0.07 * i))
    p.page.mouse.up(); settle(250)
def open_game(p, cat, tile, tab=None):
    p.click_text(cat); p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); p.wait_text('Pass & Play'); settle(900)
    if tab: btn(p, tab, exact=True).click(); settle(300)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    a = b.player('Ann'); settle(900)
    a.shot('s4_home')
    # Chronicles, one phone
    open_game(a, 'Creative', 'Cozy Chronicles'); a.shot('s4_cc_setup')
    btn(a, 'Start game').click(); settle(700); cover(a); a.shot('s4_cc_words')
    inputs = a.page.locator('.sb-field input')
    for i in range(inputs.count()): inputs.nth(i).fill(['marmot', 'soggy', 'glittery', 'toast', 'cabin', 'wobbly', 'moose'][i % 7])
    settle(200); btn(a, 'Lock in my words').click(); settle(600); cover(a)
    for t in ('b', 'c'):
        inputs = a.page.locator('.sb-field input')
        for i in range(inputs.count()): inputs.nth(i).fill(f'{t}{i}')
        btn(a, 'Lock in my words').click(); settle(600); cover(a)
    scribble(a); a.shot('s4_cc_draw'); btn(a, 'Hand it in').click(); settle(600); cover(a); scribble(a); btn(a, 'Hand it in').click(); settle(600); cover(a); scribble(a); btn(a, 'Hand it in').click(); settle(1500)
    a.shot('s4_cc_page')
    # Scribbl.io, three phones
    ann = b.player('Ann2'); bo = b.player('Bo2'); cy = b.player('Cy2')
    for p in (ann, bo, cy): open_game(p, 'Creative', 'Scribbl', 'Online Room')
    btn(ann, 'Create room').click(); ann.wait_text('ROOM CODE'); code = ann.page.locator('.lc-code').inner_text().strip()
    for g in (bo, cy):
        g.page.fill('#gk-code', code); btn(g, 'Join', exact=True).click(); g.wait_text('Waiting for Ann2')
    ann.wait_text('Cy2'); settle(800); ann.shot('s4_sc_lobby')
    btn(ann, '1', exact=True).click(); settle(300); btn(ann, 'Start game').click(); settle(1500)
    ann.shot('s4_sc_pick'); bo.shot('s4_sc_wait')
    word = ann.page.locator('.chain-choice').nth(0).inner_text().strip()
    ann.page.locator('.chain-choice').nth(0).click(); settle(1500)
    scribble(ann); settle(1200)
    bo.page.fill('input[data-keep="sc-guess"]', 'a wild guess'); btn(bo, 'Guess').click(); settle(1200)
    ann.shot('s4_sc_drawer'); bo.shot('s4_sc_guesser')
    bo.page.fill('input[data-keep="sc-guess"]', word); btn(bo, 'Guess').click(); settle(600)
    cy.page.fill('input[data-keep="sc-guess"]', word); btn(cy, 'Guess').click(); settle(1500)
    ann.shot('s4_sc_result')
    # the doodle gallery with one synthetic game
    img = a.page.evaluate("() => { const c = document.createElement('canvas'); c.width = 480; c.height = 360; const x = c.getContext('2d'); x.fillStyle = '#fff'; x.fillRect(0, 0, 480, 360); x.strokeStyle = '#e53935'; x.lineWidth = 8; x.lineCap = 'round'; x.beginPath(); x.moveTo(60, 280); x.bezierCurveTo(140, 40, 260, 40, 420, 270); x.stroke(); return c.toDataURL('image/jpeg', 0.6); }")
    game = {'id': 'demo1', 'date': '2026-12-14T12:00:00Z', 'players': ['Ann', 'Bo', 'Cy'], 'isMonkey': False, 'settings': {'chaosMode': 'none', 'drawStyle': 'normal'},
            'chains': [[{'type': 'text', 'content': 'a polite thundercloud', 'by': 'Ann'}, {'type': 'draw', 'content': img, 'by': 'Bo'}, {'type': 'text', 'content': 'a worried rainbow', 'by': 'Cy'}],
                       [{'type': 'text', 'content': 'a fish on a bicycle', 'by': 'Bo'}, {'type': 'draw', 'content': img, 'by': 'Cy'}, {'type': 'text', 'content': 'a bridge?', 'by': 'Ann'}],
                       [{'type': 'text', 'content': 'the moon in a hat', 'by': 'Cy'}, {'type': 'draw', 'content': img, 'by': 'Ann'}, {'type': 'text', 'content': 'a happy ear', 'by': 'Bo'}]]}
    req = urllib.request.Request(f'http://127.0.0.1:{stack.wport}/gartic/save', data=json.dumps(game).encode(), headers={'Content-Type': 'application/json'})
    urllib.request.urlopen(req, timeout=10).read()
    g = b.player('Gal'); settle(900)
    g.page.evaluate("() => { const x = [...document.querySelectorAll('button')].find((b) => b.textContent.includes('Doodle Gallery')); if (x) x.click(); }")
    settle(1800); g.shot('s4_gallery')
    g.page.locator('.gartic-gallery-card, .gallery-card, [class*=card]').first.click(timeout=3000) if g.page.locator('.gartic-gallery-card, .gallery-card').count() else None
    settle(1200); g.shot('s4_gallery_open')
    print('errors:', report([a, ann, bo, cy, g]))
