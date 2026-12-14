// Snapshot GGG's official passive tree export (and PoB2 gem names) into compact,
// patch-stamped files the app and the agent both read.
//
//   npm run data            -> uses data/raw/* (cloned at the pinned commits below)
//
// Why a build step: the raw export is 5.3 MB of nested JSON plus 20 sprite maps.
// The client only needs positions, links, names, stats and one sprite rect per node,
// so we join them here once (same approach as poe2builds.ai) and ship ~1/4 the size.

import { readFileSync, writeFileSync, mkdirSync, copyFileSync, readdirSync, existsSync } from 'node:fs';
import { execSync } from 'node:child_process';
import { join } from 'node:path';

const PATCH = '1.0.0';
const TREE_REPO = 'https://github.com/grindinggear/poe2-skilltree-export';
const POB_REPO = 'https://github.com/PathOfBuildingCommunity/PathOfBuilding-PoE2';
const RAW = 'data/raw/src';
const POB = 'data/raw/pob2';
// Extracted 1.0 game data (gem tiers, colours, support text, the game's own recommended supports).
// git clone --depth 1 --filter=blob:none --sparse https://github.com/repoe-fork/poe2 data/raw/repoe
// git -C data/raw/repoe sparse-checkout set --no-cone /data/skill_gems.json /data/skills.json
const GAME = 'data/raw/repoe';
const GAME_REPO = 'https://github.com/repoe-fork/poe2';
const OUT = `public/data/${PATCH}`;

const sh = (cmd: string, cwd: string) => execSync(cmd, { cwd }).toString().trim();
if (!existsSync(RAW)) throw new Error(`Missing ${RAW}. Run: git clone --depth 1 ${TREE_REPO} ${RAW}`);
const treeCommit = sh('git log -1 "--format=%H|%cI|%s"', RAW).split('|');

type RawConn = { to: string; orbit: number; orbitX: number; orbitY: number };
type RawNode = {
  id?: string; skill?: number; name?: string; icon?: string; stats?: string[];
  x?: number; y?: number; group: number; orbit: number; orbitIndex: number;
  out: string[]; in: string[]; connections?: RawConn[];
  isNotable?: boolean; isKeystone?: boolean; isMastery?: boolean; isJewelSocket?: boolean;
  isAscendancyStart?: boolean; ascendancyId?: string; classStartIndex?: number[];
  isGenericAttribute?: boolean; isBlighted?: boolean; isMultipleChoiceOption?: boolean;
  isMultipleChoice?: boolean; isFree?: boolean; hideConnection?: boolean;
  grantedSkill?: unknown; flavourText?: string; activeEffectImage?: string;
};
const raw = JSON.parse(readFileSync(join(RAW, 'data.json'), 'utf8'));
const N: Record<string, RawNode> = raw.nodes;

// "[Minion|Minions] deal [Spell] Damage" -> "Minions deal Spell Damage"
export const cleanStat = (s: string) => s.replace(/<[a-z]+>\{([^}]*)\}/g, '$1').replace(/\[([^\]|]+)\|([^\]]+)\]/g, '$2').replace(/\[([^\]]+)\]/g, '$1');

// ---------- sprites ----------
type Frame = { frame: { x: number; y: number; w: number; h: number } };
const atlasFiles = readdirSync(join(RAW, 'assets')).filter((f) => f.endsWith('.json'));
const atlases: { name: string; image: string; w: number; h: number; scale: number }[] = [];
const frameIndex = new Map<string, [number, number, number, number, number]>();
for (const f of atlasFiles) {
  const j = JSON.parse(readFileSync(join(RAW, 'assets', f), 'utf8'));
  const ai = atlases.length;
  atlases.push({ name: f.replace('.json', ''), image: j.meta.image, w: j.meta.size.w, h: j.meta.size.h, scale: Number(j.meta.scale) });
  for (const [k, v] of Object.entries(j.frames as Record<string, Frame>)) {
    frameIndex.set(k, [ai, v.frame.x, v.frame.y, v.frame.w, v.frame.h]);
  }
}
const usedSprites: string[] = [];
const spriteId = new Map<string, number>();
const sprite = (key: string): number => {
  if (!frameIndex.has(key)) return -1;
  if (!spriteId.has(key)) { spriteId.set(key, usedSprites.length); usedSprites.push(key); }
  return spriteId.get(key)!;
};
// frames are always referenced so the client can look them up by name
for (const k of frameIndex.keys()) if (k.startsWith('frame:') || k.startsWith('startNode:') || k.startsWith('jewel:') || k.startsWith('background:') || k.startsWith('class')) sprite(k);

