import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { canUseComplicated, getPlan, normalisePlan, PLAN_ORDER, signInWithToken, USER_KEY } from '../../src/state/plan';

function memoryStorage() {
  const m = new Map<string, string>();
  return { getItem: (k: string) => m.get(k) ?? null, setItem: (k: string, v: string) => void m.set(k, v), removeItem: (k: string) => void m.delete(k) };
}
const reply = (status: number, body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status })) as unknown as typeof fetch;

beforeEach(() => { vi.stubGlobal('localStorage', memoryStorage()); vi.stubGlobal('location', { hostname: 'tonic.moshly.io', search: '' }); });
afterEach(() => vi.unstubAllGlobals());

describe('sign-in from Browshly (SSO verify, like Days)', () => {
  it('trades the token at moshly.io and keeps the plan', async () => {
    const f = reply(200, { success: true, app: 'tonic', user: { id: 42, email: 'x@y', plan: 'solo' } });
    expect(getPlan()).toBe('free');
    expect(await signInWithToken('t-1', f)).toEqual({ id: '42', plan: 'solo' });
    expect(f).toHaveBeenCalledWith('https://moshly.io/api/auth/sso/verify', expect.objectContaining({ method: 'POST', body: JSON.stringify({ token: 't-1' }) }));
    expect(JSON.parse(localStorage.getItem(USER_KEY)!)).toEqual({ id: '42', plan: 'solo' });
    expect(getPlan()).toBe('solo');
  });
  it('stays free on a missing, used or expired token, or when the hub is down', async () => {
    expect(await signInWithToken(null, reply(200, {}))).toBeNull();
    expect(await signInWithToken('t', reply(401, { error: 'invalid_token' }))).toBeNull();
    expect(await signInWithToken('t', reply(200, { success: false }))).toBeNull();
    expect(await signInWithToken('t', reply(200, { success: true, app: 'days', user: { id: 1, plan: 'major' } }))).toBeNull();
    expect(await signInWithToken('t', vi.fn(async () => { throw new Error('offline'); }) as unknown as typeof fetch)).toBeNull();
    expect(getPlan()).toBe('free');
  });
  it('?plan= only on previews and localhost', () => {
    localStorage.setItem(USER_KEY, JSON.stringify({ id: '1', plan: 'free' }));
    vi.stubGlobal('location', { hostname: 'tonic.moshly.io', search: '?plan=major' });
    expect(getPlan()).toBe('free');
    vi.stubGlobal('location', { hostname: 'moshly-tonic.pages.dev', search: '?plan=major' });
    expect(getPlan()).toBe('major');
  });
});

describe('looks by plan', () => {
  it('Simplified on free, Complicated on every paid plan', () => {
    expect(canUseComplicated('free')).toBe(false);
    for (const p of PLAN_ORDER.filter((p) => p !== 'free')) expect(canUseComplicated(p)).toBe(true);
    expect(canUseComplicated(normalisePlan('god'))).toBe(true);
    expect(canUseComplicated(normalisePlan('semi_god'))).toBe(true);
    expect(normalisePlan('platinum')).toBe('free');
  });
});

describe('sign-in is required', () => {
  it('refuses a token the hub issued for no app or another app', async () => {
    const reply = (body: unknown) => vi.fn(async () => new Response(JSON.stringify(body), { status: 200 })) as unknown as typeof fetch;
    expect(await signInWithToken('t', reply({ success: true, user: { id: 1 } }))).toBeNull();
    expect(await signInWithToken('t', reply({ success: true, app: null, user: { id: 1 } }))).toBeNull();
    expect(await signInWithToken('t', reply({ success: true, app: 'fifthsense', user: { id: 1 } }))).toBeNull();
  });

  it('needs a signed-in user except on localhost and previews', async () => {
    const { signInNeeded } = await import('../../src/state/plan');
    localStorage.removeItem(USER_KEY);
    vi.stubGlobal('location', new URL('https://tonic.moshly.io/'));
    expect(signInNeeded()).toBe(true);
    localStorage.setItem(USER_KEY, JSON.stringify({ id: '1', plan: 'free' }));
    expect(signInNeeded()).toBe(false);
    localStorage.removeItem(USER_KEY);
    vi.stubGlobal('location', new URL('https://abc.moshly-tonic.pages.dev/'));
    expect(signInNeeded()).toBe(false);
    vi.unstubAllGlobals();
  });
});
