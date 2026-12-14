"""Turn a public Maxroll PoE2 planner into a readable, checkable digest (proof of what a guide says).

    python3 -I scripts/maxroll-digest.py <planner id> [out.md]

Fetches https://planners.maxroll.gg/profiles/poe2/<id> (the JSON the guide page itself loads),
saves it under data/raw/maxroll/<id>.json, and writes a Markdown digest: gems with supports for
every step, and the passive allocation order for every tree variant, with refunds. Gem ids are
resolved through the extracted 1.0 game data (data/raw/repoe), passive ids through our tree
snapshot, so every name in the digest is the game's own name; anything unresolved is listed.
"""
import json, os, sys, urllib.request
from datetime import date

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
pid = sys.argv[1]
out = sys.argv[2] if len(sys.argv) > 2 else os.path.join(ROOT, f'docs/research/maxroll-{pid}.md')

raw_path = os.path.join(ROOT, f'data/raw/maxroll/{pid}.json')
os.makedirs(os.path.dirname(raw_path), exist_ok=True)
req = urllib.request.Request(f'https://planners.maxroll.gg/profiles/poe2/{pid}', headers={'User-Agent': 'Mozilla/5.0'})
body = urllib.request.urlopen(req, timeout=60).read()
open(raw_path, 'wb').write(body)
prof = json.loads(body)
data = json.loads(prof['data'])

gems = json.load(open(os.path.join(ROOT, 'data/raw/repoe/data/skill_gems.json')))
tree = json.load(open(os.path.join(ROOT, 'public/data/1.0.0/tree.json')))
manifest = json.load(open(os.path.join(ROOT, 'public/data/1.0.0/manifest.json')))
cls = prof['class']  # e.g. Witch1
klass = cls.rstrip('0123456789')
asc_name = next((a['name'] for c in tree['classes'] for a in c.get('ascendancies', []) if a['id'] == cls), cls)
problems = []


def gem(i):
    e = gems.get(i)
    if not e:
        problems.append(f'gem id not in game data: {i}')
        return '?' + i
    return e['base_item']['display_name']


def node(i):
    n = tree['nodes'].get(str(i))
    if not n:
        problems.append(f'passive id not in tree: {i}')
        return f'?{i}'
    # class and ascendancy overrides: the Witch sees some nodes under other names
    ov = tree.get('overrides', {})
    name = (ov.get(cls, {}).get(str(i)) or ov.get(klass, {}).get(str(i)) or n)['name']
    tag = {'notable': ' [notable]', 'keystone': ' [keystone]'}.get(n['kind'], '')
    return f"{name}{tag}{' (ascendancy)' if n.get('asc') else ''} #{i}"


L = []
w = L.append
w(f"# Maxroll planner {pid}: {prof['name']}")
w('')
w(f"- Source: https://planners.maxroll.gg/profiles/poe2/{pid} (the planner data behind the Maxroll guide page)")
w(f"- Author: {prof['user']['username']} · class {klass} / {asc_name} · planner season {prof.get('season')} · last saved {prof['date']} UTC")
w(f"- Read in full on {date.today().isoformat()} by scripts/maxroll-digest.py; raw copy in data/raw/maxroll/{pid}.json (not committed)")
w(f"- Names resolved with the extracted 1.0 game data ({manifest.get('gameData', {}).get('commit', '?')[:7]}) and the official tree export")
w('')
for pr in data['profiles']:
    w(f"## {pr['name']}")
    w('')
    for st in pr['skills']['steps']:
        lv = st.get('buildMetadata', {}).get('minLevel')
        w(f"### Gems: {st['name']}" + (f" (from level {lv})" if lv else ''))
        for grp in st['skills']:
            g = grp['gems']
            if not g:
                continue
            sup = ', '.join(gem(x['id']) for x in g[1:])
            w(f"- **{gem(g[0]['id'])}**" + (f" ← {sup}" if sup else ''))
        w('')
    for v in pr['passives']['variants']:
        lv = v.get('buildMetadata', {}).get('minLevel')
        w(f"### Passives: {v['name']}" + (f" (from level {lv})" if lv else ''))
        n = 0
        for h in v['history']:
            if isinstance(h, dict):
                w(f"- **Respec:** refund {', '.join(node(x) for x in h.get('remove', []))}; take {', '.join(node(x) for x in h.get('add', []))}")
            else:
                n += 1
                w(f"{n}. {node(h)}")
        attrs = v.get('attributes') or {}
        if attrs:
            w(f"- Attribute picks recorded by the planner (values are Maxroll's codes, meaning not confirmed): " + ', '.join(f'#{k}={x}' for k, x in attrs.items()))
        w('')
w('## Problems')
w('')
w('\n'.join(f'- {p}' for p in sorted(set(problems))) or '- none: every gem and passive id resolved')
os.makedirs(os.path.dirname(out), exist_ok=True)
open(out, 'w').write('\n'.join(L) + '\n')
print(out, len(L), 'lines,', len(set(problems)), 'problems')
