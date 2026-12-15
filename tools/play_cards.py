# py -3.11 tools/play_cards.py : the fill-in-the-blank card game (Cabin Fever) in real browsers: pass-and-play and a three-player online table.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab='Pass & Play'):
    p.click_text('Cozy Card Games'); p.page.get_by_role('button', name=re.compile('^Cabin Fever')).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def settle(ms=300): time.sleep(ms / 1000)
def buttons(p): return [t.strip() for t in p.page.locator('button').all_inner_texts() if t.strip()]

def play_hand(p):
    """pick the first cards the prompt asks for and play them"""
    need = 2 if p.page.locator('.play-card.prompt .corner').first.inner_text().strip().lower().startswith('pick 2') else 1
    cards = p.page.locator('.hand .play-card.response:not(.blank)')
    for i in range(need):
        cards.nth(i).click(); settle(80)
    p.page.get_by_role('button', name='Play', exact=True).click(); settle(250)

def champion(p): return re.search(r'is the (round winner|goon commander)!', p.text(), re.I) is not None

def step_local(p):
    cover = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if cover.count(): cover.click(); settle(150); return 'cover'
    if p.page.locator('.hand .play-card.response').count(): play_hand(p); return 'play'
    sub = p.page.locator('.submission')
    if sub.count():
        sub.first.click(); settle(80); p.page.get_by_role('button', name=re.compile('Crown it')).click(); settle(200); return 'judge'
    nxt = p.page.get_by_role('button', name=re.compile('Next round|See final scores'))
    if nxt.count(): nxt.click(); settle(200); return 'next'
    settle(120)
    return 'idle'

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    a.page.get_by_role('button', name='3', exact=True).first.click()       # first to 3 points... then set to 1 below
    a.page.get_by_role('button', name='3', exact=True).first.click()
    a.page.get_by_role('button', name='Start game').click(); settle(400)
    check('the phone starts on a cover so nobody sees a hand by accident', a.has('Pass the phone') and a.page.locator('.play-card').count() == 0, a.text()[:120])
    first = a.page.locator('.cover-who').inner_text().strip()
    check('the first player to play is not the Czar (Player 1 is Czar)', first == 'Player 2', first)
    a.page.get_by_role('button', name=re.compile(r"^I'm ")).click(); settle(200)
    check('behind the cover: the prompt, four cards and a Play button that waits for a pick', a.page.locator('.play-card.prompt').count() == 1 and a.page.locator('.hand .play-card.response').count() == 4 and a.page.get_by_role('button', name=re.compile(r'^Pick \d more')).is_disabled())
    check('the page carries no instruction text', not re.search(r'Tap a card|Tap two|Throw|Lock in', a.text()), a.text()[:200])
    check('a ? help button sits in the top right', a.page.get_by_role('button', name='How to play').count() == 1)
    a.shot('cah_hand')
    # throw a card away
    a.page.locator('.hand .play-card.response .card-trash').first.click(); settle(300)
    check('the ✕ on a card throws it away', a.page.locator('.hand .play-card.response').count() == 3)
    play_hand(a)
    check('after playing, the phone is covered for the next player', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 3')
    a.page.get_by_role('button', name=re.compile(r"^I'm ")).click(); settle(200)
    # write-your-own card: inject a blank into this player's hand
    a.page.evaluate("() => { const g = __lh.local; const i = g.state.players.findIndex(p => p.name === 'Player 3'); g.state.hands[i][0] = '✍️ [Write your own answer...]'; g.save(); __lh.drawLocal(); }")
    settle(200)
    check('the write-your-own card is offered', a.page.locator('.hand .play-card.blank').count() == 1)
    a.page.locator('.hand .play-card.blank').click(); settle(200)
    a.page.fill('.sheet input', 'a suspiciously damp canoe'); a.page.get_by_role('button', name='Use this').click(); settle(200)
    check('what you write shows on the card and in the prompt', a.has('a suspiciously damp canoe') and a.page.locator('.play-card.prompt').inner_text().find('damp canoe') >= 0)
    play_hand_after_custom = a.page.locator('.hand .play-card.response.selected').count()
    need = 2 if a.page.locator('.play-card.prompt .corner').first.inner_text().strip().lower().startswith('pick 2') else 1
    others = a.page.locator('.hand .play-card.response:not(.selected)')
    if need == 2: others.first.click(); settle(80)
    a.page.get_by_role('button', name='Play', exact=True).click(); settle(250)
    check('all answers in: the Czar is asked to take the phone', a.has('Pass the phone') and a.page.locator('.cover-who').inner_text().strip() == 'Player 1')
    a.page.get_by_role('button', name=re.compile(r"^I'm ")).click(); settle(200)
    check('the Czar sees every answer without names, and Crown is off until one is picked', a.page.locator('.submission').count() == 2 and a.page.get_by_role('button', name=re.compile('Crown it')).is_disabled())
    a.shot('cah_judge')
    a.page.locator('.submission').nth(1).click(); settle(100)
    a.page.get_by_role('button', name=re.compile('Crown it')).click(); settle(250)
    check('the winner is announced with the filled-in card and the scores', a.has('wins the round') and a.page.locator('.cah-chip').count() == 3)
    a.shot('cah_result')
    # play on to the end: first to 3 points
    steps = 0; idle = 0
    while not champion(a) and steps < 400:
        r = step_local(a); steps += 1
        idle = idle + 1 if r == 'idle' else 0
        if idle > 12: break
    check('a whole local game finishes with a champion and a podium', champion(a) and a.page.locator('.podium-row').count() == 3, f'steps={steps} idle={idle} text={a.text()[:200]!r}')
    check('local: no script errors', report([a]) == 0)

    # ── real cards ──
    r = b.player('Ray')
    open_game(r)
    r.page.get_by_role('button', name='Physical cards').click()
    r.page.get_by_role('button', name='Start game').click(); settle(400)
    check('physical cards: no hands, the Czar just picks a winner', r.page.locator('.hand').count() == 0 and r.page.locator('.tile').count() == 2, r.text()[:150])
    r.page.locator('.tile').first.click(); settle(100)
    r.page.get_by_role('button', name=re.compile(r' wins$')).click(); settle(250)
    check('physical cards: the pick scores the round', r.has('wins the round'))

    # ── online, three phones ──
    ann = b.player('Ann'); bo = b.player('Bo'); cy = b.player('Cy')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    for p in (bo, cy):
        open_game(p, 'Online Room'); p.page.fill('#gk-code', code); p.page.get_by_role('button', name='Join', exact=True).first.click(); p.wait_text('Waiting for Ann')
    ann.wait_text('Cy')
    check('the host can set the points to win and pick digital or physical; guests see it read-only', bo.page.locator('.gk-seg button:disabled').count() >= 2)
    ann.page.get_by_role('button', name='3', exact=True).first.click(); settle(300)
    ann.page.get_by_role('button', name='Start game').click()
    for p in (ann, bo, cy): p.page.wait_for_selector('.turn-banner', timeout=10000)
    settle(500)
    snaps = [json.loads(p.page.evaluate("() => JSON.stringify(__lh.snap)")) for p in (ann, bo, cy)]
    check('each phone is told only its own hand, and never the deck', all(not ({'deck', 'hands', 'subs', 'prompts'} & set(s['view'].keys())) for s in snaps))
    check('the Czar (Ann) holds cards but the first round is Ann\'s to judge; Bo and Cy have four cards', bo.page.locator('.hand .play-card.response').count() == 4 and cy.page.locator('.hand .play-card.response').count() == 4 and ann.page.locator('.hand .play-card.response').count() == 0)
    play_hand(bo)
    check('after playing, Bo sees a played state; Ann sees who is in', bo.page.locator('.hand').count() == 0 and ann.has('Bo'))
    # Cy's connection drops and comes back before they play
    cy.page.evaluate("() => __lh.client.ws.close()"); settle(1800)
    check('a dropped connection comes back on its own with the hand intact', cy.page.locator('.hand .play-card.response').count() == 4 and cy.page.evaluate("() => __lh.client.status") == 'open')
    play_hand(cy); settle(400)
    check('when everyone has played the Czar sees the anonymous answers on her phone only', ann.page.locator('.submission').count() == 2 and bo.page.locator('.submission').count() == 2 and ann.page.get_by_role('button', name=re.compile('Crown it')).count() == 1 and bo.page.get_by_role('button', name=re.compile('Crown it')).count() == 0)
    ann.page.locator('.submission').first.click(); settle(80); ann.page.get_by_role('button', name=re.compile('Crown it')).click(); settle(500)
    check('everyone sees the winner', all(p.has('wins the round') for p in (ann, bo, cy)))
    check('only the Czar can start the next round', ann.page.get_by_role('button', name='Next round').count() == 1 and bo.page.get_by_role('button', name='Next round').count() == 0)
    t0 = time.time()
    while time.time() - t0 < 150 and not all(champion(p) for p in (ann, bo, cy)):
        for p in (ann, bo, cy):
            if p.page.locator('.hand .play-card.response').count() and p.page.get_by_role('button', name=re.compile('Pick \\d more')).count(): play_hand(p)
            sub = p.page.locator('.submission')
            if sub.count() and p.page.get_by_role('button', name=re.compile('Crown it')).count(): sub.first.click(); settle(60); p.page.get_by_role('button', name=re.compile('Crown it')).click()
            nx = p.page.get_by_role('button', name=re.compile('Next round|See final scores'))
            if nx.count(): nx.click()
        settle(250)
    check('an online game finishes and everyone sees the champion', all(champion(p) for p in (ann, bo, cy)), [p.text()[:80] for p in (ann, bo, cy)])
    check('Play again is for the host only', ann.page.get_by_role('button', name='Play again').count() == 1 and bo.page.get_by_role('button', name='Play again').count() == 0)
    check('online: no script errors', report([ann, bo, cy]) == 0)

print('\nCard game browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
