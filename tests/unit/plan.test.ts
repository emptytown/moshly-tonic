import { describe, expect, it } from 'vitest';
import { canUseComplicated, normalisePlan, planAtLeast } from '../../src/state/plan';

describe('plans', () => {
  it('normalises the Moshly plan names and treats god tiers as major', () => {
    expect(normalisePlan('solo')).toBe('solo'); expect(normalisePlan('god')).toBe('major'); expect(normalisePlan('semi_god')).toBe('major');
    expect(normalisePlan('nonsense')).toBe('free'); expect(normalisePlan(undefined)).toBe('free');
  });
  it('orders free < solo < collective < business < major', () => {
    expect(planAtLeast('solo', 'free')).toBe(true); expect(planAtLeast('free', 'solo')).toBe(false);
    expect(planAtLeast('business', 'collective')).toBe(true); expect(planAtLeast('collective', 'business')).toBe(false);
  });
  it('the Complicated look needs Solo or above', () => {
    expect(canUseComplicated('free')).toBe(false);
    for (const p of ['solo', 'collective', 'business', 'major'] as const) expect(canUseComplicated(p)).toBe(true);
  });
});
