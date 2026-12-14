import { describe, it, expect, vi, beforeEach } from 'vitest';
import { readFileSync } from 'node:fs';
import { Tree } from '../src/lib/tree';
import { toBuildFile } from '../src/lib/buildfile';
import { routeTo, unroute, newBuild, nextLevels } from '../src/lib/plan';
import { validate, passivesThrough, whereNext, refundsDue, stageFor, gearAt, type Build } from '../src/lib/build';

const tree = new Tree(JSON.parse(readFileSync('public/data/1.0.0/tree.json', 'utf8')));
const gems = JSON.parse(readFileSync('public/data/1.0.0/gems.json', 'utf8')).gems;
const seed = (): Build => JSON.parse(readFileSync('builds/witch-contagion-minions.json', 'utf8'));
const WITCH = tree.cls('Witch')!.startNode!;
// A fixed two-stage plan so these tests don't change whenever the real build does:
// the player's actual first 14 passives in the old order, then Chaos Damage > Entropy.
const OLD_S1 = ['4739', '18845', '1755', '41965', '51184', '29502', '36302', '47307', '2254', '4748', '17973', '22314', '22821', '3823'];
const fixedPlan = (): Build => {
  const b = seed();
  b.stages = [
    { ...b.stages[0], passives: [...OLD_S1], refund: undefined, ascendancyNodes: [] },
    { ...b.stages[1], passives: ['45522', '64046'], refund: undefined, ascendancyNodes: [] },
  ];
  b.character!.level = 1;
  return b;
};

describe('tree snapshot', () => {
  it('matches the official 1.0.0 export', () => {
    expect(tree.patch).toBe('1.0.0');
    expect(tree.data.source.commit).toMatch(/^73854d1/);
    expect(tree.data.classes.filter((c) => c.playable).map((c) => c.name)).toEqual(
      ['Witch', 'Ranger', 'Duelist', 'Shadow', 'Warrior', 'Sorceress', 'Huntress', 'Mercenary', 'Monk', 'Druid']);
    expect(tree.cls('Witch')!.ascendancies.map((a) => a.name)).toEqual(['Infernalist', 'Blood Mage', 'Lich', 'Abyssal Lich']);
  });
  it('shows the Witch her own version of swapped nodes', () => {
    expect(tree.node('4739')!.name).toBe('Spell Damage');
    expect(tree.view('4739', 'Witch')!.name).toBe('Spell and Minion Damage');
    expect(tree.view('4739', 'Ranger')!.name).toBe('Spell Damage');
  });
});

describe('pathing', () => {
  it('finds the fewest-points path and never walks through ascendancy nodes', () => {
    const p = tree.path([WITCH], '51184')!; // Raw Destruction
    expect(p).toHaveLength(5);
    expect(p.at(-1)).toBe('51184');
    expect(p.every((id) => !tree.node(id)!.asc)).toBe(true);
    expect(tree.disconnected(WITCH, p)).toEqual([]);
  });
  it('treats other classes\' starts as walls', () => {
    const ranger = tree.cls('Ranger')!.startNode!;
    const far = tree.path([WITCH], ranger);
    expect(far).toBeNull();
  });
});

describe('taking passives in the app', () => {
  it('takes the fewest points from what you have, following the plan on ties', () => {
    const b = fixedPlan();
    const start = tree.cls('Witch')!.startNode!;
    const plan = new Set(b.stages.flatMap((s) => s.passives));
    const s1 = b.stages[0].passives;
    // with steps 1-5 taken, Pure Energy (step 9) is steps 6-9
    expect(tree.pathPreferring([start, ...s1.slice(0, 5)], s1[8], plan)).toEqual(s1.slice(5, 9));
    // the same length as plain BFS
    expect(tree.pathPreferring([start], s1[4], plan)!.length).toBe(tree.path([start], s1[4])!.length);
  });
});

describe('where the player is', () => {
  it('counts from passives actually taken, in any order', () => {
    const b = fixedPlan();
    const s1 = b.stages[0].passives;
    // steps 1-5, then 12, then two from stage II (taken out of order)
    b.character!.passives = [...s1.slice(0, 5), s1[11], ...b.stages[1].passives.slice(0, 2)];
    expect(whereNext(b, tree)).toEqual({ target: s1[6], stage: 0, path: [s1[5], s1[6]] });
    b.character!.passives = [];
    expect(whereNext(b, tree)!.path).toEqual(s1.slice(0, 5)); // Raw Destruction is the first notable
  });
});

