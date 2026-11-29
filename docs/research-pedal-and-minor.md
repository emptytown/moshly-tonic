# Research notes: dominant pedals and minor vs relative major

Research note, 29 November 2026. Only this file was written.

## How to read this

- **Full texts were not opened.** WebFetch could not reach `www.mtosmt.org` or `napulen.github.io` from this session (DNS refused). To check the PDFs, those hosts need to be allowed in the session's network settings. Each claim is tagged: **[snippet]** = taken from a search-engine summary of the cited page; **[recall]** = background knowledge of a standard text, not re-checked this session; **[code]** = read from our repository; **[proposal]** = a rule or number I designed, not a published value.
- Engine facts used below **[code]**: `src/engine/key.ts` adds the bass chroma to the chroma (`bassWeight` 0.25) before the Pearson correlation. `keyPath` spreads the move probability evenly over the 23 other keys (`(1 - 0.99) / 23`), and it already joins relative-key neighbours. `OWN_KEY_OPTIONS` (`analyse.ts`) uses **Krumhansl profiles only**.
- One observation matters for problem 2. The Krumhansl–Kessler minor profile gives the raised 7th (3.17) **less** weight than the flat 7th (3.34). Temperley's minor profile in the same file gives 4.0 against 1.5. So the profile the own engine uses barely rewards B♯ in C♯ minor.

---

## A. What the masters say

### A1. Pedal points, and the dominant pedal in particular

- **Definition.** A pedal is a tone held, usually in the bass, through changing harmonies, some of them dissonant with it. It starts and ends as a consonance, and only pedals on the tonic or the dominant have harmonic value. Dominant pedals usually prepare a sectional cadence; tonic pedals open or close pieces. [snippet] Kostka & Payne, *Tonal Harmony* (various editions), as summarised in "Pedal point", Wikipedia, https://en.wikipedia.org/wiki/Pedal_point ; Britannica, "Pedal point", https://britannica.com/art/pedal-point
- **The pedal is not part of the chords above it.** It is a chord tone of the first harmony, a non-chord tone during the harmonies in between, and a chord tone again when the harmony resolves. [snippet] Same sources. Aldwell & Schachter, *Harmony and Voice Leading* (4th ed., 2011), treat pedals as prolongations: the harmony above is decoration, and a dominant pedal intensifies the expectation of the tonic. [recall]
- **Function is prolongation.** "Their function is harmonic prolongation"; pedals are often non-chord tones for at least some of the harmonies above them. [snippet] Hudson & Wang, "Chord Tone or Harmonic-Bass Divorce? An Enactive Approach to Hearing Pedals in Popular Music", *Music Theory Online* 31.4, 2025, https://www.mtosmt.org/issues/mto.25.31.4/mto.25.31.4.hudson_wang.html . This is also the best source on pedals in **pop**.
- **Schenker.** In *Der freie Satz* (1935) a long dominant is a prolongation of V, the structural dominant of the tonic's own *Ursatz* (often at an interruption). It is never a new tonic. [recall]
- **Riemann.** In *Vereinfachte Harmonielehre* (1893) "dominant" is a function relative to a tonic (T–S–D). A stretch "on the dominant" is therefore D-function of the current key by definition. [recall]
- **Rameau.** In the *Traité de l'harmonie* (1722) the *dominante-tonique* is the chord that carries the added seventh and demands the cadence to the tonic. The seventh of V7 is what marks V as dominant, not tonic. [recall]
- **Schoenberg, monotonality.** "There is only one tonality in a piece, and every segment formerly considered as another tonality is only a region." Every digression from the tonic stays within the tonality. [snippet] *Structural Functions of Harmony* (rev. ed. Stein, 1969, p. 19), quoted in "Monotonality", Wikipedia, https://en.wikipedia.org/wiki/Monotonality ; PDF of the book: https://is.muni.cz/el/1421/podzim2007/VH_53/Schoenberg_Structural_Functions.pdf
- **Caplin.** "Standing on the dominant" is a post-cadential prolongation of V that follows and reinforces a half cadence. The retransition ends a development by preparing the tonic return. [snippet] Caplin & Martin, "The Continuous Exposition…", https://www.music.mcgill.ca/~caplin/continuous-exposition-and.pdf ; Caplin, *Classical Form* (OUP, 1998), "Retransition", p. 157, https://www.music.mcgill.ca/~caplin/~caplin/classical-form.html
- **Hepokoski & Darcy.** The retransition often coincides with the start of the strong dominant, the **dominant lock**. "False retransitions" prepare the wrong key. [snippet] J. P. Ito, course notes on *Elements of Sonata Theory* (OUP, 2006), https://www.andrew.cmu.edu/user/johnito/music_theory/Form/Form4lrgr/SonataNotes.pdf
- **Moonlight, bars 28–41.** This is the textbook case of a retransition: about 14 bars on a G♯ pedal, ending in the tonic return at bar 42. Rosen (*Beethoven's Piano Sonatas: A Short Companion*, Yale, 2002) and Tovey (*A Companion to Beethoven's Pianoforte Sonatas*, 1931) both describe the movement as staying in C♯ minor, with a long dominant preparation before the reprise. [recall] I found no web text quoting their pages. The B♯ in that dominant is "the third of the dominant chord and also the leading tone". [snippet] musictheory.net, "Analysis: Moonlight Sonata", https://www.musictheory.net/lessons/122

