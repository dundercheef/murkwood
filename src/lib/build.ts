// The one build format the app and the agent both read and write (builds/*.json).
import type { Tree } from './tree.ts';

export interface Source {
  id: string;
  title: string;
  kind: 'official' | 'data' | 'guide' | 'player';
  url?: string;
  author?: string;
  patch?: string;
  /** How it was read: the whole source, its data files, or only search-result snippets. */
  seen?: 'full' | 'data' | 'snippets' | 'own';
  /** Date it was read (YYYY-MM-DD). */
  read?: string;
  /** Where the saved copy or digest lives in this repo, e.g. docs/research/maxroll-pufby0g9.md */
  proof?: string;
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
  /** Spells socketed into a minion that casts them (the Infernalist's Demon Magus), not supports. */
  casts?: string[];
  role?: string;
  note?: string;
  /** Source id this setup came from. */
  source?: string;
}

/** What a guide says to do with a specific uncut gem. */
export interface UncutPick {
  kind: 'skill' | 'spirit' | 'support';
  level: number;
  pick: string;
  /** "make" a new gem, or "level" one you have. */
  action: 'make' | 'level';
  why?: string;
  source: string;
}

export interface GearSlot {
  slot: string;
  /** the whole advice as one line (older builds have only this) */
  text: string;
  /** stats the source marks as required, in the game's wording */
  want?: string[];
  /** stats the source marks as optional */
  nice?: string[];
  /** a named item the source uses in this slot */
  pick?: string;
  source?: string;
}

/** The gear in effect at stage `si`: that stage's own, or the latest earlier stage that has some. */
export function gearAt(b: Build, si: number): { from: number; gear: GearSlot[] } {
  for (let i = Math.min(si, b.stages.length - 1); i >= 0; i--) if (b.stages[i].gear.length) return { from: i, gear: b.stages[i].gear };
  return { from: -1, gear: [] };
}

export interface Stage {
  id: string;
  name: string;
  levels: string;
  /** New passives allocated in this stage, in the order to take them. */
  passives: string[];
  /** Passives (and ascendancy nodes) to refund when this stage starts: a respec. */
  refund?: string[];
  ascendancyNodes: string[];
  skills: SkillPlan[];
  /** Gear that starts at this stage; the app shows the latest gear at or before the stage you're in. */
  gear: GearSlot[];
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
  /** Guide instructions for particular uncut gems, used before the general rule. */
  uncut?: UncutPick[];
  sources: Source[];
  updatedAt: string;
  updatedBy: string;
  /** What changed and why, newest last (screenshot reads, agent edits). */
  updates?: { at: string; source: 'screenshots' | 'agent' | 'app'; summary: string; unread?: string[] }[];
}

export interface Issue {
  /** error: the plan is wrong. gap: the plan is incomplete or rests on something nobody read. */
  level: 'error' | 'gap' | 'warn';
  where: string;
  msg: string;
}

export interface GemInfo {
  name: string; type: string; tags: string[]; support: boolean;
  /** game path used by .build files, verbatim */
  id?: string;
  /** uncut gem level needed to make it; 0 = can't be cut (comes from an item or ascendancy) */
  tier?: number;
  /** which uncut gem makes it, from the 1.0 game data */
  uncut?: 'skill' | 'spirit' | 'support' | null;
  color?: string;
  text?: string;
  recommends?: string[];
}

/** The main-tree passives allocated once stage `i` is done: each stage refunds, then adds. */
export function passivesThrough(b: Build, i: number): string[] {
  const set = new Set<string>();
  for (const s of b.stages.slice(0, i + 1)) {
    for (const r of s.refund ?? []) set.delete(r);
    for (const p of s.passives) set.add(p);
  }
  return [...set];
}

/** Ascendancy nodes held once stage `i` is done (refunds can remove them too). */
export function ascendancyThrough(b: Build, i: number): string[] {
  const set = new Set<string>();
  for (const s of b.stages.slice(0, i + 1)) {
    for (const r of s.refund ?? []) set.delete(r);
    for (const p of s.ascendancyNodes) set.add(p);
  }
  return [...set];
}

