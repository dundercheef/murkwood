import type { GameData } from '../lib/data';
import type { Build } from '../lib/build';
import { Gem, GEM_COLOR, spriteStyle } from '../ui/Sprite';


export function gemColor(data: GameData, name: string) {
  const g = data.gems.gems.find((x) => x.name.toLowerCase() === name.toLowerCase());
  if (!g) return GEM_COLOR.none;
  const { str, dex, int } = g.req;
  return int >= str && int >= dex && int > 0 ? GEM_COLOR.int : dex >= str && dex > 0 ? GEM_COLOR.dex : str > 0 ? GEM_COLOR.str : GEM_COLOR.none;
}

export function CharacterScreen({ data, build, go, onEdit }: {
  data: GameData; build: Build; go: (tab: string, stage?: number) => void; onEdit: () => void;
}) {
  const c = build.character!;
  const owned = new Set(c.passives);
  const plan = build.stages.flatMap((s, i) => s.passives.map((id) => ({ id, stage: i })));
  // the next notable and the small nodes on the way to it
  const todo = plan.filter((p) => !owned.has(p.id));
  const k = todo.findIndex((p) => ['notable', 'keystone'].includes(data.tree.node(p.id)!.kind));
  const next = todo.slice(0, k >= 0 ? k + 1 : 3);
  const target = next[next.length - 1];
  const has = new Set(c.skills.map((s) => s.gem.toLowerCase()));
  const missing = build.stages.flatMap((s, i) => s.skills.map((k) => ({ gem: k.gem, stage: i }))).filter((k) => !has.has(k.gem.toLowerCase()));
  const r = c.stats.res;
  const cls = data.tree.cls(build.class)!;
  const ascIdx = build.ascendancy ? cls.ascendancies.findIndex((a) => a.name === build.ascendancy) + 1 : 0;

  return (
    <>
      <section className="hero">
        <div className="hero-art" style={spriteStyle(data.sprites, data.patch, `class${build.class}:Class${ascIdx}`, 460)} />
        <div style={{ position: 'relative' }}>
          <div className="eyebrow">{c.platform} · {build.class}{build.ascendancy ? ` · ${build.ascendancy}` : ''}</div>
          <h1 className="hero-name">{c.name}</h1>
          <div className="hero-line">Level <b>{c.level}</b> · {c.act}, {c.zone}</div>
          <div className="asof">From your character screen, {new Date(c.asOf + 'T12:00:00').toLocaleDateString(undefined, { day: 'numeric', month: 'long' })}. <button className="act quiet" onClick={onEdit} style={{ marginLeft: 8 }}>Update</button></div>
        </div>
      </section>

      <div className="vitals">
        <div className="vital"><div className="vital-n" style={{ color: 'var(--life)' }}>{c.stats.life}</div><div className="vital-l">Life</div></div>
        <div className="vital"><div className="vital-n" style={{ color: 'var(--es)' }}>{c.stats.es}</div><div className="vital-l">Energy Shield</div></div>
        <div className="vital"><div className="vital-n" style={{ color: 'var(--mana)' }}>{c.stats.mana}</div><div className="vital-l">Mana</div></div>
        <div className="vital"><div className="vital-n" style={{ color: 'var(--spirit)' }}>{c.stats.spirit}</div><div className="vital-l">Spirit</div></div>
      </div>

      <div className="cols">
        <section>
          <h3>Next</h3>
          <ol className="next">
            {next.length > 0 && (
              <li>
                {next.length > 1 && <>{next.length - 1} {next.length === 2 ? 'point' : 'points'}, then </>}
                <b>{data.tree.view(target.id, build.class)!.name}</b>
                <span className="muted"> · {data.tree.view(target.id, build.class)!.stats.join(', ')}</span>{' '}
                <button className="act" onClick={() => go('tree', target.stage)}>Open tree</button>
              </li>
            )}
            {[r.fire, r.cold, r.lightning].some((v) => v < 30) && (
              <li>Fire, cold and lightning resistance are {r.fire}%, {r.cold}% and {r.lightning}%. <button className="act" onClick={() => go('gear')}>Gear</button></li>
            )}
            {missing.length > 0 && (
              <li>Gems in the plan you don't have yet: {[...new Set(missing.map((m) => m.gem))].map((g, i) => <span key={g}>{i ? ', ' : ''}<b>{g}</b></span>)}. <button className="act" onClick={() => go('gems')}>Gems</button></li>
            )}
            {!build.ascendancy && (
              <li>Ascendancy not chosen: {build.ascendancyOptions.map((o) => o.name).join(' or ')}. <button className="act" onClick={() => go('guide')}>Compare</button></li>
            )}
          </ol>
        </section>

        <section>
          <h3>Attributes</h3>
          <div className="attrs">
            <div className="attr"><b style={{ color: 'var(--str)' }}>{c.stats.str}</b><span>Str</span></div>
            <div className="attr"><b style={{ color: 'var(--dex)' }}>{c.stats.dex}</b><span>Dex</span></div>
            <div className="attr"><b style={{ color: 'var(--int)' }}>{c.stats.int}</b><span>Int</span></div>
          </div>
          <h3 style={{ marginTop: 30 }}>Resistances</h3>
          <div className="res">
            {([['fire', 'Fire'], ['cold', 'Cold'], ['lightning', 'Lightning'], ['chaos', 'Chaos']] as const).map(([k, l]) => (
              <div key={k} style={{ borderColor: `var(--${k === 'lightning' ? 'light' : k})` }}><b>{r[k]}%</b><span>{l}</span></div>
            ))}
          </div>

          <h3 style={{ marginTop: 30 }}>Skills</h3>
          <ul className="gems">
            {c.skills.map((s) => (
              <li key={s.gem}>
                <Gem color={gemColor(data, s.gem)} />
                <span>{s.gem}</span>
                {s.weaponSet === 2 && <span className="ws">Weapon set II</span>}
                <span className="lvl">Level {s.level}</span>
              </li>
            ))}
          </ul>
          <div className="slots">
            Support slots
            {(['str', 'dex', 'int'] as const).map((k) => (
              <span key={k}>
                {c.supportSlots[k][0]}/{c.supportSlots[k][1]}
                <span className="pips" style={{ ['--g' as string]: GEM_COLOR[k] }}>
                  {Array.from({ length: c.supportSlots[k][1] }, (_, i) => <i key={i} className={i < c.supportSlots[k][0] ? 'on' : ''} />)}
                </span>
              </span>
            ))}
          </div>
        </section>
      </div>
    </>
  );
}
