#!/usr/bin/env python3
"""Fill each stage's gear in a build from a Maxroll planner's equipment, in the game's own words.

  python3 scripts/gear-from-maxroll.py <build id> <planner id> "<profile>=<stage#>" ...
  e.g. python3 scripts/gear-from-maxroll.py witch-contagion-minions pufby0g9 Campaign=1 "Early Mapping=6" Mid=7 Late=8

Reads data/raw/maxroll/<planner id>.json (saved by scripts/maxroll-digest.py). For each slot, writes the
stats the guide marks required ("want") and optional ("nice"), and the unique it uses there, if any.
Stat text: PoB2's copy of the game's stat descriptions (the extracted game files at our commit have
it empty). Unique names: the extracted game files. Gear goes on the stage where a profile starts; the
app shows the latest gear at or before the stage you're in. Then run `npm run agent -- check`.
"""
import json, re, sys
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent
STATS = ROOT / 'data/raw/pob2/src/Data/StatDescriptions/stat_descriptions.lua'
GAME = ROOT / 'data/raw/repoe/data'
SLOTS = [('Weapon', 'Weapon'), ('Offhand', 'Off hand'), ('Weapon2', 'Weapon (set II)'), ('Offhand2', 'Off hand (set II)'),
         ('Helm', 'Helmet'), ('BodyArmour', 'Body armour'), ('Gloves', 'Gloves'), ('Boots', 'Boots'), ('Belt', 'Belt'),
         ('Amulet', 'Amulet'), ('Ring', 'Ring'), ('Ring2', 'Ring (second)'), ('Flask1', 'Flask 1'), ('Flask2', 'Flask 2'),
         ('Charm1', 'Charm 1'), ('Charm2', 'Charm 2'), ('Charm3', 'Charm 3')]
PSEUDO = {'pseudo.pseudo_total_resistance': 'Resistances (any element, the more the better)',
          'pseudo.pseudo_total_attributes': 'Attributes (Strength, Dexterity or Intelligence)',
          'pseudo.pseudo_total_elemental_resistance': 'Elemental resistances'}


def stat_texts():
    """id -> list of (limits, text) from the Lua descriptions: blocks of `[n]={ ... text="..." ... stats={ [1]="id" } }`."""
    src = STATS.read_text()
    out = {}
    for block in re.split(r'\n\t\[\d+\]=\{', src):
        ids = re.findall(r'\[\d+\]="([^"]+)"', block.split('stats={', 1)[1]) if 'stats={' in block else []
        if not ids:
            continue
        texts = []
        for m in re.finditer(r'limit=\{(.*?)\n\t\t\t\t\},.*?text="((?:[^"\\]|\\.)*)"', block, re.S):
            lims = re.findall(r'\[1\]=(-?\d+|"#"),\s*\[2\]=(-?\d+|"#")', m.group(1))
            texts.append((lims, m.group(2).replace('\\n', ' ')))
        out.setdefault(ids[0], (ids, texts))
    return out


def fits(lim, v):
    lo, hi = lim
    lo = None if lo == '"#"' else int(lo)
    hi = None if hi == '"#"' else int(hi)
    return (lo is None or v >= lo) and (hi is None or v <= hi)


def say(desc, sid, value=None):
    if sid in PSEUDO:
        return PSEUDO[sid]
    hit = desc.get(sid)
    if not hit:
        return None
    ids, texts = hit
    v = value if value is not None else 1  # pick the wording for a positive roll
    for lims, text in texts:
        if not lims or fits(lims[0], v):
            shown = '#' if value is None else str(value)
            text = re.sub(r'\{0:\+d\}', '+' + shown if shown != '#' and int(v) >= 0 else ('+#' if shown == '#' else shown), text)
            text = re.sub(r'\{\d+(:d)?\}', shown, text)
            return text
    return None


def main(argv):
    if len(argv) < 3:
        sys.exit(__doc__)
    bid, pid, maps = argv[0], argv[1], dict(a.split('=') for a in argv[2:])
    raw = json.loads((ROOT / f'data/raw/maxroll/{pid}.json').read_text())
    D = json.loads(raw['data'])
    desc = stat_texts()
    uniq = {}
    for v in json.loads((GAME / 'uniques.json').read_text()).values():
        vid = v['visual_identity']['id']
        uniq[vid] = uniq[vid.rstrip('_')] = v['name']
    bases = json.loads((GAME / 'base_items.json').read_text())
    path = ROOT / f'builds/{bid}.json'
    b = json.loads(path.read_text())
    problems = []
    for s in b['stages']:
        s['gear'] = []
    for prof in D['profiles']:
        if prof['name'] not in maps:
            continue
        st = int(maps[prof['name']]) - 1
        var = prof['equipment']['variants'][0]  # the profile's first (default) setup
        gear = []
        for key, label in SLOTS:
            pr = var.get('priority', {}).get(key, {})
            want = [say(desc, x['id'], x.get('value')) for x in pr.get('required', [])]
            nice = [say(desc, x['id'], x.get('value')) for x in pr.get('optional', [])]
            for sid, t in zip([x['id'] for x in pr.get('required', []) + pr.get('optional', [])], want + nice):
                if t is None:
                    problems.append(f'{prof["name"]} {key}: no text for stat {sid}')
            want, nice = [t for t in want if t], [t for t in nice if t]
            item = D['items'].get(str(var['items'].get(key))) if key in var['items'] else None
            pick = None
            if item and item.get('rarity') == 'unique':
                base = bases.get(item['base'], {}).get('name', 'item')
                name = uniq.get(item.get('unique'))
                pick = f'{name} (unique {base})' if name else f'a unique {base} (its name is not in the game files we have)'
            if not (want or nice or pick):
                continue
            parts = []
            if pick:
                parts.append(f'Guide uses {pick}.')
            if want:
                parts.append('Look for: ' + '; '.join(want) + '.')
            if nice:
                parts.append('Also good: ' + '; '.join(nice) + '.')
            g = {'slot': label, 'text': ' '.join(parts), 'source': 'maxroll-army'}
            if want: g['want'] = want
            if nice: g['nice'] = nice
            if pick: g['pick'] = pick
            gear.append(g)
        b['stages'][st]['gear'] = gear
        print(f'{prof["name"]} ({var["name"]}) -> stage {st + 1}: {len(gear)} slots')
    path.write_text(json.dumps(b, indent=2, ensure_ascii=False) + '\n')
    for p in problems:
        print('problem:', p)


if __name__ == '__main__':
    main(sys.argv[1:])
