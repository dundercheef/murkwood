import { useState } from 'react';
import type { GameData } from '../lib/data';
import { stageFor, type Build } from '../lib/build';
import { adviseUncut, sourceLabel, type UncutKind } from '../lib/gemplan';
import { Gem, GEM_COLOR } from '../ui/Sprite';

const ROMAN = ['I', 'II', 'III', 'IV', 'V', 'VI', 'VII', 'VIII', 'IX', 'X', 'XI', 'XII'];
const KINDS: { k: UncutKind; label: string; max: number }[] = [
  { k: 'skill', label: 'Skill', max: 20 },
  { k: 'spirit', label: 'Spirit', max: 20 },
  { k: 'support', label: 'Support', max: 5 },
];

export function GemsScreen({ data, build }: { data: GameData; build: Build }) {
  const all = data.gems.gems;
  const cur = stageFor(build);
  const [si, setSi] = useState(cur);
  const [kind, setKind] = useState<UncutKind>('skill');
  const [lvl, setLvl] = useState(3);
  const st = build.stages[si];
  const src = (id?: string) => build.sources.find((s) => s.id === id);
  const info = (name: string, support: boolean) => all.find((g) => g.name.toLowerCase() === name.toLowerCase() && g.support === support);
  const color = (name: string, support: boolean) => {
    const c = info(name, support)?.color;
    return c === 'r' ? GEM_COLOR.str : c === 'g' ? GEM_COLOR.dex : c === 'b' ? GEM_COLOR.int : GEM_COLOR.none;
  };
  const mine = new Map((build.character?.skills ?? []).map((s) => [s.gem.toLowerCase(), s]));
  const advice = adviseUncut(build, all, kind, lvl);
  const max = KINDS.find((x) => x.k === kind)!.max;
  const game = data.gems.game;

  return (
    <>
      <div className="eyebrow">Stage {ROMAN[si]} · levels {st.levels}{si === cur ? ' · where you are' : ''}</div>
      <h2 style={{ fontSize: 34, marginTop: 4 }}>Gems</h2>

      <div className="stage-pick" role="group" aria-label="Stage">
        {build.stages.map((s, i) => (
          <button key={s.id} aria-pressed={i === si} onClick={() => setSi(i)} title={s.name}>{ROMAN[i]}</button>
        ))}
      </div>

      <section className="uncut" aria-label="Uncut gem">
        <h3>Got an uncut gem?</h3>
        <div className="uncut-row">
          <div className="seg" role="group" aria-label="Kind">
            {KINDS.map((x) => (
              <button key={x.k} aria-pressed={kind === x.k} onClick={() => { setKind(x.k); setLvl((l) => Math.min(l, x.max)); }}>{x.label}</button>
            ))}
          </div>
          <label className="lvl-pick">Level
            <select value={lvl} onChange={(e) => setLvl(Number(e.target.value))}>
              {Array.from({ length: max }, (_, i) => i + 1).map((n) => <option key={n} value={n}>{n}</option>)}
            </select>
          </label>
        </div>
        {advice.length === 0 ? (
          <p className="muted">Nothing in the plan needs an uncut {kind} gem of level {lvl}. Keep it for a later stage.</p>
        ) : (
          <ol className="advice">
            {advice.slice(0, 4).map((a) => (
              <li key={a.action + a.gem}>
                <Gem color={color(a.gem, kind === 'support')} support={kind === 'support'} />
                <span>
                  <b>{a.action === 'make' ? 'Make' : 'Level up'} {a.gem}</b>{a.action === 'level' ? ` to ${lvl}` : ''}
                  {a.why && <span className="role">{a.why}{a.stage !== undefined && a.stage !== cur ? ` · stage ${ROMAN[a.stage]}` : ''}</span>}
                  {a.source && <span className="src">{sourceLabel(src(a.source))}</span>}
                </span>
              </li>
            ))}
          </ol>
        )}
        <p className="small muted">Which uncut gem makes which gem, and the tiers, are from the 1.0 game files.
          Your gem levels are from your character as of {build.character?.asOf ?? 'never'}.</p>
      </section>

      <h3 className="stage-title">{st.name}</h3>
      {st.skills.length === 0 && <p className="muted">No gems planned for this stage.</p>}
      <ul className="glist">
        {st.skills.map((k) => {
          const g = info(k.gem, false);
          const have = mine.get(k.gem.toLowerCase());
          const haveSup = new Set((have?.supports ?? []).map((n) => n.toLowerCase()));
          return (
            <li key={k.gem}>
              <Gem color={color(k.gem, false)} />
              <span>
                <span className="gname">{k.gem}</span>
                {k.role && <span className="role">{k.role}</span>}
                {k.supports.length > 0 && (
                  <span className="sups">
                    {k.supports.map((s) => (
                      <span key={s} className={`sup${haveSup.has(s.toLowerCase()) ? ' have' : ''}`}>
                        <Gem color={color(s, true)} support />{s}
                      </span>
                    ))}
                  </span>
                )}
                {k.casts?.length ? <span className="role">Casts {k.casts.join(', ')}</span> : null}
                {k.note && <span className="note">{k.note}</span>}
                <span className="src">{sourceLabel(src(k.source))}</span>
              </span>
              <span className="gside">
                {have ? <>Level {have.level}</> : <span style={{ color: 'var(--gold)' }}>Not yet</span>}
                <br />{g ? (g.tier ? `${g.uncut === 'spirit' ? 'Spirit' : 'Skill'} gem tier ${g.tier}` : 'Granted, not cut') : 'Not in game data'}
              </span>
            </li>
          );
        })}
      </ul>

      <div className="prov" style={{ marginTop: 18 }}>
        <span>Names and ids <b>Path of Building 2</b></span>
        {game && <span>Tiers, colours, support text <b>1.0 game files</b> {game.commit.slice(0, 7)}</span>}
        <span>Supports are a guide's choice, and say whose</span>
      </div>
    </>
  );
}
