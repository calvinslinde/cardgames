# py -3.11 tools/shots_land2.py [WxH] : the other screens of the games (covers, results, judging, votes, podiums, a long lobby) on a phone held sideways.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

VP = tuple(int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else '844x390').split('x'))
TAG = 'M' if VP[0] > VP[1] else 'N'
def settle(ms=1200): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(1200); return True
    return False
def open_game(p, cat, tile, tab=None):
    p.click_text(cat); p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); p.wait_text('Pass & Play'); settle(900)
    if tab: btn(p, tab, exact=True).click(); settle(300)
def go_home(p): p.page.goto(p.page.url.split('#')[0].split('?')[0]); settle(900)
def scribble(p, sel='.pad-canvas'):
    box = p.page.locator(sel).first.bounding_box(); x, y, w, h = box['x'], box['y'], box['width'], box['height']
    p.page.mouse.move(x + w * 0.15, y + h * 0.55); p.page.mouse.down()
    for i in range(1, 16): p.page.mouse.move(x + w * (0.15 + 0.05 * i), y + h * (0.55 - 0.3 * ((i % 5) / 4)))
    p.page.mouse.up(); settle(200)

with Stack(with_worker=True) as stack, Browsers(stack, viewport=VP) as b:
    a = b.player('Ann'); settle(900)
    # cover screen and a Yahtzee mid-game with a box picked
    open_game(a, 'Dice & Scoreboards', 'Yahtzee'); btn(a, 'Start game').click(); settle(800)
    btn(a, re.compile(r'^Roll')).first.click(); settle(1800)
    a.page.locator('button.score-cell').nth(2).click(); settle(700); a.shot(f'{TAG}_yz_confirm')
    go_home(a); open_game(a, 'Dice & Scoreboards', "Liar's Dice"); btn(a, 'Start game').click(); settle(700); a.shot(f'{TAG}_cover')
    cover(a)
    # Liar's Dice reveal: bid then call
    btn(a, re.compile(r'^Bid')).first.click(); settle(900); cover(a)
    btn(a, re.compile(r'^Call Liar')).first.click(); settle(1500); a.shot(f'{TAG}_ld_reveal')
    # card game: play a hand, then the judge's view and the round result
    go_home(a); open_game(a, 'Cozy Card Games', 'Cabin Fever'); btn(a, 'Start game').click(); settle(700)
    for turn in range(2):
        cover(a)
        need = 2 if 'pick 2' in a.page.locator('.play-card.prompt').inner_text().lower() else 1
        for i in range(need): a.page.locator('.hand .play-card.response').nth(i).click(); settle(150)
        btn(a, 'Play', exact=True).click(); settle(500)
    cover(a); settle(600); a.shot(f'{TAG}_cah_judge')
    a.page.locator('.submission').first.click(); settle(300); btn(a, re.compile('Crown it')).click(); settle(1200); a.shot(f'{TAG}_cah_result')
    # Quiplash voting
    go_home(a); open_game(a, 'Party Words', 'Quiplash'); btn(a, 'Start game').click(); settle(600)
    for k in range(30):
        if cover(a): continue
        inp = a.page.locator('input[data-keep="qp-text"]')
        if inp.count(): inp.fill('something silly'); btn(a, re.compile('^Send')).click(); settle(250); continue
        if a.page.locator('.qp-answer:not([disabled])').count(): break
        settle(200)
    settle(800); a.shot(f'{TAG}_qp_vote')
    # Catchphrase: ready, buzz, podium
    go_home(a); open_game(a, 'Party Words', 'Catchphrase'); btn(a, '5', exact=True).click(); btn(a, 'Start game').click(); settle(700); a.shot(f'{TAG}_cp_claim')
    btn(a, 'Start the clock').click(); settle(600)
    a.page.evaluate("() => { const g = __lh.local; g.state.teams[0].score = 4; g.state.deadline = Date.now() + 700; g.save(); g.scheduleClock(); __lh.drawLocal(); }")
    a.page.wait_for_selector('.cp-times-up', timeout=6000); settle(700); a.shot(f'{TAG}_cp_buzz')
    btn(a, re.compile('See the winner|Next round')).click(); settle(1200); a.shot(f'{TAG}_podium')
    # Heads Up ready and summary
    go_home(a); open_game(a, 'Party Words', 'Heads Up'); btn(a, 'Start game').click(); settle(600); a.shot(f'{TAG}_hu_ready')
    # Chronicles words and page
    go_home(a); open_game(a, 'Creative', 'Cozy Chronicles'); btn(a, 'Start game').click(); settle(700); cover(a); a.shot(f'{TAG}_cc_words')
    for t in ('a', 'b', 'c'):
        inputs = a.page.locator('.sb-field input')
        for i in range(inputs.count()): inputs.nth(i).fill(f'{t}{i}')
        btn(a, 'Lock in my words').click(); settle(600); cover(a)
    for k in range(3):
        scribble(a); btn(a, 'Hand it in').click(); settle(600); cover(a)
    settle(800); a.shot(f'{TAG}_cc_page')
    # a six-player lobby
    host = b.player('Host6'); others = [b.player(f'P{i}') for i in range(5)]
    open_game(host, 'Dice & Scoreboards', 'Yahtzee', 'Online Room'); btn(host, 'Create room').click(); host.wait_text('ROOM CODE'); c6 = host.page.locator('.lc-code').inner_text().strip()
    for o in others:
        open_game(o, 'Dice & Scoreboards', 'Yahtzee', 'Online Room'); o.page.fill('#gk-code', c6); btn(o, 'Join', exact=True).first.click(); o.wait_text('Waiting for Host6')
    host.wait_text('P4'); settle(900); host.shot(f'{TAG}_lobby6')
    print('errors:', report([a, host]))
