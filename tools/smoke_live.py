# py -3.11 tools/smoke_live.py [url] : a light check of the LIVE site and worker, to run right after a release.
# It plays nothing to the end (so the game history is not touched): it loads the app, opens a deck game, and seats two phones at a
# Yahtzee table for a roll, then leaves the table.
import sys, re, time, json
from playwright.sync_api import sync_playwright

URL = (sys.argv[1] if len(sys.argv) > 1 else 'https://calvinslinde.github.io/cardgames/').rstrip('/') + '/'
fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)
def settle(ms=500): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.get_by_role('button', name=name, exact=exact)

with sync_playwright() as pw:
    br = pw.chromium.launch(headless=True, args=['--mute-audio'])
    def phone(name):
        ctx = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
        ctx.add_init_script(f"localStorage.setItem('lakehouse.playerName', {json.dumps(name)});")
        pg = ctx.new_page(); errors = []
        pg.on('pageerror', lambda e: errors.append(str(e)))
        pg.on('console', lambda m: errors.append(m.text) if m.type == 'error' else None)
        pg.goto(URL, wait_until='load', timeout=60000); settle(2500)
        if not pg.locator('.tile, .brand, h1').count(): settle(3000)
        return pg, errors
    a, ea = phone('SmokeAnn')
    ver = a.evaluate("() => (document.documentElement.innerHTML.match(/var V=\"(\\d+)\"/) || [])[1]")
    check('the live page loads and is the new version', ver == '143', ver)
    check('the home screen shows the game groups', a.get_by_text('Dice & Scoreboards').count() >= 1 and a.get_by_text('Creative & Drawing').count() >= 1, a.inner_text('body')[:150])
    # a draw-a-card deck, one phone
    a.get_by_text('Cozy Card Games').first.click(); settle(400)
    a.get_by_role('button', name=re.compile('^Cabin Would You Rather')).first.click(); settle(900)
    btn(a, 'Start', exact=True).click(); settle(900)
    check('a deck card comes up', a.locator('.deck-text').count() == 1 and len(a.locator('.deck-text').inner_text()) > 10)
    # Yahtzee, two phones, a roll
    a.goto(URL); settle(2000)
    b, eb = phone('SmokeBo')
    for p in (a, b):
        p.get_by_text('Dice & Scoreboards').first.click(); settle(400)
        p.get_by_role('button', name=re.compile('^Yahtzee')).first.click(); settle(900)
        btn(p, 'Online Room', exact=True).click(); settle(300)
    btn(a, 'Create room').click(); a.wait_for_function("() => document.body.innerText.includes('ROOM CODE')", timeout=20000)
    code = a.locator('.lc-code').inner_text().strip()
    b.fill('#gk-code', code); btn(b, 'Join', exact=True).click(); b.wait_for_function("() => document.body.innerText.includes('Waiting for')", timeout=20000)
    check('the live room server seats a second phone', 'SmokeBo' in a.inner_text('body'))
    btn(a, 'Start game').click(); a.wait_for_selector('.turn-banner', timeout=15000); b.wait_for_selector('.turn-banner', timeout=15000)
    dice_of = lambda p: p.evaluate("() => [...document.querySelectorAll('.yz-roller .die')].map(d => d.querySelectorAll('.pip').length)")
    kept_of = lambda p: p.evaluate("() => [...document.querySelectorAll('.yz-roller .die')].map(d => d.classList.contains('kept'))")
    rest = a.evaluate("() => [...document.querySelectorAll('.yz-roller .die')].map(d => { const r = d.getBoundingClientRect(); return [r.x + r.width / 2, r.y + r.height / 2]; })")
    # v141: every frame of the first throw is recorded, to check that a die shows its real face when it comes to rest and never changes after that
    a.evaluate("""() => { const rec = { rows: [], a0: null, t0: null }; window.__rec = rec;
      const sample = () => { const now = performance.now(); const row = [...document.querySelectorAll('.yz-roller .die')].map(d => [d.querySelectorAll('.pip').length, d.classList.contains('tumbling') ? 1 : 0]);
        const key = JSON.stringify(row), last = rec.rows[rec.rows.length - 1]; if (rec.a0 === null && rec.t0 !== null && row.some(c => c[1])) rec.a0 = now; if (!last || last.key !== key) rec.rows.push({ t: now, key, row }); requestAnimationFrame(sample); };
      requestAnimationFrame(sample); document.addEventListener('click', (e) => { if (e.target.closest && e.target.closest('.yz-foot .btn')) rec.t0 = performance.now(); }, true); }""")
    card_h = lambda: a.evaluate("() => Math.round(document.querySelector('.yz-card-wrap').getBoundingClientRect().height * 10) / 10")
    a.evaluate("() => document.fonts.ready"); settle(1200)          # (the first second after a game opens is the page settling: fonts, the first draw)
    h_before = card_h()
    btn(a, re.compile(r'^Roll')).first.click()
    # v140: the dice can be marked as soon as they land, while the throw is still finishing (a tap used to be ignored for the first second)
    a.wait_for_function("() => document.querySelectorAll('.yz-roller .die.tumbling').length > 0", timeout=10000)
    settle(850)
    for i in (2, 3, 4): a.touchscreen.tap(rest[i][0], rest[i][1])
    h_air = card_h()
    early = kept_of(a)
    check('dice tapped as the throw is still finishing are marked at once', early == [False, False, True, True, True], early)
    settle(1900)
    da = a.evaluate("() => [...document.querySelectorAll('.die')].map(d => d.querySelectorAll('.pip').length)")
    db = b.evaluate("() => [...document.querySelectorAll('.die')].map(d => d.querySelectorAll('.pip').length)")
    check('a roll on one phone shows the same dice on the other', da == db and sum(da) > 0, (da, db))
    check('the marks put on the dice during the throw are still there when it has landed', kept_of(a) == [False, False, True, True, True], kept_of(a))
    h_landed = card_h()
    check('v142: the scorecard is the same height before the throw, in the air and landed (it used to grow and shrink on every throw)', abs(h_before - h_air) <= 0.6 and abs(h_air - h_landed) <= 0.6, (h_before, h_air, h_landed))
    rec = a.evaluate("() => window.__rec"); wrong = []; flips = []
    for i in range(5):
        rest_t = rec['a0'] + i * 38 + 760
        faces = [(r['t'], r['row'][i][0]) for r in rec['rows'] if r['t'] >= rec['t0']]
        at_rest = [f for t, f in faces if t <= rest_t][-1]; final = faces[-1][1]
        if at_rest != final: wrong.append((i, at_rest, final))
        if any(f != at_rest for t, f in faces if t > rest_t): flips.append(i)
    check('every die shows its real face when it comes to rest and never changes after that (frame by frame, live)', not wrong and not flips, (wrong, flips))
    # v139: keep three dice, roll the other two: the kept dice keep their faces and stay marked as kept, on both phones
    btn(a, 'Roll 2', exact=True).click(); settle(2200)
    da2, db2 = dice_of(a), dice_of(b)
    check('kept dice keep their faces on both phones after the next roll', da2[2:] == da[2:] and da2 == db2, (da, da2, db2))
    check('and they are still marked kept for the next roll', kept_of(a) == [False, False, True, True, True] and kept_of(b) == [False, False, True, True, True], (kept_of(a), kept_of(b)))
    # v140: the same roll sent twice (a double tap on a slow connection) rolls once on the live server, and the kept dice stay put
    snap = "() => { const v = __lh.snap.view; return { dice: v.dice.slice(), left: v.rollsLeft }; }"
    before = a.evaluate(snap)
    a.evaluate("() => { const v = __lh.snap.view; const m = { type: 'roll', keep: [true, true, true, true, false], at: v.rollSeq }; __lh.client.act(m); __lh.client.act(m); }")
    settle(2200)
    after = a.evaluate(snap)
    check('a roll sent twice rolls once on the live server and keeps the kept dice', after['left'] == before['left'] - 1 and after['dice'][:4] == before['dice'][:4], (before, after))
    btn(a, 'Leave').click(); settle(500)
    try: btn(a, 'Leave table').click(); settle(500)
    except Exception: pass
    errs = [e for e in ea + eb if 'favicon' not in e]
    check('no script errors on the live site', not errs, errs[:3])
    br.close()

print('\nLive smoke test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
