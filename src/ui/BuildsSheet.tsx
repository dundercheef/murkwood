import { useEffect, useMemo, useState } from 'react';
import type { Build } from '../lib/build';
import type { GameData } from '../lib/data';
import { BUNDLED } from '../lib/useBuild';
import { cachedBuilds, listBuilds, loadSettings, pull, writeCache } from '../lib/sync';
import { newBuild } from '../lib/plan';

// Switch between builds (any class, any character) or start a new one.

/** Small portrait made by scripts/class-thumbs.py (the full art atlases are ~0.5 MB a class). */
const portrait = (patch: string, cls: string) => ({ backgroundImage: `url(${import.meta.env.BASE_URL}data/${patch}/assets/class/${cls}.webp)` });

interface Row { id: string; title: string; className: string; who?: string; local: boolean }

export function BuildsSheet({ data, current, onPick, onClose }: {
  data: GameData; current: string; onPick: (id: string) => void; onClose: () => void;
}) {
  const known = useMemo(() => {
    const m = new Map<string, Row>();
    const add = (b: Build) => m.set(b.id, { id: b.id, title: b.title, className: b.class, who: b.character?.name, local: true });
    BUNDLED.forEach(add);
    cachedBuilds().forEach((c) => add(c.build));
    return m;
  }, []);
  const [remote, setRemote] = useState<string[]>([]);
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const [making, setMaking] = useState(false);

  useEffect(() => {
    const s = loadSettings();
    if (s.token) listBuilds(s).then(setRemote, () => {});
  }, []);

  const rows: Row[] = [...known.values(), ...remote.filter((id) => !known.has(id)).map((id) => ({ id, title: id, className: '', local: false }))];

  const open = async (r: Row) => {
    if (r.local) return onPick(r.id);
    // made on another device and not shipped yet: fetch it first
    setBusy(r.id); setErr(null);
    try {
      const got = await pull(loadSettings(), r.id);
      writeCache(r.id, { build: got.build, sha: got.sha, dirty: false });
      onPick(r.id);
    } catch (e) { setErr(e instanceof Error ? e.message : String(e)); setBusy(null); }
  };

  return (
    <div className="sheet-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label="Builds">
        <div className="tip-head">
          <div className="tip-name">{making ? 'New build' : 'Builds'}</div>
          <div className="tip-kind">{making ? 'Any class, any character' : 'Every character and plan'}</div>
          <button className="tip-x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="sheet-body">
          {making ? <NewBuild data={data} onCancel={() => setMaking(false)} onMade={(b) => {
            writeCache(b.id, { build: b, sha: null, dirty: true }); // sent to GitHub on the first sync
            onPick(b.id);
          }} /> : (
            <>
              <ul className="builds">
                {rows.map((r) => (
                  <li key={r.id}>
                    <button className="build-row" aria-current={r.id === current ? 'true' : undefined} disabled={!!busy} onClick={() => open(r)}>
                      {r.className && <span className="build-art" style={portrait(data.patch, r.className)} />}
                      <span>
                        <b>{r.title}</b>
                        <span className="muted">{r.className ? `${r.className}${r.who ? ' · ' + r.who : ''}` : busy === r.id ? 'Fetching' : 'On GitHub'}</span>
                      </span>
                    </button>
                  </li>
                ))}
              </ul>
              {err && <p style={{ color: 'var(--life)' }}>{err}</p>}
              <div className="sheet-acts"><button className="act" onClick={() => setMaking(true)}>New build</button></div>
            </>
          )}
        </div>
      </div>
    </div>
  );
}

function NewBuild({ data, onMade, onCancel }: { data: GameData; onMade: (b: Build) => void; onCancel: () => void }) {
  const classes = data.tree.data.classes.filter((c) => c.playable);
  const [cls, setCls] = useState(classes[0]?.name ?? '');
  const [title, setTitle] = useState('');
  const [who, setWho] = useState('');
  const [platform, setPlatform] = useState('PlayStation');
  const [level, setLevel] = useState(1);
  const ok = cls && title.trim() && who.trim();
  return (
    <>
      <div className="classes" role="radiogroup" aria-label="Class">
        {classes.map((c) => (
          <button key={c.name} role="radio" aria-checked={c.name === cls} onClick={() => setCls(c.name)}>
            <span className="build-art" style={portrait(data.patch, c.name)} />
            {c.name}
          </button>
        ))}
      </div>
      <div className="fgrid two">
        <label className="field"><span>Build name</span><input value={title} onChange={(e) => setTitle(e.target.value)} placeholder="What you'll call it" /></label>
        <label className="field"><span>Character</span><input value={who} onChange={(e) => setWho(e.target.value)} placeholder="Name in game" /></label>
        <label className="field"><span>Platform</span>
          <select value={platform} onChange={(e) => setPlatform(e.target.value)}>{['PlayStation', 'Xbox', 'PC'].map((p) => <option key={p}>{p}</option>)}</select>
        </label>
        <label className="field"><span>Level</span><input type="number" min={1} max={100} value={level} onChange={(e) => setLevel(Math.max(1, Math.min(100, Number(e.target.value) || 1)))} /></label>
      </div>
      <p className="muted small">Starts with an empty plan. Tap passives on the Tree tab to add them, or ask Claude to plan it.</p>
      <div className="sheet-acts">
        <button className="act quiet" onClick={onCancel}>Back</button>
        <button className="act" disabled={!ok} onClick={() => onMade(newBuild({ title: title.trim(), className: cls, character: who.trim(), platform, level, patch: data.patch }))}>Make it</button>
      </div>
    </>
  );
}