// ---------- classes ----------
const playable = (c: any) => c.ascendancies.some((a: any) => a?.name);
const classes = raw.classes.map((c: any, i: number) => ({
  index: i,
  name: c.name as string,
  playable: playable(c),
  base: { str: c.base_str, dex: c.base_dex, int: c.base_int },
  startNode: Object.entries(N).find(([, n]) => n.classStartIndex?.includes(i))?.[0] ?? null,
  ascendancies: c.ascendancies.filter((a: any) => a?.name).map((a: any) => ({ id: a.id as string, name: a.name as string, flavour: a.flavourText as string })),
}));

// Class/ascendancy node overrides: the Witch sees "Spell and Minion Damage" where others see "Spell Damage".
const overrides: Record<string, Record<string, { name: string; stats: string[]; sprite: number }>> = {};
const addOverrides = (key: string, pairs: Record<string, number> | unknown[]) => {
  if (Array.isArray(pairs)) return;
  for (const [nodeId, oid] of Object.entries(pairs)) {
    const o = raw.skillOverrides[String(oid)];
    if (!o) continue;
    const base = N[nodeId];
    const kind = base?.isKeystone ? 'keystone' : base?.isNotable ? 'notable' : 'normal';
    (overrides[key] ??= {})[nodeId] = { name: o.name, stats: (o.stats ?? []).map(cleanStat), sprite: sprite(`${kind}Active:${o.icon}`) };
    sprite(`${kind}Inactive:${o.icon}`);
  }
};
raw.classes.forEach((c: any) => {
  addOverrides(c.name, c.overridePairs ?? []);
  for (const a of c.ascendancies) if (a?.id) addOverrides(a.id, a.overridePairs ?? []);
});

// ---------- nodes ----------
type Kind = 'normal' | 'notable' | 'keystone' | 'jewel' | 'mastery' | 'classStart' | 'ascStart' | 'attribute';
const kindOf = (n: RawNode): Kind =>
  n.classStartIndex ? 'classStart' : n.isAscendancyStart ? 'ascStart' : n.isMastery ? 'mastery' : n.isJewelSocket ? 'jewel'
  : n.isKeystone ? 'keystone' : n.isNotable ? 'notable' : n.isGenericAttribute ? 'attribute' : 'normal';

const nodes: Record<string, any> = {};
for (const [id, n] of Object.entries(N)) {
  if (id === 'root' || n.x === undefined) continue;
  const kind = kindOf(n);
  const iconKind = kind === 'keystone' ? 'keystone' : kind === 'notable' ? 'notable' : 'normal';
  const out: any = {
    name: n.name, kind, x: Math.round(n.x * 10) / 10, y: Math.round(n.y! * 10) / 10,
    stats: (n.stats ?? []).map(cleanStat),
  };
  // GGG's PassiveSkills id (e.g. "spells18"): what the in-game Build Planner's .build files use
  if ((n as any).id) out.gid = (n as any).id;
  if (n.icon && kind !== 'mastery') {
    const s = sprite(`${iconKind}Active:${n.icon}`);
    if (s >= 0) { out.sprite = s; sprite(`${iconKind}Inactive:${n.icon}`); }
  }
  if (kind === 'mastery' && n.activeEffectImage) out.sprite = sprite(`masteryEffectInactive:${n.activeEffectImage}`);
  if (n.ascendancyId) out.asc = n.ascendancyId;
  if (n.classStartIndex) out.classes = n.classStartIndex.map((i) => raw.classes[i].name);
  if (n.isBlighted) out.blighted = true;
  if (n.isMultipleChoice) out.multipleChoice = true;
  if (n.isMultipleChoiceOption) out.choiceOption = true;
  if (n.isFree) out.free = true;
  if (n.flavourText) out.flavour = ([] as string[]).concat(n.flavourText as any).map(cleanStat).join("\n");
  nodes[id] = out;
}

