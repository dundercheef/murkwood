// Phone <-> PC sync through the GitHub repo itself: builds/<id>.json is the database.
// The agent edits the same files with git, so everything has one history.
import type { Build } from './build';

export interface SyncSettings { owner: string; repo: string; branch: string; token: string }

const KEY = 'poe2.sync';
const DEFAULTS: SyncSettings = {
  owner: import.meta.env.VITE_REPO_OWNER ?? 'dundercheef',
  repo: import.meta.env.VITE_REPO_NAME ?? 'poe2-build-app',
  branch: 'main',
  token: '',
};

export const loadSettings = (): SyncSettings => ({ ...DEFAULTS, ...JSON.parse(localStorage.getItem(KEY) ?? '{}') });
export const saveSettings = (s: SyncSettings) => localStorage.setItem(KEY, JSON.stringify(s));

interface Cached { build: Build; sha: string | null; dirty: boolean }
const cacheKey = (id: string) => `poe2.build.${id}`;
export const readCache = (id: string): Cached | null => JSON.parse(localStorage.getItem(cacheKey(id)) ?? 'null');
export const writeCache = (id: string, c: Cached) => localStorage.setItem(cacheKey(id), JSON.stringify(c));

const b64 = (s: string) => {
  const bytes = new TextEncoder().encode(s);
  let bin = '';
  for (let i = 0; i < bytes.length; i += 0x8000) bin += String.fromCharCode(...bytes.subarray(i, i + 0x8000));
  return btoa(bin);
};
const unb64 = (s: string) => new TextDecoder().decode(Uint8Array.from(atob(s.replace(/\n/g, '')), (c) => c.charCodeAt(0)));

const api = (s: SyncSettings, path: string, init: RequestInit = {}) =>
  fetch(`https://api.github.com/repos/${s.owner}/${s.repo}/${path}`, {
    ...init,
    cache: 'no-store',
    headers: {
      Accept: 'application/vnd.github+json',
      ...(s.token ? { Authorization: `Bearer ${s.token}` } : {}),
      ...(init.body ? { 'Content-Type': 'application/json' } : {}),
    },
  });

export async function pull(s: SyncSettings, id: string): Promise<{ build: Build; sha: string }> {
  const r = await api(s, `contents/builds/${id}.json?ref=${encodeURIComponent(s.branch)}`);
  if (!r.ok) throw new Error(`GitHub said ${r.status} reading builds/${id}.json`);
  const j = await r.json();
  return { build: JSON.parse(unb64(j.content)), sha: j.sha };
}

export type PushResult = { ok: true; sha: string } | { ok: false; conflict: boolean; message: string };

export async function push(s: SyncSettings, b: Build, sha: string | null, what: string): Promise<PushResult> {
  if (!s.token) return { ok: false, conflict: false, message: 'No token: changes are kept on this device only.' };
  const r = await api(s, `contents/builds/${b.id}.json`, {
    method: 'PUT',
    body: JSON.stringify({
      message: `app: ${what}`,
      content: b64(JSON.stringify(b, null, 2) + '\n'),
      branch: s.branch,
      ...(sha ? { sha } : {}),
    }),
  });
  if (r.ok) return { ok: true, sha: (await r.json()).content.sha };
  const conflict = r.status === 409 || r.status === 422;
  return { ok: false, conflict, message: conflict ? 'Changed elsewhere since you opened it.' : `GitHub said ${r.status}.` };
}
