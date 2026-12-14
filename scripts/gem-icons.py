#!/usr/bin/env python3
"""Gem icons for reading screenshots: the game's own art, so a gem is named by its icon, not guessed.

  python3 scripts/gem-icons.py build
      From the extracted 1.0 game files (data/raw/repoe, see scripts/build-data.ts; fetch the art first with
      `git -C data/raw/repoe sparse-checkout add /data/Art/2DArt/SkillIcons`) write
      data/gem-icons/: one 64 px icon per in-game gem, index.json, and labelled contact sheets
      (sheet-<kind>-<colour>.jpg) to look at when an icon has to be named by eye.

  python3 scripts/gem-icons.py compare <image> <x> <y> <w> <h> [--kind support|active|spirit] [--color r|g|b|w] [--max-tier N] [--inner 0.62] [--out sheet.jpg]
      Cut one gem slot out of a screenshot or photo (frame included; --inner is the share of the box
      the round icon fills, 1.0 for a tight crop) and write one sheet: the crop, large, above every
      candidate icon, labelled. Narrow first: the slot's colour, support or skill, and --max-tier set to
      the character's level. Then name the gem by eye, and say so when no picture clearly matches.
      There is no automatic answer on purpose: tested on photos of a TV, pixel matching ranked the
      right icon anywhere from 5th to 48th.

Needs Pillow and numpy.
"""
import json, sys, os, re
from pathlib import Path
import numpy as np
from PIL import Image, ImageDraw, ImageFilter, ImageFont, ImageOps

ROOT = Path(__file__).resolve().parent.parent
GAME = ROOT / 'data/raw/repoe/data'
OUT = ROOT / 'data/gem-icons'
GEMS = ROOT / 'public/data/1.0.0/gems.json'
SIZE = 64
CELL_W, CELL_H, COLS = 112, 96, 10


def slug(name: str) -> str:
    return re.sub(r'[^a-z0-9]+', '-', name.lower()).strip('-')


