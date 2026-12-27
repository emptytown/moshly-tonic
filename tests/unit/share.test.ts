import { describe, expect, it, vi } from 'vitest';
import { shareableFile, shareAudio } from '../../src/audio/share';

const take = new Blob(['sound'], { type: 'audio/mp4;codecs=mp4a.40.2' });
const NAME = 'Recording 2026-12-27 02.10.m4a';

describe('sharing a recording', () => {
  it('keeps the bytes and the name, with a plain MIME type', async () => {
    const f = shareableFile(take, NAME);
    expect(f.name).toBe(NAME);
    expect(f.type).toBe('audio/mp4');
    expect(await f.text()).toBe('sound');
  });
  it('opens the share sheet with the file, and downloads nothing', async () => {
    const share = vi.fn(async (_: ShareData) => {}), save = vi.fn();
    expect(await shareAudio(take, NAME, { share, canShare: () => true }, save)).toBe('shared');
    expect(share.mock.calls[0][0].files![0].name).toBe(NAME);
    expect(save).not.toHaveBeenCalled();
  });
  it('treats closing the share sheet as a choice', async () => {
    const save = vi.fn();
    const share = async () => { throw new DOMException('closed', 'AbortError'); };
    expect(await shareAudio(take, NAME, { share, canShare: () => true }, save)).toBe('cancelled');
    expect(save).not.toHaveBeenCalled();
  });
  it('downloads when files cannot be shared, or sharing is refused', async () => {
    const save = vi.fn();
    const refused = async () => { throw new DOMException('no', 'NotAllowedError'); };
    expect(await shareAudio(take, NAME, {}, save)).toBe('downloaded');
    expect(await shareAudio(take, NAME, { share: refused, canShare: () => false }, save)).toBe('downloaded');
    expect(await shareAudio(take, NAME, { share: refused, canShare: () => true }, save)).toBe('downloaded');
    expect(save).toHaveBeenCalledTimes(3);
  });
});
