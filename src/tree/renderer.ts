// Canvas 2D passive tree. Draws GGG's own sprites from the official export.
import type { Tree, TreeNode } from '../lib/tree';

export interface SpriteData {
  atlases: { name: string; image: string; w: number; h: number; scale: number }[];
  sprites: [string, number, number, number, number, number][];
}

export interface Camera { x: number; y: number; scale: number } // world point at screen center, px per world unit

export interface Paint {
  className: string;
  ascId?: string;
  /** allocated through the chosen stage */
  allocated: Set<string>;
  /** nodes new in the chosen stage, in order (numbered) */
  stageOrder: Map<string, number>;
  /** the player's real allocated passives */
  owned: Set<string>;
  /** passives a tap would take: shown as a dashed ring */
  preview?: Set<string>;
  highlight: Set<string>;
  selected: string | null;
  showAsc: Set<string>;
}

type Sprite = { img: HTMLImageElement; x: number; y: number; w: number; h: number; scale: number };

const GOLD = '#d6b46a';
const GOLD_DEEP = '#6e5323';
const LINE = '#3b342a';
const LINE_HI = '#5a4f3e';

export class TreeRenderer {
  private byKey = new Map<string, Sprite>();
  private byIndex: (Sprite | undefined)[] = [];
  /** index -> the Inactive twin of an Active icon */
  private dim: (Sprite | undefined)[] = [];
  private bgPattern: CanvasPattern | null = null;
  private dpr = 1;
  cam: Camera = { x: 0, y: 0, scale: 0.1 };
  w = 0;
  h = 0;

  constructor(readonly tree: Tree, sprites: SpriteData, images: Map<string, HTMLImageElement>) {
    sprites.sprites.forEach(([key, ai, x, y, w, h], i) => {
      const a = sprites.atlases[ai];
      const img = images.get(a.image);
      if (!img) return;
      const s = { img, x, y, w, h, scale: a.scale };
      this.byKey.set(key, s);
      this.byIndex[i] = s;
    });
    sprites.sprites.forEach(([key], i) => {
      if (key.includes('Active:')) this.dim[i] = this.byKey.get(key.replace('Active:', 'Inactive:'));
    });
  }

  resize(cssW: number, cssH: number, dpr: number) {
    this.w = cssW; this.h = cssH; this.dpr = dpr;
  }

  toScreen(x: number, y: number): [number, number] {
    return [(x - this.cam.x) * this.cam.scale + this.w / 2, (y - this.cam.y) * this.cam.scale + this.h / 2];
  }
  toWorld(sx: number, sy: number): [number, number] {
    return [(sx - this.w / 2) / this.cam.scale + this.cam.x, (sy - this.h / 2) / this.cam.scale + this.cam.y];
  }

  /** World-space size of a sprite: atlases are stored at `scale`, so divide it back out. */
  private drawSprite(ctx: CanvasRenderingContext2D, s: Sprite | undefined, wx: number, wy: number, mult = 1, alpha = 1) {
    if (!s) return;
    const ww = (s.w / s.scale) * mult, wh = (s.h / s.scale) * mult;
    if (alpha !== 1) ctx.globalAlpha = alpha;
    ctx.drawImage(s.img, s.x, s.y, s.w, s.h, wx - ww / 2, wy - wh / 2, ww, wh);
    if (alpha !== 1) ctx.globalAlpha = 1;
  }

  private visible(n: TreeNode, p: Paint) {
    if (n.asc) return p.showAsc.has(n.asc);
    return true;
  }

  nodeRadius(n: TreeNode) {
    switch (n.kind) {
      case 'keystone': return 70;
      case 'notable': case 'jewel': return 50;
      case 'ascStart': return 40;
      case 'mastery': return 0;
      default: return n.asc ? 40 : 34;
    }
  }

  hit(sx: number, sy: number, p: Paint): string | null {
    const [wx, wy] = this.toWorld(sx, sy);
    const slop = 14 / this.cam.scale; // generous for thumbs
    let best: string | null = null, bestD = Infinity;
    for (const [id, n] of Object.entries(this.tree.data.nodes)) {
      if (n.kind === 'mastery' || n.kind === 'classStart' || !this.visible(n, p)) continue;
      const d = Math.hypot(n.x - wx, n.y - wy);
      if (d < this.nodeRadius(n) + slop && d < bestD) { best = id; bestD = d; }
    }
    return best;
  }

