import { describe, expect, it } from 'vitest';
import { pickSkin } from '../../src/lib/skin';

describe('pickSkin: Tonic follows the Moshly family choice', () => {
  it('takes the shared cookie first (hub on Neo Brut, no URL hint)', () => {
    expect(pickSkin('', 'neo', 'dark', true)).toEqual({ skin: 'neo', light: false });
    expect(pickSkin('', 'legacy', null, false)).toEqual({ skin: 'legacy', light: false });
  });
  it('the cookie beats an old ?skin= in the launch URL', () => {
    expect(pickSkin('?skin=legacy&theme=dark', 'neo', 'light', false)).toEqual({ skin: 'neo', light: true });
  });
  it('without a cookie: the URL, then Neo Brut in the system appearance', () => {
    expect(pickSkin('?skin=legacy', null, null, true).skin).toBe('legacy');
    expect(pickSkin('?theme=dark', null, null, true)).toEqual({ skin: 'neo', light: false });
    expect(pickSkin('', null, null, true)).toEqual({ skin: 'neo', light: true });
  });
});