describe('in-game .build file', () => {
  const b: Build = JSON.parse(readFileSync('builds/witch-contagion-minions.json', 'utf8'));
  const gems = JSON.parse(readFileSync('public/data/1.0.0/gems.json', 'utf8')).gems;
  it('uses GGG passive ids in plan order, like real exports', () => {
    const { file, problems } = toBuildFile(b, tree, gems);
    expect(problems).toEqual([]);
    expect(file!.passives).toHaveLength(b.stages.reduce((n, s) => n + s.passives.length, 0));
    // node 4739 etc.; the same four open a real Mobalytics Sorceress export
    expect(file!.passives.slice(0, 4).map((p) => p.id)).toEqual(['spells18', 'spells15', 'spell_criticals2__', 'spell_criticals1']);
    expect(file!.passives[0].level_interval).toEqual([1, 100]);
    expect(file!.name.length).toBeLessThanOrEqual(40);
    // the player chose Infernalist in the app; the file names it by GGG's id
    expect(file!.ascendancy).toBe(b.ascendancy ? tree.ascendancyId(b.class, b.ascendancy) : undefined);
    expect(/[^\x00-\x7f]/.test(JSON.stringify(file))).toBe(false);
  });
  it('copies gem paths verbatim, including the traps', () => {
    const withSniper = structuredClone(b);
    withSniper.stages[0].skills.push({ gem: 'Skeletal Sniper', supports: [] });
    const f = toBuildFile(withSniper, tree, gems).file!;
    const ids = f.skills.map((s) => s.id);
    // "Unleash" is both a staff skill and a support: a support slot must get the support
    const sup = f.skills.flatMap((s) => s.support_skills ?? []).map((s) => s.id);
    expect(sup).toContain('Metadata/Items/Gems/SupportGemUnleash');
    expect(ids).toContain('Metadata/Items/Gem/SkillGemUnearth'); // singular "Gem" is real
    expect(ids).toContain('Metadata/Items/Gems/SkillGemSkeletalSniper'); // not the earlier duplicate in Gems.lua
    expect(ids).toContain('Metadata/Items/Gems/SkillGemSkeletalWarriorWeaponSkill');
    expect(new Set(ids).size).toBe(ids.length); // each gem once
  });
  it('gives each gem and support the levels the plan uses it for', () => {
    const p = structuredClone(b);
    p.stages = p.stages.slice(0, 2).map((st) => ({ ...st, refund: [] }));
    p.stages[0].levels = '1-15'; p.stages[1].levels = '15-30';
    p.stages[0].skills = [{ gem: 'Contagion', supports: ['Unleash'] }, { gem: 'Unearth', supports: ['Brutality I'] }];
    p.stages[1].skills = [{ gem: 'Unearth', supports: ['Brutality II'] }];
    const f = toBuildFile(p, tree, gems).file!;
    const by = (end: string) => f.skills.find((s) => s.id.endsWith(end))!;
    expect(by('SkillGemContagion').level_interval).toEqual([1, 15]); // dropped after stage I
    const un = by('SkillGemUnearth');
    expect(un.level_interval).toEqual([1, 100]);
    expect(un.support_skills!.map((x) => [x.id.split('/').pop(), x.level_interval])).toEqual([
      ['SupportGemBrutality', [1, 15]], ['SupportGemBrutalityTwo', [15, 100]],
    ]);
  });
  it('refuses to guess', () => {
    const odd = structuredClone(b);
    odd.stages[0].skills.push({ gem: 'Spark', supports: [] }); // two gems share that name
    odd.stages[0].skills.push({ gem: 'Not A Gem', supports: [] });
    const r = toBuildFile(odd, tree, gems);
    expect(r.file).toBeUndefined();
    expect(r.problems.join(' ')).toMatch(/Spark.*2 different gems.*Not A Gem/);
  });
  it('maps a chosen ascendancy to its game id', () => {
    expect(toBuildFile({ ...b, ascendancy: 'Lich' }, tree, gems).file!.ascendancy).toBe('Witch3');
  });
});