// ---------- edges (undirected, deduped, with arc geometry where the export gives it) ----------
const edges: (string | number)[][] = [];
const seen = new Set<string>();
const arc = new Map<string, RawConn>();
for (const [id, n] of Object.entries(N)) for (const c of n.connections ?? []) arc.set(`${id}>${c.to}`, c);
for (const [a, n] of Object.entries(N)) {
  for (const b of n.out) {
    if (!nodes[a] || !nodes[b]) continue;
    const key = a < b ? `${a}|${b}` : `${b}|${a}`;
    if (seen.has(key)) continue;
    seen.add(key);
    const A = nodes[a], B = nodes[b];
    // Class start -> ascendancy start links exist in the data but are never drawn in game.
    if (A.kind === 'classStart' && B.kind === 'ascStart' || B.kind === 'classStart' && A.kind === 'ascStart') continue;
    if ((A.asc ?? '') !== (B.asc ?? '')) continue;
    if (A.kind === 'mastery' || B.kind === 'mastery') continue;
    const c = arc.get(`${a}>${b}`) ?? arc.get(`${b}>${a}`);
    if (c && c.orbit !== 0) edges.push([a, b, Math.round(c.orbitX * 10) / 10, Math.round(c.orbitY * 10) / 10]);
    else edges.push([a, b]);
  }
}

// ---------- gems (names + tags only; PoB2 data is NOT verified for 1.0) ----------
let gems: any[] = [];
let pobMeta: any = null;
if (existsSync(POB)) {
  const lua = readFileSync(join(POB, 'src/Data/Gems.lua'), 'utf8');
  // Gems.lua is a Lua table: when a key appears twice, the later entry is the real one
  // (Skeletal Sniper is listed twice with different gameIds). Keep the last block per key.
  const byKey = new Map<string, string>();
  const parts = lua.split(/\n\t\["(Metadata\/Items\/Gems?\/[^"]+)"\] = \{/);
  for (let i = 1; i < parts.length; i += 2) { byKey.delete(parts[i]); byKey.set(parts[i], parts[i + 1]); }
  for (const b of byKey.values()) {
    const g = (k: string) => b.match(new RegExp(`\\n\\t\\t${k} = "([^"]*)"`))?.[1];
    const num = (k: string) => Number(b.match(new RegExp(`\\n\\t\\t${k} = (\\d+)`))?.[1] ?? 0);
    const name = g('name');
    if (!name) continue;
    const tagStr = g('tagString') ?? '';
    const support = /\n\t\t\tsupport = true/.test(b);
    // gameId is the exact path .build files use, mixed Gem/Gems spelling and all; never rebuild it
    gems.push({ name, id: g('gameId'), type: g('gemType') ?? '', tags: tagStr ? tagStr.split(', ') : [], support,
      req: { str: num('reqStr'), dex: num('reqDex'), int: num('reqInt') }, tier: num('Tier') });
  }
  const c = sh('git log -1 "--format=%H|%cI"', POB).split('|');
  const version = readFileSync(join(POB, 'manifest.xml'), 'utf8').match(/Version number="([^"]+)"/)?.[1];
  pobMeta = { repo: POB_REPO, commit: c[0], date: c[1], version, verifiedFor1_0: false };
  gems.sort((a, b) => a.name.localeCompare(b.name));
}

