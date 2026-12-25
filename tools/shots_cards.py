# py -3.11 tools/shots_cards.py [game] : pictures of a card game at phone, landscape phone and tablet sizes (tools/out/cards_*.png). For looking, not testing.
import sys, os, time, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, OUT

game = sys.argv[1] if len(sys.argv) > 1 else 'Hearts'

def settle(ms=300): time.sleep(ms / 1000)

def open_game(p):
    p.click_text('Card Classics'); p.page.get_by_role('button', name=re.compile('^' + re.escape(game))).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name='Pass & Play', exact=True).click()

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    for tag, vp in (('phone', (390, 844)), ('land', (844, 390)), ('tablet', (820, 1180)), ('small', (360, 640))):
        p = b.player('Ann', viewport=vp)
        open_game(p)
        p.page.screenshot(path=os.path.join(OUT, f'cards_{game}_{tag}_setup.png'))
        p.page.get_by_role('button', name='Start game').click(); settle(900)
        p.page.screenshot(path=os.path.join(OUT, f'cards_{game}_{tag}_1.png'))
        # pick three to pass and pass them
        if p.page.get_by_role('button', name=re.compile('^Pick')).count():
            for i in range(3): p.page.locator('.ct-hand button.pc').nth(i * 4).click(position={'x': 6, 'y': 12}); settle(80)
            p.page.screenshot(path=os.path.join(OUT, f'cards_{game}_{tag}_2.png'))
            p.page.get_by_role('button', name='Pass these three').click(); settle(4500)
        p.page.screenshot(path=os.path.join(OUT, f'cards_{game}_{tag}_3.png'))
        # wait for my turn, pick a card
        t0 = time.time()
        while time.time() - t0 < 30 and not p.page.get_by_role('button', name=re.compile('^Tap a card')).count(): settle(300)
        settle(600)
        p.page.screenshot(path=os.path.join(OUT, f'cards_{game}_{tag}_4.png'))
        cards = p.page.locator('.ct-hand button.pc:not(.dim)')
        if cards.count():
            cards.first.click(position={'x': 6, 'y': 12}); settle(200)
            p.page.screenshot(path=os.path.join(OUT, f'cards_{game}_{tag}_5.png'))
            cards.first.click(position={'x': 6, 'y': 12}); settle(1100)
            p.page.screenshot(path=os.path.join(OUT, f'cards_{game}_{tag}_6.png'))
        print(tag, 'errors:', p.errors[:3])
        p.ctx.close()
print('done')
