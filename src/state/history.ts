/**
 * Scan history, on this device only (IndexedDB; nothing leaves the browser, no account). Each scan keeps its results and slots;
 * the newest few also keep the audio exactly as it was loaded (the file or the recording), so RECOVER can bring the waveform back.
 * The browser may evict stored data under storage pressure: a scan whose audio is gone still has its results.
 */
import type { AnalysisResult } from '@emptytown/mcore/music';
import type { Region, Slot } from './slots';

export interface ScanEntry { label: string; region: Region; result: AnalysisResult }
export interface Scan { id: string; at: number; fileName: string; duration: number; fingerprint: string; slots: Slot[]; entries: ScanEntry[]; audioType?: string }

/** Keep this many scans, and the audio of the newest this many. */
export const KEEP_SCANS = 20;
export const KEEP_AUDIO = 5;

/** The two object stores, as a minimal key-value interface (IndexedDB in the app, a Map in tests). */
export interface Store<T> { get(id: string): Promise<T | undefined>; put(id: string, v: T): Promise<void>; delete(id: string): Promise<void>; all(): Promise<T[]> }
export interface HistoryDb { scans: Store<Scan>; audio: Store<Blob> }

export function memoryDb(): HistoryDb {
  const mk = <T,>(): Store<T> => { const m = new Map<string, T>(); return { get: async (k) => m.get(k), put: async (k, v) => void m.set(k, v), delete: async (k) => void m.delete(k), all: async () => [...m.values()] }; };
  return { scans: mk<Scan>(), audio: mk<Blob>() };
}

/** Audio as bytes: what is stored when a browser refuses to put a Blob in IndexedDB (Safari does in some contexts). */
interface AudioBytes { type: string; bytes: ArrayBuffer }
export function audioStore(raw: Store<Blob | AudioBytes>): Store<Blob> {
  const blob = (v: Blob | AudioBytes) => (v instanceof Blob ? v : new Blob([v.bytes], { type: v.type }));
  return {
    get: async (id) => { const v = await raw.get(id); return v && blob(v); },
    put: async (id, v) => {
      try { await raw.put(id, v); }
      catch { await raw.put(id, { type: v.type, bytes: await v.arrayBuffer() }); }
    },
    delete: (id) => raw.delete(id),
    all: async () => (await raw.all()).map(blob),
  };
}

/** Safari can leave an open request unanswered: give up after this long instead of waiting forever. */
const OPEN_WAIT_MS = 5000;

/** The browser's IndexedDB as a HistoryDb, or null where storage is blocked (private mode, disabled site data). */
export async function openIndexedDb(name = 'tonic'): Promise<HistoryDb | null> {
  try {
    if (typeof indexedDB === 'undefined') return null;
    const db = await new Promise<IDBDatabase>((resolve, reject) => {
      const req = indexedDB.open(name, 1);
      req.onupgradeneeded = () => { const d = req.result; if (!d.objectStoreNames.contains('scans')) d.createObjectStore('scans'); if (!d.objectStoreNames.contains('audio')) d.createObjectStore('audio'); };
      setTimeout(() => reject(new Error('IndexedDB did not answer')), OPEN_WAIT_MS);
      req.onsuccess = () => resolve(req.result); req.onerror = () => reject(req.error);
    });
    const p = <T,>(r: IDBRequest<T>) => new Promise<T>((resolve, reject) => { r.onsuccess = () => resolve(r.result); r.onerror = () => reject(r.error); });
    const store = <T,>(s: string): Store<T> => ({
      get: (k) => p(db.transaction(s).objectStore(s).get(k)) as Promise<T | undefined>,
      put: async (k, v) => { await p(db.transaction(s, 'readwrite').objectStore(s).put(v, k)); },
      delete: async (k) => { await p(db.transaction(s, 'readwrite').objectStore(s).delete(k)); },
      all: () => p(db.transaction(s).objectStore(s).getAll()) as Promise<T[]>,
    });
    void navigator.storage?.persist?.().catch(() => false);
    return { scans: store<Scan>('scans'), audio: audioStore(store<Blob | AudioBytes>('audio')) };
  } catch { return null; }
}

/** Newest first. */
export async function listScans(db: HistoryDb): Promise<Scan[]> {
  return (await db.scans.all()).sort((a, b) => b.at - a.at);
}

/** Saves (or updates) a scan; the audio blob is stored once, when given. Then keeps only KEEP_SCANS scans and KEEP_AUDIO audios. False when the audio given could not be stored. */
export async function saveScan(db: HistoryDb, scan: Scan, audio?: Blob | null): Promise<boolean> {
  let stored = true;
  if (audio) {
    try { await db.audio.put(scan.id, audio); scan = { ...scan, audioType: audio.type }; }
    catch { stored = false; /* no room for the audio (storage quota): the results are still worth keeping */ }
  }
  await db.scans.put(scan.id, scan);
  await pruneScans(db);
  return stored;
}

export async function pruneScans(db: HistoryDb): Promise<void> {
  const all = await listScans(db);
  for (const [i, s] of all.entries()) {
    if (i >= KEEP_SCANS) { await db.scans.delete(s.id); await db.audio.delete(s.id); }
    else if (i >= KEEP_AUDIO) await db.audio.delete(s.id);
  }
}

/** The scan and its audio, or audio null when it was not kept or the browser evicted it. */
export async function loadScan(db: HistoryDb, id: string): Promise<{ scan: Scan; audio: Blob | null } | null> {
  const scan = await db.scans.get(id);
  if (!scan) return null;
  return { scan, audio: (await db.audio.get(id)) ?? null };
}
