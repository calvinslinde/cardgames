# py -3.11 tools/check_assets.py : every script, font and stylesheet the app loads must be in the service worker's cache list
# (otherwise the game breaks offline), and the three version markers must agree.
import re, os, glob, sys
root = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
sw = open(os.path.join(root, 'sw.js'), encoding='utf-8').read()
assets = set(re.findall(r'"\./([^"]+)"', sw))
missing = []
for f in glob.glob(os.path.join(root, 'js', '**', '*.js'), recursive=True):
    rel = os.path.relpath(f, root).replace('\\', '/')
    if rel not in assets: missing.append(rel)
for f in glob.glob(os.path.join(root, 'fonts', '*')):
    rel = os.path.relpath(f, root).replace('\\', '/')
    if rel not in assets: missing.append(rel)
for needed in ('index.html', 'styles.css', 'manifest.webmanifest'):
    if needed not in assets: missing.append(needed)
gone = [a for a in assets if a not in ('', ) and not os.path.exists(os.path.join(root, a))]
ver = re.search(r'APP_VERSION = "(\d+)"', open(os.path.join(root, 'js', 'version.js')).read()).group(1)
cache = re.search(r'lakehouse-cards-v(\d+)', sw).group(1)
idx = re.search(r'var V="(\d+)"', open(os.path.join(root, 'index.html'), encoding='utf-8').read()).group(1)
print('not cached:', missing or 'none'); print('listed but missing on disk:', gone or 'none'); print('versions:', ver, cache, idx)
ok = not missing and not gone and ver == cache == idx
print('ALL PASS' if ok else 'PROBLEM'); sys.exit(0 if ok else 1)