// ---------- gems: check every PoB gem against the extracted game data ----------
let gameMeta: any = null;
if (existsSync(join(GAME, 'data/skill_gems.json'))) {
  const sg: Record<string, any> = JSON.parse(readFileSync(join(GAME, 'data/skill_gems.json'), 'utf8'));
  const label = (id: string) => sg[id]?.base_item?.display_name as string | undefined;
  // skills.json says what each gem's skill is. Persistent buffs (Raging Spirits, Heralds, Withering
  // Presence...) are made from Uncut Spirit Gems ("Creates a Persistent Skill Gem"); their tiers are 4/8/14,
  // the spirit gem levels. Everything else cuttable comes from Uncut Skill Gems.
  const sk = existsSync(join(GAME, 'data/skills.json')) ? JSON.parse(readFileSync(join(GAME, 'data/skills.json'), 'utf8')) : null;
  if (!sk) console.warn('data/skills.json missing: spirit gems not marked');
  const types = (e: any): string[] => sk?.[e.grants_skills?.[0]]?.active_skill?.types ?? [];
  const missing: string[] = [];
  for (const g of gems) {
    const e = sg[g.id];
    if (!e) { missing.push(g.name); continue; }
    g.inGame = true;
    g.tier = e.crafting_level; // the uncut gem level needed to cut it; 0 = can't be cut (granted by an item or ascendancy)
    g.color = e.color; // r g b w
    g.kind = e.gem_type; // active | support | spirit
    const t = types(e);
    g.uncut = e.crafting_level <= 0 ? null : e.gem_type === 'support' ? 'support'
      : t.includes('Buff') && t.includes('Persistent') ? 'spirit' : 'skill';
    if (e.support_text) g.text = e.support_text.replace(/\[([^|\]]+\|)?([^\]]+)\]/g, '$2');
    if (e.recommended_supports?.length) g.recommends = e.recommended_supports.map(label).filter(Boolean);
  }
  if (missing.length) console.warn('gems not in game data:', missing.join(', '));
  // gems the game has that PoB2 doesn't list yet (e.g. Bind Spectre); placeholders are skipped
  const have = new Set(gems.map((g) => g.id));
  const cap = (t: string) => t.charAt(0).toUpperCase() + t.slice(1);
  for (const [id, e] of Object.entries(sg)) {
    const name = label(id);
    if (have.has(id) || !name || name === 'Coming Soon' || e.crafting_level <= 0) continue;
    const w = e.requirement_weights ?? {};
    const t = types(e);
    gems.push({ name, id, type: e.gem_type === 'support' ? 'Support' : t.includes('Spell') ? 'Spell' : t.includes('Minion') ? 'Minion' : 'Skill',
      tags: (e.tags ?? []).filter((x: string) => !['intelligence', 'strength', 'dexterity', 'grants_active_skill', 'support'].includes(x)).map(cap),
      support: e.gem_type === 'support', req: { str: w.strength ?? 0, dex: w.dexterity ?? 0, int: w.intelligence ?? 0 },
      tier: e.crafting_level, inGame: true, gameOnly: true, color: e.color, kind: e.gem_type,
      uncut: e.gem_type === 'support' ? 'support' : t.includes('Buff') && t.includes('Persistent') ? 'spirit' : 'skill',
      recommends: e.recommended_supports?.map(label).filter(Boolean) });
  }
  gems.sort((a, b) => a.name.localeCompare(b.name));
  const c = sh('git log -1 "--format=%H|%cI"', GAME).split('|');
  gameMeta = { repo: GAME_REPO, commit: c[0], date: c[1], checked: gems.length - missing.length, missing };
}

// ---------- write ----------
mkdirSync(join(OUT, 'assets'), { recursive: true });
const source = { repo: TREE_REPO, commit: treeCommit[0], date: treeCommit[1], message: treeCommit[2] };
const bounds = { minX: raw.min_x, minY: raw.min_y, maxX: raw.max_x, maxY: raw.max_y };
writeFileSync(join(OUT, 'tree.json'), JSON.stringify({ patch: PATCH, source, bounds, classes, nodes, edges, overrides }));
writeFileSync(join(OUT, 'sprites.json'), JSON.stringify({
  atlases: atlases.map((a) => ({ ...a, image: `assets/${a.image}` })),
  sprites: usedSprites.map((k) => [k, ...frameIndex.get(k)!]),
}));
writeFileSync(join(OUT, 'gems.json'), JSON.stringify({ patch: PATCH, source: pobMeta, game: gameMeta,
  note: 'Names, ids and tags from Path of Building 2 data (MIT); tiers, colours, support text and recommended supports from the extracted 1.0 game files (repoe-fork/poe2).', gems }));
for (const a of atlases) copyFileSync(join(RAW, 'assets', a.image), join(OUT, 'assets', a.image));
writeFileSync('public/data/manifest.json', JSON.stringify({ current: PATCH, patches: [PATCH] }, null, 2));
writeFileSync(join(OUT, 'manifest.json'), JSON.stringify({ patch: PATCH, tree: source, gems: pobMeta, gameData: gameMeta, builtAt: new Date().toISOString() }, null, 2));

const counts = Object.values(nodes).reduce((m: any, n: any) => ((m[n.kind] = (m[n.kind] ?? 0) + 1), m), {});
console.log(`tree ${PATCH} @ ${source.commit.slice(0, 7)}: ${Object.keys(nodes).length} nodes`, counts);
console.log(`edges ${edges.length} (${edges.filter((e) => e.length > 2).length} arcs), sprites ${usedSprites.length}, gems ${gems.length}`);
console.log('playable classes:', classes.filter((c: any) => c.playable).map((c: any) => c.name).join(', '));