describe('any class', () => {
  const gems = JSON.parse(readFileSync('public/data/1.0.0/gems.json', 'utf8')).gems;
  const classes = tree.data.classes.filter((c) => c.playable);
  it('every playable class gets a valid new build, a routed plan and a game file', () => {
    expect(classes.length).toBe(10);
    for (const c of classes) {
      const b = newBuild({ title: `Test ${c.name}`, className: c.name, character: 'X', platform: 'PC', level: 1, patch: '1.0.0' });
      expect(validate(b, tree, gems).filter((i) => i.level === 'error')).toEqual([]);
      // plan the nearest keystone from this class's start
      const ks = Object.keys(tree.data.nodes).filter((id) => tree.data.nodes[id].kind === 'keystone' && tree.isMainTree(id));
      const near = ks.map((id) => ({ id, p: tree.path([c.startNode!], id) })).filter((x) => x.p).sort((a, z) => a.p!.length - z.p!.length)[0];
      const added = routeTo(b, tree, 0, near.id)!;
      expect(added.at(-1)).toBe(near.id);
      expect(validate(b, tree, gems).filter((i) => i.level === 'error')).toEqual([]);
      expect(toBuildFile(b, tree, gems).file!.passives).toHaveLength(added.length);
    }
  });
  it('routes into later stages from the whole plan, and unroute cuts what hangs off', () => {
    const b = newBuild({ title: 'Monk', className: 'Monk', character: 'X', platform: 'PC', level: 1, patch: '1.0.0' });
    b.stages.push({ ...b.stages[0], id: 'stage2', name: 'Two', levels: nextLevels(b), passives: [] });
    expect(b.stages[1].levels).toBe('16-31');
    const ks = Object.keys(tree.data.nodes).filter((id) => tree.data.nodes[id].kind === 'notable' && tree.isMainTree(id));
    const t1 = ks.map((id) => ({ id, n: tree.path([tree.cls('Monk')!.startNode!], id)?.length ?? 99 })).sort((a, z) => a.n - z.n)[0].id;
    expect(routeTo(b, tree, 0, t1)!.length).toBeGreaterThan(1);
    const first = b.stages[0].passives[0];
    expect(routeTo(b, tree, 1, t1)).toEqual([]); // already planned
    const gone = unroute(b, tree, first);
    expect(gone[0]).toBe(first);
    expect(b.stages.flatMap((s) => s.passives)).toEqual([]); // everything after the first step hung off it
  });
});

