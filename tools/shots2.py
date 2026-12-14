# py -3.11 tools/shots2.py : screenshots of the newer party screens and of the legacy ones, to check the design holds together.
import sys, os, time, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

def settle(ms=400): time.sleep(ms / 1000)
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(200); return True
    return False
def open_game(p, category, tile):
    p.click_text(category); p.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); p.wait_text('Pass & Play'); settle(500)
def home(p):
    p.page.goto(p.page.url.split('#')[0].split('?')[0]); settle(900)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    a = b.player('Ann'); settle(800)
    a.shot('s2_home')
    # Heads Up
    open_game(a, 'Party Words', 'Heads Up'); a.shot('s2_hu_setup')
    a.page.get_by_role('button', name='Start game').click(); settle(400); a.shot('s2_hu_ready')
    a.page.get_by_role('button', name='Start', exact=True).click(); settle(1500); a.shot('s2_hu_count')
    a.page.wait_for_selector('.fh-word', timeout=6000); settle(500); a.shot('s2_hu_play')
    a.page.evaluate("() => { const g = __lh.local; g.state.deadline = Date.now() + 800; g.save(); g.scheduleClock(); __lh.drawLocal(); }")
    a.page.get_by_role('button', name='Correct').click(); a.page.wait_for_selector('.fh-words', timeout=6000); settle(500); a.shot('s2_hu_summary')

    # decks
    home(a); open_game(a, 'Cozy Card Games', 'Cabin Would You Rather'); a.shot('s2_wyr_setup')
    a.page.get_by_role('button', name='Start', exact=True).click(); settle(900); a.shot('s2_wyr_card')
    home(a); open_game(a, 'Cozy Card Games', 'Cabin Truth or Dare')
    a.page.get_by_role('button', name='Start', exact=True).click(); settle(600); a.shot('s2_tod_choose')
    a.page.get_by_role('button', name='Truth').click(); settle(900); a.shot('s2_tod_card')
    # most likely to
    home(a); open_game(a, 'Cozy Card Games', 'Cabin Most Likely To'); a.page.get_by_role('button', name='Start game').click(); settle(500)
    a.shot('s2_mlt_cover'); cover(a); settle(500); a.shot('s2_mlt_ballot')
    for i in range(3):
        a.page.locator('.tile').first.click(); settle(500)
        cover(a)
    settle(900); a.shot('s2_mlt_result')
    # blank slate
    home(a); open_game(a, 'Party Words', 'Blank Slate'); a.page.get_by_role('button', name='Start game').click(); settle(400)
    cover(a); settle(600); a.shot('s2_bs_pick'); a.page.locator('.bs-card').first.click(); settle(400)
    cover(a); settle(600); a.shot('s2_bs_write')
    for w in ['lake', 'lake', 'dock']:
        cover(a); a.page.fill('input[data-keep="bs-word"]', w); a.page.get_by_role('button', name='Lock it in').click(); settle(500)
    settle(1200); a.shot('s2_bs_reveal')
    # quiplash
    home(a); open_game(a, 'Party Words', 'Quiplash'); a.page.get_by_role('button', name='Start game').click(); settle(400)
    shots = set(); steps = 0
    while steps < 60 and 'vote' not in shots:
        steps += 1
        if cover(a): continue
        inp = a.page.locator('input[data-keep="qp-text"]')
        if inp.count():
            if 'answer' not in shots: settle(500); a.shot('s2_qp_answer'); shots.add('answer')
            inp.fill('a truly dreadful thing'); a.page.get_by_role('button', name=re.compile('^Send')).click(); settle(300); continue
        ans = a.page.locator('.qp-answer:not([disabled])')
        if ans.count():
            settle(700); a.shot('s2_qp_vote'); shots.add('vote'); ans.first.click(); settle(900); a.shot('s2_qp_after_vote'); break
        settle(150)
    # legacy screens under the new base styles
    for tile, cat, tag in [('Catchphrase', 'Party Words', 'catch'), ('Telestrations', 'Creative', 'tele'), ('Scribbl.io', 'Creative', 'scribbl'), ('Telephone Doodles', 'Creative', 'gartic'), ('Cozy Chronicles', 'Creative', 'chron')]:
        home(a)
        try:
            a.click_text(cat); a.page.get_by_role('button', name=re.compile('^' + re.escape(tile))).first.click(); settle(1200); a.shot('s2_legacy_' + tag)
        except Exception as e:
            print('could not open', tile, str(e)[:80])
    print('errors:', report([a]))
