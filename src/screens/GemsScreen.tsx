import type { GameData } from '../lib/data';
import type { Build } from '../lib/build';
import { Gem } from '../ui/Sprite';
import { gemColor } from './CharacterScreen';

export function GemsScreen({ data, build }: { data: GameData; build: Build }) {
  const all = data.gems.gems;
  const find = (n: string) => all.find((g) => g.name.toLowerCase() === n.toLowerCase());
  const mine = new Map((build.character?.skills ?? []).map((s) => [s.gem.toLowerCase(), s]));
  const names = [...new Set([...(build.character?.skills ?? []).map((s) => s.gem), ...build.stages.flatMap((s) => s.skills.map((k) => k.gem))])];
  const stageOf = (n: string) => build.stages.findIndex((s) => s.skills.some((k) => k.gem.toLowerCase() === n.toLowerCase()));
  const src = data.gems.source;


  return (
    <>
      <div className="eyebrow">From your skill panel and the plan</div>
      <h2 style={{ fontSize: 34, marginTop: 4 }}>Gems</h2>
      <div className="prov" style={{ marginTop: 18 }}>
        <span>Source <b>Path of Building 2</b></span>
        {src && <span>dev {src.commit.slice(0, 7)}, {new Date(src.date).toLocaleDateString(undefined, { day: 'numeric', month: 'short' })}</span>}
        <span className="unverified">not released for 1.0, tags may be out of date</span>
        <span>Support picks come once PoB2 supports 1.0</span>
      </div>
      <ul className="glist">
        {names.map((n) => {
          const g = find(n);
          const have = mine.get(n.toLowerCase());
          const st = stageOf(n);
          return (
            <li key={n}>
              <Gem color={gemColor(data, n)} />
              <span>
                <span className="gname">{n}</span>
                <span className="tags">{g ? [g.type, ...g.tags].join(' · ') : 'Not in PoB2 data'}</span>
              </span>
              <span className="gside">
                {have ? <>Level {have.level}</> : <span style={{ color: 'var(--gold)' }}>Not yet</span>}
                <br />{st >= 0 ? `Stage ${['I', 'II', 'III', 'IV'][st]}` : 'Not in plan'}
              </span>
            </li>
          );
        })}
      </ul>
    </>
  );
}
