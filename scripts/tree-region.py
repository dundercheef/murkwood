#!/usr/bin/env python3
"""Draw part of the official passive tree, to match a photo of the in-game tree node by node.

  python3 scripts/tree-region.py <build id> [--center <node id>] [--radius 2600] [--out tree.png]

Centred on the build's class start (or --center), it draws every node within the radius with its
real art, its id, and the name the build's class sees. Gold ring: the character has it
(character.passives). Grey ring: the plan has it. Compare its shape with the photo; take a node
only where the position and the icon both match.
Needs Pillow.
"""
import json, math, sys
from pathlib import Path
from PIL import Image, ImageDraw, ImageFont

ROOT = Path(__file__).resolve().parent.parent


def main(argv):
    if not argv:
        sys.exit(__doc__)
    bid, opt = argv[0], dict(zip(argv[1::2], argv[2::2]))
    b = json.loads((ROOT / 'builds' / f'{bid}.json').read_text())
    data = ROOT / 'public/data' / b['patch']
    t = json.loads((data / 'tree.json').read_text())
    sp = json.loads((data / 'sprites.json').read_text())
    cls = next(c for c in t['classes'] if c['name'] == b['class'])
    centre = opt.get('--center') or cls['startNode']
    R = float(opt.get('--radius', 2600))
    cx, cy = t['nodes'][centre]['x'], t['nodes'][centre]['y']
    near = {i: n for i, n in t['nodes'].items()
            if not n.get('asc') and math.hypot(n['x'] - cx, n['y'] - cy) <= R}
    over = t['overrides'].get(b['class'], {})
    owned = set((b.get('character') or {}).get('passives', []))
    planned = {p for s in b['stages'] for p in s['passives']}

    S = 1600 / (2 * R)  # pixels per tree unit
    W = 1600
    img = Image.new('RGB', (W, W), (10, 8, 6))
    d = ImageDraw.Draw(img)
    at = lambda n: ((n['x'] - cx) * S + W / 2, (n['y'] - cy) * S + W / 2)
    for e in t['edges']:
        a, z = e[0], e[1]
        if a in near and z in near:
            on = {a, z} <= owned | {cls['startNode']}
            d.line([at(near[a]), at(near[z])], fill=(200, 160, 80) if on else (60, 52, 44), width=4 if on else 2)
    atlases = {}
    font = ImageFont.load_default()
    size = {'keystone': 64, 'notable': 50, 'classStart': 60}
    for i, n in near.items():
        if n['kind'] == 'mastery':
            continue
        o = over.get(i, {})
        name = o.get('name', n['name'])
        spr = o.get('sprite', -1)
        spr = spr if spr is not None and spr >= 0 else n.get('sprite')
        x, y = at(n)
        r = size.get(n['kind'], 34) // 2
        if spr is not None:
            key, ai, sx, sy, sw, sh = sp['sprites'][spr]
            if ai not in atlases:
                atlases[ai] = Image.open(data / sp['atlases'][ai]['image']).convert('RGBA')
            icon = atlases[ai].crop((sx, sy, sx + sw, sy + sh)).resize((2 * r, 2 * r))
            img.paste(icon, (int(x - r), int(y - r)), icon)
        ring = (230, 180, 60) if i in owned else (150, 150, 150) if i in planned else None
        if ring:
            d.ellipse([x - r - 4, y - r - 4, x + r + 4, y + r + 4], outline=ring, width=4)
        label = f"{i} {name}" if n['kind'] != 'classStart' else name
        d.text((x - r, y + r + 3), label[:30], fill=(235, 225, 200) if i in owned else (170, 160, 140), font=font)
    d.text((10, 10), f"{b['class']} tree around {centre}, radius {R:.0f}. Gold: the character has it. Grey: planned.", fill=(235, 225, 200), font=font)
    out = opt.get('--out') or f'tree-{bid}.png'
    img.save(out)
    print(f'{out}: {len(near)} nodes, {len(owned & set(near))} owned')


if __name__ == '__main__':
    main(sys.argv[1:])
