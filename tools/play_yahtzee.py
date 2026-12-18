# py -3.11 tools/play_yahtzee.py : Yahtzee in real browsers: pass-and-play and a two-player online table.
import sys, os, time, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab='Pass & Play'):
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name='Yahtzee').first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def buttons(p):
    return [t.strip() for t in p.page.locator('button').all_inner_texts() if t.strip()]

def settle(p, ms=1000): time.sleep(ms / 1000)

def kept_flags(p):
    return p.page.evaluate("() => [...document.querySelectorAll('.yz-roller .die')].map(d => d.classList.contains('kept'))")

def dice_vals(p):
    return p.page.evaluate("() => [...document.querySelectorAll('.yz-roller .die')].map(d => d.querySelectorAll('.pip').length)")

def play_turn(p, rolls=1):
    """one full turn: roll, optionally roll again keeping nothing, then score the first offered box"""
    p.page.get_by_role('button', name='Roll', exact=True).click(); settle(p, 1350)
    for _ in range(rolls - 1):
        p.page.get_by_role('button', name=re.compile(r'^Roll \d')).click(); settle(p, 1350)
    cell = p.page.locator('button.score-cell.preview-score').first
    cell.click()
    p.page.locator('.yz-confirm .btn').click(); settle(p, 150)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # ───────────────────────── pass and play ─────────────────────────
    a = b.player('Ann')
    open_game(a)
    a.page.get_by_role('button', name='Start game').click(); settle(a, 400)
    names = buttons(a)
    check('no Reset button', not any('Reset' in n for n in names), names)
    check('no enter-0 / scratch / cancel / save buttons', not any(re.search(r'enter 0|scratch|cancel|save', n, re.I) for n in names), names)
    check('dice are blank before the first roll', dice_vals(a) == [0, 0, 0, 0, 0], dice_vals(a))
    check('blank dice cannot be kept (all disabled)', a.page.locator('.yz-roller .die:not([disabled])').count() == 0)
    check('scoring is not offered before rolling', a.page.locator('button.score-cell.preview-score').count() == 0)
    check('but the open squares are already drawn, so the card does not change shape on the first throw', a.page.locator('span.score-cell.preview-score.idle').count() == 13, a.page.locator('span.score-cell.preview-score.idle').count())
    check('and the confirm bar is in the page but hidden', a.page.locator('.yz-confirm.off').count() == 1)
    page_text = a.text()
    check('the page carries no instruction text', not re.search(r'Three rolls a turn|Tap the dice you want|Pick a box|Keep the dice you like', page_text), page_text[:300])
    check('a ? help button sits in the top right', a.page.get_by_role('button', name='How to play').count() == 1)
    box = a.page.locator('.yz-roller').bounding_box()
    zoom = a.page.evaluate("parseFloat(document.documentElement.style.zoom) || 1")      # big screens scale the whole page
    check('the dice panel is compact (under 115px tall)', box['height'] < 115 * zoom + 1, [box, zoom])
    a.shot('yz_local_start')
    a.page.get_by_role('button', name='Roll', exact=True).click(); settle(a, 1400)
    v1 = dice_vals(a)
    check('first roll shows real dice', all(1 <= x <= 6 for x in v1), v1)
    check('three roll pips, two left', a.page.locator('.pipdot.on').count() == 2)
    dice = a.page.locator('.yz-roller .die')
    for i in range(5): dice.nth(i).click()
    check('keep all five: roll is blocked', a.page.get_by_role('button', name='Roll', exact=True).is_disabled())
    dice.nth(0).click(); dice.nth(1).click()          # let two go
    kept = v1[2:]
    a.page.get_by_role('button', name='Roll 2', exact=True).click(); settle(a, 1400)
    v2 = dice_vals(a)
    check('kept dice stayed the same, two were rerolled', v2[2:] == kept, (v1, v2))
    check('one roll left', a.page.locator('.pipdot.on').count() == 1)
    # his 12/14 report: "doesnt save the first roll and after they roll the numbers on the dice change": the dice kept for one roll must still be kept for the next
    check('the dice kept for that roll are still marked kept afterwards', kept_flags(a) == [False, False, True, True, True], kept_flags(a))
    check('so the next roll button counts only the two loose dice', a.page.get_by_role('button', name='Roll 2', exact=True).count() == 1 and a.page.get_by_role('button', name='Roll 5', exact=True).count() == 0, buttons(a))
    for i in (2, 3, 4): dice.nth(i).click()            # let them go: now all five are loose
    check('tapping a kept die lets it go again', kept_flags(a) == [False] * 5 and a.page.get_by_role('button', name='Roll 5', exact=True).count() == 1, kept_flags(a))
    a.page.get_by_role('button', name='Roll 5', exact=True).click(); settle(a, 1400)
    check('after the third roll there is no roll button', a.page.get_by_role('button', name=re.compile(r'^Roll')).count() == 0)
    check('and the dice can no longer be kept', a.page.locator('.yz-roller .die:not([disabled])').count() == 0)
    a.shot('yz_local_midturn')
    a.page.get_by_role('button', name='How to play').click()
    check('the ? opens the rules and a scoring reference', a.has('How to play Yahtzee') and 'what each box scores' in a.text().lower() and a.has('Joker rule'))
    a.shot('yz_help')
    a.page.get_by_role('button', name='Got it').click(); settle(a, 200)
    # pick a box: select, confirm bar appears with a value; score it
    cells = a.page.locator('button.score-cell.preview-score')
    check('open boxes show what the dice are worth', cells.count() >= 5, cells.count())
    cells.nth(0).click()
    check('tapping a box asks to confirm, one button', a.page.locator('.yz-confirm:not(.off)').count() == 1 and a.page.locator('.yz-confirm .btn').count() == 1)
    cells.nth(0).click()
    check('tapping it again cancels', a.page.locator('.yz-confirm:not(.off)').count() == 0)
    # a box the dice do not fit scores 0 with no special button
    zero = a.page.locator('button.score-cell.preview-score.zero')
    if zero.count():
        zero.first.click(); txt = a.page.locator('.yz-confirm').inner_text()
        check('a zero box says so and still uses the same single button', 'Score 0' in txt and a.page.locator('.yz-confirm .btn').count() == 1, txt)
        a.page.locator('.yz-confirm .btn').click(); settle(a, 200)
    else:
        a.page.locator('button.score-cell.preview-score').first.click(); a.page.locator('.yz-confirm .btn').click(); settle(a, 200)
    check('the turn passes to Player 2 with fresh blank dice', 'Player 2' in a.text() and dice_vals(a) == [0, 0, 0, 0, 0])
    # play the rest of the game (one roll per turn)
    t0 = time.time(); turns = 1
    while not a.has('wins!') and not a.has('A tie') and turns < 40 and time.time() - t0 < 120:
        play_turn(a, rolls=1 + (turns % 3)); turns += 1
    check('a whole two-player game finishes', a.has('wins!') or a.has('A tie'), (turns, a.text()[:200]))
    a.shot('yz_local_done')
    check('game over offers play again and the main menu', any('Play again' in n for n in buttons(a)) and any(n == 'Main menu' for n in buttons(a)), buttons(a))
    check('local game: no script errors', report([a]) == 0)

    # ───────────────────────── saved game: reload in the middle of a turn ─────────────────────────
    cy = b.player('Cy'); open_game(cy); cy.page.get_by_role('button', name='Start game').click(); settle(cy, 400)
    cy.page.get_by_role('button', name='Roll', exact=True).click(); settle(cy, 1400)
    f1 = dice_vals(cy)
    for i in (0, 4): cy.page.locator('.yz-roller .die').nth(i).click()
    cy.page.get_by_role('button', name='Roll 3', exact=True).click(); settle(cy, 1400)
    f2 = dice_vals(cy)
    check('saved game: kept dice kept their faces', f2[0] == f1[0] and f2[4] == f1[4], (f1, f2))
    cy.page.reload(wait_until='domcontentloaded'); cy.page.wait_for_selector('#app .fade-in'); settle(cy, 400)
    cy.click_text('Dice & Scoreboards'); cy.page.get_by_role('button', name='Yahtzee').first.click(); cy.wait_text('Game in progress')
    cy.page.get_by_role('button', name='Resume game').click(); settle(cy, 800)
    check('saved game: after a reload the turn is exactly as it was (dice, rolls left, kept dice)', dice_vals(cy) == f2 and cy.page.locator('.pipdot.on').count() == 1 and kept_flags(cy) == [True, False, False, False, True], (f2, dice_vals(cy), kept_flags(cy)))
    check('saved game: no script errors', report([cy]) == 0)

    # ───────────────────────── online, two phones ─────────────────────────
    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click()
    ann.wait_text('Bo'); bo.wait_text('Waiting for Ann')
    check('lobby shows both players and the code to both', code in bo.text() and 'Bo' in ann.text())
    check('guest sees options but cannot change them', bo.page.locator('.gk-seg button:disabled').count() >= 2 and ann.page.locator('.gk-seg button:disabled').count() == 0)
    ann.page.get_by_role('button', name='Start game').click()
    ann.wait_text('Your turn'); bo.wait_text("Ann's turn")
    check('only the player whose turn it is gets a roll button', ann.page.get_by_role('button', name='Roll', exact=True).count() == 1 and bo.page.get_by_role('button', name=re.compile('^Roll')).count() == 0)
    check('the other player cannot keep dice or score', bo.page.locator('.yz-roller .die:not([disabled])').count() == 0 and bo.page.locator('button.score-cell.preview-score').count() == 0)
    ann.page.get_by_role('button', name='Roll', exact=True).click(); settle(ann, 1500)
    check('both phones show the same dice', dice_vals(ann) == dice_vals(bo) and all(x > 0 for x in dice_vals(bo)), (dice_vals(ann), dice_vals(bo)))
    bo.shot('yz_online_bo_view')
    # Ann keeps three dice and rolls the other two: the kept dice keep their faces and stay marked as kept, on both phones
    first = dice_vals(ann)
    for i in (2, 3, 4): ann.page.locator('.yz-roller .die').nth(i).click()
    ann.page.get_by_role('button', name='Roll 2', exact=True).click(); settle(ann, 1600)
    check('online: the kept dice kept their faces, both phones agree', dice_vals(ann)[2:] == first[2:] and dice_vals(ann) == dice_vals(bo), (first, dice_vals(ann), dice_vals(bo)))
    check('online: the kept dice are still kept for the next roll (roller) and shown as kept (other phone)', kept_flags(ann) == [False, False, True, True, True] and kept_flags(bo) == [False, False, True, True, True], (kept_flags(ann), kept_flags(bo)))
    # Bo's phone drops the connection mid-turn and comes back by itself
    bo.page.evaluate("() => __lh.client.ws.close()")
    settle(bo, 1800)
    check('a dropped connection comes back on its own and the table is intact', 'Ann' in bo.text() and dice_vals(bo) == dice_vals(ann) and bo.page.evaluate("() => __lh.client.status") == 'open', bo.text()[:120])
    ann.page.locator('button.score-cell.preview-score').first.click(); ann.page.locator('.yz-confirm .btn').click(); settle(ann, 400)
    bo.wait_text('Your turn')
    check('after scoring the turn moves to Bo', bo.page.get_by_role('button', name='Roll', exact=True).count() == 1 and ann.page.get_by_role('button', name=re.compile('^Roll')).count() == 0)
    # a reload loses the page but "Rejoin My Game" finds the seat by name
    bo.page.reload(wait_until='domcontentloaded'); bo.page.wait_for_selector('#app .fade-in'); settle(bo, 300)
    bo.page.get_by_role('button', name='Rejoin My Game').click(); bo.wait_text('Your turn', 8000)
    check('reload then Rejoin My Game puts Bo back at the table', bo.page.get_by_role('button', name='Roll', exact=True).count() == 1)
    # play out the whole online game
    t0 = time.time(); turns = 1
    while time.time() - t0 < 150 and not (ann.has('wins!') or ann.has('A tie')):
        for p in (ann, bo):
            if p.page.get_by_role('button', name='Roll', exact=True).count():
                play_turn(p, rolls=1 + (turns % 3)); turns += 1
        settle(ann, 100)
    check('a whole online game finishes for both players', (ann.has('wins!') or ann.has('A tie')) and (bo.has('wins!') or bo.has('A tie')), (turns, ann.text()[:100], bo.text()[:100]))
    check('game over shows Play again to the host only', ann.page.get_by_role('button', name='Play again').count() == 1 and bo.page.get_by_role('button', name='Play again').count() == 0)
    ann.page.get_by_role('button', name='Play again').click()
    ann.wait_text('ROOM CODE'); bo.wait_text('ROOM CODE')
    check('Play again returns everyone to the lobby', True)
    check('online: no script errors', report([ann, bo]) == 0)

print('\nYahtzee browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
