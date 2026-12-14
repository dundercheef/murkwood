// Shared by the app (browser) and the agent CLI (node). No DOM, no fetch here.

export type NodeKind = 'normal' | 'notable' | 'keystone' | 'jewel' | 'mastery' | 'classStart' | 'ascStart' | 'attribute';

export interface TreeNode {
  name: string;
  kind: NodeKind;
  x: number;
  y: number;
  stats: string[];
  sprite?: number;
  asc?: string;
  classes?: string[];
  flavour?: string;
  blighted?: boolean;
  multipleChoice?: boolean;
  choiceOption?: boolean;
  free?: boolean;
  /** GGG PassiveSkills id, used by the in-game Build Planner (.build files) */
  gid?: string;
}

export interface TreeClass {
  index: number;
  name: string;
  playable: boolean;
  base: { str: number; dex: number; int: number };
  startNode: string | null;
  ascendancies: { id: string; name: string; flavour: string }[];
}

export interface TreeData {
  patch: string;
  source: { repo: string; commit: string; date: string; message: string };
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  classes: TreeClass[];
  nodes: Record<string, TreeNode>;
  /** [a, b] straight, or [a, b, centerX, centerY] for an arc around that center */
  edges: ([string, string] | [string, string, number, number])[];
  overrides: Record<string, Record<string, { name: string; stats: string[]; sprite: number }>>;
}

export class Tree {
  readonly adj = new Map<string, string[]>();
  readonly data: TreeData;
  constructor(data: TreeData) {
    this.data = data;
    for (const e of data.edges) {
      const [a, b] = e;
      (this.adj.get(a) ?? this.adj.set(a, []).get(a)!).push(b);
      (this.adj.get(b) ?? this.adj.set(b, []).get(b)!).push(a);
    }
  }

  get patch() { return this.data.patch; }
  node(id: string): TreeNode | undefined { return this.data.nodes[id]; }

  cls(name: string): TreeClass | undefined {
    return this.data.classes.find((c) => c.name.toLowerCase() === name.toLowerCase());
  }

  ascendancyId(className: string, ascName: string | null | undefined): string | undefined {
    if (!ascName) return undefined;
    return this.cls(className)?.ascendancies.find((a) => a.name.toLowerCase() === ascName.toLowerCase())?.id;
  }

  /** Node as a given class (and ascendancy) sees it in game: some nodes are swapped per class. */
  view(id: string, className?: string, ascId?: string): TreeNode | undefined {
    const n = this.node(id);
    if (!n) return undefined;
    const o = (ascId && this.data.overrides[ascId]?.[id]) || (className && this.data.overrides[className]?.[id]);
    return o ? { ...n, name: o.name, stats: o.stats, sprite: o.sprite >= 0 ? o.sprite : n.sprite } : n;
  }

  /** True for nodes a character can spend a point on in the main tree. */
  isMainTree(id: string) {
    const n = this.node(id);
    return !!n && !n.asc && n.kind !== 'mastery' && n.kind !== 'classStart';
  }

  /**
   * Fewest-points path from any node in `from` to `to`, through the main tree only.
   * Returns the new nodes to allocate (excluding already-owned ones), or null if unreachable.
   * Other classes' start nodes are walls, as in game.
   */
  path(from: Iterable<string>, to: string): string[] | null {
    const start = new Set(from);
    if (start.has(to)) return [];
    const prev = new Map<string, string | null>();
    const q: string[] = [];
    for (const s of start) { prev.set(s, null); q.push(s); }
    for (let i = 0; i < q.length; i++) {
      const cur = q[i];
      for (const nb of this.adj.get(cur) ?? []) {
        if (prev.has(nb)) continue;
        const n = this.node(nb);
        if (!n || n.asc || n.kind === 'mastery') continue;
        if (n.kind === 'classStart' && !start.has(nb)) continue;
        prev.set(nb, cur);
        if (nb === to) {
          const out: string[] = [];
          for (let p: string | null = to; p && !start.has(p); p = prev.get(p) ?? null) out.push(p);
          return out.reverse();
        }
        q.push(nb);
      }
    }
    return null;
  }

  /** Every node in `ids` must link back to the class start through other nodes in `ids`. */
  disconnected(startNode: string, ids: string[]): string[] {
    const set = new Set(ids);
    const reach = new Set<string>([startNode]);
    const q = [startNode];
    for (let i = 0; i < q.length; i++) {
      for (const nb of this.adj.get(q[i]) ?? []) {
        if (set.has(nb) && !reach.has(nb)) { reach.add(nb); q.push(nb); }
      }
    }
    return ids.filter((id) => !reach.has(id));
  }

  /**
   * Fewest points from anything in `from` to `to`, like clicking a far passive in game.
   * Among equally short paths, take the one with the most `prefer` nodes (the plan).
   */
  pathPreferring(from: Iterable<string>, to: string, prefer: Set<string>): string[] | null {
    const start = new Set(from);
    if (start.has(to)) return [];
    const W = 1000; // a point costs 1000; leaving the plan adds 1, so it only breaks ties
    const cost = new Map<string, number>(), prev = new Map<string, string | null>();
    const open: [number, string][] = [];
    for (const s of start) { cost.set(s, 0); prev.set(s, null); open.push([0, s]); }
    while (open.length) {
      let bi = 0;
      for (let i = 1; i < open.length; i++) if (open[i][0] < open[bi][0]) bi = i;
      const [c, cur] = open[bi]; open[bi] = open[open.length - 1]; open.pop();
      if (c > (cost.get(cur) ?? Infinity)) continue;
      if (cur === to) {
        const out: string[] = [];
        for (let p: string | null = to; p && !start.has(p); p = prev.get(p) ?? null) out.push(p);
        return out.reverse();
      }
      for (const nb of this.adj.get(cur) ?? []) {
        const n = this.node(nb);
        if (!n || n.asc || n.kind === 'mastery' || n.kind === 'classStart' && !start.has(nb)) continue;
        const nc = c + W + (prefer.has(nb) ? 0 : 1);
        if (nc < (cost.get(nb) ?? Infinity)) { cost.set(nb, nc); prev.set(nb, cur); open.push([nc, nb]); }
      }
    }
    return null;
  }

  /** Same check inside an ascendancy: everything must connect to that ascendancy's start node. */
  ascStart(ascId: string): string | undefined {
    return Object.entries(this.data.nodes).find(([, n]) => n.asc === ascId && n.kind === 'ascStart')?.[0];
  }

  search(q: string, className?: string, limit = 40): { id: string; node: TreeNode }[] {
    const needle = q.trim().toLowerCase();
    if (needle.length < 2) return [];
    const hits: { id: string; node: TreeNode; score: number }[] = [];
    for (const id of Object.keys(this.data.nodes)) {
      const n = this.view(id, className)!;
      if (n.kind === 'mastery') continue;
      const name = n.name.toLowerCase();
      let score = name === needle ? 0 : name.startsWith(needle) ? 1 : name.includes(needle) ? 2 : -1;
      if (score < 0 && n.stats.some((s) => s.toLowerCase().includes(needle))) score = 3;
      if (score >= 0) hits.push({ id, node: n, score: score * 10 - (n.kind === 'keystone' ? 2 : n.kind === 'notable' ? 1 : 0) });
    }
    return hits.sort((a, b) => a.score - b.score).slice(0, limit);
  }
}
