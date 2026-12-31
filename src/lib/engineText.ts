import { t } from './lang';

/**
 * MCore answers in English, and its results are saved and exported that way, so a scan made in one language reads well in the
 * other. engineText() translates one of its texts as it is shown; one it does not know comes back as it is. When MCore is
 * updated, look for new texts in its bridges/music/analyse.ts, core/theory.ts, core/classify.ts and core/groove.ts.
 */

/** Marks a text of the engine, so `pnpm check:lang` asks for its Portuguese. */
const said = (english: string) => english;

/** Names and words that stand alone, follow a note ("A minor") or fill the sentences below. Notes keep their letters, as chords and Camelot do. */
const WORDS = new Set([
  said('major'), said('minor'),
  said('major (ionian)'), said('natural minor (aeolian)'), said('dorian'), said('phrygian'), said('lydian'), said('mixolydian'), said('locrian'),
  said('harmonic minor'), said('melodic minor'), said('phrygian dominant'), said('major pentatonic'), said('minor pentatonic'), said('blues'),
  said('relative'), said('parallel'), said('fifth'), said('relative minor'), said('relative major'), said('fifth up'), said('fifth down'),
  said('dark'), said('pop'), said('modern'), said('tense'),
  said('one-shot'), said('loop'), said('song'),
  said('machine-tight'), said('tight'), said('loose'), said('backbeat'), said('half-time'), said('four-on-the-floor'), said('one-drop'),
  said('beat'), said('8th'), said('16th'), said('laid-back'), said('pushed'),
]);

/** Its sentences, with {values} where the engine writes numbers and names. */
const SENTENCES = [
  said('Sample rate {hz} Hz is too low to analyse (needs 8 kHz or more).'),
  said('Selection is too short to analyse (minimum 0.25 s).'),
  said('Region longer than {n} s: only the first {first} s were analysed.'),
  said('The selection is almost silent; results are unreliable.'),
  said('The key moves: {keys}.'),
  said('The order of the chords points to {key}; the notes alone would say {other}. Treat it as a close call.'),
  said('The notes are clear ({key} / {other} share them), but which of the two is the home key is a close call.'),
  said('The top candidates are too close to call. Treat the key as a short list, not an answer.'),
  said('Too short for a reliable tempo estimate (needs at least 3 s).'),
  said('Low confidence: the beat is weak or irregular.'),
  said('No beat detected: the signal is steady.'),
  said('From the loop: {n} bar of 4/4, the onsets on this grid from the start.'),
  said('From the loop: {n} bars of 4/4, the onsets on this grid from the start.'),
  said('Suggestions by goal are stylistic conventions, not guarantees. Trust your ear.'),
  said('Short with a decaying envelope and few onsets.'),
  said('Short and its length fits a whole number of bars.'),
  said('Long material that does not repeat as a single bar-aligned unit.'),
  said('The flat 2nd sits a semitone above the tonic and adds weight.'),
  said('Familiar, stable and easy to sing over.'),
  said('The natural 6th keeps the minor feel but lifts the mood.'),
  said('The raised 7th pulls hard towards the tonic.'),
  said('Borrowing the parallel minor darkens a major tonic.'),
  said('The plain major scale is the default sound of most pop.'),
  said('The raised 4th gives a bright, open, floating colour.'),
  said('The flat 2nd over a major tonic chord is unstable and dramatic.'),
  said('Ping-pong split by the swing ({level})'),
  said('Left {left} %, right {right} % of the {level}: every echo falls on the swung grid, not only the first.'),
  said('Two-tap on the swung "and"'),
  said('Tap 1 on the swung off-note, tap 2 on the next {level}; feedback repeats the pair.'),
  said('1/4 triplet'), said('1/8 triplet'), said('1/4 dotted'), said('1/8 dotted'),
  said('The groove lives on triplets, so a triplet delay stays on it.'),
  said('Fills the triplet grid between the beats.'),
  said('Long and slow, for the space of a half-time groove.'),
  said('The rhythmic classic: it lands between the notes and fills without clutter.'),
  said('The 16ths are already busy: a longer echo on the beat stays out of their way.'),
  said('The 8th grid has room for a straight echo.'),
  said('Reverb pre-delay {value}'),
  said('The beat is alone in its slot, so the reverb can start after {ms} ms and still be clear of it. A rule of thumb.'),
  said('The beat is followed by a note {n}/16 later, so the reverb can start after {ms} ms and still be clear of it. A rule of thumb.'),
  said('Compressor release'),
  said('About the time to the next kick ({n} beat), so the pump breathes with the drums.'),
  said('About the time to the next kick ({n} beats), so the pump breathes with the drums.'),
].map((english) => ({ english, pattern: new RegExp(`^${english.replace(/[.*+?^$()|[\]\\]/g, '\\$&').replace(/\{(\w+)\}/g, '(?<$1>.+?)')}$`) }));

const POCKET = said('Shifted {ms} ms to sit with the {feel} snare.');

/** "A minor", "C♯ dorian", or a word on its own. */
function wordText(text: string): string {
  if (WORDS.has(text)) return t(text);
  const [, note, name] = /^([A-G][♯♭]?) (.+)$/.exec(text) ?? [];
  return name && WORDS.has(name) ? `${note} ${t(name)}` : text;
}

export function engineText(text: string): string {
  // The delays end with a second sentence when the snare sits off the beat.
  const pocket = /^(.+) Shifted (\S+) ms to sit with the (\S+) snare\.$/.exec(text);
  if (pocket) return `${engineText(pocket[1])} ${t(POCKET, { ms: pocket[2], feel: wordText(pocket[3]) })}`;
  for (const { english, pattern } of SENTENCES) {
    const found = pattern.exec(text);
    if (!found) continue;
    const values = Object.entries(found.groups ?? {}).map(([name, value]) => [name, value.split(' then ').map(wordText).join(` ${t('then')} `)]);
    return t(english, Object.fromEntries(values));
  }
  return wordText(text);
}
