# py -3.11 tools/smoke_dice.py : every dice screen loads with no script errors, and pass-and-play starts.
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

with Stack(with_worker=False) as stack, Browsers(stack) as b:
    p = b.player('Ann')
    p.click_text('Dice & Scoreboards')
    for t in ['Yahtzee', 'Farkle', "Liar's Dice", 'Dice Roller']:
        print('tile', t, p.has(t) or p.has(t.replace('Dice Roller', 'Virtual Dice Roller')))
    for tile, expect in [('Yahtzee', 'Roll five dice'), ('Farkle', 'Roll six dice'), ("Liar's Dice", 'bluff')]:
        p.page.get_by_role('button', name=tile).first.click()
        p.wait_text('Pass & Play')
        print(tile, 'setup ok:', p.has('Start game'))
        p.page.get_by_role('button', name='Start game').click()
        time.sleep(0.4)
        print(tile, 'started ->', p.text().replace('\n', ' | ')[:140])
        p.shot('smoke_' + tile.replace("'", '').replace(' ', '_'))
        p.page.get_by_role('button', name='Main menu').first.click()       # the house button (since v137); a game in progress asks first
        time.sleep(0.3)
        if p.page.get_by_role('button', name='Stay').count(): p.page.get_by_role('button', name='Main menu').last.click()
        time.sleep(0.3)
        # back out to the category list
        if p.page.get_by_role('button', name='Back').count() and not p.has('Dice & Scoreboards'): pass
        p.page.goto(stack.base + '?x=1', wait_until='domcontentloaded'); p.click_text('Dice & Scoreboards')
    print('errors:', report([p]))
