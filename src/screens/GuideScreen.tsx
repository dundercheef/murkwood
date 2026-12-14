import { useState } from 'react';
import type { GameData } from '../lib/data';
import { blankStage, nextLevels } from '../lib/plan';
import { passivesThrough, type Build } from '../lib/build';
import { Gem, spriteStyle } from '../ui/Sprite';
import { gemColor } from './CharacterScreen';
import { sourceLabel } from '../lib/gemplan';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

/** Collapse runs of identical small nodes ("Chaos Damage" x4) so notables stand out. */
function runs(ids: string[], view: (id: string) => ReturnType<GameData['tree']['view']>) {
  const out: { ids: string[]; from: number }[] = [];
  ids.forEach((id, i) => {
    const n = view(id)!;
    const last = out[out.length - 1];
    const lastN = last && view(last.ids[0])!;
    if (last && n.kind !== 'notable' && n.kind !== 'keystone' && lastN.kind === n.kind && lastN.name === n.name) last.ids.push(id);
    else out.push({ ids: [id], from: i + 1 });
  });
  return out;
}

export function GuideScreen({ data, build, go, chooseAsc, onEditPlan }: {
  data: GameData; build: Build; go: (tab: string, stage?: number) => void; chooseAsc: (name: string | null) => void;
  onEditPlan: (what: string, fn: (b: Build) => Build) => void;
}) {
  const { tree } = data;
  const cls = tree.cls(build.class)!;
  const owned = new Set(build.character?.passives ?? []);
  const src = (id: string) => build.sources.find((s) => s.id === id);
  const [editing, setEditing] = useState<number | null>(null);
  const view = (id: string) => tree.view(id, build.class, tree.ascendancyId(build.class, build.ascendancy));

  return (
    <>
      <div className="eyebrow">{build.class} · patch {build.patch} · {build.stages.length} stages</div>
      <h2 style={{ fontSize: 'clamp(30px, 5vw, 42px)', marginTop: 4 }}>The route</h2>
      <p className="lede">{build.summary}</p>

      <div className="asc-pick" role="group" aria-label="Ascendancy">
        {/* every ascendancy the class has in this patch (ones with no passives in the export are left out);
            a reason shows only where the plan has one, with its source */}
        {cls.ascendancies.filter((a) => data.tree.ascStart(a.id)).map((a, k) => {
          const o = build.ascendancyOptions.find((x) => x.name === a.name);
          const idx = cls.ascendancies.indexOf(a) + 1;
          const on = build.ascendancy === a.name;
          return (
            <button key={a.id} className="asc" aria-pressed={on} onClick={() => chooseAsc(on ? null : a.name)} data-k={k}>
              <span className="asc-art" style={spriteStyle(data.sprites, data.patch, `class${build.class}:Class${idx}`, 112)} />
              <span>
                <span className="asc-name">{a.name}</span>
                {o && <p>{o.why}</p>}
                <span className="src">{on ? 'Chosen · tap to undo' : o ? sourceLabel(src(o.source)) : 'Tap to choose'}</span>
              </span>
            </button>
          );
        })}
      </div>

      {build.stages.map((s, i) => {
        const total = passivesThrough(build, i).length;
        return (
          <article className="stage" key={s.id}>
            <div className="numeral" aria-hidden>{ROMAN[i]}</div>
            <div className="stage-head">
              {editing === i ? (
                <StageEdit s={s} onDone={(name, levels) => {
                  setEditing(null);
                  if (name !== s.name || levels !== s.levels) onEditPlan(`stage ${i + 1}: ${name}`, (b) => { const n = structuredClone(b); Object.assign(n.stages[i], { name, levels }); return n; });
                }} />
              ) : (
                <>
                  <h2>{s.name}</h2>
                  <span className="stage-meta">Levels {s.levels} · {s.passives.length} points · {total} total</span>
                  <button className="act" onClick={() => go('tree', i)}>On the tree</button>
                  <button className="act quiet" onClick={() => setEditing(i)}>Rename</button>
                </>
              )}
            </div>
            <div className="stage-body">
              <section>
                {(s.refund?.length ?? 0) > 0 && (
                  <div className="refund">
                    <b>Refund first</b> ({s.refund!.length}, each refund costs gold):{' '}
                    {s.refund!.map((id) => view(id)?.name ?? id).join(', ')}
                  </div>
                )}
                <h3>Passives, in order</h3>
                {s.passives.length === 0 && <p className="muted">Nothing planned yet. On the tree, tap a passive and choose "Plan it in {ROMAN[i]}".</p>}
                <ol className="order">
                  {runs(s.passives, view).map((run) => {
                    const n = view(run.ids[0])!;
                    const big = n.kind === 'notable' || n.kind === 'keystone';
                    const taken = run.ids.every((id) => owned.has(id));
                    return (
                      <li key={run.ids[0]} className={`${n.kind}${big ? '' : ' small'}${run.ids.length > 1 ? ' run' : ''}${taken ? ' taken' : ''}`}>
                        <span className="k">{run.ids.length > 1 ? `${run.from}–${run.from + run.ids.length - 1}` : run.from}</span>
                        <span className={`icon${big ? ' big' : ''}`} style={n.sprite !== undefined ? spriteStyle(data.sprites, data.patch, n.sprite, big ? 38 : 30) : undefined} />
                        <span className="nm">
                          <b>{n.name}</b>{run.ids.length > 1 && <span className="muted"> × {run.ids.length}</span>}
                          <span className="st">{n.stats.join(' · ')}</span>
                        </span>
                      </li>
                    );
                  })}
                </ol>
              </section>
              <div className="side">
                {s.ascendancyNodes.length > 0 && (
                  <section>
                    <h3>Ascendancy</h3>
                    <ul className="notes">{s.ascendancyNodes.map((id) => {
                      const n = view(id);
                      return <li key={id}><b style={{ fontWeight: 500 }}>{n?.name ?? id}</b>{n?.kind === 'notable' && n.stats.length > 0 && <span className="src">{n.stats.join(' · ')}</span>}</li>;
                    })}</ul>
                  </section>
                )}
                {s.skills.length > 0 && (
                  <section>
                    <h3>Skills</h3>
                    <ul className="skills">
                      {s.skills.map((k) => (
                        <li key={k.gem}>
                          <Gem color={gemColor(data, k.gem)} />
                          <span>{k.gem}{k.supports.length > 0 && <span className="muted"> + {k.supports.join(', ')}</span>}
                            {k.casts && k.casts.length > 0 && <span className="muted"> · casts {k.casts.join(', ')}</span>}
                            {k.role && <span className="role">{k.role}</span>}
                            {k.source && <span className="src">{sourceLabel(src(k.source))}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {s.gear.length > 0 && (
                  <section>
                    <h3>Gear</h3>
                    <p className="muted" style={{ margin: 0 }}>New gear goals for {s.gear.length} slots from here. <button className="act" onClick={() => go('gear', i)}>Gear</button></p>
                  </section>
                )}
                {s.notes.length > 0 && (
                  <section>
                    <h3>Notes</h3>
                    <ul className="notes">
                      {s.notes.map((n, j) => (
                        <li key={j}>
                          {n.text}
                          <span className="src">{sourceLabel(src(n.source))} · {n.patch}{n.verified ? ' · verified' : <> · <span className="unverified">unverified</span></>}</span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
              </div>
            </div>
          </article>
        );
      })}

      <div className="add-stage">
        <button className="act" onClick={() => onEditPlan('add a stage', (b) => { const n = structuredClone(b); n.stages.push(blankStage(n.stages.length + 1, nextLevels(n))); return n; })}>Add a stage</button>
        {build.stages.length > 1 && build.stages.at(-1)!.passives.length === 0 && (
          <button className="act quiet" onClick={() => onEditPlan('remove empty stage', (b) => { const n = structuredClone(b); n.stages.pop(); return n; })}>Remove the empty last stage</button>
        )}
      </div>

      <footer className="legal">
        Passive tree and art from GGG's official export ({tree.data.source.commit.slice(0, 7)}, "{tree.data.source.message}").
        Gem data from Path of Building 2, checked against the extracted 1.0 game files{data.gems.game ? ` (repoe-fork/poe2 ${data.gems.game.commit.slice(0, 7)})` : ''}. Guide notes are opinions and say whose.
        This app is not affiliated with or endorsed by Grinding Gear Games.
      </footer>
    </>
  );
}

function StageEdit({ s, onDone }: { s: Build['stages'][number]; onDone: (name: string, levels: string) => void }) {
  const [name, setName] = useState(s.name);
  const [levels, setLevels] = useState(s.levels);
  return (
    <div className="stage-edit">
      <label className="field"><span>Stage name</span><input value={name} onChange={(e) => setName(e.target.value)} autoFocus /></label>
      <label className="field"><span>Levels</span><input value={levels} onChange={(e) => setLevels(e.target.value)} placeholder="1-16" /></label>
      <button className="act" onClick={() => onDone(name.trim() || s.name, levels.trim() || s.levels)}>Done</button>
    </div>
  );
}
