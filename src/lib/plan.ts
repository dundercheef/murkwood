// Editing a plan: the same code for the app (tap a passive, "Add to plan") and the agent CLI.
import type { Build, Stage } from './build.ts';
import { passivesThrough } from './build.ts';
import type { Tree } from './tree.ts';


/**
 * Add the fewest points from the plan so far (any stage) to `target`, at the end of stage `si`.
 * Returns the added ids, or null when the target can't be reached on the main tree.
 */
export function routeTo(b: Build, tree: Tree, si: number, target: string): string[] | null {
  const start = tree.cls(b.class)?.startNode;
  const st = b.stages[si];
  if (!start || !st || !tree.isMainTree(target)) return null;
  const have = passivesThrough(b, si);
  if (have.includes(target)) return [];
  const p = tree.path([start, ...have], target);
  if (!p) return null;
  st.passives.push(...p);
  return p;
}

/** Remove a passive from the plan, and anything that no longer connects to the start without it. */
export function unroute(b: Build, tree: Tree, node: string): string[] {
  const start = tree.cls(b.class)!.startNode!;
  for (const s of b.stages) { s.passives = s.passives.filter((n) => n !== node); if (s.refund) s.refund = s.refund.filter((n) => n !== node); }
  // anything left hanging at any stage goes too (a refund can be what held it up)
  const cut = new Set<string>();
  b.stages.forEach((_, i) => tree.disconnected(start, passivesThrough(b, i)).forEach((id) => cut.add(id)));
  for (const s of b.stages) { s.passives = s.passives.filter((n) => !cut.has(n)); if (s.refund) s.refund = s.refund.filter((n) => !cut.has(n)); }
  return [node, ...cut];
}

export const blankStage = (n: number, levels: string): Stage => ({
  id: `stage${n}`, name: `Stage ${n}`, levels, passives: [], ascendancyNodes: [], skills: [], gear: [], notes: [],
});

/** Next stage's levels follow on from the last one ("16-32" after "1-16"). */
export function nextLevels(b: Build): string {
  const last = b.stages.at(-1)?.levels.match(/(\d+)\D+(\d+)/);
  if (!last) return '1-16';
  const from = Number(last[2]), span = Math.max(1, from - Number(last[1]));
  return `${from}-${Math.min(100, from + span)}`;
}

export const slug = (s: string) => s.toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '').slice(0, 40) || 'build';

/** A fresh build for any class: empty plan, character from what the player tells us. */
export function newBuild(o: { title: string; className: string; character: string; platform: string; level: number; patch: string; taken?: string[] }): Build {
  const now = new Date().toISOString();
  return {
    schema: 1,
    id: `${slug(o.title)}-${Date.now().toString(36).slice(-4)}`,
    title: o.title,
    patch: o.patch,
    class: o.className,
    ascendancy: null,
    ascendancyOptions: [],
    summary: '',
    character: {
      name: o.character, platform: o.platform, level: o.level, act: '', zone: '', asOf: now.slice(0, 10), source: 'player',
      stats: { life: 0, es: 0, mana: 0, spirit: 0, str: 0, dex: 0, int: 0, res: { fire: 0, cold: 0, lightning: 0, chaos: 0 } },
      skills: [], supportSlots: { str: [0, 0], dex: [0, 0], int: [0, 0] }, passives: o.taken ?? [],
    },
    stages: [blankStage(1, '1-16')],
    sources: [
      { id: 'ggg-tree', title: 'GGG passive tree export', kind: 'official', url: 'https://github.com/grindinggear/poe2-skilltree-export', patch: o.patch },
      { id: 'player', title: 'The player', kind: 'player' },
    ],
    updatedAt: now,
    updatedBy: 'app',
    updates: [],
  };
}
