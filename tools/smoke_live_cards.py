# py -3.11 tools/smoke_live_cards.py [url] : a light check of the LIVE card and board classics: the new home groups, a Hearts table filled by computers, a Crazy Eights table with a computer.
# Plays a few moves and leaves (nothing is played to the end, so the game history is not touched).
import sys, re, time, json, random
from playwright.sync_api import sync_playwright

URL = (sys.argv[1] if len(sys.argv) > 1 else 'https://calvinslinde.github.io/cardgames/').rstrip('/') + '/'
fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)), flush=True)
    if not cond: fails.append(name)
def settle(ms=500): time.sleep(ms / 1000)
LEFT = {'x': 6, 'y': 12}
rnd = random.Random(3)

with sync_playwright() as pw:
    br = pw.chromium.launch(headless=True, args=['--mute-audio'])
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    ctx.add_init_script("localStorage.setItem('lakehouse.playerName', 'LiveAnn');")
    pg = ctx.new_page(); errors = []
    pg.on('pageerror', lambda e: errors.append(str(e)))
    pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
    pg.goto(URL, wait_until='load', timeout=60000); settle(3000)
    check('the home screen shows Card Classics and Board Classics', pg.get_by_text('Card Classics').count() >= 1 and pg.get_by_text('Board Classics').count() >= 1, pg.inner_text('body')[:200])
    pg.get_by_text('Card Classics').first.click(); settle(500)
    tiles = pg.locator('button.game-tile, .tile').all_inner_texts() if pg.locator('button.game-tile, .tile').count() else []
    body = pg.inner_text('body')
    check('the Card Classics list has the new games', all(n in body for n in ['Hearts', 'Spades', 'Euchre', 'Oh Hell', 'Crazy Eights', 'Gin Rummy', 'Cribbage']), body[:300])

    # Hearts: an online table; the empty seats are played by computers
    pg.get_by_role('button', name=re.compile('^Hearts')).first.click(); settle(800)
    pg.get_by_role('button', name='Online Room', exact=True).click(); settle(300)
    pg.get_by_role('button', name='Create room').click(); pg.wait_for_selector('.lc-code', timeout=15000)
    check('a live room is made for Hearts', len(pg.locator('.lc-code').inner_text().strip()) >= 4)
    pg.get_by_role('button', name='Start game').click(); pg.wait_for_selector('.ct-hand .pc', timeout=20000); settle(1500)
    v = json.loads(pg.evaluate("() => JSON.stringify(window.__lh.snap.view)"))
    check('four seats, three of them computers, thirteen cards in my hand', len(v['players']) == 4 and sum(1 for p in v['players'] if p['bot']) == 3 and len(v['myHand']) == 13, [p['name'] for p in v['players']])
    check('the server sent only my cards', 'hands' not in v or v['hands'] is None)
    pg.get_by_role('button', name='Leave').first.click(); settle(600)
    if pg.get_by_role('button', name=re.compile('^Leave')).count() > 1: pg.get_by_role('button', name=re.compile('^Leave')).last.click(); settle(600)

    # Crazy Eights: me and one computer, play a few cards and watch the computer answer
    pg.goto(URL); settle(2500)
    pg.get_by_text('Card Classics').first.click(); settle(400)
    pg.get_by_role('button', name=re.compile('^Crazy Eights')).first.click(); settle(800)
    pg.get_by_role('button', name='Online Room', exact=True).click(); settle(300)
    pg.get_by_role('button', name='Create room').click(); pg.wait_for_selector('.lc-code', timeout=15000)
    pg.get_by_role('button', name='+ Add computer').click(); settle(800)
    check('the lobby shows the computer', pg.locator('text=computer').count() >= 1)
    pg.get_by_role('button', name='Start game').click(); pg.wait_for_selector('.ce-felt', timeout=20000); settle(800)
    seq0 = json.loads(pg.evaluate("() => JSON.stringify(window.__lh.snap.view)"))['seq']
    moves = 0; botmoves = 0; t0 = time.time(); last_seat = None
    while time.time() - t0 < 60 and moves < 4:
        v = json.loads(pg.evaluate("() => JSON.stringify(window.__lh.snap.view)"))
        if v.get('last') and v['last']['seat'] == 1 and v['seq'] != last_seat: botmoves += 1; last_seat = v['seq']
        try:
            live = pg.locator('button.ce-stock.live')
            if live.count(): live.first.click(timeout=1500); moves += 1; settle(700); continue
            ok = pg.locator('.ct-hand button.pc:not(.dim)')
            if ok.count():
                ok.first.click(position=LEFT, timeout=1500); settle(100)
                pick = pg.locator('.ce-suitbtn')
                if pick.count(): pick.first.click(timeout=1500)
                else: pg.get_by_role('button', name=re.compile(r'^Play ')).first.click(timeout=1500)
                moves += 1; settle(900); continue
        except Exception:
            pass
        settle(400)
    check('I played a few moves and the computer answered on the live server', moves >= 3 and botmoves >= 1, (moves, botmoves))
    pg.get_by_role('button', name='Leave').first.click(); settle(600)
    check('no script errors on the live site', not errors, errors[:3])
    br.close()
print('\nLive cards smoke test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
