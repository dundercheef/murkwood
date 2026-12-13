import type { Build } from '../lib/build';

export function GearScreen({ build }: { build: Build }) {
  const r = build.character?.stats.res;
  return (
    <>
      <div className="eyebrow">Gear</div>
      <h2 style={{ fontSize: 34, marginTop: 4 }}>What to wear</h2>
      {r && (
        <>
          <h3 style={{ marginTop: 28 }}>Resistances now</h3>
          <div className="res" style={{ maxWidth: 560 }}>
            {([['fire', 'Fire'], ['cold', 'Cold'], ['lightning', 'Lightning'], ['chaos', 'Chaos']] as const).map(([k, l]) => (
              <div key={k} style={{ borderColor: `var(--${k === 'lightning' ? 'light' : k})` }}><b>{r[k]}%</b><span>{l}</span></div>
            ))}
          </div>
        </>
      )}
      {build.stages.map((s, i) => s.gear.length > 0 && (
        <section key={s.id} style={{ marginTop: 34 }}>
          <h3>{['I', 'II', 'III', 'IV'][i]} · {s.name}</h3>
          <ul className="notes">{s.gear.map((g, j) => <li key={j}><b style={{ fontWeight: 500 }}>{g.slot}.</b> {g.text}</li>)}</ul>
        </section>
      ))}
      <p className="muted" style={{ marginTop: 40, maxWidth: 620 }}>Item and price data come later, from Path of Building 2 once it supports 1.0, and from poe.ninja's public economy API.</p>
    </>
  );
}
