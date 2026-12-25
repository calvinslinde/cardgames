# py -3.11 tools/shots_board.py "Board Classics" "Mancala" [tag] : pictures of a game at phone, small phone, sideways and tablet sizes (tools/out/bd_<game>_<size>_<n>.png). For looking, not testing.
import sys, os, time, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, OUT
cat, game = sys.argv[1], sys.argv[2]
slug = re.sub(r'\W+', '', game)
def settle(ms=300): time.sleep(ms / 1000)
with Stack(with_worker=True) as stack, Browsers(stack) as b:
    for tag, vp in (('phone', (390, 844)), ('small', (360, 640)), ('land', (844, 390)), ('tablet', (820, 1180))):
        p = b.player('Ann', viewport=vp)
        p.click_text(cat); p.page.get_by_role('button', name=re.compile('^' + re.escape(game))).first.click(); p.wait_text('Pass & Play')
        p.page.get_by_role('button', name='Pass & Play', exact=True).click()
        p.page.screenshot(path=os.path.join(OUT, f'bd_{slug}_{tag}_0.png'))
        p.page.get_by_role('button', name='Start game').click(); settle(1200)
        p.page.screenshot(path=os.path.join(OUT, f'bd_{slug}_{tag}_1.png'))
        for sel in ('button.mk-cell.live', '.ck-sq.movable'):
            n = p.page.locator(sel)
            if n.count():
                n.first.click(); settle(400)
                if p.page.locator('.ck-sq.dest').count(): p.page.screenshot(path=os.path.join(OUT, f'bd_{slug}_{tag}_2.png')); p.page.locator('.ck-sq.dest').first.click()
                settle(1500)
                p.page.screenshot(path=os.path.join(OUT, f'bd_{slug}_{tag}_3.png'))
                break
        print(tag, 'errors:', p.errors[:2])
        p.ctx.close()