**What this means for the engine.** On a dominant pedal, the bass is a non-chord tone that points *down a fifth* to the tonic. Weighting it as harmonic evidence is wrong by definition. Upper chords that carry the seventh of V7 (degree 4 of the tonic) argue *against* the key a fifth above.

### A2. Minor vs relative major: the leading tone

- **Piston**, *Harmony* (1941; 5th ed. rev. DeVoto, 1987): the harmonic minor scale exists to give minor a leading tone, so V is major and V–i has the same pull as V–I. The leading tone has a strong tendency to rise to the tonic. [recall]
- **Schoenberg**, *Structural Functions* ch. 1–3: in minor, the raised 6th and 7th belong to the key ("ascending" substitutes). Minor is defined by its tonic together with these obligations, not by the natural-minor collection. [recall]
- **Krumhansl & Kessler**, "Tracing the dynamic changes in perceived tonal organization in a spatial representation of musical keys", *Psychological Review* 89, 1982: probe-tone profiles. Their minor profile rates the raised 7th low, below the flat 7th. [code: values in `key.ts`] Krumhansl, *Cognitive Foundations of Musical Pitch* (OUP, 1990). [recall]
- **Temperley**, "What's Key for Key? The Krumhansl-Schmuckler Key-Finding Algorithm Reconsidered", *Music Perception* 17(1), 1999, https://music.informatics.indiana.edu/courses/I546/pdf/temperley.pdf : key finding improves when degrees 4 and 7 get more weight. His minor profile **assumes harmonic minor**, so the raised 7th outscores the other chromatic tones. [snippet] Temperley, *Music and Probability* (MIT Press, 2007), Bayesian key finding. [snippet]
- **Quinn**, "Are Pitch-Class Profiles Really 'Key for Key'?", *ZGMTH* 7/2, 2010: the profile shape is shaky ground for fine decisions. [snippet, via the search on Temperley's paper]
- **Aarden**, *Dynamic Melodic Expectancy* (PhD, Ohio State, 2003): corpus profiles from thousands of melodies in major and minor. They correlate strongly with the K–K profiles. [snippet] Parncutt, "The tonic as triad", https://static.uni-graz.at/fileadmin/_Persoenliche_Webseite/parncutt_richard/Pdfs/Pa11_tonic.pdf
- **Lerdahl**, *Tonal Pitch Space* (OUP, 2001): melodic attraction is strongest for a semitone step towards a more stable pitch, so 7→1 is the strongest pull in the key. [recall] **Huron**, *Sweet Anticipation* (MIT, 2006): the leading tone is the clearest learned expectation of resolution. [recall]
- **Bass and cadence.** Mauch & Dixon model the key, the chord *and* the bass note jointly, because "chords are interpreted according to the key, while at the same time the key can be understood as a product of the chords". [snippet] "Simultaneous Estimation of Chords and Musical Context From Audio", *IEEE TASLP* 18(6), 2010, https://webspace.eecs.qmul.ac.uk/s.e.dixon/pub/2010/Mauch-Dixon-TASLP-2010-real.pdf

**What this means for the engine.** In common-practice music, the minor key's evidence is (1) the raised 7th, (2) a **major** chord on degree 5 that resolves to i, and (3) the tonic of the minor key in the bass at starts and cadences. A shared collection without these cues proves nothing either way. The *absence* of a raised 7th is weak evidence: Aeolian pop has none.

### A3. MIR work relevant to both

- **Noland & Sandler**, "Key Estimation Using a Hidden Markov Model", ISMIR 2006, https://archives.ismir.net/ismir2006/paper/000134.pdf : a 24-state HMM whose transitions follow key distances instead of a flat move probability. [snippet/recall]
- **Nápoles López, Arthur & Fujinaga**, "Key-Finding Based on a Hidden Markov Model and Key Profiles", DLfM 2019, https://napulen.github.io/media/justkeydding/napoles19key.pdf : local and global keys in one HMM. [snippet]
- **Papadopoulos & Peeters**, "Local Key Estimation from an Audio Signal Relying on Harmonic and Metrical Structures", *IEEE TASLP* 20(4), 2012, https://hal.archives-ouvertes.fr/hal-00655781 : key changes inferred from the **chord progression**, with windows set by metre. [snippet]
- **Weiß, Schreiber & Müller**, "Local Key Estimation in Music Recordings: A Case Study across Songs, Versions, and Annotators", *IEEE/ACM TASLP*, 2020, https://cris.fau.de/converis/portal/publication/245893090 : three experts annotated nine performances, and they often disagree on local keys. [snippet] Weiß et al., Beethoven sonatas, ISMIR 2020, https://www.audiolabs-erlangen.com/content/05_fau/professor/00_mueller/03_publications/2020_WeissKGMK_Beethoven_ISMIR.pdf
- **Chen & Su**, "Functional Harmony Recognition of Symbolic Music Data with Multi-task RNNs", ISMIR 2018, https://ismir2018.ismir.net/doc/pdfs/178_Paper.pdf : the BPS-FH dataset. It labels the key, the degrees (including secondary ones such as viio7/V) and inversions, so pedal-span chords are annotated relative to the *home* key. [snippet]
- **Micchi, Gotham & Giraud**, "Not All Roads Lead to Rome…", *TISMIR* 3(1), 2020, doi 10.5334/tismir.45 : models do better with spelled pitch (B♯ is not C). Chroma cannot do this, so the context rules in B are our substitute. [snippet]
- **Sapp**, "Visual Hierarchical Key Analysis", *ACM Computers in Entertainment* 3(4), 2005, https://esf.ccarh.org/254-old/254_LiteraturePack1/Harmony/Sapp_VisualHierKeyAnal05.pdf : keyscapes show that a short window over a dominant pedal reads as the dominant key, and the reading reverts to the tonic as the window grows. That is our failure 1. [snippet/recall]

---

## B. Rules for Tonic Engine

Notation: windows *w* (5 s); 1-s frames *f*; `C[f]` = chroma, `B[f]` = bass chroma (both normalised to sum 1); key *K* with tonic *k*; degrees mod 12 relative to *k*. All thresholds are **[proposal]** and need tuning on the evaluation set (section C).

### B1. Dominant pedal

**P1 — Pedal detector and bass discount.** A pedal is a held bass under changing chords, and the pedal tone is non-harmonic (A1). So detect the pedal and stop counting it as key evidence while it lasts.

```
p(f)  = argmax B[f];  s(f) = B[f][p(f)]
pedal span S = maximal run of frames with the same p and s(f) >= 0.45,
               length >= 8 s, and >= 2 distinct triad-Viterbi labels whose root != p
inside S:  bassWeight = 0;  C'[f][p] = λ · C[f][p]   (λ ≈ 0.5)
```

- **Effect:** the G♯ (Moonlight) and A♭ (Clair de lune) surplus that drags the profile towards the pedal's own key goes away. Upper voices with B♯ and F♯ then point back to C♯ minor.
- **Risk:** a tonic drone, as in folk, drone metal or Indian-style tracks, would lose its true tonic evidence. Guard: skip P1 when S covers more than 50 % of the region, or when *p* is already the region's best tonic.

**P2 — Dominant-pedal test: no modulation to the key a fifth above.** Caplin's standing on the dominant, Riemann's D-function and Rameau's seventh, as a test.

```
let K = key of the section before S (else global key); require p == k+7
dominantness = share of frames in S whose triad root ∈ {k+7, k+2 (V/V), k+11 or k+6 (viio, viio/V)}
               or whose chord is the cadential 64 (root k, bass k+7)
seventh      = mean C[f][k+5] (4^ = the 7th of V7)   vs   lt5 = mean C[f][k+6] (#4^ = leading tone of V)
resolves     = within 3 s after S the bass moves to k (or the triad becomes K's tonic chord)
if dominantness >= 0.6 and (seventh > lt5 or resolves):
     in S, set emission[K] = max over keys of emission (or clamp the path to K)
```

- **Effect:** Moonlight bars 28–41 has V7, viio7/V and i64 over G♯; F♯ (the 7th of G♯7) outweighs F𝄪, and the pedal resolves at bar 42, so the path stays in C♯ minor. In Clair de lune, A♭7 carries G♭, the 7th, so the path stays in D♭ major rather than E♭ minor.
- **Risk:** a real modulation to V in a sonata exposition, or a pop song that moves up a fifth. There the new key's leading tone (♯4^ of K) recurs and the new tonic chord stands on the beat, so `lt5 > seventh` and the rule does not fire. Blues shuffles have I7, IV7 and V7, but their bass walks rather than holding degree 5, so P1 does not fire either.

**P3 — Return merge (A–B–A).** Schoenberg's regions and Hepokoski & Darcy's dominant lock: a short excursion to the dominant that returns to the same key is a region, not a new key. This mirrors the relative-key merge already in `keyPath`.

```
for sections A, B, A' with A.key == A'.key and B.tonic == A.tonic+7
   (B major or minor; in minor also accept B = V major)
   and B.duration < 90 s and bass share of B on B.tonic >= 0.4:
      merge B into A
```

- **Effect:** this fixes the Moonlight output with no change to emissions. It does not help a pedal at the very end of a piece, which P2 covers.
- **Risk:** classical expositions in V that come back in the recapitulation are real regions, and BPS annotates them as key changes. Keep the 90 s cap so that an exposition-length second group survives, and report merged spans as "on the dominant" in the interface rather than hiding them. Pop songs that go up a fifth for the last chorus never return, so they are unaffected.

**P4 — Distance-shaped, return-favouring transitions.** Noland & Sandler; Nápoles López et al.; Schoenberg's chart of regions. Replace the flat `move = (1 - stay)/23` with:

```
move(i→j) ∝ exp(-d(i,j)/τ) · (1 + ρ·[j == key of the previous section])
```

- *d* is the circle-of-fifths distance (relative = 1, parallel = 1), τ ≈ 2 and ρ ≈ 1; normalise so the row sums to 1 − stay.
- **Effect:** returns cost less and distant flips cost more. On its own this does not stop the dominant reading, because the dominant is the *nearest* key. That is why P1 and P2 come first.
- **Risk:** truck-driver modulations (up a semitone or a tone) become dearer. Check recall on the pop songs that really modulate.

### B2. Minor vs relative major

**M1 — Use a harmonic-minor profile for the own engine.** This follows Temperley 1999 and 2007. Add `'temperley'` to `OWN_KEY_OPTIONS.profiles`, or raise the K–K minor degree 11 to about 4.5. This is a one-line change.

- **Effect:** in E major, B♯ = C = degree ♭6 (2.0 in Temperley); in C♯ minor it is degree 7 (4.0). A B♯ share of 8 % then counts clearly for C♯ minor.
- **Risk:** Aeolian and Dorian pop has no raised 7th. With Temperley's ♭7 at 1.5, a natural-minor song can drift to its relative major. Measure on the pop set. If it regresses, apply the profile only in M2's tie-break.

**M2 — Leading-tone tie-break for relative pairs.** This follows Piston, Lerdahl and Huron. Apply it only when the top two candidates are relatives: major *M*, minor *m* = *M* − 3. Count raised 7ths only in **cadential context**, so that V/vi in a major key does not count as much.

```
LT  = Σ_f C[f][m+11] · [ B-argmax(f) ∈ {m+7, m} ]  /  Σ_f [ B-argmax(f) ∈ {m+7, m} ]
VI  = count of triad-Viterbi steps  (m+7 major) → (m minor)          // V → i
evidence_minor += α · LT/mean_diatonic  +  γ · VI/steps              // α≈1, γ≈2 [proposal]
```

- Only positive evidence: if LT ≈ 0, add nothing (Aeolian safety).
- **Effect:** in Moonlight's first minute, G♯7 (with B♯) over a G♯ bass resolves to C♯m over C♯, several times. It is the cue A2 calls decisive.
- **Risk:** pop in major with a III7 → vi turnaround (E7 → Am in C) looks the same in one place. The guard below handles it.

**M3 — Bass tonic test.** This is A2 cue 3, following Mauch & Dixon. Compare the low register's support for each tonic, weighting frames at phrase starts and ends and before long rests more heavily:

```
T(x) = Σ_f w(f) · (B[f][x] + 0.5·B[f][x+7])     // w = 2 for the first/last 2 s and before silences
evidence_minor += β · log( T(m) / T(M) )         // β≈0.5
```

- **Effect:** the bass of Moonlight dwells on C♯ and G♯, and hardly on E or B.
- **Risk:** pop with a vi–IV–I–V loop starts on vi, so the bass "opens" on the relative minor. Weighting the *last* frames more than the first, and requiring M2 or M3 to agree before overturning the profile winner, limits this.

**Guard shared by M2 and M3:** change the relative-pair decision only when the two rules agree in sign, or when one of them exceeds a high threshold. Otherwise keep the profile winner and the existing `family` report ("E major / C♯ minor").

---

## C. Order of implementation and measurement

Smallest change first. Measure after each step and keep a step only if it causes no regression.

1. **M1: profile for the own engine** (one line). Expected to fix most of Moonlight's first minute.
2. **P3: A–B–A dominant merge** (about 15 lines, next to the relative-key merge). Fixes the Moonlight key path.
3. **P1: pedal detector and bass discount** (about 40 lines, emission side). Fixes Clair de lune bars 43–50 and makes P3 less needed.
4. **M2 and M3: relative-pair tie-break** with the agreement guard (uses the existing triad Viterbi and bass chroma).
5. **P2: dominant function test**, then **P4: shaped transitions**. These are the largest changes, and the most music-specific.

**Metrics.**

- **Aligned scores** (Moonlight from BPS-FH, Clair de lune):
  - frame-wise local-key accuracy;
  - the MIREX weighted score (exact 1, fifth 0.5, relative 0.3, parallel 0.2; [recall], MIREX key-detection task);
  - number of predicted sections against the reference;
  - seconds wrongly labelled inside the two known pedal spans (bars 28–41 and 43–50);
  - the top-key share over Moonlight's first 60 s (target: C♯ minor above 50 %).
- **Pop/rock (16 songs):**
  - global key accuracy, and the MIREX score;
  - **false modulations per song** (sections the reference does not have);
  - **modulation recall** on the songs that truly modulate.
  - Ship a step only if pop accuracy does not drop and the false modulations do not rise. Report the Aeolian, Dorian and Mixolydian songs separately: they are where M1 and M2 can break.
- Expert annotators disagree on local keys (Weiß et al. 2020). Treat a fifth- or relative-key error inside a pedal span as half an error when reporting, and do not tune on a single bar.
