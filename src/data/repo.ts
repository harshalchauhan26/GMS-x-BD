import type { AppSchema } from '../config/schema';
import type { AppData } from './types';

/**
 * Storage boundary. Components never touch localStorage; swap this object for a
 * Supabase (or other) implementation and nothing else changes. Each workspace has its own schema and data.
 */
export interface Repo {
  loadSchema(ws: string): Promise<AppSchema | null>;
  saveSchema(ws: string, s: AppSchema): Promise<void>;
  loadData(ws: string): Promise<AppData | null>;
  saveData(ws: string, d: AppData): Promise<void>;
}

// the first workspace keeps the original keys so earlier saved data still loads
const key = (base: string, ws: string) => (ws === 'w1' ? base : `${base}.${ws}`);
const K = { schema: 'bd.schema.v1', data: 'bd.data.v2' };

/** What went wrong with storage, for the banner. Immutable snapshots so React can subscribe. */
export interface StorageState { failed: boolean; corrupt: string[] }
let state: StorageState = { failed: false, corrupt: [] };
const listeners = new Set<() => void>();
const update = (p: Partial<StorageState>) => { state = { ...state, ...p }; listeners.forEach(l => l()); };
export const getStorageState = () => state;
export const subscribeStorage = (cb: () => void) => { listeners.add(cb); return () => { listeners.delete(cb); }; };
export const dismissStorage = () => update({ failed: false, corrupt: [] });

function read<T>(k: string): T | null {
  let raw: string | null = null;
  try { raw = localStorage.getItem(k); } catch { return null; }
  if (!raw) return null;
  try { return JSON.parse(raw) as T; } catch {
    // never overwrite unreadable data silently: keep a copy first
    try { localStorage.setItem(k + '.corrupt', raw); } catch { /* nothing more we can do */ }
    update({ corrupt: [...state.corrupt, k + '.corrupt'] });
    return null;
  }
}
function write(k: string, v: unknown) {
  try { localStorage.setItem(k, JSON.stringify(v)); } catch { update({ failed: true }); } // data stays in memory
}

// ---- the data itself lives in IndexedDB: gigabytes of room, where localStorage stops at about 5 million characters
// (a few hundred call transcripts). Settings stay in localStorage. Without IndexedDB (tests, very old browsers) it falls back.
const hasIdb = typeof indexedDB !== 'undefined';
let dbp: Promise<IDBDatabase> | null = null;
const idb = () => (dbp ??= new Promise<IDBDatabase>((res, rej) => {
  const r = indexedDB.open('bd-dashboard', 1);
  r.onupgradeneeded = () => r.result.createObjectStore('kv');
  r.onsuccess = () => res(r.result); r.onerror = () => rej(r.error);
}));
function idbDo<T>(mode: IDBTransactionMode, f: (st: IDBObjectStore) => IDBRequest<T>): Promise<T> {
  return idb().then(db => new Promise<T>((res, rej) => {
    const t = db.transaction('kv', mode), q = f(t.objectStore('kv'));
    t.oncomplete = () => res(q.result); t.onerror = () => rej(t.error); t.onabort = () => rej(t.error);
  }));
}
// writes are coalesced (a burst of edits = one write) and flushed when the page is hidden or closed
const pending = new Map<string, unknown>();
let flushTimer: ReturnType<typeof setTimeout> | null = null;
function flushData() {
  flushTimer = null;
  for (const [k, v] of pending) { pending.delete(k); idbDo('readwrite', st => st.put(v, k)).catch(() => update({ failed: true })); }
}
if (typeof window !== 'undefined') {
  window.addEventListener('pagehide', flushData);
  document.addEventListener('visibilitychange', () => { if (document.visibilityState === 'hidden') flushData(); });
}
async function loadBig<T>(k: string): Promise<T | null> {
  if (!hasIdb) return read<T>(k);
  try {
    const v = await idbDo<unknown>('readonly', st => st.get(k));
    if (v != null) return v as T;
    // first load after the move: bring the old localStorage copy over, then free that space
    const legacy = read<T>(k);
    if (legacy) { await idbDo('readwrite', st => st.put(legacy, k)); try { localStorage.removeItem(k); } catch { /* ignore */ } }
    return legacy;
  } catch { return read<T>(k); }
}
function saveBig(k: string, v: unknown) {
  if (!hasIdb) return write(k, v);
  pending.set(k, v);
  if (!flushTimer) flushTimer = setTimeout(flushData, 200);
}

export const localRepo: Repo = {
  loadSchema: async (ws) => read<AppSchema>(key(K.schema, ws)),
  saveSchema: async (ws, s) => write(key(K.schema, ws), s),
  loadData: async (ws) => loadBig<AppData>(key(K.data, ws)),
  saveData: async (ws, d) => saveBig(key(K.data, ws), d),
};

// ---- backups: everything this browser holds, as one file the person keeps
export interface Backup { app: 'bd-dashboard'; version: 1; savedAt: string; workspaces: unknown; companies: unknown; data: Record<string, AppData | null>; schema: Record<string, AppSchema | null> }
export async function makeBackup(workspaces: { id: string }[], companies: unknown): Promise<Backup> {
  flushData();
  const data: Backup['data'] = {}, schema: Backup['schema'] = {};
  for (const w of workspaces) { data[w.id] = await localRepo.loadData(w.id); schema[w.id] = await localRepo.loadSchema(w.id); }
  return { app: 'bd-dashboard', version: 1, savedAt: new Date().toISOString(), workspaces, companies, data, schema };
}
/** Restore a backup file: this app's format, or a raw copy of the browser's storage. Returns the workspaces restored. */
export async function restoreBackup(raw: unknown): Promise<number> {
  const b = raw as Partial<Backup> & { localStorage?: Record<string, string> };
  if (b?.app === 'bd-dashboard' && b.data) {
    for (const [ws, d] of Object.entries(b.data)) if (d) { pending.set(key(K.data, ws), d); if (!hasIdb) write(key(K.data, ws), d); }
    for (const [ws, sc] of Object.entries(b.schema ?? {})) if (sc) write(key(K.schema, ws), sc);
    if (b.workspaces) write('bd.workspaces', b.workspaces);
    if (b.companies) write('bd.companies', b.companies);
    flushData();
    await new Promise(r => setTimeout(r, 300));
    return Object.keys(b.data).length;
  }
  if (b?.localStorage && typeof b.localStorage === 'object') {
    let n = 0;
    for (const [k, v] of Object.entries(b.localStorage)) {
      if (!k.startsWith('bd.')) continue;
      if (k.startsWith(K.data)) { pending.set(k, JSON.parse(v)); n++; } else try { localStorage.setItem(k, v); } catch { /* full */ }
    }
    flushData();
    await new Promise(r => setTimeout(r, 300));
    return n;
  }
  throw new Error('That file is not a dashboard backup.');
}

/** The active storage. Local (this browser) by default; team mode swaps in the Supabase repo after sign-in. */
export let repo: Repo = localRepo;
export const setRepo = (r: Repo) => { repo = r; };
