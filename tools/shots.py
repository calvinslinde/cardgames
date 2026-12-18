# py -3.11 tools/shots.py : screenshots of the main screens (real fonts) and a few frames of a dice throw, for looking at.
import sys, os, time, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

def settle(ms): time.sleep(ms / 1000)

with Stack(with_worker=False) as stack, Browsers(stack) as b:
    p = b.player('Ann')
    p.shot('s_home')
    p.click_text('Dice & Scoreboards'); settle(500); p.shot('s_dice_list')
    p.page.get_by_role('button', name='Yahtzee').first.click(); settle(500); p.shot('s_yz_setup')
    p.page.get_by_role('button', name='Start game').click(); settle(500); p.shot('s_yz_start')
    p.page.get_by_role('button', name='Roll', exact=True).click()
    for ms in (130, 260, 420, 600):
        settle(ms - (0 if ms == 130 else prev)); prev = ms
        p.page.screenshot(path=os.path.join(os.path.dirname(os.path.abspath(__file__)), 'out', f's_yz_roll_{ms}.png'))
    settle(900); p.shot('s_yz_rolled')
    # pick a box
    p.page.locator('button.score-cell.preview-score').first.click(); settle(300); p.shot('s_yz_confirm')
    p.page.evaluate('window.scrollTo(0, 340)'); settle(300); p.shot('s_yz_confirm_scrolled')
    p.page.locator('.yz-confirm .btn').click(); settle(900); p.shot('s_yz_scored')
    p.page.get_by_role('button', name='How to play').click(); settle(400); p.shot('s_yz_help')
    p.page.get_by_role('button', name='Got it').click()
    p.page.goto(stack.base + '?x=1', wait_until='domcontentloaded'); p.click_text('Dice & Scoreboards'); settle(300)
    p.page.get_by_role('button', name='Farkle').first.click(); settle(300)
    p.page.get_by_role('button', name='Start game').click(); settle(400); p.shot('s_fk_start')
    p.page.get_by_role('button', name=re.compile(r'^Roll \d')).first.click(); settle(1500); p.shot('s_fk_rolled')
    p.page.goto(stack.base + '?x=2', wait_until='domcontentloaded'); p.click_text('Dice & Scoreboards'); settle(300)
    p.page.get_by_role('button', name="Liar's Dice").first.click(); settle(300)
    p.page.get_by_role('button', name='Start game').click(); settle(300); p.shot('s_ld_cover')
    p.page.get_by_role('button', name=re.compile(r"^I'm ")).click(); settle(600); p.shot('s_ld_bid')
    p.page.goto(stack.base + '?x=3', wait_until='domcontentloaded'); p.click_text('Cozy Card Games'); settle(300); p.shot('s_cards_list')
    p.page.get_by_role('button', name=re.compile('^Cabin Fever')).first.click(); settle(400); p.shot('s_cah_setup')
    p.page.get_by_role('button', name='Start game').click(); settle(300)
    p.page.get_by_role('button', name=re.compile(r"^I'm ")).click(); settle(1200); p.shot('s_cah_hand')
    print('errors:', report([p]))
