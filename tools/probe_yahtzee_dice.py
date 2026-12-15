# py -3.11 tools/probe_yahtzee_dice.py : what the dice show over time after a roll (pass-and-play and online, two phones).
# Prints the faces every 100 ms (changes only) so a die that changes number after it landed, or a kept die that is re-rolled, shows up.
import sys, os, time, re, json
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab='Pass & Play'):
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name='Yahtzee').first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

JS = """() => ({
  dice: [...document.querySelectorAll('.yz-roller .die')].map(d => d.querySelectorAll('.pip').length),
  kept: [...document.querySelectorAll('.yz-roller .die')].map(d => d.classList.contains('kept') ? 1 : 0),
  tumb: [...document.querySelectorAll('.yz-roller .die')].map(d => d.classList.contains('tumbling') ? 1 : 0),
  rolls: document.querySelectorAll('.pipdot.on').length,
})"""

def snap(p):
    try: return p.page.evaluate(JS)
    except Exception as e: return {'dice': ['err'], 'kept': [], 'tumb': [], 'rolls': -1}

def watch(players, secs, step=0.1):
    """sample each player's dice for `secs`; returns {name: [(t, dice, kept, tumbling, rolls)]} with repeats removed"""
    t0 = time.time(); out = {p.name: [] for p in players}
    while time.time() - t0 < secs:
        for p in players:
            s = snap(p); row = (round(time.time() - t0, 2), s['dice'], s['kept'], s['tumb'], s['rolls'])
            if not out[p.name] or out[p.name][-1][1:] != row[1:]: out[p.name].append(row)
        time.sleep(step)
    return out

def show(tag, log):
    for name, rows in log.items():
        print(f'--- {tag} / {name}: {len(rows)} changes')
        for r in rows[:60]:
            print('   t=%-5s dice=%s kept=%s tumbling=%s rollsLeft=%s' % (r[0], ''.join(map(str, r[1])), ''.join(map(str, r[2])), ''.join(map(str, r[3])), r[4]))
        if len(rows) > 60: print('   ...')

def final(rows): return rows[-1][1] if rows else None

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    # ───────────────────────── online, two phones ─────────────────────────
    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click()
    ann.wait_text('Bo'); bo.wait_text('Waiting for Ann')
    ann.page.get_by_role('button', name='Start game').click(); ann.wait_text('Your turn'); bo.wait_text("Ann's turn")

    ann.page.get_by_role('button', name='Roll', exact=True).click()
    log = watch([ann, bo], 6.0); show('online roll 1', log)
    a1, b1 = final(log['Ann']), final(log['Bo'])
    check('online: both phones end on the same first roll', a1 == b1 and all(1 <= x <= 6 for x in a1), (a1, b1))
    # after the dice landed they must never change again
    landed = [r for r in log['Ann'] if not any(r[3]) and all(r[1])]
    check('online: after landing the faces stay put (Ann)', len({tuple(r[1]) for r in landed}) <= 1, landed)
    # still the same after a long quiet wait (a few presence pings go by)
    time.sleep(12)
    s_a, s_b = snap(ann), snap(bo)
    check('online: 12 s later the first roll is still the same on both phones', s_a['dice'] == a1 and s_b['dice'] == a1, (a1, s_a['dice'], s_b['dice']))

    # keep dice 2,3,4 and roll the other two
    dice_btn = ann.page.locator('.yz-roller .die')
    for i in (2, 3, 4): dice_btn.nth(i).click()
    time.sleep(0.3)
    kept_before = snap(ann)
    check('online: the dice I tapped show as kept', kept_before['kept'] == [0, 0, 1, 1, 1], kept_before)
    ann.page.get_by_role('button', name='Roll 2', exact=True).click()
    log = watch([ann, bo], 5.0); show('online roll 2 (kept dice 3,4,5)', log)
    a2, b2 = final(log['Ann']), final(log['Bo'])
    check('online: the kept dice have the same faces after the second roll', a2[2:] == a1[2:], (a1, a2))
    check('online: the kept dice never changed face while rolling (Ann)', all(r[1][2:] == a1[2:] for r in log['Ann']), [r[1] for r in log['Ann']][:12])
    check('online: the kept dice never changed face while rolling (Bo)', all(r[1][2:] == a1[2:] for r in log['Bo']), [r[1] for r in log['Bo']][:12])
    check('online: both phones agree after the second roll', a2 == b2, (a2, b2))
    check('online: the kept dice are still marked kept on the roller\'s phone after landing', log['Ann'][-1][2] == [0, 0, 1, 1, 1], log['Ann'][-1])
    check('online: one roll left', snap(ann)['rolls'] == 1, snap(ann))

    # Ann reloads the page in the middle of the turn and rejoins
    ann.page.reload(wait_until='domcontentloaded'); ann.page.wait_for_selector('#app .fade-in'); time.sleep(0.4)
    ann.page.get_by_role('button', name='Rejoin My Game').click(); ann.wait_text('Your turn', 8000); time.sleep(1.5)
    s = snap(ann)
    check('online: after a reload and rejoin the dice of this turn are still there', s['dice'] == a2 and s['rolls'] == 1, (a2, s))

    # a dropped connection right after a roll
    ann.page.get_by_role('button', name=re.compile(r'^Roll \d')).click(); time.sleep(1.6)
    a3 = snap(ann)['dice']
    ann.page.evaluate("() => __lh.client.ws.close()"); time.sleep(3.0)
    s = snap(ann); sb = snap(bo)
    check('online: the third roll survives a dropped connection on both phones', s['dice'] == a3 and sb['dice'] == a3, (a3, s['dice'], sb['dice']))
    check('online: no script errors', report([ann, bo]) == 0)

    # ───────────────────────── pass and play ─────────────────────────
    p = b.player('Cy')
    open_game(p); p.page.get_by_role('button', name='Start game').click(); time.sleep(0.5)
    p.page.get_by_role('button', name='Roll', exact=True).click()
    log = watch([p], 4.0); show('local roll 1', log)
    l1 = final(log['Cy'])
    p.page.reload(wait_until='domcontentloaded'); p.page.wait_for_selector('#app .fade-in'); time.sleep(0.6)
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name='Yahtzee').first.click(); p.wait_text('Game in progress')
    p.page.get_by_role('button', name='Resume game').click(); time.sleep(1.0)
    s = snap(p)
    print('local after reload:', s)
    check('local: after a reload the first roll is still on the table', s['dice'] == l1 and s['rolls'] == 2, (l1, s))
    d = p.page.locator('.yz-roller .die')
    if d.count() == 5 and not d.nth(0).is_disabled():
        for i in (0, 1): d.nth(i).click()
        time.sleep(0.2)
        p.page.get_by_role('button', name='Roll 3', exact=True).click()
        log = watch([p], 4.0); show('local roll 2 (kept dice 1,2)', log)
        l2 = final(log['Cy'])
        check('local: kept dice keep their faces', l2[:2] == l1[:2] and all(r[1][:2] == l1[:2] for r in log['Cy']), (l1, l2))
    check('local: no script errors', report([p]) == 0)

print('\nYahtzee dice probe:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
