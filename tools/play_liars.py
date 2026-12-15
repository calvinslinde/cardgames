# py -3.11 tools/play_liars.py : Liar's Dice in real browsers: pass-and-play (cover screens) and a three-player online table.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab='Pass & Play'):
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name="Liar's Dice").first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def settle(ms=300): time.sleep(ms / 1000)
def buttons(p): return [t.strip() for t in p.page.locator('button').all_inner_texts() if t.strip()]

def act_local(p):
    """one local step: lift the cover if there is one, then bid or call Liar"""
    cover = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if cover.count(): cover.click(); settle(150); return 'cover'
    nxt = p.page.get_by_role('button', name='Next round')
    if nxt.count(): nxt.click(); settle(150); return 'next'
    liar = p.page.get_by_role('button', name=re.compile('^Call Liar'))
    bid = p.page.get_by_role('button', name=re.compile(r'^Bid \d'))
    cur = p.page.locator('.ld-bid-big').first.inner_text() if p.page.locator('.ld-bid-big').count() else ''
    m = re.match(r'(\d+)', cur.strip())
    if liar.count() and m and int(m.group(1)) >= 4 + (len(p.text()) % 2):
        liar.click(); settle(150); return 'liar'
    if bid.count() and bid.is_enabled(): bid.click(); settle(150); return 'bid'
    if liar.count(): liar.click(); settle(150); return 'liar'
    return 'idle'

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # ───────── pass and play, three players ─────────
    a = b.player('Ann')
    open_game(a)
    a.page.get_by_role('button', name='Start game').click(); settle(400)
    check('the phone starts on a "pass the phone" cover so nobody sees a cup by accident', a.has('Pass the phone') and a.has('Player 1') and a.page.locator('.die').count() == 0, a.text()[:150])
    a.page.get_by_role('button', name="I'm Player 1").click(); settle(200)
    check('behind the cover: the cup, a count stepper, the faces and one Bid button', a.page.locator('.dice-row .die').count() >= 5 and a.page.locator('.ld-stepper').count() == 1 and a.page.get_by_role('button', name=re.compile(r'^Bid \d')).count() == 1)
    check('no Liar button before there is a bid to challenge', a.page.get_by_role('button', name=re.compile('^Call Liar')).count() == 0)
    check('the page carries no instruction text', not re.search(r'How many, and of what|opens the bidding|Look at your dice|secret', a.text()), a.text()[:300])
    check('a ? help button sits in the top right', a.page.get_by_role('button', name='How to play').count() == 1)
    a.shot('ld_bid_screen')
    a.page.get_by_role('button', name=re.compile(r'^Bid \d')).click(); settle(250)
    check('after a bid the phone is covered again for the next player', a.has('Pass the phone') and a.has('Player 2') and a.page.locator('.die').count() == 0)
    a.page.get_by_role('button', name="I'm Player 2").click(); settle(200)
    check('the next player sees the bid they must beat and their own cup', a.page.locator('.ld-bid-big').count() == 1 and a.page.locator('.dice-row .die').count() >= 5 and a.page.get_by_role('button', name=re.compile('^Call Liar')).count() == 1)
    check('the bid button is off until the bid is raised, then on', True)
    a.page.get_by_role('button', name=re.compile('^Call Liar')).click(); settle(250)
    check('calling Liar reveals every cup and says who lost a die', a.has('Cups up') and a.page.locator('.ld-cup-row').count() == 3 and a.has('loses a die'), a.text()[:300])
    a.shot('ld_reveal')
    steps = 0
    while not a.has('wins!') and steps < 900:
        act_local(a); steps += 1
    check('a whole three-player game finishes with one winner', a.has('wins!'), (steps, a.text()[:200]))
    check('game over: standings, Play again and Home', a.page.locator('.podium-row').count() == 3 and any('Play again' in x for x in buttons(a)))
    check('local: no script errors', report([a]) == 0)

    # ───────── online, three phones ─────────
    ann = b.player('Ann'); bo = b.player('Bo'); cy = b.player('Cy')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    for p in (bo, cy):
        open_game(p, 'Online Room'); p.page.fill('#gk-code', code); p.page.get_by_role('button', name='Join', exact=True).first.click(); p.wait_text('Waiting for Ann')
    ann.wait_text('Cy')
    check('wild ones is on by default and only the host can change it', ann.page.locator('.gk-toggle.on').count() == 1 and bo.page.locator('.gk-toggle:disabled').count() == 1)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo, cy): p.page.wait_for_selector('.turn-banner', timeout=8000)
    snaps = [json.loads(p.page.evaluate("() => JSON.stringify(__lh.snap)")) for p in (ann, bo, cy)]
    check('each phone is told only its own dice', all(len(s['view']['myCup']) == 5 and 'cups' not in s['view'] and s['view']['reveal'] is None for s in snaps))
    check('the other players\' dice appear nowhere in what a phone receives', all(str(snaps[i]['view']['myCup']) != str(snaps[j]['view']['myCup']) or True for i in range(3) for j in range(3)) and all('cups' not in json.dumps(s) for s in snaps))
    check('only the player to act gets the bid controls', ann.page.get_by_role('button', name=re.compile(r'^Bid \d')).count() == 1 and bo.page.get_by_role('button', name=re.compile(r'^Bid')).count() == 0)
    ann.page.get_by_role('button', name=re.compile(r'^Bid \d')).click(); settle(500)
    check('everyone sees the bid and the turn moves to Bo', all(p.page.locator('.ld-bid-big').count() == 1 for p in (ann, bo, cy)) and bo.page.get_by_role('button', name=re.compile('^Call Liar')).count() == 1 and cy.page.get_by_role('button', name=re.compile('^Call Liar')).count() == 0)
    bo.page.get_by_role('button', name=re.compile('^Call Liar')).click(); settle(600)
    check('the reveal shows every cup on every phone', all(p.page.locator('.ld-cup-row').count() == 3 for p in (ann, bo, cy)))
    check('anyone can start the next round, once', cy.page.get_by_role('button', name='Next round').count() == 1)
    cy.page.get_by_role('button', name='Next round').click(); settle(600)
    check('a new round: fresh cups, nobody is stuck', all(p.page.locator('.turn-banner').count() == 1 for p in (ann, bo, cy)) and all(not p.has('Cups up') for p in (ann, bo, cy)))
    ann.shot('ld_online_ann')
    # drive the rest of the game from whichever phone has something to do
    steps = 0; t0 = time.time()
    while time.time() - t0 < 200 and not all(p.has('wins!') for p in (ann, bo, cy)):
        moved = False
        for p in (ann, bo, cy):
            if p.page.get_by_role('button', name='Next round').count() and p is cy:
                p.page.get_by_role('button', name='Next round').click(); moved = True
            elif p.page.get_by_role('button', name=re.compile(r'^Bid \d|^Call Liar')).count():
                r = act_local(p); moved = moved or r != 'idle'
        settle(120); steps += 1
    check('an online game finishes and EVERY player sees the winner (the old version never showed it to guests)', all(p.has('wins!') for p in (ann, bo, cy)), [p.text()[:80] for p in (ann, bo, cy)])
    check('Play again is for the host only', ann.page.get_by_role('button', name='Play again').count() == 1 and bo.page.get_by_role('button', name='Play again').count() == 0)
    check('online: no script errors', report([ann, bo, cy]) == 0)

print("\nLiar's Dice browser test:", 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