describe('build validation', () => {
  it('the seed build is clean', () => {
    expect(validate(seed(), tree, gems)).toEqual([]);
  });
  it('rejects an unknown node, a broken path, a wrong ascendancy and a support listed as a skill', () => {
    const b = seed();
    b.stages[0].passives.push('999999');
    b.stages[0].passives.splice(4, 1); // drop Raw Destruction: what came after it no longer connects
    b.ascendancyOptions.push({ name: 'Deadeye', why: '', source: 'brief' });
    b.stages[0].skills.push({ gem: 'Withering Touch', supports: [] });
    const msgs = validate(b, tree, gems).filter((i) => i.level === 'error').map((i) => i.msg).join('\n');
    expect(msgs).toMatch(/999999 does not exist/);
    expect(msgs).toMatch(/does not connect to the Witch start/);
    expect(msgs).toMatch(/"Deadeye" is not a Witch ascendancy/);
    expect(msgs).toMatch(/Withering Touch" is a support gem/);
  });
  it('reports gaps: no supports, no gems, no source, claims from unread sources', () => {
    const b = seed();
    b.stages[0].skills.push({ gem: 'Skeletal Sniper', supports: [] });
    b.stages[1].skills = [];
    b.stages[0].notes.push({ text: 'trust me', source: 'deadrabb1t', patch: '1.0.0', verified: false });
    const gaps = validate(b, tree, gems).filter((i) => i.level === 'gap').map((i) => i.msg).join('\n');
    expect(gaps).toMatch(/Skeletal Sniper has no supports planned/);
    expect(gaps).toMatch(/Skeletal Sniper doesn't say where it came from/);
    expect(gaps).toMatch(/no skill gems planned/);
    expect(gaps).toMatch(/rests on "deadrabb1t", only seen in search snippets/);
    // a gem that holds the spells it casts needs no supports
    expect(gaps).not.toMatch(/Demon Magus/);
    // gaps are not errors: a half-planned build made in the app still deploys
    expect(validate(b, tree, gems).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('shows the latest gear at or before a stage, and checks its source', () => {
    const b = seed();
    expect(gearAt(b, 3).from).toBe(0); // stages II-V reuse Stage I's campaign gear
    expect(gearAt(b, 6).from).toBe(6);
    b.stages[0].gear[0].source = 'nobody';
    expect(validate(b, tree, gems).some((i) => /gear cites unknown source "nobody"/.test(i.msg))).toBe(true);
  });
  it('requires every note to cite a known source', () => {
    const b = seed();
    b.stages[0].notes.push({ text: 'x', source: 'nobody', patch: '1.0.0', verified: false });
    expect(validate(b, tree).some((i) => /unknown source "nobody"/.test(i.msg))).toBe(true);
  });
  it('stages are cumulative, and refunds take passives away', () => {
    const b = fixedPlan();
    expect(passivesThrough(b, 1).length).toBe(16);
    b.stages[1].refund = ['2254', '4748', '17973']; // Pure Energy and the two minion nodes past it
    expect(passivesThrough(b, 1)).not.toContain('17973');
    expect(passivesThrough(b, 1).length).toBe(13);
    expect(validate(b, tree, gems).filter((i) => i.level === 'error')).toEqual([]);
  });
  it('refuses a refund the plan never took, and one that cuts the tree', () => {
    const b = fixedPlan();
    b.stages[1].refund = ['10192'];
    expect(validate(b, tree).some((i) => /refunds 10192/.test(i.msg))).toBe(true);
    b.stages[1].refund = ['51184']; // Raw Destruction holds up everything past it
    expect(validate(b, tree).some((i) => /does not connect/.test(i.msg))).toBe(true);
  });
  it('tells the player what to refund once they reach that stage, and the game file hides it then', () => {
    const b = fixedPlan();
    b.stages[1].refund = ['2254', '4748', '17973'];
    b.stages[1].levels = '16-32';
    b.character!.passives = [...OLD_S1];
    b.character!.level = 15;
    expect(stageFor(b)).toBe(0);
    expect(refundsDue(b)).toEqual([]);
    b.character!.level = 16;
    expect(refundsDue(b)).toEqual(['2254', '4748', '17973']);
    const f = toBuildFile(b, tree, gems).file!;
    const pure = f.passives.find((p) => p.id === tree.node('2254')!.gid)!;
    expect(pure.level_interval).toEqual([1, 16]);
  });
});

describe('GitHub sync', () => {
  const store = new Map<string, string>();
  beforeEach(() => {
    store.clear();
    vi.stubGlobal('localStorage', { getItem: (k: string) => store.get(k) ?? null, setItem: (k: string, v: string) => store.set(k, v) });
  });
  it('round-trips unicode content and sends the sha it read', async () => {
    const { push, pull } = await import('../src/lib/sync');
    const b = seed();
    b.title = 'Rotting Host – K’Tash';
    let sent: any;
    vi.stubGlobal('fetch', vi.fn(async (url: string, init: RequestInit) => {
      if (init?.method === 'PUT') { sent = JSON.parse(init.body as string); return new Response(JSON.stringify({ content: { sha: 'new' } }), { status: 200 }); }
      return new Response(JSON.stringify({ content: sent.content, sha: 'new' }), { status: 200 });
    }));
    const s = { owner: 'o', repo: 'r', branch: 'main', token: 't' };
    expect(await push(s, b, 'old', 'test')).toEqual({ ok: true, sha: 'new' });
    expect(sent.sha).toBe('old');
    const back = await pull(s, b.id);
    expect(back.build.title).toBe('Rotting Host – K’Tash');
  });
  it('reports a conflict when the file changed elsewhere', async () => {
    const { push } = await import('../src/lib/sync');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 409 })));
    const r = await push({ owner: 'o', repo: 'r', branch: 'main', token: 't' }, seed(), 'stale', 'test');
    expect(r).toMatchObject({ ok: false, conflict: true });
  });
  it('reports a refused token as a reason, not as offline', async () => {
    const { pull, SyncError } = await import('../src/lib/sync');
    vi.stubGlobal('fetch', vi.fn(async () => new Response('{}', { status: 401 })));
    const err = await pull({ owner: 'o', repo: 'r', branch: 'main', token: 'bad' }, 'x').catch((e) => e);
    expect(err).toBeInstanceOf(SyncError);
    expect(err.message).toMatch(/did not accept the token/);
  });
  it('spots a token that was cut off when copied', async () => {
    const { tokenProblem } = await import('../src/lib/sync');
    expect(tokenProblem('github_pat_' + 'a'.repeat(44))).toMatch(/55 characters; a full one is 93/);
    expect(tokenProblem('github_pat_' + 'a'.repeat(82))).toBeNull();
    expect(tokenProblem('hello')).toMatch(/doesn't look like a GitHub token/);
  });
  it('never writes without a token', async () => {
    const { push } = await import('../src/lib/sync');
    const f = vi.fn(); vi.stubGlobal('fetch', f);
    const r = await push({ owner: 'o', repo: 'r', branch: 'main', token: '' }, seed(), null, 'test');
    expect(r.ok).toBe(false);
    expect(f).not.toHaveBeenCalled();
  });
});
