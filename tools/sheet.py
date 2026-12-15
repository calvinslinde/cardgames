# py -3.11 tools/sheet.py [--cols N] out.png a.png b.png ... : lays screenshots out in a grid for quick review (default: one row).
import sys
from PIL import Image
args = sys.argv[1:]
cols = 0
if args and args[0] == '--cols':
    cols = int(args[1]); args = args[2:]
out, files = args[0], args[1:]
ims = [Image.open(f).convert('RGB') for f in files]
cols = cols or len(ims)
rows = [ims[i:i + cols] for i in range(0, len(ims), cols)]
cw = max(i.width for i in ims); ch = max(i.height for i in ims)
sheet = Image.new('RGB', (cols * cw + 8 * (cols - 1), len(rows) * ch + 8 * (len(rows) - 1)), (30, 30, 30))
for r, row in enumerate(rows):
    for c, im in enumerate(row): sheet.paste(im, (c * (cw + 8), r * (ch + 8)))
sheet.save(out)
