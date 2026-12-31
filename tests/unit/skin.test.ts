import { describe, expect, it } from 'vitest';
import { pickSkin } from '../../src/lib/skin';

describe('pickSkin: Tonic follows the Moshly family choice', () => {
  it('takes the shared cookie first (hub on Neo Brut, no URL hint)', () => {
    expect(pickSkin('', 'neo', 'dark')).toEqual({ skin: 'neo', light: false });
    expect(pickSkin('', 'legacy', null)).toEqual({ skin: 'legacy', light: false });
  });
  it('the cookie beats an old ?skin= in the launch URL', () => {
    expect(pickSkin('?skin=legacy&theme=dark', 'neo', 'light')).toEqual({ skin: 'neo', light: true });
  });
  it('without a cookie: the URL, then Neo Brut night like the rest of Moshly', () => {
    expect(pickSkin('?skin=legacy', null, null).skin).toBe('legacy');
    expect(pickSkin('?theme=light', null, null)).toEqual({ skin: 'neo', light: true });
    expect(pickSkin('', null, null)).toEqual({ skin: 'neo', light: false });
  });
});