/** "1–16" -> 1. Unknown -> 1. */
export const startLevel = (levels: string) => Math.max(1, Number(levels.match(/\d+/)?.[0] ?? 1));

/** The stage the character is in, by level: the last one that has started. */
export function stageFor(b: Build, level = b.character?.level ?? 1): number {
  let at = 0;
  b.stages.forEach((s, i) => { if (startLevel(s.levels) <= level) at = i; });
  return at;
}

/** Passives the character has that the plan refunds by now (respec these). */
export function refundsDue(b: Build): string[] {
  const keep = new Set(passivesThrough(b, stageFor(b)));
  const refunded = new Set(b.stages.slice(0, stageFor(b) + 1).flatMap((s) => s.refund ?? []));
  return (b.character?.passives ?? []).filter((id) => refunded.has(id) && !keep.has(id));
}

/**
 * Where the player is in the plan: the first plan notable (or keystone) not taken yet, and the
 * passives to take to reach it from what they actually have. Order taken in game doesn't matter.
 */
export function whereNext(b: Build, tree: Tree): { target: string; stage: number; path: string[] } | null {
  const owned = new Set(b.character?.passives ?? []);
  const start = tree.cls(b.class)?.startNode;
  if (!start) return null;
  // a passive counts while the plan still keeps it at the later of its own stage and the character's
  const cur = stageFor(b);
  const keepAt = b.stages.map((_, i) => new Set(passivesThrough(b, i)));
  const plan = b.stages.flatMap((s, i) => s.passives.filter((id) => keepAt[Math.max(i, cur)].has(id)).map((id) => ({ id, stage: i })));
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
  const gap = (where: string, msg: string) => out.push({ level: 'gap', where, msg });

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
  const held = new Set<string>();
  const heldAsc = new Set<string>();
  b.stages.forEach((s, i) => {
    const at = `stage ${i + 1} "${s.name}"`;
    for (const r of s.refund ?? []) {
      if (held.has(r)) held.delete(r);
      else if (heldAsc.has(r)) heldAsc.delete(r);
      else err(at, `refunds ${r} (${nm(r)}), which the plan doesn't have by then`);
    }
    const before = new Set<string>([start, ...held]);
    for (const id of s.passives) {
      if (!tree.node(id)) err(at, `node ${id} does not exist in tree ${tree.patch}`);
      else if (!tree.isMainTree(id)) err(at, `node ${id} (${nm(id)}) is not an allocatable main-tree node`);
      if (held.has(id)) err(at, `node ${id} is allocated twice`);
      held.add(id);
    }
    for (const id of tree.disconnected(start, [...held])) err(at, `node ${id} (${nm(id)}) does not connect to the ${cls.name} start`);
    // order check: each node must touch the start or an earlier node when taken
    for (const id of s.passives) {
      if (!(tree.adj.get(id) ?? []).some((nb) => before.has(nb))) warn(at, `node ${id} (${nm(id)}) is listed before the node that leads to it`);
      before.add(id);
    }
    if (s.ascendancyNodes.length) {
      const ascId = tree.ascendancyId(b.class, b.ascendancy);
      if (!ascId) err(at, 'ascendancy nodes listed but no ascendancy chosen');
      else for (const id of s.ascendancyNodes) {
        if (tree.node(id)?.asc !== ascId) err(at, `node ${id} is not a ${b.ascendancy} node`);
        if (heldAsc.has(id)) err(at, `ascendancy node ${id} is allocated twice`);
        heldAsc.add(id);
      }
    }
    if (gems) {
      // some names exist as both a skill and a support (Unleash): look each up in its own kind first
      const skillsBy = new Map(gems.filter((g) => !g.support).map((g) => [g.name.toLowerCase(), g]));
      const supportsBy = new Map(gems.filter((g) => g.support).map((g) => [g.name.toLowerCase(), g]));
      const known = { get: (n: string, support = false) => (support ? supportsBy.get(n) ?? skillsBy.get(n) : skillsBy.get(n) ?? supportsBy.get(n)) };
      for (const sk of s.skills) {
        const g = known.get(sk.gem.toLowerCase());
        if (!g) err(at, `gem "${sk.gem}" not found in the gem data`);
        else if (g.support) err(at, `"${sk.gem}" is a support gem, listed as a skill`);
        for (const sup of sk.supports) {
          const sg = known.get(sup.toLowerCase(), true);
          if (!sg) err(at, `support "${sup}" not found in the gem data`);
          else if (!sg.support) err(at, `"${sup}" is not a support gem`);
        }
        for (const c of sk.casts ?? []) {
          const cg = known.get(c.toLowerCase());
          if (!cg) err(at, `"${c}" (cast by ${sk.gem}) not found in the gem data`);
          else if (cg.support) err(at, `"${c}" is a support gem, listed as a spell ${sk.gem} casts`);
        }
        if (sk.source && !srcIds.has(sk.source)) err(at, `${sk.gem} cites unknown source "${sk.source}"`);
      }
    }
    for (const g of s.gear) if (g.source && !srcIds.has(g.source)) err(at, `${g.slot} gear cites unknown source "${g.source}"`);
    for (const n of s.notes) {
      if (!srcIds.has(n.source)) err(at, `note cites unknown source "${n.source}"`);
      if (!n.patch) err(at, 'note has no patch tag');
    }
  });

  // completeness: what a full build needs, and nothing resting on a source nobody read
  const unread = new Set(b.sources.filter((x) => x.seen === 'snippets').map((x) => x.id));
  const fromUnread = (id: string | undefined) => !!id && unread.has(id);
  b.stages.forEach((s, si) => {
    const at = `stage ${si + 1} (${s.name})`;
    if (s.skills.length === 0) gap(at, 'no skill gems planned');
    for (const sk of s.skills) {
      // a gem whose sockets hold the spells it casts (Demon Magus) needs no supports
      if (sk.supports.length === 0 && !(sk.casts?.length)) gap(at, `${sk.gem} has no supports planned`);
      if (!sk.source) gap(at, `${sk.gem} doesn't say where it came from (source)`);
      if (fromUnread(sk.source)) gap(at, `${sk.gem} rests on "${sk.source}", which was only seen in search snippets`);
    }
    for (const g of s.gear) if (fromUnread(g.source)) gap(at, `${g.slot} gear rests on "${g.source}", only seen in search snippets`);
    for (const n of s.notes) if (fromUnread(n.source)) gap(at, `note rests on "${n.source}", only seen in search snippets: "${n.text.slice(0, 50)}…"`);
  });
  for (const u of b.uncut ?? []) if (fromUnread(u.source)) gap(`uncut ${u.pick}`, `rests on "${u.source}", only seen in search snippets`);
  for (const o of b.ascendancyOptions) if (fromUnread(o.source)) gap(`ascendancy ${o.name}`, `rests on "${o.source}", only seen in search snippets`);

  if (gems) {
    const known = new Map(gems.map((g) => [g.name.toLowerCase(), g]));
    for (const u of b.uncut ?? []) {
      const at = `uncut ${u.kind} gem level ${u.level}`;
      const g = known.get(u.pick.toLowerCase());
      if (!srcIds.has(u.source)) err(at, `cites unknown source "${u.source}"`);
      if (!g) { err(at, `"${u.pick}" not found in the gem data`); continue; }
      if (u.action === 'make' && g.uncut !== u.kind) err(at, `"${u.pick}" isn't made from an uncut ${u.kind} gem (game data: ${g.uncut ?? 'not craftable'})`);
      if (u.action === 'make' && (g.tier ?? 0) > u.level) err(at, `"${u.pick}" needs an uncut gem of level ${g.tier}`);
    }
  }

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
