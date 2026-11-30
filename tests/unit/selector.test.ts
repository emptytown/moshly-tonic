import { describe, expect, it } from 'vitest';
import { createDeadZone, gripRadius, pickGrip } from '../../src/ui/Waveform';

describe('selection grips (touch-friendly)', () => {
  it('grabs the nearer edge within the grip radius, and a finger gets a much bigger radius than a mouse', () => {
    expect(gripRadius('touch')).toBeGreaterThanOrEqual(24);
    expect(pickGrip(305, 100, 300, 'touch')).toBe('end');
    expect(pickGrip(95, 100, 300, 'touch')).toBe('start');
    expect(pickGrip(290, 100, 300, 'touch')).toBe('end');
    expect(pickGrip(320, 100, 300, 'mouse')).toBe('end'); // just outside: still the end, not a new selection
  });
  it('missing the end handle by a finger-width keeps the selection: it grabs the end instead of starting a new one', () => {
    expect(pickGrip(340, 100, 300, 'touch')).toBe('end'); // 40 px outside
    expect(pickGrip(400, 100, 300, 'mouse')).toBe('create'); // a mouse clearly away starts a new one
  });
  it('a finger never loses the selection: outside it drives the nearer handle, inside it moves the selection', () => {
    expect(pickGrip(400, 100, 300, 'touch')).toBe('end');
    expect(pickGrip(20, 100, 300, 'touch')).toBe('start');
    expect(pickGrip(180, 100, 300, 'touch')).toBe('move');
    expect(pickGrip(250, 100, 300, 'pen')).toBe('move');
  });
  it('inside a narrow selection a finger still moves it; only the handle lines move an edge', () => {
    expect(pickGrip(130, 100, 160, 'touch')).toBe('move'); // 30 px from both lines
    expect(pickGrip(112, 100, 160, 'touch')).toBe('start'); // on the start line
    expect(pickGrip(150, 100, 160, 'touch')).toBe('end');
  });
  it('with a mouse, inside a wide selection moves it; inside a narrow one, the nearer edge wins', () => {
    expect(pickGrip(200, 100, 300, 'mouse')).toBe('move');
    expect(pickGrip(118, 100, 130, 'touch')).toBe('end');
    expect(pickGrip(108, 100, 130, 'touch')).toBe('start');
  });
  it('a new selection needs a clear drag, larger for a finger', () => {
    expect(createDeadZone('touch')).toBeGreaterThan(createDeadZone('mouse'));
  });
});
