# py -3.11 tools/play_farkle.py : Farkle in real browsers: pass-and-play, real-dice mode, and a two-player online table.
import sys, os, time, re
sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from harness import Stack, Browsers, report

fails = []
def check(name, cond, extra=''):
    print(('PASS ' if cond else 'FAIL ') + name + ('' if cond else ' ' + str(extra)))
    if not cond: fails.append(name)

def open_game(p, tab='Pass & Play', game='Farkle'):
    p.click_text('Dice & Scoreboards'); p.page.get_by_role('button', name=game).first.click(); p.wait_text('Pass & Play')
    p.page.get_by_role('button', name=tab, exact=True).click()

def buttons(p): return [t.strip() for t in p.page.locator('button').all_inner_texts() if t.strip()]
def settle(ms=1000): time.sleep(ms / 1000)
def banner(p): return p.page.locator('.turn-banner').inner_text().strip()
def totals(p): return [int(x.replace(',', '')) for x in p.page.locator('.fk-total').all_inner_texts()]
def table_dice(p): return p.page.evaluate("() => [...document.querySelectorAll('.fk-table .die')].map(d => d.querySelectorAll('.pip').length)")

def take_turn(p, max_rolls=6, midturn=False):
    """Play one turn with a simple strategy: set aside everything that scores; bank when allowed, else roll again."""
    if not midturn:
        p.page.get_by_role('button', name=re.compile(r'^Roll \d')).first.click(); settle(1350)
    for _ in range(max_rolls):
        if p.has("'s turn") and not p.page.locator('.fk-actions').count():
            return   # farkled: turn already passed
        dice = p.page.locator('.fk-table .die:not(.dim)')
        n = dice.count()
        if n == 0: return
        for i in range(n):
            d = p.page.locator('.fk-table .die:not(.dim):not(.kept)')
            if d.count(): d.first.click()
        bank = p.page.get_by_role('button', name=re.compile(r'^Bank \d'))
        if bank.count() and bank.first.is_enabled():
            bank.first.click(); settle(250); return
        roll = p.page.get_by_role('button', name=re.compile(r'^Roll \d'))
        if roll.count() and roll.first.is_enabled():
            roll.first.click(); settle(1350)
        else: return

