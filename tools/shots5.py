# py -3.11 tools/shots5.py : the drawing screens on a tall and a small phone, a six-player lobby, and a few other screens after the density pass.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

def settle(ms=1300): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(1300); return True
    return False
def scribble(p, sel='.pad-canvas'):
    box = p.page.locator(sel).first.bounding_box(); x, y, w, h = box['x'], box['y'], box['width'], box['height']
    p.page.mouse.move(x + w * 0.15, y + h * 0.55); p.page.mouse.down()
    for i in range(1, 16): p.page.mouse.move(x + w * (0.15 + 0.05 * i), y + h * (0.55 - 0.3 * ((i % 5) / 4)))
    p.page.mouse.up(); settle(250)
    p.page.mouse.move(x + w * 0.2, y + h * 0.15); p.page.mouse.down()
    for i in range(1, 12): p.page.mouse.move(x + w * (0.2 + 0.05 * i), y + h * (0.15 + 0.06 * i))
    p.page.mouse.up(); settle(250)
def open_game(p, cat, tile, tab=None):
    p.click_text(cat); p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); p.wait_text('Pass & Play'); settle(900)
    if tab: btn(p, tab, exact=True).click(); settle(300)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    for tag, vp in (('big', (390, 844)), ('se', (375, 667))):
        a = b.player('Ann' + tag, viewport=vp); settle(800)
        open_game(a, 'Creative', 'Telestrations'); btn(a, 'Start game').click(); settle(700); cover(a)
        a.page.locator('.chain-choice').nth(0).click(); settle(500); cover(a); a.page.locator('.chain-choice').nth(1).click(); settle(500); cover(a); a.page.locator('.chain-choice').nth(2).click(); settle(500); cover(a)
        scribble(a); a.shot(f's5_tele_draw_{tag}')
        box = a.page.locator('.pad-canvas').bounding_box(); hb = btn(a, 'Hand it in').bounding_box()
        print(tag, 'canvas', round(box['width']), 'x', round(box['height']), 'at y', round(box['y']), '; Hand-it-in button bottom', round(hb['y'] + hb['height']), 'of', vp[1])
    # Scribbl.io online
    ann = b.player('Ann2'); bo = b.player('Bo2', viewport=(375, 667)); cy = b.player('Cy2')
    for p in (ann, bo, cy): open_game(p, 'Creative', 'Scribbl', 'Online Room')
    btn(ann, 'Create room').click(); ann.wait_text('ROOM CODE'); code = ann.page.locator('.lc-code').inner_text().strip()
    for g in (bo, cy):
        g.page.fill('#gk-code', code); btn(g, 'Join', exact=True).click(); g.wait_text('Waiting for Ann2')
    ann.wait_text('Cy2'); settle(900); ann.shot('s5_lobby3_host'); bo.shot('s5_lobby3_guest')
    btn(ann, '1', exact=True).click(); settle(300); btn(ann, 'Start game').click(); settle(1500)
    word = ann.page.locator('.chain-choice').nth(0).inner_text().strip(); ann.page.locator('.chain-choice').nth(0).click(); settle(1500)
    scribble(ann); settle(1500)
    bo.page.fill('input[data-keep="sc-guess"]', 'a wild guess'); btn(bo, 'Guess').click(); settle(1200)
    ann.shot('s5_sc_drawer'); cy.shot('s5_sc_guesser'); bo.shot('s5_sc_guesser_se')
    # a six-player lobby
    host = b.player('Host6'); others = [b.player(f'P{i}') for i in range(5)]
    open_game(host, 'Dice & Scoreboards', 'Yahtzee', 'Online Room'); btn(host, 'Create room').click(); host.wait_text('ROOM CODE'); c6 = host.page.locator('.lc-code').inner_text().strip()
    for o in others:
        open_game(o, 'Dice & Scoreboards', 'Yahtzee', 'Online Room'); o.page.fill('#gk-code', c6); btn(o, 'Join', exact=True).first.click(); o.wait_text('Waiting for Host6')
    host.wait_text('P4'); settle(900); host.shot('s5_lobby6_host')
    # a few other screens
    d = b.player('Dee'); open_game(d, 'Cozy Card Games', 'Cabin Fever'); btn(d, 'Start game').click(); settle(700); cover(d); d.shot('s5_cah_hand')
    y = b.player('Yan'); open_game(y, 'Dice & Scoreboards', 'Yahtzee'); btn(y, 'Start game').click(); settle(800)
    btn(y, re.compile(r'^Roll')).first.click(); settle(1800); y.shot('s5_yz_rolled')
    h = b.player('Hom'); settle(900); h.shot('s5_home')
    print('errors:', report([a, ann, bo, cy, host, d, y, h]))
