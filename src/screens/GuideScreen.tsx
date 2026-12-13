import type { GameData } from '../lib/data';
import { passivesThrough, type Build } from '../lib/build';
import { Gem, spriteStyle } from '../ui/Sprite';
import { gemColor } from './CharacterScreen';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI'];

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

export function GuideScreen({ data, build, go, chooseAsc }: {
  data: GameData; build: Build; go: (tab: string, stage?: number) => void; chooseAsc: (name: string | null) => void;
}) {
  const { tree } = data;
  const cls = tree.cls(build.class)!;
  const owned = new Set(build.character?.passives ?? []);
  const src = (id: string) => build.sources.find((s) => s.id === id);
  const view = (id: string) => tree.view(id, build.class, tree.ascendancyId(build.class, build.ascendancy));

  return (
    <>
      <div className="eyebrow">{build.class} · patch {build.patch} · {build.stages.length} stages</div>
      <h2 style={{ fontSize: 'clamp(30px, 5vw, 42px)', marginTop: 4 }}>The route</h2>
      <p className="lede">{build.summary}</p>

      <div className="asc-pick" role="group" aria-label="Ascendancy">
        {build.ascendancyOptions.map((o) => {
          const idx = cls.ascendancies.findIndex((a) => a.name === o.name) + 1;
          const on = build.ascendancy === o.name;
          return (
            <button key={o.name} className="asc" aria-pressed={on} onClick={() => chooseAsc(on ? null : o.name)}>
              <span className="asc-art" style={spriteStyle(data.sprites, data.patch, `class${build.class}:Class${idx}`, 112)} />
              <span>
                <span className="asc-name">{o.name}</span>
                <p>{o.why}</p>
                <span className="src">{on ? 'Chosen · tap to undo' : `${src(o.source)?.title ?? o.source} · unverified`}</span>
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
              <h2>{s.name}</h2>
              <span className="stage-meta">Levels {s.levels} · {s.passives.length} points · {total} total</span>
              <button className="act" onClick={() => go('tree', i)}>On the tree</button>
            </div>
            <div className="stage-body">
              <section>
                <h3>Passives, in order</h3>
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
                {s.skills.length > 0 && (
                  <section>
                    <h3>Skills</h3>
                    <ul className="skills">
                      {s.skills.map((k) => (
                        <li key={k.gem}>
                          <Gem color={gemColor(data, k.gem)} />
                          <span>{k.gem}{k.supports.length > 0 && <span className="muted"> + {k.supports.join(', ')}</span>}
                            {k.role && <span className="role">{k.role}</span>}
                          </span>
                        </li>
                      ))}
                    </ul>
                  </section>
                )}
                {s.gear.length > 0 && (
                  <section>
                    <h3>Gear</h3>
                    <ul className="notes">{s.gear.map((g, j) => <li key={j}><b style={{ fontWeight: 500 }}>{g.slot}.</b> {g.text}</li>)}</ul>
                  </section>
                )}
                {s.notes.length > 0 && (
                  <section>
                    <h3>Notes</h3>
                    <ul className="notes">
                      {s.notes.map((n, j) => (
                        <li key={j}>
                          {n.text}
                          <span className="src">{src(n.source)?.author ?? src(n.source)?.title} · {n.patch}{!n.verified && <> · <span className="unverified">unverified</span></>}</span>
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

      <footer className="legal">
        Passive tree and art from GGG's official export ({tree.data.source.commit.slice(0, 7)}, "{tree.data.source.message}").
        Gem data from Path of Building 2, not yet released for 1.0. Guide notes are opinions and say whose.
        This app is not affiliated with or endorsed by Grinding Gear Games.
      </footer>
    </>
  );
}
