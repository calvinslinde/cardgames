# py -3.11 tools/sheet.py out.png a.png b.png c.png ... : lays screenshots side by side in one picture for quick review.
import sys
from PIL import Image
out, files = sys.argv[1], sys.argv[2:]
ims = [Image.open(f).convert('RGB') for f in files]
h = max(i.height for i in ims); w = sum(i.width for i in ims) + 8 * (len(ims) - 1)
sheet = Image.new('RGB', (w, h), (30, 30, 30)); x = 0
for i in ims: sheet.paste(i, (x, 0)); x += i.width + 8
sheet.save(out)
