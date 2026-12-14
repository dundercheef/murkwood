import { useEffect, useState } from 'react';
import { loadGameData, type GameData } from './lib/data';
import { BUNDLED, useBuild, type SyncState } from './lib/useBuild';
import { listInbox, loadSettings, readCache, saveSettings, tokenProblem, type InboxBatch, type SyncSettings } from './lib/sync';
import { GameSheet } from './ui/GameSheet';
import { BuildsSheet } from './ui/BuildsSheet';
import { ShotsSheet } from './ui/ShotsSheet';
import { whereNext, type Build, type Character } from './lib/build';
import { Ambience } from './ui/Ambience';
import { CharacterScreen } from './screens/CharacterScreen';
import { GuideScreen } from './screens/GuideScreen';
import { TreeScreen } from './screens/TreeScreen';
import { GemsScreen } from './screens/GemsScreen';
import { GearScreen } from './screens/GearScreen';

const TABS = [
  ['character', 'Character'],
  ['guide', 'Guide'],
  ['tree', 'Tree'],
  ['gems', 'Gems'],
  ['gear', 'Gear'],
] as const;
type Tab = (typeof TABS)[number][0];

// #tab or #tab/stage. With no stage, the tree opens on the stage you're in.
const fromHash = (): { tab: Tab; stage: number | null } => {
  const [t, s] = location.hash.replace('#', '').split('/');
  return { tab: (TABS.find(([k]) => k === t)?.[0] ?? 'character') as Tab, stage: s === undefined || s === '' ? null : Number(s) || 0 };
};

const SYNC_WORD: Record<SyncState['kind'], string> = {
  local: 'This device only', syncing: 'Syncing', synced: 'Synced', offline: 'Offline', conflict: 'Changed elsewhere', error: 'Sync failed',
};

const SHORT: Record<SyncState['kind'], string> = {
  local: 'Local', syncing: 'Syncing', synced: 'Synced', offline: 'Offline', conflict: 'Conflict', error: 'Failed',
};

// Which build is open, per device. Switching remounts everything below, so no state leaks between builds.
const ACTIVE = 'poe2.active';
const exists = (id: string) => BUNDLED.some((b) => b.id === id) || !!readCache(id);

export default function App() {
  const [id, setId] = useState(() => { const a = localStorage.getItem(ACTIVE); return a && exists(a) ? a : BUNDLED[0].id; });
  const pick = (next: string) => { localStorage.setItem(ACTIVE, next); history.replaceState(null, '', '#character'); setId(next); };
  return <Main key={id} id={id} onSwitch={pick} />;
}

