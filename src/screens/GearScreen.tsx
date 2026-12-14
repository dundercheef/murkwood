import { useState } from 'react';
import { gearAt, stageFor, type Build } from '../lib/build';
import { sourceLabel } from '../lib/gemplan';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];

export function GearScreen({ build, stage }: { build: Build; stage: number | null }) {
  const cur = stageFor(build);
  const [si, setSi] = useState(Math.min(stage ?? cur, build.stages.length - 1));
  const { from, gear } = gearAt(build, si);
  const r = build.character?.stats.res;
  const src = (id?: string) => build.sources.find((s) => s.id === id);
  const sources = [...new Set(gear.map((g) => g.source).filter(Boolean))] as string[];

  return (
    <>
      <div className="eyebrow">Stage {ROMAN[si]} · levels {build.stages[si].levels}{si === cur ? ' · where you are' : ''}</div>
      <h2 style={{ fontSize: 34, marginTop: 4 }}>What to wear</h2>

      {r && (
        <>
          <h3 style={{ marginTop: 22 }}>Resistances now</h3>
          <div className="res" style={{ maxWidth: 560 }}>
            {([['fire', 'Fire'], ['cold', 'Cold'], ['lightning', 'Lightning'], ['chaos', 'Chaos']] as const).map(([k, l]) => (
              <div key={k} style={{ borderColor: `var(--${k === 'lightning' ? 'light' : k})` }}><b>{r[k]}%</b><span>{l}</span></div>
            ))}
          </div>
          <p className="muted small">From your character on {build.character!.asOf ?? 'the last update'}. Every slot below lists resistances as good to have.</p>
        </>
      )}

      <div className="stage-pick" role="group" aria-label="Stage">
        {build.stages.map((s, i) => (
          <button key={s.id} aria-pressed={i === si} onClick={() => setSi(i)} title={s.name}>{ROMAN[i]}</button>
        ))}
      </div>

      {gear.length === 0 ? (
        <p className="muted">No gear planned up to this stage yet.</p>
      ) : (
        <>
          <h3 className="stage-title">{from === si ? build.stages[si].name : `Same as Stage ${ROMAN[from]} · ${build.stages[from].name}`}</h3>
          <ul className="glist gear">
            {gear.map((g) => (
              <li key={g.slot}>
                <div>
                  <b className="slot">{g.slot}</b>
                  {g.pick && <span className="pick">{g.pick}</span>}
                  {g.want || g.nice ? (
                    <>
                      {g.want && g.want.length > 0 && <><span className="lbl">Look for</span><ul className="stats want">{g.want.map((t) => <li key={t}>{t}</li>)}</ul></>}
                      {g.nice && g.nice.length > 0 && <><span className="lbl">Also good</span><ul className="stats">{g.nice.map((t) => <li key={t}>{t}</li>)}</ul></>}
                    </>
                  ) : !g.pick && <span className="role">{g.text}</span>}
                </div>
              </li>
            ))}
          </ul>
          <p className="src" style={{ marginTop: 18 }}>
            {sources.map((id) => sourceLabel(src(id))).join(' · ')}. Stat wording from the game's own stat descriptions; "#" is any amount, higher is better.
            The guide's gear is its target for the whole stage, so early on any piece with some of these stats is an upgrade. Prices are not included.
          </p>
        </>
      )}
    </>
  );
}