  draw(ctx: CanvasRenderingContext2D, p: Paint, t: number) {
    const { cam, dpr } = this;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.fillStyle = '#060504';
    ctx.fillRect(0, 0, this.w, this.h);

    // world transform
    ctx.setTransform(dpr * cam.scale, 0, 0, dpr * cam.scale, dpr * (this.w / 2 - cam.x * cam.scale), dpr * (this.h / 2 - cam.y * cam.scale));
    const [x0, y0] = this.toWorld(-200, -200);
    const [x1, y1] = this.toWorld(this.w + 200, this.h + 200);
    const inView = (x: number, y: number, pad = 0) => x > x0 - pad && x < x1 + pad && y > y0 - pad && y < y1 + pad;

    // tiled stone backdrop from the export
    const bg = this.byKey.get('background:Background2');
    if (bg) {
      if (!this.bgPattern) {
        const c = document.createElement('canvas');
        c.width = bg.w; c.height = bg.h;
        c.getContext('2d')!.drawImage(bg.img, bg.x, bg.y, bg.w, bg.h, 0, 0, bg.w, bg.h);
        this.bgPattern = ctx.createPattern(c, 'repeat');
      }
      if (this.bgPattern) {
        const m = new DOMMatrix().scale(1 / bg.scale, 1 / bg.scale);
        this.bgPattern.setTransform(m);
        ctx.globalAlpha = 0.55;
        ctx.fillStyle = this.bgPattern;
        ctx.fillRect(x0, y0, x1 - x0, y1 - y0);
        ctx.globalAlpha = 1;
      }
    }

    // centre: class art and the start ring
    const cls = this.tree.cls(p.className);
    const ascIdx = cls && p.ascId ? cls.ascendancies.findIndex((a) => a.id === p.ascId) + 1 : 0;
    this.drawSprite(ctx, this.byKey.get(`class${p.className}:Class${ascIdx}`) ?? this.byKey.get(`class${p.className}:Class0`), 0, 0, 1, 0.9);
    this.drawSprite(ctx, this.byKey.get('startNode:MainCircle'), 0, 0);

    const nodes = this.tree.data.nodes;
    const lowDetail = cam.scale < 0.045;

    // mastery art sits behind its cluster
    if (!lowDetail) {
      for (const n of Object.values(nodes)) {
        if (n.kind !== 'mastery' || n.sprite === undefined || !this.visible(n, p) || !inView(n.x, n.y, 600)) continue;
        this.drawSprite(ctx, this.byIndex[n.sprite], n.x, n.y, 1, 0.5);
      }
    }

    // connections: unallocated first, then allocated on top
    const lw = Math.max(9, 1.4 / cam.scale);
    const edge = (e: (string | number)[]) => {
      const a = nodes[e[0] as string], b = nodes[e[1] as string];
      ctx.moveTo(a.x, a.y);
      if (e.length > 2) {
        const cx = e[2] as number, cy = e[3] as number;
        const r = Math.hypot(a.x - cx, a.y - cy);
        const a1 = Math.atan2(a.y - cy, a.x - cx);
        let d = Math.atan2(b.y - cy, b.x - cx) - a1;
        while (d > Math.PI) d -= 2 * Math.PI;
        while (d < -Math.PI) d += 2 * Math.PI;
        ctx.arc(cx, cy, r, a1, a1 + d, d < 0);
      } else ctx.lineTo(b.x, b.y);
    };
    // taken (in game) = full gold; planned but not taken yet = a faint gold path to follow
    const taken: (string | number)[][] = [], planned: (string | number)[][] = [];
    const isStart = (n: TreeNode) => n.kind === 'classStart' && !!n.classes?.includes(p.className);
    ctx.beginPath();
    for (const e of this.tree.data.edges) {
      const a = nodes[e[0]], b = nodes[e[1]];
      if (!this.visible(a, p) || !this.visible(b, p)) continue;
      if (!inView(a.x, a.y, 1500) && !inView(b.x, b.y, 1500)) continue;
      const aOn = p.allocated.has(e[0]) || isStart(a), bOn = p.allocated.has(e[1]) || isStart(b);
      if (aOn && bOn) {
        ((p.owned.has(e[0]) || isStart(a)) && (p.owned.has(e[1]) || isStart(b)) ? taken : planned).push(e);
        continue;
      }
      edge(e);
    }
    ctx.strokeStyle = LINE; ctx.lineWidth = lw; ctx.lineCap = 'round';
    ctx.stroke();
    if (planned.length) {
      ctx.beginPath(); planned.forEach(edge);
      ctx.strokeStyle = GOLD_DEEP; ctx.lineWidth = lw * 1.5; ctx.stroke();
    }
    if (taken.length) {
      ctx.beginPath(); taken.forEach(edge);
      ctx.strokeStyle = GOLD_DEEP; ctx.lineWidth = lw * 2.2; ctx.stroke();
      ctx.strokeStyle = GOLD; ctx.lineWidth = lw * 0.9; ctx.stroke();
    }

    // nodes
    for (const [id, raw] of Object.entries(nodes)) {
      if (raw.kind === 'mastery' || raw.kind === 'classStart' || !this.visible(raw, p) || !inView(raw.x, raw.y, 200)) continue;
      const n = this.tree.view(id, p.className, p.ascId)!;
      const on = p.allocated.has(id);
      if (lowDetail) {
        const r = this.nodeRadius(n) * (on ? 1.3 : 1);
        ctx.fillStyle = p.owned.has(id) ? GOLD : on ? GOLD_DEEP : n.kind === 'keystone' || n.kind === 'notable' ? LINE_HI : LINE;
        ctx.beginPath(); ctx.arc(n.x, n.y, r, 0, Math.PI * 2); ctx.fill();
        continue;
      }
      this.drawNode(ctx, n, on, p.owned.has(id));
    }

    // search hits and selection: a thin ring, nothing blobby
    const ring = (id: string, color: string, width: number, grow: number) => {
      const n = nodes[id];
      if (!n || !this.visible(n, p)) return;
      ctx.beginPath();
      ctx.arc(n.x, n.y, this.nodeRadius(n) + grow / cam.scale, 0, Math.PI * 2);
      ctx.strokeStyle = color; ctx.lineWidth = width / cam.scale; ctx.stroke();
    };
    const pulse = 0.55 + 0.45 * Math.sin(t / 380);
    for (const id of p.highlight) ring(id, `rgba(236, 214, 160, ${0.35 + 0.5 * pulse})`, 2, 6);
    if (p.preview?.size) {
      ctx.setLineDash([5 / cam.scale, 4 / cam.scale]);
      for (const id of p.preview) if (id !== p.selected) ring(id, '#d6b46a', 2, 4);
      ctx.setLineDash([]);
    }
    if (p.selected) ring(p.selected, '#f3e6c4', 2.5, 4);

    // order numbers for the chosen stage
    if (cam.scale > 0.07) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.font = '600 12px "Alegreya SC", serif';
      ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
      for (const [id, k] of p.stageOrder) {
        const n = nodes[id];
        if (!inView(n.x, n.y)) continue;
        const [sx, sy] = this.toScreen(n.x, n.y);
        const off = this.nodeRadius(n) * cam.scale * 0.85 + 4;
        const bx = sx + off, by = sy - off;
        const label = String(k);
        const wv = Math.max(17, ctx.measureText(label).width + 9);
        const done = p.owned.has(id); // steps already taken step back; the ones ahead stay bright
        ctx.fillStyle = '#120f0b';
        ctx.strokeStyle = done ? '#4a3d28' : '#8f7442';
        ctx.lineWidth = 1;
        ctx.beginPath(); ctx.roundRect(bx - wv / 2, by - 8.5, wv, 17, 3); ctx.fill(); ctx.stroke();
        ctx.fillStyle = done ? '#7d6c4c' : '#ecd9a8';
        ctx.fillText(label, bx, by + 0.5);
      }
    }
  }

  /** on: in the plan or taken (icon lit). took: taken in game (allocated frame). */
  private drawNode(ctx: CanvasRenderingContext2D, n: TreeNode, on: boolean, took: boolean) {
    const k = n.kind;
    const state = took ? 'Allocated' : 'Unallocated';
    // icon (the export pairs every Active icon with an Inactive twin)
    if (n.sprite !== undefined && k !== 'jewel') {
      this.drawSprite(ctx, on ? this.byIndex[n.sprite] : this.dim[n.sprite] ?? this.byIndex[n.sprite], n.x, n.y);
    }
    let frame: string;
    if (n.asc) {
      frame = k === 'ascStart' ? 'frame:AscendancyStartNode'
        : n.multipleChoice || n.choiceOption ? `frame:AscendancyFrameMultichoice${state}`
        : k === 'notable' ? `frame:AscendancyFrameNotable${state}` : `frame:AscendancyFrameNormal${state}`;
    } else if (k === 'keystone') frame = `frame:KeystoneFrame${state}`;
    else if (k === 'notable') frame = n.blighted ? `frame:BlightedNotableFrame${state}` : `frame:NotableFrame${state}`;
    else if (k === 'jewel') frame = `frame:JewelFrame${state}`;
    else frame = took ? 'frame:PSSkillFrameActive' : 'frame:PSSkillFrame';
    this.drawSprite(ctx, this.byKey.get(frame), n.x, n.y);
  }

  fit(ids: string[], pad = 80, minSpan = 400) {
    const pts = ids.map((id) => this.tree.data.nodes[id]).filter(Boolean);
    if (!pts.length) return;
    const xs = pts.map((n) => n.x), ys = pts.map((n) => n.y);
    const minX = Math.min(...xs), maxX = Math.max(...xs), minY = Math.min(...ys), maxY = Math.max(...ys);
    this.cam.x = (minX + maxX) / 2; this.cam.y = (minY + maxY) / 2;
    this.cam.scale = Math.min((this.w - pad * 2) / Math.max(minSpan, maxX - minX), (this.h - pad * 2) / Math.max(minSpan, maxY - minY), 0.35);
  }
}