function Main({ id, onSwitch }: { id: string; onSwitch: (id: string) => void }) {
  const { build, sync, update, refresh, discardLocal } = useBuild(id);
  const [data, setData] = useState<GameData | null>(null);
  const [failed, setFailed] = useState<string | null>(null);
  const [{ tab, stage }, setRoute] = useState(fromHash);
  const [sheet, setSheet] = useState<'sync' | 'edit' | 'shots' | 'game' | 'builds' | null>(null);
  const [inbox, setInbox] = useState<InboxBatch[]>([]);
  const checkInbox = () => { const s = loadSettings(); if (s.token) listInbox(s).then(setInbox, () => {}); };
  useEffect(() => {
    checkInbox();
    const on = () => document.visibilityState === 'visible' && checkInbox();
    document.addEventListener('visibilitychange', on);
    return () => document.removeEventListener('visibilitychange', on);
  }, []);
  const working = inbox.some((b) => !b.files.some((f) => f.name === 'failed.md'));
  useEffect(() => {
    if (!working) return;
    const t = setInterval(() => { checkInbox(); refresh(); }, 15000);
    return () => clearInterval(t);
  }, [working, refresh]);
  useEffect(() => { if (!working) refresh(); }, [working, refresh]); // pick up the result as the batch clears

  useEffect(() => { loadGameData(build.class).then(setData, (e) => setFailed(String(e))); }, [build.class]);
  useEffect(() => {
    const on = () => setRoute(fromHash());
    window.addEventListener('hashchange', on);
    return () => window.removeEventListener('hashchange', on);
  }, []);
  const go = (t: string, s?: number) => { location.hash = s === undefined ? t : `${t}/${s}`; };

  const setOwned = (ids: string[], what: string) => update(what, (b) => { b.character!.passives = ids; return b; });

  return (
    <div className="app">
      <Ambience />
      <header className="top">
        <div className="brand">
          <span className="brand-title">Murkwood</span>
          <button className="brand-sub" onClick={() => setSheet('builds')} aria-label="Switch build">
            <b>{build.title}</b>{' · '}{build.character?.name ?? build.class}<span className="patch"> · patch {build.patch}</span><i className="caret" aria-hidden />
          </button>
        </div>
        <button className="sync" data-k={sync.kind} onClick={() => setSheet('sync')}><i /><span className="long">{SYNC_WORD[sync.kind]}</span><span className="short">{SHORT[sync.kind]}</span></button>
      </header>
      <nav className="nav">
        {TABS.map(([k, label]) => (
          <button key={k} aria-current={tab === k ? 'page' : undefined} onClick={() => go(k)}>{label}</button>
        ))}
      </nav>
      <main className={tab === 'tree' ? 'bleed' : ''}>
        {failed ? <div className="loading">Could not load the tree data. {failed}</div>
          : !data ? <div className="loading">Reading the tree</div>
          : tab === 'character' ? <CharacterScreen data={data} build={build} go={go} onEdit={() => setSheet('edit')} onShots={() => setSheet('shots')} onGame={() => setSheet('game')} inbox={inbox} />
          : tab === 'guide' ? <GuideScreen data={data} build={build} go={go} chooseAsc={(a) => update(`ascendancy ${a ?? 'undecided'}`, (b) => ({ ...b, ascendancy: a }))} onEditPlan={update} />
          : tab === 'tree' ? <TreeScreen data={data} build={build} stage={Math.min(stage ?? whereNext(build, data.tree)?.stage ?? 0, build.stages.length - 1)} setStage={(s) => go('tree', s)} onSetOwned={setOwned} onEditPlan={update} />
          : tab === 'gems' ? <GemsScreen data={data} build={build} />
          : <GearScreen build={build} stage={stage} />}
      </main>
      {sheet === 'builds' && data && <BuildsSheet data={data} current={id} onPick={(n) => { setSheet(null); if (n !== id) onSwitch(n); }} onClose={() => setSheet(null)} />}
      {sheet === 'game' && data && <GameSheet data={data} build={build} onClose={() => setSheet(null)} />}
      {sheet === 'shots' && <ShotsSheet buildId={id} onClose={() => setSheet(null)} onSent={() => { setSheet(null); checkInbox(); }} />}
      {sheet === 'sync' && <SyncSheet sync={sync} onClose={() => setSheet(null)} onSaved={() => { setSheet(null); refresh(); }} onDiscard={discardLocal} />}
      {sheet === 'edit' && build.character && (
        <EditSheet c={build.character} onClose={() => setSheet(null)}
          onSave={(c) => { setSheet(null); update(`character level ${c.level}`, (b: Build) => ({ ...b, character: c })); }} />
      )}
    </div>
  );
}

function Sheet({ title, kind, children, onClose }: { title: string; kind: string; children: React.ReactNode; onClose: () => void }) {
  useEffect(() => {
    const k = (e: KeyboardEvent) => e.key === 'Escape' && onClose();
    window.addEventListener('keydown', k);
    return () => window.removeEventListener('keydown', k);
  }, [onClose]);
  return (
    <div className="sheet-bg" onPointerDown={(e) => e.target === e.currentTarget && onClose()}>
      <div className="sheet" role="dialog" aria-label={title}>
        <div className="tip-head">
          <div className="tip-name">{title}</div>
          <div className="tip-kind">{kind}</div>
          <button className="tip-x" onClick={onClose} aria-label="Close">×</button>
        </div>
        <div className="sheet-body">{children}</div>
      </div>
    </div>
  );
}

