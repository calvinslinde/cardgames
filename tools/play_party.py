# py -3.11 tools/play_party.py : the party games in real browsers: Most Likely To, the card decks, Blank Slate and Quiplash,
# each pass-and-play and on a three-phone online table.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def settle(ms=300): time.sleep(ms / 1000)
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(150); return True
    return False
def open_game(p, category, tile, tab='Pass & Play'):
    p.click_text(category); p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); p.wait_text('Pass & Play')
    if tab != 'Pass & Play': p.page.get_by_role('button', name=tab, exact=True).click()
def go_online(host, guests, category, tile):
    open_game(host, category, tile, 'Online Room'); host.page.get_by_role('button', name='Create room').click(); host.wait_text('ROOM CODE')
    code = host.page.locator('.lc-code').inner_text().strip()
    for g in guests:
        open_game(g, category, tile, 'Online Room'); g.page.fill('#gk-code', code); g.page.get_by_role('button', name='Join', exact=True).first.click(); g.wait_text('Waiting for ' + host.name)
    host.wait_text(guests[-1].name)
    return code
def start_online(host, everyone):
    host.page.get_by_role('button', name='Start game').click()
    for p in everyone: p.page.wait_for_selector('.turn-banner, .deck-card, .deck-choice', timeout=10000)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # ───────────────────────── Most Likely To ─────────────────────────
    a = b.player('Ann'); open_game(a, 'Cozy Card Games', 'Cabin Most Likely To')
    a.page.get_by_role('button', name='Start game').click(); settle(400)
    check('MLT local: the phone is covered before each secret vote', a.has('Pass the phone'))
    for i in range(3):
        cover(a); settle(200)
        a.page.locator('.tile').first.click(); settle(300)
    check('MLT local: after the last vote the tallies and an ejection (or a standoff) show', a.has('was ejected') or a.has('Standoff'), a.text()[:150])
    check('MLT local: Next round and End game are offered', a.page.get_by_role('button', name='Next round').count() == 1 and a.page.get_by_role('button', name='End game').count() == 1)
    a.page.get_by_role('button', name='End game').click(); settle(300)
    check('MLT local: ending shows the sus-o-meter and Play again', a.page.locator('.podium-row').count() == 3 and a.page.get_by_role('button', name='Play again').count() == 1)
    ann = b.player('Ann2'); bo = b.player('Bo2'); cy = b.player('Cy2')
    go_online(ann, [bo, cy], 'Cozy Card Games', 'Cabin Most Likely To'); start_online(ann, [ann, bo, cy])
    check('MLT online: every phone gets its own ballot', all(p.page.locator('.tile').count() == 2 for p in (ann, bo, cy)))
    ann.page.locator('.tile').first.click(); bo.page.locator('.tile').first.click(); settle(500)
    check('MLT online: votes stay secret until the last one is in', not ann.has('was ejected') and not ann.has('Standoff') and ann.page.locator('.cah-pill.in').count() >= 1)
    cy.page.locator('.tile').first.click(); settle(700)
    check('MLT online: then everyone sees the same tallies', all(p.has('was ejected') or p.has('Standoff') for p in (ann, bo, cy)))
    check('MLT online: only the host sees End game', ann.page.get_by_role('button', name='End game').count() == 1 and bo.page.get_by_role('button', name='End game').count() == 0)
    ann.page.get_by_role('button', name='End game').click(); settle(600)
    check('MLT online: the game ends for everybody', all(p.page.locator('.podium-row').count() == 3 for p in (ann, bo, cy)))
    check('MLT: no script errors', report([a, ann, bo, cy]) == 0)

    # ───────────────────────── Card decks ─────────────────────────
    d = b.player('Dee'); open_game(d, 'Cozy Card Games', 'Cabin Would You Rather')
    check('deck local: no player list, just a Start button', d.page.locator('.gk-name-row').count() == 0)
    d.page.get_by_role('button', name='Start', exact=True).click(); settle(500)
    first = d.page.locator('.deck-text').inner_text()
    check('deck local: a card is up with its tag', len(first) > 10 and d.page.locator('.deck-tag').count() == 1 and d.page.get_by_role('button', name='Next card').count() == 1)
    d.page.get_by_role('button', name='Next card').click(); settle(500)
    check('deck local: Next card shows a different card', d.page.locator('.deck-text').inner_text() != first)
    check('deck: no script errors', report([d]) == 0)
    t = b.player('Tom'); open_game(t, 'Cozy Card Games', 'Cabin Truth or Dare')
    t.page.get_by_role('button', name='Start', exact=True).click(); settle(400)
    check('truth or dare local: asks Truth or Dare first, no card yet', t.page.get_by_role('button', name='Truth').count() == 1 and t.page.get_by_role('button', name='Dare').count() == 1 and t.page.locator('.deck-text').count() == 0)
    t.page.get_by_role('button', name='Truth').click(); settle(500)
    check('truth or dare local: Truth brings up a Truth card', t.page.locator('.deck-tag[data-tag="Truth"]').count() + t.page.locator('.deck-tag[data-tag="Confession"]').count() == 1)
    ann = b.player('Ann3'); bo = b.player('Bo3')
    go_online(ann, [bo], 'Cozy Card Games', 'Cabin Would You Rather'); start_online(ann, [ann, bo])
    check('deck online: both phones show the same card', ann.page.locator('.deck-text').inner_text() == bo.page.locator('.deck-text').inner_text())
    seen = ann.page.locator('.deck-text').inner_text()
    bo.page.get_by_role('button', name='Next card').click(); settle(600)
    check('deck online: anyone can move to the next card and everyone follows', ann.page.locator('.deck-text').inner_text() != seen and ann.page.locator('.deck-text').inner_text() == bo.page.locator('.deck-text').inner_text())

    # ───────────────────────── Blank Slate ─────────────────────────
    s = b.player('Sam'); open_game(s, 'Party Words', 'Blank Slate')
    s.page.get_by_role('button', name='Start game').click(); settle(400)
    cover(s); settle(300)
    check('blank slate local: the picker chooses between two phrases', s.page.locator('.bs-card').count() == 2)
    s.page.locator('.bs-card').first.click(); settle(300)
    for i, w in enumerate(['lake', 'lake', 'dock']):
        cover(s); settle(150)
        s.page.fill('input[data-keep="bs-word"]', w); s.page.get_by_role('button', name='Lock it in').click(); settle(250)
    check('blank slate local: matching words score (3 for a pair) and unique ones do not', '+3 pair' in s.text().lower() and 'no match' in s.text().lower(), s.text()[:200])
    s.page.evaluate("() => { const g = __lh.local; g.state.players[0].score = 24; g.state.phase='write'; g.state.answers = [undefined, undefined, undefined]; g.state.prompt = g.state.choices[0]; g.save(); __lh.drawLocal(); }")
    settle(300)
    for w in ['a', 'a', 'b']:
        cover(s); settle(150); s.page.fill('input[data-keep="bs-word"]', w); s.page.get_by_role('button', name='Lock it in').click(); settle(250)
    s.page.get_by_role('button', name='See final scores').click(); settle(400)
    check('blank slate local: 25 points wins the game', s.has('wins!') and s.page.locator('.podium-row').count() == 3)
    ann = b.player('Ann4'); bo = b.player('Bo4'); cy = b.player('Cy4')
    go_online(ann, [bo, cy], 'Party Words', 'Blank Slate'); start_online(ann, [ann, bo, cy])
    check('blank slate online: only the picker sees the two phrases', ann.page.locator('.bs-card').count() == 2 and bo.page.locator('.bs-card').count() == 0)
    ann.page.locator('.bs-card').first.click(); settle(600)
    for p, w in ((ann, 'sun'), (bo, 'sun'), (cy, 'moon')):
        p.page.fill('input[data-keep="bs-word"]', w); p.page.get_by_role('button', name='Lock it in').click(); settle(300)
    settle(500)
    check('blank slate online: words stay secret, then every phone shows the same reveal', all('+3 pair' in p.text().lower() for p in (ann, bo, cy)) and 'no match' in cy.text().lower(), [p.text()[:120] for p in (ann, bo, cy)])
    check('blank slate: no script errors', report([s, ann, bo, cy]) == 0)

    # ───────────────────────── Quiplash ─────────────────────────
    q = b.player('Quin'); open_game(q, 'Party Words', 'Quiplash')
    q.page.get_by_role('button', name='Start game').click(); settle(400)
    steps = 0
    while not q.has('wins!') and steps < 400:
        steps += 1
        if cover(q): continue
        inp = q.page.locator('input[data-keep="qp-text"]')
        if inp.count(): inp.fill('a truly dreadful thing'); q.page.get_by_role('button', name=re.compile('^Send')).click(); settle(200); continue
        ans = q.page.locator('.qp-answer:not([disabled])')
        if ans.count(): ans.first.click(); settle(200); continue
        nx = q.page.get_by_role('button', name=re.compile('^(Next matchup|See the scores|Start round 2|Start the Last Lash|See the winner)'))
        if nx.count(): nx.click(); settle(200); continue
        settle(100)
    check('quiplash local: three rounds (two duels rounds and the Last Lash) finish with a winner', q.has('wins!'), q.text()[:200])
    ann = b.player('Ann5'); bo = b.player('Bo5'); cy = b.player('Cy5')
    go_online(ann, [bo, cy], 'Party Words', 'Quiplash'); start_online(ann, [ann, bo, cy])
    check('quiplash online: every phone gets its own prompt to answer', all(p.page.locator('input[data-keep="qp-text"]').count() == 1 for p in (ann, bo, cy)))
    t0 = time.time(); allp = (ann, bo, cy)
    while time.time() - t0 < 240 and not all(p.has('wins!') for p in allp):
        for p in allp:
            inp = p.page.locator('input[data-keep="qp-text"]')
            if inp.count(): inp.fill('totally absurd answer'); p.page.get_by_role('button', name=re.compile('^Send')).click(); settle(120)
            ans = p.page.locator('.qp-answer:not([disabled])')
            if ans.count(): ans.first.click(); settle(120)
            nx = p.page.get_by_role('button', name=re.compile('^(Next matchup|See the scores|Start round 2|Start the Last Lash|See the winner)'))
            if nx.count() and p is ann: nx.click(); settle(120)
        settle(200)
    check('quiplash online: a full three-round game finishes and everyone sees the winner', all(p.has('wins!') for p in allp), [p.text()[:80] for p in allp])
    check('quiplash: no script errors', report([q, ann, bo, cy]) == 0)

print('\nParty game browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
