# py -3.11 tools/shots_land.py [WxH] : the main screen of every game on a phone held sideways (default 844x390).
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

VP = tuple(int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else '844x390').split('x'))
TAG = sys.argv[2] if len(sys.argv) > 2 else ('L' if VP[0] > VP[1] else 'P')
def settle(ms=1200): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(1200); return True
    return False
def scribble(p, sel='.pad-canvas'):
    box = p.page.locator(sel).first.bounding_box(); x, y, w, h = box['x'], box['y'], box['width'], box['height']
    p.page.mouse.move(x + w * 0.15, y + h * 0.55); p.page.mouse.down()
    for i in range(1, 16): p.page.mouse.move(x + w * (0.15 + 0.05 * i), y + h * (0.55 - 0.3 * ((i % 5) / 4)))
    p.page.mouse.up(); settle(200)
def open_game(p, cat, tile, tab=None):
    p.click_text(cat); p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); p.wait_text('Pass & Play'); settle(900)
    if tab: btn(p, tab, exact=True).click(); settle(300)
def kids(p):
    return p.page.evaluate("() => [...document.querySelectorAll('#app > div > *')].map(c => c.tagName.toLowerCase() + (c.className ? '.' + String(c.className).trim().split(/\\s+/).join('.') : ''))")
def snap(p, tag):
    p.shot(tag); print('DOM', tag, '=>', ' | '.join(kids(p)))
def go_home(p): p.page.goto(p.page.url.split('#')[0].split('?')[0]); settle(900)

with Stack(with_worker=True) as stack, Browsers(stack, viewport=VP) as b:
    a = b.player('Ann'); settle(900); snap(a, f'{TAG}_home')
    open_game(a, 'Dice & Scoreboards', 'Yahtzee'); snap(a, f'{TAG}_yz_setup'); btn(a, 'Start game').click(); settle(800)
    btn(a, re.compile(r'^Roll')).first.click(); settle(1800); snap(a, f'{TAG}_yz_rolled')
    go_home(a); open_game(a, 'Dice & Scoreboards', 'Farkle'); btn(a, 'Start game').click(); settle(800); btn(a, re.compile(r'^Roll')).first.click(); settle(1800); snap(a, f'{TAG}_fk_rolled')
    go_home(a); open_game(a, 'Dice & Scoreboards', "Liar's Dice"); btn(a, 'Start game').click(); settle(700); cover(a); snap(a, f'{TAG}_ld_bid')
    go_home(a); open_game(a, 'Cozy Card Games', 'Cabin Fever'); btn(a, 'Start game').click(); settle(700); cover(a); snap(a, f'{TAG}_cah_hand')
    go_home(a); open_game(a, 'Cozy Card Games', 'Cabin Would You Rather'); btn(a, 'Start', exact=True).click(); settle(1000); snap(a, f'{TAG}_wyr_card')
    go_home(a); open_game(a, 'Cozy Card Games', 'Cabin Most Likely To'); btn(a, 'Start game').click(); settle(600); cover(a); snap(a, f'{TAG}_mlt_ballot')
    go_home(a); open_game(a, 'Party Words', 'Blank Slate'); btn(a, 'Start game').click(); settle(600); cover(a); a.page.locator('.bs-card').first.click(); settle(500); cover(a); snap(a, f'{TAG}_bs_write')
    go_home(a); open_game(a, 'Party Words', 'Quiplash'); btn(a, 'Start game').click(); settle(600); cover(a); snap(a, f'{TAG}_qp_answer')
    go_home(a); open_game(a, 'Party Words', 'Catchphrase'); btn(a, 'Start game').click(); settle(600); btn(a, 'Start the clock').click(); settle(1200); snap(a, f'{TAG}_cp_play')
    go_home(a); open_game(a, 'Party Words', 'Heads Up'); btn(a, 'Start game').click(); settle(600); btn(a, 'Start', exact=True).click(); a.page.wait_for_selector('.fh-word', timeout=8000); settle(600); snap(a, f'{TAG}_hu_play')
    go_home(a); open_game(a, 'Creative', 'Telestrations'); btn(a, 'Start game').click(); settle(700); cover(a)
    snap(a, f'{TAG}_tele_choose')
    for i in range(3):
        a.page.locator('.chain-choice').nth(i).click(); settle(500); cover(a)
    scribble(a); snap(a, f'{TAG}_tele_draw'); btn(a, 'Hand it in').click(); settle(500); cover(a); scribble(a); btn(a, 'Hand it in').click(); settle(500); cover(a); scribble(a); btn(a, 'Hand it in').click(); settle(500); cover(a)
    snap(a, f'{TAG}_tele_guess')
    for g in ['a', 'b', 'c']:
        a.page.fill('input[data-keep="chain-text"]', g); btn(a, 'Hand it in').click(); settle(500); cover(a)
    settle(500); btn(a, 'Next').click(); settle(900); btn(a, 'Next').click(); settle(1300); snap(a, f'{TAG}_tele_reveal')
    go_home(a); open_game(a, 'Creative', 'Cozy Chronicles'); btn(a, 'Start game').click(); settle(700); cover(a); snap(a, f'{TAG}_cc_words')
    # online: lobby and Scribbl.io
    ann = b.player('Ann2'); bo = b.player('Bo2'); cy = b.player('Cy2')
    for p in (ann, bo, cy): open_game(p, 'Creative', 'Scribbl', 'Online Room')
    btn(ann, 'Create room').click(); ann.wait_text('ROOM CODE'); code = ann.page.locator('.lc-code').inner_text().strip()
    for g in (bo, cy):
        g.page.fill('#gk-code', code); btn(g, 'Join', exact=True).first.click(); g.wait_text('Waiting for Ann2')
    ann.wait_text('Cy2'); settle(900); snap(ann, f'{TAG}_lobby')
    btn(ann, '1', exact=True).click(); settle(300); btn(ann, 'Start game').click(); settle(1500); snap(ann, f'{TAG}_sc_pick')
    ann.page.locator('.chain-choice').nth(0).click(); settle(1500); scribble(ann); settle(1500)
    bo.page.fill('input[data-keep="sc-guess"]', 'a wild guess'); btn(bo, 'Guess').click(); settle(1200)
    snap(ann, f'{TAG}_sc_drawer'); snap(cy, f'{TAG}_sc_guesser')
    print('errors:', report([a, ann, bo, cy]))
