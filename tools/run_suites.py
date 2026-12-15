"""Run browser suites one after another, each with its own time limit, and print a short verdict for each.

    py -3.11 tools/run_suites.py play_liars play_cards      (LH_VIEWPORT=844x390 holds the phone sideways)

A suite that hangs is killed (with its dev servers) after LIMIT seconds so one stuck test never stalls the rest.
"""
import os
import subprocess
import sys
import time

LIMIT = int(os.environ.get("SUITE_LIMIT", "420"))
HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)


def run(name):
    t0 = time.time()
    p = subprocess.Popen([sys.executable, os.path.join(HERE, name + ".py")], cwd=ROOT, stdout=subprocess.PIPE,
                         stderr=subprocess.STDOUT, text=True, encoding="utf-8", errors="replace")
    try:
        out, _ = p.communicate(timeout=LIMIT)
        status = "exit %s" % p.returncode
    except subprocess.TimeoutExpired:
        subprocess.run(["taskkill", "/F", "/T", "/PID", str(p.pid)], capture_output=True)
        try:
            out, _ = p.communicate(timeout=20)
        except Exception:
            out = ""
        status = "TIMEOUT after %ds" % LIMIT
    lines = (out or "").splitlines()
    passes = sum(1 for l in lines if l.startswith("PASS"))
    fails = [l for l in lines if l.startswith("FAIL")]
    verdict = lines[-1] if lines else "(no output)"
    ok = passes > 0 and not fails and "ALL PASS" in out and status == "exit 0"
    print("%s %s: %d PASS, %d FAIL, %s, %.0fs :: %s" % ("OK  " if ok else "BAD ", name, passes, len(fails), status, time.time() - t0, verdict[:120]), flush=True)
    for l in fails[:12]:
        print("      " + l[:200], flush=True)
    if not ok:
        for l in lines[-14:]:
            print("      | " + l[:200], flush=True)
    return ok


if __name__ == "__main__":
    names = sys.argv[1:]
    good = [run(n) for n in names]
    print("SUITES DONE: %d of %d ok" % (sum(good), len(good)), flush=True)
