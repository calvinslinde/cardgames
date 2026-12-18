# py -3.11 tools/probe_yahtzee_layout.py : does the Yahtzee scorecard hold still between throws?
# His 12/18 ask: "make yatzee scorecards not jump around so much visibly with formatting and stuff in between throws. numbers can update but it needs to be visibly minimally impactful".
# Measures the card (rows, columns, position) at each stage of a turn and reports how far anything moved; also whether the card keeps its scroll position when the screen is redrawn.
import sys, os, time, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report
import harness as HH

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab='Pass & Play'):
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name='Yahtzee').first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

GEO = """() => {
  const w = document.querySelector('.yz-card-wrap'); if (!w) return null;
  const q = (n) => Math.round(n * 10) / 10; const r = w.getBoundingClientRect();
  const rows = [...w.querySelectorAll('tbody tr')].map((tr) => { const b = tr.getBoundingClientRect(); return [q(b.top - r.top), q(b.height)]; });
  const cols = [...w.querySelectorAll('thead th')].map((th) => { const b = th.getBoundingClientRect(); return [q(b.left - r.left), q(b.width)]; });
  const roller = document.querySelector('.yz-roller').getBoundingClientRect();
  return { top: q(r.top + window.scrollY), height: q(r.height), rows, cols, rollerH: q(roller.height), scrollTop: w.scrollTop, scrollLeft: w.scrollLeft, scrollY: window.scrollY, docH: document.documentElement.scrollHeight };
}"""

def geo(p): return p.page.evaluate(GEO)

def moved(a, b):
    """the biggest change between two measurements of the card"""
    d = {'card top': abs(a['top'] - b['top']), 'card height': abs(a['height'] - b['height']), 'dice panel height': abs(a['rollerH'] - b['rollerH']), 'page height': abs(a['docH'] - b['docH'])}
    d['row tops'] = max([abs(x[0] - y[0]) for x, y in zip(a['rows'], b['rows'])] or [0])
    d['row heights'] = max([abs(x[1] - y[1]) for x, y in zip(a['rows'], b['rows'])] or [0])
    d['column widths'] = max([abs(x[1] - y[1]) for x, y in zip(a['cols'], b['cols'])] or [0])
    d['column places'] = max([abs(x[0] - y[0]) for x, y in zip(a['cols'], b['cols'])] or [0])
    return {k: round(v, 1) for k, v in d.items()}

STAGES = []
def stage(p, name, shot=True):
    g = geo(p); STAGES.append((name, g))
    if shot: p.page.locator('.yz-card-wrap').screenshot(path=os.path.join(HH.OUT, f'yzl_{len(STAGES):02d}_{name.replace(" ", "_")}.png'))
    return g

