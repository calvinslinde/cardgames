# py -3.11 tools/play_watch.py : the TV spectator in a real browser, on running games of three kinds, and what it is (not) told.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)
def settle(ms=300): time.sleep(ms / 1000)
def open_game(p, category, tile, tab='Online Room'):
    p.click_text(category); p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()
def table(host, guests, category, tile):
    open_game(host, category, tile); host.page.get_by_role('button', name='Create room').click(); host.wait_text('ROOM CODE')
    code = host.page.locator('.lc-code').inner_text().strip()
    for g in guests:
        open_game(g, category, tile); g.page.fill('#gk-code', code); g.page.get_by_role('button', name='Join', exact=True).first.click(); g.wait_text('Waiting for ' + host.name)
    host.wait_text(guests[-1].name)
    host.page.get_by_role('button', name='Start game').click()
    for p in [host] + guests: p.page.wait_for_selector('.turn-banner', timeout=10000)
    return code
def tv(b, code, name):
    t = b.player(name, viewport=(1280, 720)); settle(600)
    t.page.evaluate("() => { const c = document.getElementById('tv-device-toggle'); c.checked = true; c.dispatchEvent(new Event('change', { bubbles: true })); }")
    t.page.get_by_text('Enter Room Code Manually').click(); settle(300)
    t.page.fill('#tv-room-code', code); t.page.get_by_text('Connect as TV Spectator').click(); settle(1500)
    return t

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # Yahtzee: the TV sees the table and follows a roll
    ann = b.player('Ann'); bo = b.player('Bo')
    code = table(ann, [bo], 'Dice & Scoreboards', 'Yahtzee')
    t = tv(b, code, 'TV1')
    check('the TV joins a game already under way and shows the table', t.page.locator('.turn-banner').count() == 1 and t.has('Ann'), t.text()[:200])
    check('the TV has no roll or score buttons', t.page.get_by_role('button', name=re.compile(r'^Roll')).count() == 0)
    ann.page.get_by_role('button', name=re.compile(r'^Roll')).first.click(); settle(1800)
    seen = t.page.evaluate("() => [...document.querySelectorAll('.die')].map(d => d.querySelectorAll('.pip').length)")
    mine = ann.page.evaluate("() => [...document.querySelectorAll('.die')].map(d => d.querySelectorAll('.pip').length)")
    check('and sees the same dice the roller sees', seen == mine and sum(seen) > 0, (seen, mine))
    check('Yahtzee TV: no script errors', report([t]) == 0)

    # Liar's Dice: the TV must not be told anyone's dice
    a2 = b.player('Ann2'); b2 = b.player('Bo2'); c2 = b.player('Cy2')
    code = table(a2, [b2, c2], 'Dice & Scoreboards', "Liar's Dice")
    t2 = tv(b, code, 'TV2')
    snap = t2.page.evaluate("() => JSON.stringify(__lh.snap)")
    check("Liar's Dice TV: sees the table", t2.page.locator('.turn-banner').count() == 1)
    check("Liar's Dice TV: not sent anybody's dice", '"myDice":[' not in snap and '"cups"' not in snap and not re.search(r'"dice":\[\d', snap), snap[:300])
    check("Liar's Dice TV: no script errors", report([t2]) == 0)

    # Cabin Fever: the TV must not be told anyone's hand
    a3 = b.player('Ann3'); b3 = b.player('Bo3'); c3 = b.player('Cy3')
    code = table(a3, [b3, c3], 'Cozy Card Games', 'Cabin Fever')
    t3 = tv(b, code, 'TV3')
    snap = t3.page.evaluate("() => JSON.stringify(__lh.snap)")
    check('Cabin Fever TV: sees the table', t3.page.locator('.turn-banner').count() == 1, t3.text()[:200])
    check('Cabin Fever TV: not sent a hand or the deck', '"hand":[' not in snap and '"deck"' not in snap, snap[:300])
    check('Cabin Fever TV: no script errors', report([t3]) == 0)

print('\nTV watcher browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
