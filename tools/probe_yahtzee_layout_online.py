# py -3.11 tools/probe_yahtzee_layout_online.py [url] : the Yahtzee card through two throws at a real two-phone online table (local worker, or LIVE=<url> of the site).
# Prints the card's height and every row's height at each stage and fails if anything moves.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report
import harness as HH

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab):
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name='Yahtzee').first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

GEO = """() => { const w = document.querySelector('.yz-card-wrap'); const q = (n) => Math.round(n * 10) / 10; const r = w.getBoundingClientRect();
  return { h: q(r.height), rows: [...w.querySelectorAll('tbody tr')].map((tr) => q(tr.getBoundingClientRect().height)), cells: [...w.querySelectorAll('tbody tr:first-child td')].map((td) => q(td.getBoundingClientRect().height)), fonts: document.fonts.status }; }"""

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click()
    ann.wait_text('Bo'); bo.wait_text('Waiting for Ann')
    ann.page.get_by_role('button', name='Start game').click(); ann.wait_text('Your turn'); bo.wait_text("Ann's turn")
    stages = []
    def snap(name, who=ann): g = who.page.evaluate(GEO); stages.append((name, g)); print(f'   {name:>18}: card {g["h"]}  rows {g["rows"][:3]}... first row cells {g["cells"]} fonts {g["fonts"]}')
    time.sleep(0.2); snap('right after start')
    time.sleep(1.0); snap('a second later')
    ann.page.get_by_role('button', name='Roll', exact=True).click(); time.sleep(0.3); snap('in the air')
    time.sleep(1.8); snap('landed')
    ann.page.get_by_role('button', name=re.compile(r'^Roll')).click(); time.sleep(0.3); snap('second in the air')
    time.sleep(1.8); snap('second landed')
    base = stages[1][1]
    for name, g in stages[1:]:
        check(f'ann: card the same at "{name}"', abs(g['h'] - base['h']) <= 0.6 and all(abs(x - y) <= 0.6 for x, y in zip(g['rows'], base['rows'])), (base['h'], g['h']))
    check('ann: the card was already its final size right after the game started', abs(stages[0][1]['h'] - base['h']) <= 0.6, (stages[0][1]['h'], base['h']))
    # Bo watches
    st = []
    for name in ('Bo watching: now',):
        g = bo.page.evaluate(GEO); st.append(g); print(f'   {name}: card {g["h"]} rows {g["rows"][:3]}...')
    time.sleep(0.5); g2 = bo.page.evaluate(GEO); check('bo: the card holds still while watching', abs(g2['h'] - st[0]['h']) <= 0.6, (st[0]['h'], g2['h']))
    check('no script errors', report([ann, bo]) == 0)
print('\nonline layout probe:', 'ALL PASS' if not fails else f'{len(fails)} FAILED')
sys.exit(1 if fails else 0)
