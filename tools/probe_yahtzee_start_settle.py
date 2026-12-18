# py -3.11 tools/probe_yahtzee_start_settle.py <url> : how the card's height settles in the first seconds after a game opens (fonts, first draw), on the live site.
import sys, time, json
from playwright.sync_api import sync_playwright
URL = (sys.argv[1] if len(sys.argv) > 1 else 'https://calvinslinde.github.io/cardgames/').rstrip('/') + '/'
with sync_playwright() as pw:
    br = pw.chromium.launch(headless=True, args=['--mute-audio'])
    ctx = br.new_context(viewport={'width': 390, 'height': 844}, is_mobile=True, has_touch=True)
    ctx.add_init_script("localStorage.setItem('lakehouse.playerName', 'Settle');")
    pg = ctx.new_page(); pg.goto(URL, wait_until='load', timeout=60000); time.sleep(2.5)
    pg.get_by_text('Dice & Scoreboards').first.click(); time.sleep(0.4)
    pg.get_by_role('button', name=__import__('re').compile('^Yahtzee')).first.click(); time.sleep(0.9)
    pg.get_by_role('button', name='Pass & Play', exact=True).click(); time.sleep(0.3)
    pg.evaluate("""() => { window.__h = []; const t0 = performance.now(); const f = () => { const w = document.querySelector('.yz-card-wrap'); if (w) window.__h.push([Math.round(performance.now() - t0), Math.round(w.getBoundingClientRect().height * 10) / 10, document.fonts.status]); if (performance.now() - t0 < 3000) requestAnimationFrame(f); }; requestAnimationFrame(f); }""")
    pg.get_by_role('button', name='Start game').click(); time.sleep(3.3)
    h = pg.evaluate("() => window.__h"); last = None; out = []
    for t, v, fs in h:
        if v != last: out.append((t, v, fs)); last = v
    print('card height over the first 3 s (ms, px, fonts):', out)
    br.close()
