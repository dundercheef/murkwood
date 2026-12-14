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

/** GitHub answered, but said no. Unlike a network failure, this is not "offline". */
export class SyncError extends Error {
  constructor(readonly status: number, message: string) { super(message); }
}

export const explain = (status: number, s: SyncSettings) =>
  status === 401 ? 'GitHub did not accept the token. It may be mistyped or expired; paste it again.'
  : status === 403 ? 'The token can\'t read this repo. Give it access to ' + s.repo + ' with Contents: Read and write.'
  : status === 404 ? `GitHub can't see ${s.owner}/${s.repo} with this token. Check the owner and repo names and that the token includes this repo.`
  : `GitHub answered ${status}.`;

export async function pull(s: SyncSettings, id: string): Promise<{ build: Build; sha: string }> {
  const r = await api(s, `contents/builds/${id}.json?ref=${encodeURIComponent(s.branch)}`);
  if (!r.ok) throw new SyncError(r.status, explain(r.status, s));
  const j = await r.json();
  return { build: JSON.parse(unb64(j.content)), sha: j.sha };
}

/** Full GitHub tokens: fine-grained are 93 chars, classic 40. A shorter paste was cut off. */
export function tokenProblem(t: string): string | null {
  if (!t) return null;
  if (/^github_pat_/.test(t)) return t.length < 93 ? `This token is ${t.length} characters; a full one is 93. It was cut off when copied.` : null;
  if (/^gh[pousr]_/.test(t)) return t.length < 40 ? `This token is ${t.length} characters; a full one is 40. It was cut off when copied.` : null;
  return 'This doesn\'t look like a GitHub token. They start with github_pat_.';
}

export interface InboxBatch { name: string; files: { name: string; path: string; sha: string }[] }

/** Screenshot batches waiting in inbox/<batch>/ for the agent to read. */
export async function listInbox(s: SyncSettings): Promise<InboxBatch[]> {
  const r = await api(s, `contents/inbox?ref=${encodeURIComponent(s.branch)}`);
  if (r.status === 404) return [];
  if (!r.ok) throw new SyncError(r.status, explain(r.status, s));
  const dirs = (await r.json() as { name: string; type: string }[]).filter((d) => d.type === 'dir');
  return Promise.all(dirs.map(async (d) => {
    const rr = await api(s, `contents/inbox/${d.name}?ref=${encodeURIComponent(s.branch)}`);
    const files = rr.ok ? (await rr.json() as { name: string; path: string; sha: string }[]) : [];
    return { name: d.name, files: files.map(({ name, path, sha }) => ({ name, path, sha })) };
  }));
}

/** Create one file (base64 content) with its own commit. */
export async function putFile(s: SyncSettings, path: string, base64: string, message: string): Promise<void> {
  const r = await api(s, `contents/${path}`, { method: 'PUT', body: JSON.stringify({ message, content: base64, branch: s.branch }) });
  if (!r.ok) throw new SyncError(r.status, explain(r.status, s));
}
export const textB64 = (t: string) => b64(t);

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
  return { ok: false, conflict, message: conflict ? 'Changed elsewhere since you opened it.' : explain(r.status, s) };
}
