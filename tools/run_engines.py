"""Run every node test (rules engines, the room server) one after another and print one line each.   py -3.11 tools/run_engines.py [name ...]"""
import glob, os, subprocess, sys, time
HERE = os.path.dirname(os.path.abspath(__file__)); ROOT = os.path.dirname(HERE)
names = sys.argv[1:] or sorted(os.path.basename(p)[:-4] for p in glob.glob(os.path.join(HERE, 'test_*.mjs')))
bad = 0
for n in names:
    t0 = time.time()
    try:
        p = subprocess.run(['node', os.path.join(HERE, n + '.mjs')], cwd=ROOT, capture_output=True, text=True, encoding='utf-8', errors='replace', timeout=900)
        out = (p.stdout or '') + (p.stderr or ''); code = p.returncode
    except subprocess.TimeoutExpired:
        out = 'TIMEOUT'; code = 1
    lines = [l for l in out.splitlines() if l.strip() and 'Deprecat' not in l and 'trace-deprecation' not in l]
    summary = next((l for l in reversed(lines) if ' passed, ' in l), lines[-1] if lines else '(no output)')
    ok = code == 0 and 'ALL PASS' in out
    bad += 0 if ok else 1
    print('%s %s: %s (%.0fs)' % ('OK  ' if ok else 'BAD ', n, summary[:100], time.time() - t0), flush=True)
    if not ok:
        for l in [l for l in lines if l.startswith('FAIL')][:8] or lines[-8:]: print('      ' + l[:180], flush=True)
print('ENGINES DONE: %d of %d ok' % (len(names) - bad, len(names)), flush=True)
sys.exit(1 if bad else 0)