function SyncSheet({ sync, onClose, onSaved, onDiscard }: { sync: SyncState; onClose: () => void; onSaved: () => void; onDiscard: () => void }) {
  const [s, set] = useState<SyncSettings>(loadSettings);
  const f = (k: keyof SyncSettings) => ({ value: s[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ ...s, [k]: e.target.value.trim() }) });
  return (
    <Sheet title="Sync" kind={SYNC_WORD[sync.kind]} onClose={onClose}>
      <p>Your build lives in <code>builds/</code> in your GitHub repo. The phone, the PC and Claude all read and write that same file.</p>
      {(sync.kind === 'conflict' || sync.kind === 'error') && <p style={{ color: 'var(--life)' }}>{sync.message}</p>}
      {sync.kind === 'offline' && <p style={{ color: 'var(--life)' }}>Couldn't reach GitHub from this device. Your changes are kept here and sent when it connects.</p>}
      <div className="fgrid three">
        <div className="field"><label>Owner</label><input {...f('owner')} /></div>
        <div className="field"><label>Repo</label><input {...f('repo')} /></div>
        <div className="field"><label>Branch</label><input {...f('branch')} /></div>
      </div>
      <div className="field">
        <label>Access token</label>
        <input {...f('token')} type="password" autoComplete="off" placeholder="Only needed to save changes" />
      </div>
      {tokenProblem(s.token) && <p style={{ color: 'var(--life)' }}>{tokenProblem(s.token)}</p>}
      <p>Make a fine-grained token on GitHub (Settings, Developer settings) for this one repo, with Contents set to read and write. It stays on this device.</p>
      <div className="sheet-acts">
        {sync.kind === 'conflict' && <button className="act quiet" onClick={() => { onDiscard(); onClose(); }}>Use the repo's copy</button>}
        <button className="act" onClick={() => { saveSettings(s); onSaved(); }}>Save</button>
      </div>
    </Sheet>
  );
}

function EditSheet({ c, onSave, onClose }: { c: Character; onSave: (c: Character) => void; onClose: () => void }) {
  const [d, set] = useState<Character>(() => structuredClone(c));
  const num = (get: (x: Character) => number, put: (x: Character, v: number) => void) => ({
    value: get(d), inputMode: 'numeric' as const,
    onChange: (e: React.ChangeEvent<HTMLInputElement>) => { const n = structuredClone(d); put(n, Number(e.target.value.replace(/[^\d-]/g, '')) || 0); set(n); },
  });
  const txt = (k: 'act' | 'zone') => ({ value: d[k], onChange: (e: React.ChangeEvent<HTMLInputElement>) => set({ ...d, [k]: e.target.value }) });
  return (
    <Sheet title={c.name} kind="Update from the game" onClose={onClose}>
      <div className="fgrid three">
        <div className="field"><label>Level</label><input {...num((x) => x.level, (x, v) => (x.level = v))} /></div>
        <div className="field"><label>Act</label><input {...txt('act')} /></div>
        <div className="field"><label>Zone</label><input {...txt('zone')} /></div>
      </div>
      <div className="fgrid">
        <div className="field"><label>Life</label><input {...num((x) => x.stats.life, (x, v) => (x.stats.life = v))} /></div>
        <div className="field"><label>Energy Sh.</label><input {...num((x) => x.stats.es, (x, v) => (x.stats.es = v))} /></div>
        <div className="field"><label>Mana</label><input {...num((x) => x.stats.mana, (x, v) => (x.stats.mana = v))} /></div>
        <div className="field"><label>Spirit</label><input {...num((x) => x.stats.spirit, (x, v) => (x.stats.spirit = v))} /></div>
      </div>
      <div className="fgrid three">
        <div className="field"><label>Str</label><input {...num((x) => x.stats.str, (x, v) => (x.stats.str = v))} /></div>
        <div className="field"><label>Dex</label><input {...num((x) => x.stats.dex, (x, v) => (x.stats.dex = v))} /></div>
        <div className="field"><label>Int</label><input {...num((x) => x.stats.int, (x, v) => (x.stats.int = v))} /></div>
      </div>
      <div className="fgrid">
        {(['fire', 'cold', 'lightning', 'chaos'] as const).map((k) => (
          <div className="field" key={k}><label>{k[0].toUpperCase() + k.slice(1)} res</label><input {...num((x) => x.stats.res[k], (x, v) => (x.stats.res[k] = v))} /></div>
        ))}
      </div>
      <div className="sheet-acts">
        <button className="act quiet" onClick={onClose}>Cancel</button>
        <button className="act" onClick={() => onSave({ ...d, asOf: new Date().toISOString().slice(0, 10) })}>Save</button>
      </div>
    </Sheet>
  );
}