with Stack(with_worker=False) as stack, Browsers(stack) as b:
    p = b.player('Layout'); open_game(p)
    p.page.get_by_role('button', name='Start game').click(); time.sleep(0.5)
    stage(p, 'start')
    p.page.get_by_role('button', name='Roll', exact=True).click(); time.sleep(0.25)
    stage(p, 'throw in the air')
    time.sleep(1.6); stage(p, 'dice landed')
    p.page.locator('.yz-roller .die').nth(0).click(); p.page.locator('.yz-roller .die').nth(1).click(); time.sleep(0.2)
    stage(p, 'two dice kept')
    p.page.get_by_role('button', name=re.compile(r'^Roll')).click(); time.sleep(0.25)
    stage(p, 'second throw in the air')
    time.sleep(1.6); stage(p, 'second throw landed')
    p.page.locator('button.score-cell.preview-score').nth(2).click(); time.sleep(0.2)
    stage(p, 'a box picked')
    p.page.locator('.yz-confirm .btn').click(); time.sleep(0.9)
    stage(p, 'scored, next player')
    p.page.get_by_role('button', name='Roll', exact=True).click(); time.sleep(0.25)
    stage(p, 'next throw in the air')
    time.sleep(1.6); stage(p, 'next throw landed')
    print('\n   what moved between one stage and the next (px):')
    worst = {}
    for (n1, g1), (n2, g2) in zip(STAGES, STAGES[1:]):
        m = moved(g1, g2); print(f'   {n1:>22} -> {n2:<22}', {k: v for k, v in m.items() if v})
        for k, v in m.items(): worst[k] = max(worst.get(k, 0), v)
    print('   worst of all:', worst)
    # between THROWS: from a landed throw, through the next throw in the air, to the next landing (same turn)
    ref = STAGES[2][1]
    for name, g in STAGES:
        if name in ('two dice kept', 'second throw in the air', 'second throw landed'):
            m = moved(ref, g); check(f'the card holds still while you keep dice and throw again ({name})', m['row heights'] <= 0.6 and m['card height'] <= 0.6 and m['column widths'] <= 0.6 and m['card top'] <= 0.6, m)
    first = STAGES[0][1]; land = STAGES[2][1]
    check('the card is the same size before the first throw and after it lands', moved(first, land)['card height'] <= 0.6 and moved(first, land)['row heights'] <= 0.6, moved(first, land))
    pick = dict(STAGES)['a box picked']; land2 = dict(STAGES)['second throw landed']
    check('picking a box does not move the card or change how tall the page is', moved(land2, pick)['card top'] <= 0.6 and moved(land2, pick)['card height'] <= 0.6 and moved(land2, pick)['page height'] <= 0.6, moved(land2, pick))
    check('the page is as tall in the air as it is landed', moved(land, dict(STAGES)['throw in the air'])['page height'] <= 0.6 and moved(dict(STAGES)['two dice kept'], dict(STAGES)['second throw in the air'])['page height'] <= 0.6, [moved(land, dict(STAGES)['throw in the air']), moved(dict(STAGES)['two dice kept'], dict(STAGES)['second throw in the air'])])
    nxt = dict(STAGES)['next throw landed']
    check('the next player\'s throw does not resize the card', moved(land, nxt)['row heights'] <= 0.6 and moved(land, nxt)['card height'] <= 0.6 and moved(land, nxt)['column widths'] <= 0.6, moved(land, nxt))
    check('no script errors', report([p]) == 0)

    # the card keeps where you had scrolled it when the screen is redrawn (landscape: the card scrolls inside its own column)
    q = b.player('Scroll', viewport=(844, 390)); open_game(q)
    q.page.get_by_role('button', name='Start game').click(); time.sleep(0.5)
    q.page.get_by_role('button', name='Roll', exact=True).click(); time.sleep(1.6)
    can = q.page.evaluate("() => { const w = document.querySelector('.yz-card-wrap'); return w.scrollHeight - w.clientHeight; }")
    q.page.evaluate("() => { const w = document.querySelector('.yz-card-wrap'); w.scrollTop = 140; }"); time.sleep(0.1)
    before = q.page.evaluate("() => document.querySelector('.yz-card-wrap').scrollTop")
    q.page.evaluate("() => window.__lh.drawLocal()"); time.sleep(0.2)
    after = q.page.evaluate("() => document.querySelector('.yz-card-wrap').scrollTop")
    check(f'a redraw leaves the card scrolled where it was (landscape; room to scroll {can}px)', can > 60 and before >= 100 and abs(after - before) <= 1, [can, before, after])
    # the same after throwing and keeping a die
    q.page.locator('.yz-roller .die').nth(0).click(); time.sleep(0.2)
    q.page.get_by_role('button', name=re.compile(r'^Roll')).click(); time.sleep(1.8)
    after2 = q.page.evaluate("() => document.querySelector('.yz-card-wrap').scrollTop")
    check('and after the next throw has landed', abs(after2 - before) <= 1, [before, after2])
    check('scroll test: no script errors', report([q]) == 0)

    # Triple Yahtzee (three columns) and six players (the card scrolls sideways) hold still as well
    for label, variant, names in (('Triple Yahtzee', 'Triple Yahtzee', 2), ('six players', None, 6)):
        t = b.player('T' + label[:3]); open_game(t)
        if variant: t.page.get_by_role('button', name=variant, exact=True).click()
        for _ in range(names - 2): t.page.get_by_role('button', name='+ Add player').click()
        t.page.get_by_role('button', name='Start game').click(); time.sleep(0.5)
        g0 = geo(t)
        t.page.get_by_role('button', name='Roll', exact=True).click(); time.sleep(0.25); g1 = geo(t); time.sleep(1.6); g2 = geo(t)
        t.page.locator('.yz-roller .die').nth(0).click(); t.page.get_by_role('button', name=re.compile(r'^Roll')).click(); time.sleep(0.25); g3 = geo(t); time.sleep(1.6); g4 = geo(t)
        worst = max(max(moved(a, c).values()) for a, c in ((g0, g1), (g1, g2), (g2, g3), (g3, g4)))
        check(f'{label}: the card does not change shape through two throws', worst <= 0.6, [moved(g0, g1), moved(g1, g2), moved(g2, g3), moved(g3, g4)])
        check(f'{label}: no script errors', report([t]) == 0)

print('\nYahtzee layout probe:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