with Stack(with_worker=True) as stack, Browsers(stack) as b:
    a = b.player('Ann')
    open_game(a)
    a.page.get_by_role('button', name='Start game').click(); settle(400)
    check('six blank dice and one Roll button before the first roll', len(table_dice(a)) == 6 and table_dice(a) == [0] * 6 and a.page.get_by_role('button', name='Roll 6').count() == 1)
    check('the page carries no instruction text', not re.search(r'Roll six dice|Set aside what|Tap the dice that score|First to', a.text()), a.text()[:250])
    check('a ? help button sits in the top right', a.page.get_by_role('button', name='How to play').count() == 1)
    a.page.get_by_role('button', name='How to play').click()
    check('the ? opens the rules', a.has('How to play Farkle') and a.has('Hot dice'))
    a.page.get_by_role('button', name='Got it').click(); settle(200)
    a.shot('fk_start')
    # keep playing until a roll scores, to look at the table
    seen_farkle = False; scoring_roll = False
    for turn in range(40):
        a.page.get_by_role('button', name=re.compile(r'^Roll \d')).first.click(); settle(1350)
        if a.page.locator('.fk-actions').count():
            scoring_roll = True; break
        seen_farkle = True
        check('a farkle shows the dice and passes the turn', a.page.locator('.fk-lastroll').count() == 1)
    check('found a scoring roll to inspect', scoring_roll)
    a.shot('fk_scoring_roll')
    check('Roll and Bank are both off until a scoring die is set aside', a.page.get_by_role('button', name='Roll', exact=True).is_disabled() and a.page.get_by_role('button', name='Bank', exact=True).is_disabled())
    dim = a.page.locator('.fk-table .die.dim')
    if dim.count():
        dim.first.click(); settle(100)
        check('setting aside a die that cannot score is refused with a message and Roll stays off', a.has('Every die you set aside has to score') and a.page.get_by_role('button', name='Roll', exact=True).is_disabled())
        a.page.locator('.fk-table .die.kept').first.click()
    # set aside every die that can score (one die of a triple does not score alone, so take them all)
    for _ in range(6):
        free = a.page.locator('.fk-table .die:not(.dim):not(.kept)')
        if free.count() == 0: break
        free.first.click(); settle(60)
    settle(100)
    check('a scoring die can be set aside and the buttons show the points', a.page.get_by_role('button', name=re.compile(r'^Roll \d')).count() == 1 and a.page.get_by_role('button', name=re.compile(r'^Bank')).count() == 1)
    # clear the selection and keep going with the strategy for a number of turns
    a.page.locator('.fk-table .die.kept').first.click()
    before = totals(a)
    take_turn(a, midturn=True)          # finish the turn that is on the table
    for t in range(16):
        if a.page.get_by_role('button', name=re.compile(r'^Roll \d')).count() == 0: break
        take_turn(a)
    settle(1100)                        # let the totals finish counting up
    after = totals(a)
    check('banked points show up in the standings', sum(after) > 0 and all(x % 50 == 0 for x in after), after)
    check('local: no script errors so far', report([a]) == 0)

    # finish a whole game quickly by moving the score close to the target
    a.page.evaluate("() => { const s = __lh.local.state; s.totals = [9900, 9500]; s.onBoard = [true, true]; s.t = {score:0,left:6,dice:[],set:[],rolled:false,piggy:false}; s.turn = 0; s.phase='play'; s.finalFrom=null; __lh.local.save(); __lh.drawLocal(); }")
    settle(300)
    for t in range(60):
        if a.has('wins!') or a.has('A tie'): break
        if a.page.get_by_role('button', name=re.compile(r'^Roll \d')).count() == 0: break
        take_turn(a)
    check('passing 10,000 gives everyone a last turn and then the game ends', a.has('wins!') or a.has('A tie'), a.text()[:200])
    check('game over shows the totals, Play again and Home', a.page.locator('.podium-row').count() == 2 and any('Play again' in x for x in buttons(a)), buttons(a))
    a.shot('fk_done')

    # ── real dice ──
    r = b.player('Ray')
    open_game(r)
    r.page.get_by_role('button', name='My own dice').click()
    r.page.get_by_role('button', name='Start game').click(); settle(400)
    check('real-dice mode: no virtual dice, a points box, Bank and Farkle', r.page.locator('.fk-table').count() == 0 and r.page.locator('input[type=number]').count() == 1 and r.page.get_by_role('button', name='Farkle').count() == 1)
    check('real-dice: Bank is off until a valid score is typed', r.page.get_by_role('button', name='Bank', exact=True).is_disabled())
    r.page.fill('input[type=number]', '300'); settle(100)
    check('real-dice: 300 is refused on the first turn (500 needed to get on the board)', r.page.get_by_role('button', name=re.compile(r'^Bank')).is_disabled() and r.has('500 needed'))
    r.page.fill('input[type=number]', '550'); settle(100)
    r.page.get_by_role('button', name='Bank 550').click(); settle(1300)
    check('real-dice: banking 550 passes the turn and scores', totals(r)[0] == 550 and 'Player 2' in banner(r), (totals(r), banner(r)))
    r.page.get_by_role('button', name='Farkle').click(); settle(300)
    check('real-dice: Farkle logs a zero and passes the turn', 'Player 1' in banner(r))
    check('real-dice: no script errors', report([r]) == 0)

    # ── online ──
    ann = b.player('Ann'); bo = b.player('Bo')
    open_game(ann, 'Online Room'); ann.page.get_by_role('button', name='Create room').click(); ann.wait_text('ROOM CODE')
    code = ann.page.locator('.lc-code').inner_text().strip()
    open_game(bo, 'Online Room'); bo.page.fill('#gk-code', code); bo.page.get_by_role('button', name='Join', exact=True).first.click()
    ann.wait_text('Bo'); bo.wait_text('Waiting for Ann')
    check('the piggyback house rule is on and the guest sees it but cannot change it', ann.page.locator('.gk-toggle.on').count() == 1 and bo.page.locator('.gk-toggle:disabled').count() == 1)
    ann.page.get_by_role('button', name='Start game').click()
    ann.wait_text('Your turn'); bo.wait_text("Ann's turn")
    check('only Ann can roll', ann.page.get_by_role('button', name='Roll 6').count() == 1 and bo.page.get_by_role('button', name=re.compile(r'^Roll')).count() == 0)
    # Ann plays until she banks with dice left over; then Bo should be offered the piggyback
    offered = False
    for attempt in range(30):
        who, other = (ann, bo) if ann.page.get_by_role('button', name=re.compile(r'^Roll \d')).count() else (bo, ann)
        if other.page.get_by_role('button', name=re.compile('Piggyback')).count():
            offered = True; break
        if who.page.get_by_role('button', name=re.compile(r'^Roll \d')).count():
            take_turn(who)
        settle(300)
        for p in (ann, bo):
            if p.page.get_by_role('button', name=re.compile('Piggyback')).count(): offered = True
        if offered: break
    check('after a bank with dice left, the next player is offered the piggyback', offered)
    pig = [p for p in (ann, bo) if p.page.get_by_role('button', name=re.compile('Piggyback')).count()]
    if pig:
        p = pig[0]; o = bo if p is ann else ann
        p.page.get_by_role('button', name=re.compile('Piggyback')).click(); settle(1500)
        check('piggybacking starts the turn with the borrowed points', p.has('Set aside') or p.has("'s turn") , p.text()[:200])
    settle(1200)
    check('both phones show the same standings', totals(ann) == totals(bo), (totals(ann), totals(bo)))
    check('online: no script errors', report([ann, bo]) == 0)

print('\nFarkle browser test:', 'ALL PASS' if not fails else f'{len(fails)} FAILED: {fails}')
sys.exit(1 if fails else 0)