def build():
    game = json.loads((GAME / 'skill_gems.json').read_text())
    gems = json.loads(GEMS.read_text())['gems']
    OUT.mkdir(parents=True, exist_ok=True)
    for old in [*OUT.glob('*.webp'), *OUT.glob('sheet-*')]:
        old.unlink()
    index, missing = [], []
    for g in gems:
        if not g.get('inGame'):
            continue
        rec = game.get(g.get('id') or '')
        dds = rec and rec.get('icon_dds_file')
        src = GAME / dds.replace('.dds', '.webp') if dds else None
        if not src or not src.exists():
            missing.append(g['name'])
            continue
        kind = 'support' if g['support'] else (g.get('kind') or 'active')
        file = f"{slug(src.stem)}.webp"  # tiers I/II/III share their art, so they share a file
        if not (OUT / file).exists():
            Image.open(src).convert('RGB').resize((SIZE, SIZE), Image.LANCZOS).save(OUT / file, 'WEBP', quality=80)
        index.append({'name': g['name'], 'id': g['id'], 'kind': kind, 'color': g.get('color'), 'tier': g.get('tier'), 'file': file})
    index.sort(key=lambda e: (e['kind'], e['color'] or '', e['name']))
    (OUT / 'index.json').write_text(json.dumps({
        'source': 'repoe-fork/poe2 (extracted 1.0 game files), icon_dds_file of each gem',
        'size': SIZE, 'missing': sorted(missing), 'icons': index}, indent=1, ensure_ascii=False) + '\n')
    font = ImageFont.load_default()
    groups = {}
    for e in index:
        groups.setdefault((e['kind'], e['color'] or 'x'), []).append(e)
    for (kind, color), items in groups.items():
        rows = (len(items) + COLS - 1) // COLS
        sheet = Image.new('RGB', (COLS * CELL_W, rows * CELL_H), (12, 10, 8))
        d = ImageDraw.Draw(sheet)
        for i, e in enumerate(items):
            x, y = (i % COLS) * CELL_W, (i // COLS) * CELL_H
            sheet.paste(Image.open(OUT / e['file']), (x + (CELL_W - SIZE) // 2, y + 2))
            label = e['name'] if len(e['name']) <= 18 else e['name'][:17] + '…'
            d.text((x + 4, y + SIZE + 6), label, fill=(225, 215, 190), font=font)
        sheet.save(OUT / f'sheet-{kind}-{color}.jpg', quality=82)
    print(f'{len(index)} icons, {len(missing)} gems without an icon in the game files, {len(groups)} sheets -> {OUT}/')


N = 32
_yy, _xx = np.mgrid[0:N, 0:N]
MASK = ((_xx - (N - 1) / 2) ** 2 + (_yy - (N - 1) / 2) ** 2) <= (N * 0.46) ** 2


def features(img: Image.Image, inner: float = 1.0, soften: bool = False):
    """The round icon only: `inner` is the share of the box the icon fills (an in-game slot has a metal
    ring around it, about 0.6 of the box). Grey detail inside a round mask, plus hue."""
    w, h = img.size
    m = (1 - inner) / 2
    img = img.convert('RGB').crop((w * m, h * m, w * (1 - m), h * (1 - m))).resize((N, N), Image.LANCZOS)
    if soften:  # game art is sharp, photos of a TV are not
        img = img.filter(ImageFilter.GaussianBlur(0.8))
    img = ImageOps.autocontrast(img, cutoff=2)
    a = np.asarray(img, dtype=np.float32) / 255
    grey = a.mean(axis=2)[MASK]
    grey = (grey - grey.mean()) / (grey.std() + 1e-6)
    hsv = np.asarray(img.convert('HSV'), dtype=np.float32)[MASK] / 255
    hist, _ = np.histogram(hsv[:, 0], bins=18, range=(0, 1), weights=hsv[:, 1] * hsv[:, 2])
    hist = hist / (hist.sum() + 1e-6)
    return grey, hist


def compare(args):
    if len(args) < 5:
        sys.exit(__doc__)
    image, (x, y, w, h) = args[0], map(int, args[1:5])
    opt = dict(zip(args[5::2], args[6::2]))
    index = json.loads((OUT / 'index.json').read_text())['icons']
    if '--kind' in opt:
        index = [e for e in index if e['kind'] == opt['--kind']]
    if '--color' in opt:
        index = [e for e in index if e['color'] == opt['--color']]
    if '--max-tier' in opt:  # nothing above the tiers the character's level allows
        index = [e for e in index if (e['tier'] or 0) <= int(opt['--max-tier'])]
    # tiers I/II/III share their art: one cell per picture, every name that uses it
    cells = {}
    for e in index:
        cells.setdefault(e['file'], []).append(e['name'])
    crop = Image.open(image).crop((x, y, x + w, y + h))
    _, ch = features(crop, float(opt.get('--inner', 0.62)))
    # order only by colour likeness, so the likely ones come first; the choice is made by eye
    order = sorted(cells, key=lambda f: float(np.abs(ch - features(Image.open(OUT / f), 0.92)[1]).sum()))
    font = ImageFont.load_default()
    rows = (len(order) + COLS - 1) // COLS
    top = 200
    sheet = Image.new('RGB', (COLS * CELL_W, top + rows * CELL_H), (12, 10, 8))
    d = ImageDraw.Draw(sheet)
    sheet.paste(crop.convert('RGB').resize((180, 180)), (8, 8))
    d.text((200, 12), f"from {Path(image).name} at {x},{y} {w}x{h}", fill=(225, 215, 190), font=font)
    d.text((200, 30), f"{len(order)} candidate pictures ({len(index)} gems): " + ' '.join(f"{k[2:]}={v}" for k, v in opt.items() if k in ('--kind', '--color', '--max-tier')), fill=(225, 215, 190), font=font)
    d.text((200, 48), 'Name it only if one picture clearly matches; otherwise say it is unsure.', fill=(225, 215, 190), font=font)
    for i, f in enumerate(order):
        cx, cy = (i % COLS) * CELL_W, top + (i // COLS) * CELL_H
        sheet.paste(Image.open(OUT / f), (cx + (CELL_W - SIZE) // 2, cy + 2))
        names = cells[f]
        label = names[0] if len(names) == 1 else f"{names[0]} +{len(names) - 1}"
        d.text((cx + 4, cy + SIZE + 6), label if len(label) <= 18 else label[:17] + '…', fill=(225, 215, 190), font=font)
    out = opt.get('--out') or f'{Path(image).stem}-compare-{x}-{y}.jpg'
    sheet.save(out, quality=85)
    print(f'{out}: {len(order)} pictures for {len(index)} gems')


if __name__ == '__main__':
    cmd = sys.argv[1] if len(sys.argv) > 1 else ''
    if cmd == 'build':
        build()
    elif cmd == 'compare':
        compare(sys.argv[2:])
    else:
        sys.exit(__doc__)
