import { useCallback, useEffect, useRef, useState } from 'react';
import type { Build } from './build';
import { loadSettings, pull, push, readCache, writeCache, SyncError } from './sync';

// Builds shipped with the app (the repo's builds/ folder at deploy time).
const bundled = import.meta.glob('../../builds/*.json', { eager: true, import: 'default' }) as Record<string, Build>;
export const BUNDLED: Build[] = Object.values(bundled);

export type SyncState =
  | { kind: 'local' }            // no token: device only
  | { kind: 'syncing' }
  | { kind: 'synced'; at: string }
  | { kind: 'offline'; pending: boolean }
  | { kind: 'conflict'; message: string }
  | { kind: 'error'; message: string };

const newer = (a: Build, b: Build) => a.updatedAt > b.updatedAt;

export function useBuild(id: string) {
  const start = (): { build: Build; sha: string | null; dirty: boolean } => {
    // a build shipped with the app, or one made on a device (App only opens ids that exist here)
    const shipped = BUNDLED.find((b) => b.id === id);
    const c = readCache(id);
    if (!shipped) return c ?? { build: BUNDLED[0], sha: null, dirty: false };
    return c && (c.dirty || newer(c.build, shipped)) ? c : { build: shipped, sha: null, dirty: false };
  };
  const [state, setState] = useState(start);
  const [sync, setSync] = useState<SyncState>({ kind: loadSettings().token ? 'syncing' : 'local' });
  const ref = useRef(state);
  ref.current = state;

  // one refresh at a time: several callers (open, focus, online, the screenshot poll) can fire together,
  // and overlapping ones would create a new build twice or race their pushes into false conflicts
  const inflight = useRef<Promise<void> | null>(null);
  const refresh = useCallback(() => {
    if (!inflight.current) inflight.current = refreshOnce().finally(() => { inflight.current = null; });
    return inflight.current;
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [id]);

  const refreshOnce = async () => {
    const s = loadSettings();
    setSync({ kind: 'syncing' });
    try {
      const remote = await pull(s, id);
      const cur = ref.current;
      if (cur.dirty && s.token) {
        // local edits waiting: push them on top of the remote copy if nothing changed there meanwhile
        const res = await push(s, cur.build, cur.sha ?? remote.sha, 'sync offline changes');
        if (res.ok) { const next = { build: cur.build, sha: res.sha, dirty: false }; writeCache(id, next); setState(next); setSync({ kind: 'synced', at: new Date().toISOString() }); }
        else setSync(res.conflict ? { kind: 'conflict', message: res.message } : { kind: 'error', message: res.message });
        return;
      }
      if (!cur.dirty) {
        const next = { build: remote.build, sha: remote.sha, dirty: false };
        writeCache(id, next);
        setState(next);
      }
      setSync(s.token ? { kind: 'synced', at: new Date().toISOString() } : { kind: 'local' });
    } catch (e) {
      // a build made on this device that GitHub hasn't seen yet: create it
      if (s.token && e instanceof SyncError && e.status === 404 && ref.current.build.id === id) {
        const cur = ref.current;
        const res = await push(s, cur.build, null, `new build ${cur.build.title}`).catch(() => null);
        if (res?.ok) { const next = { build: cur.build, sha: res.sha, dirty: false }; writeCache(id, next); setState(next); setSync({ kind: 'synced', at: new Date().toISOString() }); return; }
      }
      // no token: there is nothing to sync, so an unreachable repo is not "offline"
      if (!s.token) setSync({ kind: 'local' });
      else if (e instanceof SyncError) setSync({ kind: 'error', message: e.message });
      else setSync({ kind: 'offline', pending: ref.current.dirty });
    }
  };

  useEffect(() => {
    refresh();
    const onFocus = () => document.visibilityState === 'visible' && refresh();
    document.addEventListener('visibilitychange', onFocus);
    window.addEventListener('online', refresh);
    return () => { document.removeEventListener('visibilitychange', onFocus); window.removeEventListener('online', refresh); };
  }, [refresh]);

  const update = useCallback(async (what: string, fn: (b: Build) => Build) => {
    const b = fn(structuredClone(ref.current.build));
    b.updatedAt = new Date().toISOString();
    b.updatedBy = 'app';
    const local = { build: b, sha: ref.current.sha, dirty: true };
    writeCache(id, local);
    setState(local);
    const s = loadSettings();
    if (!s.token) { setSync({ kind: 'local' }); return; }
    setSync({ kind: 'syncing' });
    try {
      const res = await push(s, b, local.sha, what);
      if (res.ok) {
        const done = { build: b, sha: res.sha, dirty: false };
        writeCache(id, done);
        setState(done);
        setSync({ kind: 'synced', at: new Date().toISOString() });
      } else setSync(res.conflict ? { kind: 'conflict', message: res.message } : { kind: 'error', message: res.message });
    } catch {
      setSync({ kind: 'offline', pending: true });
    }
  }, [id]);

  /** Drop local edits and take the repo's copy. */
  const discardLocal = useCallback(async () => {
    const cur = ref.current;
    const clean = { ...cur, dirty: false };
    writeCache(id, clean);
    ref.current = clean;
    setState(clean);
    await refresh();
  }, [id, refresh]);

  return { build: state.build, dirty: state.dirty, sync, update, refresh, discardLocal };
}
