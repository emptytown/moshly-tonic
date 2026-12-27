import { describe, expect, it } from 'vitest';
import { audioStore, KEEP_AUDIO, KEEP_SCANS, listScans, loadScan, memoryDb, saveScan, type Scan } from '../../src/state/history';

const scan = (i: number): Scan => ({ id: `s${i}`, at: 1000 + i, fileName: `f${i}.wav`, duration: 60, fingerprint: `fp${i}`, slots: [], entries: [] });

describe('scan history on the device', () => {
  it('lists newest first, keeps the audio of the newest few and drops the oldest scans', async () => {
    const db = memoryDb();
    for (let i = 0; i < KEEP_SCANS + 3; i++) await saveScan(db, scan(i), new Blob([`a${i}`], { type: 'audio/wav' }));
    const all = await listScans(db);
    expect(all).toHaveLength(KEEP_SCANS);
    expect(all[0].id).toBe(`s${KEEP_SCANS + 2}`);
    const newest = await loadScan(db, all[0].id), older = await loadScan(db, all[KEEP_AUDIO].id);
    expect(newest!.audio).not.toBeNull();
    expect(older!.audio).toBeNull(); // results only: the audio was let go
    expect(older!.scan.fileName).toBe(all[KEEP_AUDIO].fileName);
    expect(await loadScan(db, 's0')).toBeNull();
  });
  it('keeps the results when the audio does not fit', async () => {
    const db = memoryDb();
    db.audio.put = async () => { throw new DOMException('full', 'QuotaExceededError'); };
    expect(await saveScan(db, scan(1), new Blob(['x'], { type: 'audio/mpeg' }))).toBe(false); // the app then says so
    const r = await loadScan(db, 's1');
    expect(r!.scan.fileName).toBe('f1.wav');
    expect(r!.audio).toBeNull();
  });
  it('updates a scan in place and keeps its audio when saved again without it', async () => {
    const db = memoryDb();
    await saveScan(db, scan(1), new Blob(['x'], { type: 'audio/mpeg' }));
    await saveScan(db, { ...scan(1), at: 5000, slots: [{ id: 'a', name: 'Selection 1', start: 1, end: 5 }] });
    const r = await loadScan(db, 's1');
    expect(r!.scan.slots).toHaveLength(1);
    expect(r!.audio).not.toBeNull();
  });
  it('stores bytes where the browser refuses a Blob, and gives a Blob back', async () => {
    const raw = new Map<string, unknown>();
    const store = audioStore({
      get: async (k) => raw.get(k) as Blob | undefined, delete: async (k) => void raw.delete(k), all: async () => [...raw.values()] as Blob[],
      put: async (k, v) => { if (v instanceof Blob) throw new DOMException('no blobs', 'UnknownError'); raw.set(k, v); },
    });
    await store.put('a', new Blob(['sound'], { type: 'audio/mp4' }));
    const back = await store.get('a');
    expect(back!.type).toBe('audio/mp4');
    expect(await back!.text()).toBe('sound');
    expect(await store.get('b')).toBeUndefined();
  });
});
