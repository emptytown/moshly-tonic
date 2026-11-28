import { describe, expect, it } from 'vitest';
import { HUB_ORIGIN, planFromMessage } from '../../src/state/plan';

const parent = {}, other = {};
const msg = (o: Partial<{ origin: string; source: unknown; data: unknown }> = {}) => ({ origin: HUB_ORIGIN, source: parent, data: { type: 'moshly:plan', plan: 'solo' }, ...o });

describe('plan handed over by Browshly', () => {
  it('accepts the hub, from the parent window', () => {
    expect(planFromMessage(msg(), parent)).toBe('solo');
    expect(planFromMessage(msg({ data: { type: 'moshly:plan', plan: 'GOD' } }), parent)).toBe('major');
    expect(planFromMessage(msg({ data: { type: 'moshly:plan', plan: 'platinum' } }), parent)).toBe('free');
  });
  it('ignores other origins, other windows, other messages and a missing parent', () => {
    expect(planFromMessage(msg({ origin: 'https://evil.example' }), parent)).toBeNull();
    expect(planFromMessage(msg({ origin: 'https://moshly.io.evil.example' }), parent)).toBeNull();
    expect(planFromMessage(msg({ source: other }), parent)).toBeNull();
    expect(planFromMessage(msg({ data: { type: 'moshly:theme', plan: 'solo' } }), parent)).toBeNull();
    expect(planFromMessage(msg({ data: 'solo' }), parent)).toBeNull();
    expect(planFromMessage(msg({ data: null }), parent)).toBeNull();
    expect(planFromMessage(msg({ source: undefined }), undefined)).toBeNull();
  });
});
