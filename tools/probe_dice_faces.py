# py -3.11 tools/probe_dice_faces.py : what every die shows, frame by frame, from the moment Roll is pressed until the throw is over.
# A die must show its real face by the time it comes to rest and never change after that; a kept die must not change at all.
# (His 12/18 report: "the yatzee dice still change".) Samples on every animation frame inside the page, so nothing is missed.
import sys, os, time, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab='Pass & Play'):
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name='Yahtzee').first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

REC = """() => {
  if (window.__rec) { window.__rec.rows = []; window.__rec.t0 = null; window.__rec.a0 = null; return; }
  const rec = { t0: null, a0: null, rows: [] };
  window.__rec = rec;
  const sample = () => {
    const now = performance.now();
    const row = [...document.querySelectorAll('.yz-roller .die')].map(d => [d.querySelectorAll('.pip').length, d.classList.contains('tumbling') ? 1 : 0]);
    // the first frame a die is in the air: redraw the screen at the times asked for (window.__redrawAt, ms after that), as a table update would
    if (rec.a0 === null && rec.t0 !== null && row.some(c => c[1])) { rec.a0 = now; for (const x of (window.__redrawAt || [])) setTimeout(() => window.__lh.drawLocal(), x); }
    const key = JSON.stringify(row), last = rec.rows[rec.rows.length - 1];
    if (!last || last.key !== key) rec.rows.push({ t: now, key, row });
    requestAnimationFrame(sample);
  };
  requestAnimationFrame(sample);
  document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.yz-foot .btn')) rec.t0 = performance.now(); }, true);
}"""

STAGGER, ROLL, LOCK = 38, 760, 456           # js/dice_ui.js STAGGER_MS and ROLL_MS: die i leaves the hand i*38 ms late and is at rest 760 ms after that

def timeline(p, i):
    rec = p.page.evaluate("() => window.__rec")
    rows = rec['rows']
    a0 = rec['a0']                                                                  # the throw starts: the first frame a die is in the air
    tl = [(round(r['t'] - rec['t0']), r['row'][i][0], r['row'][i][1]) for r in rows if rec['t0'] is not None and r['t'] >= rec['t0']]
    return rec, a0, tl

def roll_and_study(p, label, loose, final_before, redraw_at=()):
    """press Roll, sample for 2 s, return per-die verdicts; `loose` = which dice are thrown, `final_before` = faces of the dice before"""
    p.page.evaluate(REC)
    p.page.evaluate("(x) => { window.__redrawAt = x; }", list(redraw_at))
    btn = p.page.get_by_role('button', name=__import__('re').compile(r'^Roll')).first
    btn.click(); time.sleep(2.0)
    final = p.page.evaluate("() => window.__lh.local.state.dice.slice()")
    rec, a0, _ = timeline(p, 0)
    out = []
    for i in range(5):
        _, _, tl = timeline(p, i)
        faces = [(t, f, tu) for (t, f, tu) in tl]
        rest_t = (a0 - rec['t0']) + i * STAGGER + ROLL        # when die i comes to rest, relative to the click
        shown_at_rest = [f for (t, f, tu) in faces if t <= rest_t][-1] if any(t <= rest_t for (t, f, tu) in faces) else None
        changes_after_rest = [(t, f) for (t, f, tu) in faces if t > rest_t and (not faces or True)]
        # face changes after the die is at rest: compare consecutive frames
        flips = []
        prev = shown_at_rest
        for (t, f, tu) in faces:
            if t > rest_t and f != prev: flips.append((t, prev, f)); prev = f
        lock_t = (a0 - rec['t0']) + i * STAGGER + LOCK + 90          # the real face is in place by now (the lock plus a margin)
        after_lock = [f for (t, f, tu) in faces if t >= lock_t]
        shown_lock = [f for (t, f, tu) in faces if t <= lock_t][-1] if any(t <= lock_t for (t, f, tu) in faces) else None
        unsteady = [f for f in ([shown_lock] + after_lock) if f is not None and f != final[i]]
        out.append(dict(i=i, thrown=loose[i], final=final[i], shown_at_rest=shown_at_rest, flips=flips, faces=faces, rest_t=round(rest_t), unsteady=unsteady))
    return out, final

