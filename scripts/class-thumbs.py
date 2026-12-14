# Small class portraits for the build switcher (the full class art atlases are ~0.5 MB each).
# Run after `npm run data`:  python3 scripts/class-thumbs.py
import json, os, sys
from PIL import Image

manifest = json.load(open('public/data/manifest.json'))
d = f"public/data/{manifest['current']}/"
sprites = json.load(open(d + 'sprites.json'))
os.makedirs(d + 'assets/class', exist_ok=True)
for key, ai, x, y, w, h in sprites['sprites']:
    if not (key.startswith('class') and key.endswith(':Class0')):
        continue
    name = key[len('class'):-len(':Class0')]
    im = Image.open(d + sprites['atlases'][ai]['image']).crop((x, y, x + w, y + h))
    side = min(w, h)  # centre square, then 160 px (shown at 44-56 px, sharp on 3x phones)
    im = im.crop(((w - side) // 2, (h - side) // 2, (w + side) // 2, (h + side) // 2)).resize((160, 160), Image.LANCZOS)
    im.save(d + f'assets/class/{name}.webp', 'WEBP', quality=82)
    print(name, os.path.getsize(d + f'assets/class/{name}.webp'), 'bytes')
