# py -3.11 tools/shots3.py : screenshots of the drawing chain screens and the online Catchphrase screens, after the entrance animations settle.
import sys, os, time, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

def settle(ms=1300): time.sleep(ms / 1000)
def btn(p, name, exact=False): return p.page.get_by_role('button', name=name, exact=exact)
def cover(p):
    c = p.page.get_by_role('button', name=re.compile(r"^I'm "))
    if c.count(): c.click(); settle(1300); return True
    return False
def scribble(p):
    box = p.page.locator('.pad-canvas').bounding_box(); x, y, w, h = box['x'], box['y'], box['width'], box['height']
    p.page.mouse.move(x + w * 0.2, y + h * 0.6); p.page.mouse.down()
    for i in range(1, 12): p.page.mouse.move(x + w * (0.2 + 0.06 * i), y + h * (0.6 - 0.25 * (i % 4) / 3))
    p.page.mouse.up(); settle(300)
    p.page.mouse.move(x + w * 0.3, y + h * 0.2); p.page.mouse.down()
    for i in range(1, 8): p.page.mouse.move(x + w * (0.3 + 0.05 * i), y + h * (0.2 + 0.06 * i))
    p.page.mouse.up(); settle(300)

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    a = b.player('Ann'); settle(800)
    a.click_text('Creative'); a.page.get_by_role('button', name=re.compile('^Telestrations')).first.click(); a.wait_text('Pass & Play'); settle(800)
    a.shot('s3_tele_setup')
    btn(a, 'Start game').click(); settle(700); cover(a)
    a.shot('s3_choose')
    a.page.locator('.chain-choice').first.click(); settle(500); cover(a); a.page.locator('.chain-choice').nth(1).click(); settle(500); cover(a); a.page.locator('.chain-choice').nth(2).click(); settle(500); cover(a)
    scribble(a); a.shot('s3_draw'); btn(a, 'Hand it in').click(); settle(500); cover(a); scribble(a); btn(a, 'Hand it in').click(); settle(500); cover(a); scribble(a); btn(a, 'Hand it in').click(); settle(500); cover(a)
    a.shot('s3_guess')
    for g in ['a wavy line', 'a snake maybe', 'ocean']:
        a.page.fill('input[data-keep="chain-text"]', g); btn(a, 'Hand it in').click(); settle(500); cover(a)
    settle(600); btn(a, 'Next').click(); settle(900); btn(a, 'Next').click(); settle(1200)
    a.shot('s3_reveal')
    # Catchphrase online, three phones
    ann = b.player('Ann2'); bo = b.player('Bo2'); cy = b.player('Cy2')
    for p in (ann, bo, cy):
        p.click_text('Party Words'); p.page.get_by_role('button', name=re.compile('^Catchphrase')).first.click(); p.wait_text('Pass & Play'); btn(p, 'Online Room', exact=True).click()
    btn(ann, 'Create room').click(); ann.wait_text('ROOM CODE'); code = ann.page.locator('.lc-code').inner_text().strip()
    for g in (bo, cy):
        g.page.fill('#gk-code', code); btn(g, 'Join', exact=True).click(); g.wait_text('Waiting for Ann2')
    ann.wait_text('Cy2'); settle(900)
    ann.shot('s3_cp_lobby_host'); bo.shot('s3_cp_lobby_guest')
    btn(ann, 'Start game').click(); settle(1200)
    ann.shot('s3_cp_claim_me'); bo.shot('s3_cp_claim_other')
    btn(ann, 'Start the clock').click(); settle(1500)
    ann.shot('s3_cp_describer'); cy.shot('s3_cp_guesser')
    print('errors:', report([a, ann, bo, cy]))