with Stack(with_worker=False) as stack, Browsers(stack) as b:
    p = b.player('Dice'); open_game(p)
    p.page.get_by_role('button', name='Start game').click(); time.sleep(0.4)
    bad_rest = []; bad_flip = []; bad_kept = []; rolls = 0
    printed = False
    kept = [False] * 5
    for r in range(8):
        loose = [not k for k in kept]
        before = p.page.evaluate("() => window.__lh.local.state.dice.slice()")
        out, final = roll_and_study(p, f'roll {r+1}', loose, before)
        rolls += 1
        if not printed:
            printed = True
            print('--- die 0 on the first roll: (ms after Roll, face, in the air)')
            print('   ', out[0]['faces'], ' at rest at', out[0]['rest_t'], 'ms; real face', out[0]['final'])
        for d in out:
            if d['thrown']:
                if d['shown_at_rest'] != d['final']: bad_rest.append((r, d['i'], d['shown_at_rest'], d['final']))
                if d['flips']: bad_flip.append((r, d['i'], d['flips']))
            else:
                if d['final'] != before[d['i']] or len({f for (t, f, tu) in d['faces']}) > 1: bad_kept.append((r, d['i'], d['faces'][:6]))
        # next roll: keep a different set of dice each time (never all five)
        st = p.page.evaluate("() => ({ left: window.__lh.local.state.rollsLeft })")
        if st['left'] == 0:
            p.page.locator('button.score-cell.preview-score').first.click(); p.page.locator('.yz-confirm .btn').click(); time.sleep(0.3)
            kept = [False] * 5
            continue
        keep_now = [(r + i) % 3 == 0 for i in range(5)]
        if all(keep_now): keep_now[0] = False
        cur = p.page.evaluate("() => [...document.querySelectorAll('.yz-roller .die')].map(d => d.classList.contains('kept'))")
        for i in range(5):
            if cur[i] != keep_now[i]: p.page.locator('.yz-roller .die').nth(i).click()
        kept = keep_now
    # the screen is redrawn while the dice are in the air (an update from the table, the end of another animation): the throw carries on
    p2 = b.player('Redraw'); open_game(p2)
    p2.page.get_by_role('button', name='Start game').click(); time.sleep(0.4)
    bad_redraw = []; n2 = 0
    for r in range(4):
        before = p2.page.evaluate("() => window.__lh.local.state.dice.slice()")
        out, final = roll_and_study(p2, f'redraw roll {r+1}', [True] * 5, before, redraw_at=(250, 500, 700))
        n2 += 1
        for d in out:
            if d['unsteady']: bad_redraw.append((r, d['i'], d['unsteady'], d['final']))
        if r < 3:
            st = p2.page.evaluate("() => window.__lh.local.state.rollsLeft")
            if st == 0:
                p2.page.locator('button.score-cell.preview-score').first.click(); p2.page.locator('.yz-confirm .btn').click(); time.sleep(0.3)
            for i in range(5):                               # let every die go (marks are kept between rolls)
                if p2.page.evaluate("(i) => document.querySelectorAll('.yz-roller .die')[i].classList.contains('kept')", i): p2.page.locator('.yz-roller .die').nth(i).click()
    check(f'redraws in the middle of a throw do not change a die once it shows its real face ({n2} rolls)', not bad_redraw, bad_redraw[:4])
    check('redraw rolls: no script errors', report([p2]) == 0)
    check(f'a die shows its real face by the time it comes to rest ({rolls} rolls)', not bad_rest, bad_rest[:4])
    check('a die never changes face after it has come to rest', not bad_flip, bad_flip[:3])
    check('a kept die never changes while the others are thrown', not bad_kept, bad_kept[:3])
    check('no script errors', report([p]) == 0)

print('\nDice faces probe:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
