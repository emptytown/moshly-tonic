import { afterEach, describe, expect, it, vi } from 'vitest';
import { NOTE_NAMES, SCALES, analyse, camelotCompatible, grooveSuggestions, type Mode } from '@emptytown/mcore/music';
import { asInput, chord, sine } from '../helpers/synth';

type Groove = Parameters<typeof grooveSuggestions>[0];

/** The modules as Tonic loads them with that choice in Moshly's cookie. */
async function open(lang: 'en' | 'pt') {
  vi.resetModules();
  vi.stubGlobal('document', { cookie: `moshly_lang=${lang}.1` });
  return { ...(await import('../../src/lib/lang')), ...(await import('../../src/lib/engineText')), ...(await import('../../src/state/slots')) };
}
afterEach(() => { vi.unstubAllGlobals(); vi.resetModules(); });

/** Everything the engine can say about a key, a scale or a groove, and what it says of a real signal. */
function engineSays(): string[] {
  const groove = (over: Partial<Groove>): Groove => ({
    bpm: 96, beatsPerBar: 4, freeTempo: false, feel: 'straight', grid: '8th', swingPercent: 50, swingMs: 0, swingLevel: '8th', feelConfidence: 1, pattern: 'backbeat',
    snareOffsetMs: null, timing: 'tight', emptySlots: [1, 2, 3], kickSpacingBeats: 2, phrase: null, beatIntervalCv: 0, ...over,
  }) as Groove;
  const grooves = [
    groove({}), groove({ grid: '16th', kickSpacingBeats: 1, emptySlots: [] }), groove({ pattern: 'half-time', snareOffsetMs: 14 }), groove({ snareOffsetMs: -12 }),
    groove({ feel: 'swing', swingPercent: 62 }), groove({ feel: 'shuffle', swingPercent: 66, swingLevel: '16th', snareOffsetMs: 12 }), groove({ feel: 'triplet', grid: 'triplet', snareOffsetMs: 20 }),
  ];
  const keys = [0, 9].flatMap((tonic) => (['major', 'minor'] as Mode[]).map((mode) => ({ tonic, mode })));
  // A major chord, a minor one and a bare tone: both sets of goals, and the warnings of a signal with little in it.
  const heard = [chord([261.63, 329.63, 392], 3), chord([220, 261.63, 329.63], 4), sine(440, 1)].map((audio) => analyse(asInput(audio)));
  return [
    ...SCALES.flatMap((s) => [s.name, `${NOTE_NAMES[1]} ${s.name}`]),
    ...keys.flatMap((k) => camelotCompatible(k).map((c) => c.why)),
    ...grooves.flatMap((g) => grooveSuggestions(g).flatMap((s) => [s.label, s.why])),
    ...heard.flatMap((r) => [...r.warnings, r.material.type, r.material.reason, r.tempo.note ?? '', r.scales.disclaimer, r.key.candidates[0].key, ...r.scales.byGoal.flatMap((g) => [g.goal, g.scale, g.why])]),
  ].filter((text) => /[a-z]{3}/.test(text));
}
/** The same word in both languages, or one the trade keeps in English. */
const SAME = /^([A-G][♯♭]? )?blues$|^pop$|^loop$|^one-shot$|^half-time$/;

describe('language', () => {
  it('is English until someone chooses, and leaves the engine as it is', async () => {
    const { t, engineText, labelText } = await open('en');
    expect(t('Slot {n}', { n: 2 })).toBe('Slot 2');
    for (const text of engineSays()) expect(engineText(text)).toBe(text);
    expect(labelText('Whole file (first 60 s)')).toBe('Whole file (first 60 s)');
  });
  it('shows in Portuguese everything the engine says', async () => {
    const { engineText } = await open('pt');
    const left = engineSays().filter((text) => !SAME.test(text) && engineText(text) === text);
    expect(left).toEqual([]);
    expect(engineText('C♯ minor')).toBe('C♯ menor');
    expect(engineText('The key moves: A minor then C major.')).toBe('O tom muda: A menor depois C maior.');
    expect(engineText('Fills the triplet grid between the beats. Shifted +14 ms to sit with the laid-back snare.')).toMatch(/tempos\. Deslocado \+14 ms .* atrasada\.$/);
  });
  it('translates the stored names of slots and results, never one the user could have written', async () => {
    const { labelText, addSlot } = await open('pt');
    expect(addSlot([], { start: 0, end: 1 })[0].name).toBe('Slot 1'); // stored in English
    expect(labelText('Slot 1')).toBe('Seleção 1');
    expect(labelText('Excluded')).toBe('Resto');
    expect(labelText('Slot machine')).toBe('Slot machine');
  });
});
