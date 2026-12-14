import { useEffect, useMemo, useRef, useState } from 'react';
import type { GameData } from '../lib/data';
import { passivesThrough, whereNext, type Build } from '../lib/build';
import { routeTo, unroute } from '../lib/plan';
import { TreeRenderer, type Paint } from '../tree/renderer';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const KIND: Record<string, string> = {
  normal: 'Passive', attribute: 'Attribute Passive', notable: 'Notable Passive', keystone: 'Keystone',
  jewel: 'Jewel Socket', ascStart: 'Ascendancy', classStart: 'Class Start', mastery: '',
};

export function TreeScreen({ data, build, stage, setStage, onSetOwned, onEditPlan }: {
  data: GameData; build: Build; stage: number; setStage: (i: number) => void;
  onSetOwned: (ids: string[], what: string) => void;
  onEditPlan: (what: string, fn: (b: Build) => Build) => void;
}) {
  const { tree } = data;
  const wrap = useRef<HTMLDivElement>(null);
  const canvas = useRef<HTMLCanvasElement>(null);
  const r = useRef<TreeRenderer | null>(null);
  const dirty = useRef(true);
  const [selected, setSelected] = useState<string | null>(null);
  const [q, setQ] = useState('');
  const [undo, setUndo] = useState<{ prev: string[]; label: string } | null>(null);

  const ascId = tree.ascendancyId(build.class, build.ascendancy);
  const owned = useMemo(() => new Set(build.character?.passives ?? []), [build]);
  const hits = useMemo(() => tree.search(q, build.class, 200).filter((h) => !h.node.asc || h.node.asc === ascId), [q, tree, build.class, ascId]);

  const start = tree.cls(build.class)!.startNode!;
  const plan = useMemo(() => new Set(build.stages.flatMap((st) => st.passives)), [build]);
  // Tapping a passive you don't have shows the fewest points to reach it, as the game would take them.
  const toHere = useMemo(() => selected && !owned.has(selected) && tree.isMainTree(selected)
    ? tree.pathPreferring([start, ...owned], selected, plan) : null, [selected, owned, plan, start, tree]);

  const next = useMemo(() => whereNext(build, tree), [build, tree]);

  const paint: Paint = useMemo(() => {
    const st = build.stages[stage];
    return {
      className: build.class,
      ascId,
      allocated: new Set([...passivesThrough(build, stage), ...owned]),
      stageOrder: new Map((st?.passives ?? []).map((id, i) => [id, i + 1])),
      owned,
      highlight: new Set(hits.map((h) => h.id)),
      selected,
      // tapping shows what that tap would take; otherwise the way to the next notable
      preview: new Set(selected ? toHere ?? [] : next?.path ?? []),
      showAsc: new Set(ascId ? [ascId] : []),
    };
  }, [build, stage, ascId, owned, hits, selected, toHere, next]);
  const paintRef = useRef(paint);
  paintRef.current = paint;
  useEffect(() => { dirty.current = true; }, [paint]);

  // renderer + loop (redraws only when something changed, or while search rings pulse)
  useEffect(() => {
    const c = canvas.current!, w = wrap.current!;
    const rr = new TreeRenderer(tree, data.sprites, data.images);
    r.current = rr;
    const ctx = c.getContext('2d')!;
    const size = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2.5);
      const { width, height } = w.getBoundingClientRect();
      c.width = Math.round(width * dpr); c.height = Math.round(height * dpr);
      rr.resize(width, height, dpr);
      dirty.current = true;
    };
    size();
    // open on where you are: the passive you'd grow from, the way to the next notable, and a little beyond
    const start = tree.cls(build.class)!.startNode!;
    const nx = whereNext(build, tree);
    if (nx && build.character?.passives.length) {
      const from = (tree.adj.get(nx.path[0]) ?? []).find((nb) => nb === start || build.character!.passives.includes(nb));
      const st = build.stages[nx.stage].passives;
      const after = st.slice(st.indexOf(nx.target) + 1, st.indexOf(nx.target) + 3);
      rr.fit([...(from ? [from] : []), ...nx.path, ...after], 60, 1100);
    } else rr.fit([start, ...passivesThrough(build, Math.max(stage, 0))], 70);
    const ro = new ResizeObserver(size);
    ro.observe(w);
    let raf = 0;
    const loop = (t: number) => {
      if (dirty.current || paintRef.current.highlight.size) {
        rr.draw(ctx, paintRef.current, t);
        dirty.current = false;
      }
      raf = requestAnimationFrame(loop);
    };
    raf = requestAnimationFrame(loop);
    return () => { cancelAnimationFrame(raf); ro.disconnect(); };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [tree, data]);

  // fly to the chosen stage (not on opening: that shows where you are)
  const shownStage = useRef(stage);
  useEffect(() => {
    const rr = r.current;
    if (!rr) return;
    if (shownStage.current === stage) return;
    shownStage.current = stage;
    const start = tree.cls(build.class)!.startNode!;
    rr.fit([start, ...passivesThrough(build, stage)], 70);
    dirty.current = true;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [stage]);

  // fly to search results when there are a few
  useEffect(() => {
    const rr = r.current;
    if (!rr || !hits.length || hits.length > 30) return;
    rr.fit(hits.map((h) => h.id), 90);
    dirty.current = true;
  }, [hits]);

  // pointer: drag to pan, pinch / wheel to zoom, tap to inspect
  useEffect(() => {
    const c = canvas.current!;
    const pts = new Map<number, { x: number; y: number }>();
    let moved = 0;
    let pinch: { d: number; s: number } | null = null;
    const local = (e: PointerEvent | WheelEvent) => {
      const b = c.getBoundingClientRect();
      return { x: e.clientX - b.left, y: e.clientY - b.top };
    };
    const zoomAt = (sx: number, sy: number, k: number) => {
      const rr = r.current!;
      const [wx, wy] = rr.toWorld(sx, sy);
      rr.cam.scale = Math.min(0.6, Math.max(0.012, rr.cam.scale * k));
      const [nx, ny] = rr.toWorld(sx, sy);
      rr.cam.x += wx - nx; rr.cam.y += wy - ny;
      dirty.current = true;
    };
    const down = (e: PointerEvent) => {
      c.setPointerCapture(e.pointerId);
      pts.set(e.pointerId, local(e));
      moved = 0;
      if (pts.size === 2) {
        const [a, b] = [...pts.values()];
        pinch = { d: Math.hypot(a.x - b.x, a.y - b.y), s: r.current!.cam.scale };
      }
    };
    const move = (e: PointerEvent) => {
      const prev = pts.get(e.pointerId);
      if (!prev) return;
      const p = local(e);
      pts.set(e.pointerId, p);
      const rr = r.current!;
      if (pts.size === 2 && pinch) {
        const [a, b] = [...pts.values()];
        const d = Math.hypot(a.x - b.x, a.y - b.y);
        const k = (pinch.s * (d / pinch.d)) / rr.cam.scale;
        zoomAt((a.x + b.x) / 2, (a.y + b.y) / 2, k);
        moved += 10;
        return;
      }
      const dx = p.x - prev.x, dy = p.y - prev.y;
      moved += Math.abs(dx) + Math.abs(dy);
      rr.cam.x -= dx / rr.cam.scale; rr.cam.y -= dy / rr.cam.scale;
      dirty.current = true;
    };
    const up = (e: PointerEvent) => {
      const p = pts.get(e.pointerId);
      pts.delete(e.pointerId);
      if (pts.size < 2) pinch = null;
      if (p && moved < 8 && pts.size === 0) {
        const id = r.current!.hit(p.x, p.y, paintRef.current);
        setSelected(id);
      }
    };
    const wheel = (e: WheelEvent) => {
      e.preventDefault();
      const p = local(e);
      zoomAt(p.x, p.y, Math.exp(-e.deltaY * (e.ctrlKey ? 0.01 : 0.0015)));
    };
    c.addEventListener('pointerdown', down);
    c.addEventListener('pointermove', move);
    c.addEventListener('pointerup', up);
    c.addEventListener('pointercancel', up);
    c.addEventListener('wheel', wheel, { passive: false }); // non-passive or the page scrolls instead
    return () => {
      c.removeEventListener('pointerdown', down); c.removeEventListener('pointermove', move);
      c.removeEventListener('pointerup', up); c.removeEventListener('pointercancel', up);
      c.removeEventListener('wheel', wheel);
    };
  }, []);

  const zoomBtn = (k: number) => {
    const rr = r.current!;
    rr.cam.scale = Math.min(0.6, Math.max(0.012, rr.cam.scale * k));
    dirty.current = true;
  };

  const sel = selected ? tree.view(selected, build.class, ascId) : undefined;
  const selStage = selected ? build.stages.findIndex((s) => s.passives.includes(selected)) : -1;
  const selStep = selStage >= 0 ? build.stages[selStage].passives.indexOf(selected!) + 1 : 0;
  // planning: the fewest points from the whole plan to the tapped passive, added to the stage on screen
  const inPlan = !!selected && plan.has(selected);
  const planPath = useMemo(() => selected && !plan.has(selected) && tree.isMainTree(selected)
    ? tree.path([start, ...plan], selected) : null, [selected, plan, start, tree]);
  const addToPlan = () => {
    const target = selected!;
    setSelected(null);
    onEditPlan(`plan: add ${tree.view(target, build.class)?.name ?? target}`, (b) => { const n = structuredClone(b); routeTo(n, tree, stage, target); return n; });
  };
  const dropFromPlan = () => {
    const target = selected!;
    setSelected(null);
    onEditPlan(`plan: remove ${tree.view(target, build.class)?.name ?? target}`, (b) => { const n = structuredClone(b); unroute(n, tree, target); return n; });
  };
  const after = useMemo(() => {
    if (!selected || !plan.has(selected)) return 0;
    const n = structuredClone(build); return unroute(n, tree, selected).length - 1;
  }, [selected, plan, build, tree]);

  const canRemove = !!selected && owned.has(selected) && tree.disconnected(start, [...owned].filter((o) => o !== selected)).length === 0;
  const set = (next: string[], label: string, what: string) => {
    setUndo({ prev: [...owned], label });
    setSelected(null);
    onSetOwned(next, what);
  };
  const take = () => {
    if (!toHere?.length) return;
    set([...owned, ...toHere], toHere.length === 1 ? `Took ${view1(toHere[0])}` : `Took ${toHere.length} passives`, toHere.length === 1 ? `passive ${toHere[0]}` : `${toHere.length} passives`);
  };
  const view1 = (id: string) => tree.view(id, build.class, ascId)?.name ?? id;
  useEffect(() => { if (!undo) return; const t = setTimeout(() => setUndo(null), 8000); return () => clearTimeout(t); }, [undo]);

  return (
    <div className="tree-wrap" ref={wrap}>
      <canvas ref={canvas} aria-label="Passive skill tree" />
      <div className="tree-hud">
        <div className="stages" role="group" aria-label="Stage">
          {build.stages.map((s, i) => (
            <button key={s.id} aria-pressed={i === stage} onClick={() => setStage(i)} title={s.name}>{ROMAN[i]}</button>
          ))}
          <span className="lbl">{build.stages[stage]?.name} · {passivesThrough(build, stage).length} points</span>
        </div>
        <label className="find">
          <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Find a passive" aria-label="Find a passive" />
          {q.length > 1 && <span>{hits.length || 'none'}</span>}
        </label>
      </div>
      <div className="zoom">
        <button onClick={() => zoomBtn(1.35)} aria-label="Zoom in">+</button>
        <button onClick={() => zoomBtn(1 / 1.35)} aria-label="Zoom out">−</button>
      </div>
      {undo && !selected && (
        <div className="undo" role="status">
          <span>{undo.label}</span>
          <button className="act" onClick={() => { onSetOwned(undo.prev, 'undo'); setUndo(null); }}>Undo</button>
        </div>
      )}
      {sel && selected && (
        <div className="tip" role="dialog" aria-label={sel.name}>
          <div className="tip-head">
            <div className="tip-name">{sel.name}</div>
            <div className="tip-kind">{sel.asc ? 'Ascendancy ' : ''}{KIND[sel.kind]}</div>
            <button className="tip-x" onClick={() => setSelected(null)} aria-label="Close">×</button>
          </div>
          <div className="tip-body">
            {sel.stats.length > 0 && <ul className="tip-stats">{sel.stats.map((s, i) => <li key={i}>{s}</li>)}</ul>}
            {sel.flavour && <><hr className="rule-orn" /><div className="tip-flav">{sel.flavour}</div></>}
            <hr className="rule-orn" />
            <div className="tip-plan">
              {selStage >= 0 ? <>Stage {ROMAN[selStage]}, step {selStep}</> : 'Not in this plan'}
              {owned.has(selected) && <> · <span style={{ color: 'var(--gold)' }}>allocated</span></>}
            </div>
            {tree.isMainTree(selected) && (
              <div className="tip-foot">
                {owned.has(selected)
                  ? <button className="act" disabled={!canRemove} onClick={() => set([...owned].filter((o) => o !== selected), `Removed ${sel.name}`, `remove passive ${selected}`)}>
                      {canRemove ? 'I removed this' : 'Remove the ones after it first'}
                    </button>
                  : toHere
                    ? <button className="act" onClick={take}>{toHere.length === 1 ? 'I took this' : <>I took these <span className="n">{toHere.length}</span></>}</button>
                    : <span className="muted">Can't reach this from the {build.class} start</span>}
                {inPlan
                  ? <button className="act quiet" onClick={dropFromPlan}>{after ? <>Off the plan <span className="n">+{after} after it</span></> : 'Off the plan'}</button>
                  : planPath && <button className="act quiet" onClick={addToPlan}>Plan it in {ROMAN[stage]} <span className="n">{planPath.length}</span></button>}
              </div>
            )}
          </div>
        </div>
      )}
    </div>
  );
}
