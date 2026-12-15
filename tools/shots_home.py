# py -3.11 tools/shots_home.py [WxH] [tag]: the home screen, including the Word Games doors.
import sys, os, time
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers
VP = tuple(int(x) for x in (sys.argv[1] if len(sys.argv) > 1 else '390x844').split('x'))
TAG = sys.argv[2] if len(sys.argv) > 2 else 'home'
with Stack(with_worker=True) as stack, Browsers(stack, viewport=VP) as b:
    a = b.player('Ann'); time.sleep(1.2)
    a.shot(f'{TAG}_top')
    a.page.evaluate("() => { const w = document.querySelector('.wordgames'); if (w) w.scrollIntoView({block: 'start'}); }"); time.sleep(0.8)
    a.shot(f'{TAG}_words')
    a.page.evaluate("() => { const w = document.querySelector('.boardgames'); if (w) w.scrollIntoView({block: 'start'}); }"); time.sleep(0.8)
    a.shot(f'{TAG}_board')
    links = a.page.evaluate("() => [...document.querySelectorAll('.wg')].map(x => x.getAttribute('href'))")
    print('LINKS', links)
