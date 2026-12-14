// The one build format the app and the agent both read and write (builds/*.json).
import type { Tree } from './tree.ts';

export interface Source {
  id: string;
  title: string;
  kind: 'official' | 'data' | 'guide' | 'player';
  url?: string;
  author?: string;
  patch?: string;
}

/** A claim shown to the player. Opinions (guides, our own plan) are labelled as such. */
export interface Note {
  text: string;
  source: string; // Source.id
  patch: string;
  verified: boolean;
}

export interface SkillPlan {
  gem: string;
  supports: string[];
  role?: string;
  note?: string;
}

export interface Stage {
  id: string;
  name: string;
  levels: string;
  /** New passives allocated in this stage, in the order to take them. */
  passives: string[];
  ascendancyNodes: string[];
  skills: SkillPlan[];
  gear: { slot: string; text: string }[];
  notes: Note[];
}

export interface Character {
  name: string;
  platform: string;
  level: number;
  act: string;
  zone: string;
  asOf: string;
  source: string;
  stats: {
    life: number; es: number; mana: number; spirit: number;
    str: number; dex: number; int: number;
    res: { fire: number; cold: number; lightning: number; chaos: number };
  };
  skills: { gem: string; level: number; weaponSet?: 1 | 2; supports?: string[] }[];
  supportSlots: { str: [number, number]; dex: [number, number]; int: [number, number] };
  passives: string[];
}

export interface Build {
  schema: 1;
  id: string;
  title: string;
  patch: string;
  class: string;
  ascendancy: string | null;
  ascendancyOptions: { name: string; why: string; source: string }[];
  summary: string;
  character?: Character;
  stages: Stage[];
  sources: Source[];
  updatedAt: string;
  updatedBy: string;
  /** What changed and why, newest last (screenshot reads, agent edits). */
  updates?: { at: string; source: 'screenshots' | 'agent' | 'app'; summary: string; unread?: string[] }[];
}

export interface Issue {
  level: 'error' | 'warn';
  where: string;
  msg: string;
}

export interface GemInfo { name: string; type: string; tags: string[]; support: boolean; /** game path used by .build files, verbatim */ id?: string }

/** All passives up to and including stage `i` (stages only list what is new). */
export const passivesThrough = (b: Build, i: number) => b.stages.slice(0, i + 1).flatMap((s) => s.passives);

/**
 * Where the player is in the plan: the first plan notable (or keystone) not taken yet, and the
 * passives to take to reach it from what they actually have. Order taken in game doesn't matter.
 */
export function whereNext(b: Build, tree: Tree): { target: string; stage: number; path: string[] } | null {
  const owned = new Set(b.character?.passives ?? []);
  const start = tree.cls(b.class)?.startNode;
  if (!start) return null;
  const plan = b.stages.flatMap((s, i) => s.passives.map((id) => ({ id, stage: i })));
  const prefer = new Set(plan.map((p) => p.id));
  const todo = plan.filter((p) => !owned.has(p.id) && tree.isMainTree(p.id));
  const hit = todo.find((p) => ['notable', 'keystone'].includes(tree.node(p.id)!.kind)) ?? todo[0];
  if (!hit) return null;
  const path = tree.pathPreferring([start, ...owned], hit.id, prefer);
  return path ? { target: hit.id, stage: hit.stage, path } : null;
}

export function validate(b: Build, tree: Tree, gems?: GemInfo[]): Issue[] {
  const out: Issue[] = [];
  const err = (where: string, msg: string) => out.push({ level: 'error', where, msg });
  const warn = (where: string, msg: string) => out.push({ level: 'warn', where, msg });

  if (b.schema !== 1) err('build', `unknown schema ${b.schema}`);
  if (b.patch !== tree.patch) err('build', `build is for patch ${b.patch}, tree data is ${tree.patch}`);
  const cls = tree.cls(b.class);
  if (!cls) { err('build', `unknown class "${b.class}"`); return out; }
  if (!cls.playable) err('build', `${cls.name} is not playable in ${tree.patch}`);
  const ascNames = cls.ascendancies.map((a) => a.name);
  for (const a of [b.ascendancy, ...b.ascendancyOptions.map((o) => o.name)].filter(Boolean) as string[]) {
    if (!ascNames.includes(a)) err('build', `"${a}" is not a ${cls.name} ascendancy (${ascNames.join(', ')})`);
  }
  const srcIds = new Set(b.sources.map((s) => s.id));
  for (const o of b.ascendancyOptions) if (!srcIds.has(o.source)) err('ascendancyOptions', `unknown source "${o.source}"`);

  const start = cls.startNode!;
  const nm = (id: string) => tree.view(id, b.class)?.name ?? '?';
  const seen = new Set<string>();
  b.stages.forEach((s, i) => {
    const at = `stage ${i + 1} "${s.name}"`;
    for (const id of s.passives) {
      if (!tree.node(id)) err(at, `node ${id} does not exist in tree ${tree.patch}`);
      else if (!tree.isMainTree(id)) err(at, `node ${id} (${nm(id)}) is not an allocatable main-tree node`);
      if (seen.has(id)) err(at, `node ${id} is allocated twice`);
      seen.add(id);
    }
    const cut = tree.disconnected(start, passivesThrough(b, i)).filter((id) => s.passives.includes(id));
    for (const id of cut) err(at, `node ${id} (${nm(id)}) does not connect to the ${cls.name} start`);
    // order check: each node must touch the start or an earlier node when taken
    const have = new Set<string>([start, ...passivesThrough(b, i - 1)]);
    for (const id of s.passives) {
      if (!(tree.adj.get(id) ?? []).some((nb) => have.has(nb))) warn(at, `node ${id} (${nm(id)}) is listed before the node that leads to it`);
      have.add(id);
    }
    if (s.ascendancyNodes.length) {
      const ascId = tree.ascendancyId(b.class, b.ascendancy);
      if (!ascId) err(at, 'ascendancy nodes listed but no ascendancy chosen');
      else for (const id of s.ascendancyNodes) if (tree.node(id)?.asc !== ascId) err(at, `node ${id} is not a ${b.ascendancy} node`);
    }
    if (gems) {
      const known = new Map(gems.map((g) => [g.name.toLowerCase(), g]));
      for (const sk of s.skills) {
        const g = known.get(sk.gem.toLowerCase());
        if (!g) warn(at, `gem "${sk.gem}" not found in PoB2 data`);
        else if (g.support) err(at, `"${sk.gem}" is a support gem, listed as a skill`);
        for (const sup of sk.supports) {
          const sg = known.get(sup.toLowerCase());
          if (!sg) warn(at, `support "${sup}" not found in PoB2 data`);
          else if (!sg.support) err(at, `"${sup}" is not a support gem`);
        }
      }
    }
    for (const n of s.notes) {
      if (!srcIds.has(n.source)) err(at, `note cites unknown source "${n.source}"`);
      if (!n.patch) err(at, 'note has no patch tag');
    }
  });

  if (b.character) {
    const c = b.character;
    for (const id of c.passives) if (!tree.node(id)) err('character', `node ${id} does not exist`);
    const cut = tree.disconnected(start, c.passives);
    for (const id of cut) err('character', `node ${id} does not connect to the start`);
    if (gems) {
      const names = new Set(gems.map((g) => g.name.toLowerCase()));
      for (const sk of c.skills) if (!names.has(sk.gem.toLowerCase())) warn('character', `gem "${sk.gem}" not found in PoB2 data`);
    }
  }
  return out;
}
