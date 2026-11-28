# Research notes: chord sevenths and why they become undetectable

Collected by a research agent on 2026-11-28 from university and academic sources. Several hosts (arXiv, ISMIR archives, Zenodo) could not be reached from the session, so numbers marked "(snippet)" come from search snippets and must be checked against the PDFs before quoting. Not code; methods only.

# Chord sevenths: why they are hard to detect from audio, and what to do

Research note, 28 November 2026. No repository files were modified.

**How the sources were checked.** Direct fetching was blocked in this session (DNS failure for arxiv.org, archives.ismir.net, zenodo.org, pure.uva.nl and music-ir.org). Every number below comes from search-engine snippets of the cited documents. A number is marked **(snippet)** where I could not read the surrounding table, so it should be checked against the PDF before anyone quotes it. Tags used: [PR] = peer-reviewed, [T] = thesis, [CN] = course notes or open textbook, [B] = blog or third-party site.

---

## Q1. Acoustics: the triad's own spectrum already contains a seventh

### 1.1 Method
For harmonic n of a tone at pitch class t, the offset is cents = (t·100 + 1200·log2 n) mod 1200. I rounded this to the nearest equal-tempered (ET) pitch class and kept the deviation. The script was run in Python and the core values were checked by hand:

| n | 1200·log2 n | mod 1200 | nearest ET interval | deviation (cents) | ideal amplitude 1/n |
|---|---|---|---|---|---|
| 3 | 1902.0 | 702.0 | P5 | +2.0 | 0.33 |
| 5 | 2786.3 | 386.3 | M3 | −13.7 | 0.20 |
| 7 | 3368.8 | 968.8 | m7 | **−31.2** | 0.14 |
| 9 | 3803.9 | 203.9 | M2 (9th) | +3.9 | 0.11 |
| 11 | 4151.3 | 551.3 | between P4 and TT | −48.7 | 0.09 |
| 13 | 4440.5 | 840.5 | m6 | +40.5 | 0.08 |
| 15 | 4688.3 | 1088.3 | M7 | −11.7 | 0.07 |

Check: 2^(968.8/1200) = 1.75 = 7/4. Similarly 386.3 → 1.25 = 5/4 and 702 → 1.5 = 3/2.

### 1.2 Harmonic-coincidence table (chords on C; partials up to the 12th that land on a pitch class outside the triad)

"Lands on 7th" means the partial falls inside our ±40-cent window around the 7th's pitch class.

| Chord (tones) | Triad tone, harmonic | Lands on | Deviation from ET | Rel. amp (1/n) | Consequence |
|---|---|---|---|---|---|
| **C major triad** (C E G) | E, h3 (and h6, h12) | **B = maj7** | **+2.0** | 0.33 | A plain major triad contains a near-perfect maj7 partial at ⅓ amplitude |
| | G, h5 (and h10) | **B = maj7** | −13.7 | 0.20 | Second source of maj7 |
| | C, h7 (and h14) | **B♭ = m7 (dom7)** | −31.2 | 0.14 | Inside ±40 cents, so it reads as a dominant 7th |
| | E, h11 | B♭ | −48.7 | 0.09 | Just outside ±40 |
| | G, h3 | D (9th) | +2.0 | 0.33 | "add9" ghost |
| | E, h5 | G♯ | −13.7 | 0.20 | Augmented-5th ghost |
| **C minor triad** (C E♭ G) | E♭, h3 (and h6, h12) | **B♭ = m7** | **+2.0** | 0.33 | A minor triad contains its own m7 at ⅓ amplitude: **Cm reads as Cm7** |
| | C, h7 | B♭ = m7 | −31.2 | 0.14 | Second source |
| | G, h5 | B (maj7) | −13.7 | 0.20 | Competes as "m(maj7)" |
| | C, h5 | E (major 3rd) | −13.7 | 0.20 | Clouds the major/minor decision |
| **Cmaj7** (C E G B) | as for C major: E h3 → B (+2), G h5 → B (−13.7) | B | — | 0.33 + 0.20 | The real 7th sits on top of two triad partials, so its evidence cannot be told apart from leakage |
| **C7** (C E G B♭) | C h7 → B♭ (−31.2); E h11 → B♭ (−48.7) | B♭ | — | 0.14 | Meanwhile E h3 and G h5 push the **wrong** 7th (B), so maj7 and dom7 get confused |
| **Cm7** (C E♭ G B♭) | E♭ h3 → B♭ (+2); C h7 → B♭ (−31.2) | B♭ | — | 0.33 + 0.14 | Same as the minor triad: triad and m7 are nearly identical in chroma |
| **Cm7♭5** (C E♭ G♭ B♭) | E♭ h3 → B♭ (+2); G♭ h5 → B♭ (−13.7); C h7 → B♭ (−31.2) | B♭ | — | 0.33 + 0.20 + 0.14 | The diminished triad predicts its 7th from **three** partials |
| **C5 power chord** (C G) | G h5 → B (−13.7); C h7 → B♭ (−31.2); C h5 → E (−13.7); G h3 → D (+2) | B, B♭, E, D | — | 0.20, 0.14 | Even a clean dyad predicts 7ths and a major third |

The general rule: the **3rd harmonic of the chord's third is always the 7th of the same quality** (M3 + P5 = M7; m3 + P5 = m7), and it is almost exactly in tune (+2 cents). It is the strongest non-octave partial of a chord tone that is in every triad. A seventh chord's added note therefore coincides with an existing partial of the triad. Chroma without harmonic cancellation therefore biases every major triad towards maj7 and every minor triad towards m7. This is a well-known effect for HPCP and chroma, where each note raises the pitch classes of its harmonics (Gómez & Herrera 2004 [PR] https://archives.ismir.net/ismir2004/paper/000164.pdf; Gómez 2006 [T] https://mtg.upf.edu/node/472; Essentia HPCP doc https://essentia.upf.edu/reference/std_HPCP.html).

### 1.3 Implications for our engine, which uses harmonic explanation with iterative cancellation
- **The 7th note collects the triad's partials when it is scored as a candidate.** A candidate B over a C triad finds energy at h1 (E h3, G h5), h2 (E h6, G h10) and h4 (E h12, G h20). Those are the three heaviest-weighted harmonics in a 1/n-style salience, so a spurious B can outscore real but weak notes. Klapuri's iterative estimate-and-cancel method can "corrupt the residual", and joint methods exist to avoid this (Klapuri 2006 [PR] https://archives.ismir.net/ismir2006/paper/000125.pdf; survey in Duan, Pardo & Zhang 2010 [PR] https://labsites.rochester.edu/air/publications/DuanPardoZhang_MF0E_TASLP10.pdf; Pertusa thesis [T] https://grfia.dlsi.ua.es/repositori/grfia/pubs/244/pertusaphd.pdf).
- **Incomplete cancellation leaves a remainder exactly at the 7th.** Our template covers 8 harmonics with fixed weights. Real instruments differ: distorted guitar has strong upper partials, piano has inharmonic high partials, and brass has formants. Wherever the template under-subtracts E h3 or G h5, the residual peak at B survives. After C, E and G are cancelled, a B fundamental is the cheapest explanation of what is left, and the cap of 6 notes leaves room for it.
- **The ±40-cent tolerance admits the 7th harmonic (−31.2) as B♭.** A ±25-cent window would reject it. That only works after the global tuning has been estimated, as the chroma pipelines do (Bello & Pickens 2005 tune their 36-bin chroma [PR] https://archives.ismir.net/ismir2005/paper/000038.pdf).
- **This explains the 25 % false-7th rate on triad-only songs.** When we average over the chord span, the leakage is present in every frame. The averaged 7th/triad ratio of a triad is therefore not zero but a stable positive value that depends on the instrument.

### 1.4 Distortion and power chords
Clipping a dyad produces intermodulation (IM) products m·f1 + n·f2. For C5 (G/C = 2^(7/12) = 1.4983 in ET), I computed the following and checked the ET and just values against each other:

| IM product | Order | Lands on | ET deviation | Just-tuned value |
|---|---|---|---|---|
| f1 + f2 | 2 | E (M3) | −14.9 | 2.5·f1 = h5 of C/2 → −13.7 |
| 2f1 + f2 | 3 | **B♭ (m7)** | **−32.0** | 3.5·f1 = h7 of C/2 → −31.2 |
| 3f2 | 3 | D (9th) | +2.0 | +3.9 |
| −f1 + 3f2 | 4 | B♭ | −33.7 | −31.2 |
| 2f2 − f1, 2f1 − f2 | 3 | C (octave or sub-octave) | ≈ −6 | 0 |

With just intonation every IM product of a fifth falls on the harmonic series of the **missing fundamental an octave below the root**. Distortion therefore turns a power chord into something close to a full harmonic series on C, and that series contains E (h5) and B♭ (h7, −31 cents), which passes our ±40 window. This matches the music-analysis literature: "although the power chord is fingered as a dyad, acoustically it is a major chord", and distorted power chords are processed like major chords (Herbst, *Distortion and Rock Guitar Harmony* [PR] https://pure.hud.ac.uk/ws/portalfiles/portal/15105454/Herbst_Distortion_and_Rock_Guitar_Harmony.pdf; Juchniewicz & Silverman 2011, cited there; ECU record https://scholars.ecu.edu/display/A159329395). In ET, the slightly mistuned products (−32 vs −31.2) also beat and smear, so cancellation by a template is poor. This explains why every power chord in our rock songs is read as a 7th.

---

## Q2. Perception: the 7th is weakly salient, and annotators disagree

- **Virtual pitch and the root.** Terhardt proposed that a chord's root is its most salient virtual pitch, the pitch implied by the subharmonic pattern of its partials. Parncutt (1988, 1989) turned this into a model of root salience and root ambiguity that also predicts weak "missing-fundamental" pitches at pitch classes not in the chord (Parncutt et al. 2019, *Music Perception* [PR] https://static.uni-graz.at/fileadmin/_Persoenliche_Webseite/parncutt_richard/Pdfs/ParncuttEtAl2019ToneProfiles.pdf; pitch salience in chords of harmonic complex tones, Jyväskylä [T/PR] https://jyx.jyu.fi/jyx/Record/jyx_123456789_20947). The consequence for us is that a triad *perceptually* implies pitches beyond its notes. In C–E–G the B is a strong subharmonic match (the E h3 and G h5 coincidence above), so the model already calls "C(maj7)" partly ambiguous.
- **Training effects.** Musicians identify chords more accurately than non-musicians, mainly for familiar diatonic chords. Non-musicians were sensitive only to the major/minor distinction (Bidelman lab 2024, *Brain Sciences* [PR] https://bidelman.lab.indiana.edu/pdfs/brainsci2024.pdf; Psychonomic study [PR] https://link.springer.com/article/10.3758/BF03198453). Aural-skills curricula teach seventh-chord quality as a separate, later skill (open aural-skills texts [CN] https://uen.pressbooks.pub/auralskills/chapter/chord-quality/, https://intmus.github.io/intas19-20/14-mastery-and-consolidation/dictation4.html). I found no study that gives a threshold for identifying the 7th as a function of voicing or register. The claim that a 7th in an inner voice in a low or middle register, masked by the triad's partials, is the least salient case is my inference from the coincidence table and masking, not a measured result.
- **Annotator agreement (the ceiling).** Koops et al. 2019, *Journal of New Music Research* 48(3) [PR]: 50 songs, 4 expert annotators. Agreement averages **73 % on the major/minor vocabulary** and **54 % on the most complex labels** **(snippet)**. A factor analysis shows that triads, sevenths and inversions each carry different weight for different annotators. The authors report a "subjectivity ceiling", and state-of-the-art systems score about 10 % beyond it against a single reference, which means they fit one annotator's style (https://research-portal.uu.nl/ws/files/236635069/Annotator_subjectivity_in_harmony_annotations_of_popular_music.pdf; https://doi.org/10.1080/09298215.2019.1613436). Ni, McVicar, Santos-Rodríguez & De Bie 2013, IEEE TASLP [PR], show that subjectivity in the reference has a significant effect on measured accuracy and affects different system types differently (https://ieeexplore.ieee.org/document/6587770). Koops et al. also built personalised chord labels with separate root, third and seventh encodings, because annotators differ mainly on these extensions ([PR] https://arxiv.org/pdf/1706.09552).

## Q3. Music theory: a structural 7th versus a melodic one

- **Classical practice.** The chordal 7th is a dissonance. It is prepared by a common tone (like a suspension) or approached by step (like a passing or neighbour tone), and it resolves **down by step** (Open Music Theory chapter [CN] https://rwu.pressbooks.pub/musictheory/chapter/harmonic-dissonance-ii-the-seventh-chord/; Iowa State Comprehensive Musicianship [CN] https://iastate.pressbooks.pub/comprehensivemusicianship/chapter/10-5-part-writing-seventh-chords-tutorial/; Milne workbook [CN] https://milnepublishing.geneseo.edu/fundamentals-function-form-workbook/chapter/18-seventh-chords/). A **passing 7th** (for example C–B–A over a C chord in the melody) is therefore musically a non-chord tone, and many annotators write "C".
- **Jazz practice.** Seventh chords are the basic unit. Shell voicings are root + 3rd + 7th. The guide tones (3rd and 7th) define the quality and move by step through circle-of-fifths progressions (ii–V–I: the 7th of one chord falls a semitone to the 3rd of the next). Rootless voicings leave the root to the bass (Puget Sound, *Music Theory for the 21st-Century Classroom* [CN] https://musictheory.pugetsound.edu/mt21c/JazzChordVoicings.html; Harvey Mudd course notes on rootless voicings [CN] https://www.cs.hmc.edu/courses/2002/fall/mus84/rootless.pdf). The jazz 7th is therefore **sustained and voice-led**. In jazz the 5th is often omitted, so the 7th is relatively strong. In synthetic jazz renderings the 7th is always sounded, which explains why our synthetic score improves and our real-recording score does not.
- **Annotation.** For a C triad under a melodic B, practice depends on the annotator and the genre: duration and metric weight count, and so do whether the tone resolves and the house style. The Koops factor analysis is exactly about how much each annotator weighs sevenths. Billboard-style annotations are dominated by triads: maj ≈ 51–61 %, min ≈ 13–15 %, 7 ≈ 6.7 %, min7 ≈ 6.2 %, maj7 ≈ 2.2 % (Billboard + Beatles counts in Serenade [PR] https://arxiv.org/pdf/2310.11165; UFRGS thesis [T] https://lume.ufrgs.br/bitstream/handle/10183/254363/001161671.pdf) **(snippet)**. A prior of "assume triad unless the evidence is strong" is therefore justified for pop and rock. JAAH (113 jazz tracks, about 17,600 segments) exists because pop datasets lack these seventh chords (Eremenko et al., ISMIR 2018 [PR] https://ismir2018.ismir.net/doc/pdfs/206_Paper.pdf; https://mtg.github.io/JAAH).

## Q4. MIR state of the art for sevenths

- **MIREX vocabularies** (since 2013): Root, MajMin, MajMinBass, Sevenths, SeventhsBass. Sevenths = {maj, min, 7, maj7, min7, N}. mir_eval also has thirds, triads, tetrads and their inversion variants (description in 1911.04973 [PR] https://arxiv.org/pdf/1911.04973).
- **The typical drop from majmin to sevenths is about 11–15 percentage points** (MIREX wiki [PR/benchmark]):
  - Billboard 2012 subset, as evaluated in 2013: CB4 Root 79.3 / MajMin 76.4 / Sevenths 65.0; KO2 77.3 / 76.0 / 61.8; NMSD2 77.4 / 76.3 / 64.7 (https://music-ir.org/mirex/wiki/2013:Audio_Chord_Estimation_Results_Billboard_2012) **(snippet)**.
  - Billboard 2013: best MajMin 73.8, best Sevenths 60.2 (KO2) (https://music-ir.org/mirex/wiki/2013:Audio_Chord_Estimation_Results_Billboard_2013) **(snippet)**.
  - Recent deep systems reach about 69 % Sevenths on Billboard 2013 (third-party page [B] https://chordict.com/labs/mirex-2026-audio-chord-estimation). A 2026 study reports that a pop-trained model "recognises barely a third of the seventh chords" on JAAH (JSIR [PR preprint] https://arxiv.org/pdf/2610.15356) **(snippet)**.
- **Methods that help:**
  - NNLS chroma (Mauch & Dixon, ISMIR 2010 [PR] https://zenodo.org/record/1416598). This is approximate note transcription by non-negative least squares over a note dictionary with geometrically decaying harmonics, after tuning estimation and spectral whitening. It reached about 80 % on pop, with gains of **up to about 12 points on "difficult" chords**, which include sevenths **(snippet)**. It is implemented in Chordino (https://code.soundsoftware.ac.uk/projects/nnls-chroma; GPL, so describe the method only and copy no code). NNLS solves all notes jointly, which avoids the greedy order problem in Q1.
  - Separate **bass and treble chroma**, plus a dynamic Bayesian network over key, metre, chord and bass (Mauch thesis [T] https://webspace.eecs.qmul.ac.uk/s.e.dixon/phd/MatthiasMauch-PhD-Thesis.pdf; Mauch & Dixon, TASLP 2010 [PR] https://webspace.eecs.qmul.ac.uk/s.e.dixon/pub/2010/Mauch-Dixon-TASLP-2010-real.pdf).
  - **Structured training**: predicting root, bass and pitch-class set as auxiliary targets for a 170-class vocabulary (McFee & Bello, ISMIR 2017 [PR] https://archives.ismir.net/ismir2017/paper/000077.pdf).
  - **Even-chance training** that gives rare qualities equal exposure (Deng & Kwok, ISMIR 2017 [PR] https://archives.ismir.net/ismir2017/paper/000028.pdf; TASLP-style long version https://arxiv.org/pdf/1709.07153).
  - **Chord-structure decomposition** into root, triad, 7th and bass components (Jiang et al., ISMIR 2019 [PR] https://archives.ismir.net/ismir2019/paper/000078.pdf).
  - Class imbalance is a documented cause of near-zero recall on rare qualities, because models default to "maj" (Lardet 2025 thesis [T] https://arxiv.org/pdf/2512.22621).
  - Humphrey & Bello's "Four timely insights" analyse ACE ceilings and evaluation ([PR] https://www.ismir2015.uma.es/articles/294_Paper.pdf). I could not read their class-imbalance section.
- **Light non-deep options we can build ourselves:**
  1. Joint NNLS note activation in place of greedy cancellation.
  2. Beat-synchronous averaging (Bello & Pickens 2005).
  3. Bass/treble split.
  4. Hierarchical decoding (decode the triad first, then a separate binary decision on the 7th).
  5. Per-quality emission scaling (the non-deep version of even-chance training).

## Q5. Signal-processing ideas for our specific failure

- **Sustained versus moving content.** Median filtering the spectrogram along time keeps sustained partials (harmony) and removes short ones (melody notes and drums). Median filtering along frequency keeps transients (FitzGerald, DAFx 2010 [PR] https://www.audiolabs-erlangen.com/resources/aps-w23/papers/2010_FitzGerald_HarmonicPercussiveSep_DAFx.pdf). The harmonic/percussive/residual extension adds a separation factor β that controls how strictly content is assigned (Driedger, Müller & Disch, ISMIR 2014 [PR] https://audiolabs-erlangen.com/resources/2014-ISMIR-ExtHPSep/2014_DriedgerMuellerDisch_ExtensionsHPSeparation_ISMIR.pdf; FMP notebook [CN] https://audiolabs-erlangen.de/resources/MIR/FMP/C8/C8S1_HPS.html). HPSS before chroma improved chord recognition in Ueda et al.'s MIREX system (ISMIR 2009 [PR] https://iris.unipa.it/retrieve/8e75700e-a2f1-4d1a-9721-40c3a7138528/ISMIR2009.pdf; Tachibana et al., TASLP 2014 [PR] https://tachi-hi.github.io/research/pdf/tachibanaTASLP201412.pdf). Applying a *long* time-median (about 0.5–1 beat or longer) to **note activations** instead of the spectrogram is a cheap way to keep only notes that last as long as the chord.
- **Beat- or onset-synchronous segmentation**: average evidence within beats, then decide per beat (Bello & Pickens 2005; Ellis 2007 [PR] https://www.ee.columbia.edu/~dpwe/pubs/Ellis07-timbrechroma.pdf).
- **Bass and guide tones.** A 7th in the bass (third inversion) is strong evidence. A 7th that falls a semitone or tone into the 3rd of the next chord (guide-tone line) is also strong confirming evidence (sources in Q3).
- **Onset and sustain coincidence**: count the 7th only if it is active from near the chord onset (within one beat) and stays active for at least a set fraction of the span. A passing tone fails both tests. This follows from the classical definition of passing and neighbour tones in Q3. It is my design inference and has not been tested in a paper.
- **Confidence.** Compute an excess score E = observed 7th energy − expected triad leakage at that pitch class (from the table, scaled by this song's measured harmonic rolloff). Normalise it by the spread of E on segments decoded as plain triads in the **same song**, which gives a per-song z-score. Report P(7th) from a small logistic model over [z, sustain fraction, onset coincidence, bass = 7th, resolves down by step]. Leave an abstain band, given the subjectivity ceiling below.

---

## Theoretical ceiling

Expert annotators agree only **about 73 % on major/minor and about 54 % on the most complex labels** (Koops et al. 2019, JNMR **(snippet)**). The best MIREX systems lose **about 11–15 points** going from MajMin to Sevenths on Billboard (for example 76.4 → 65.0). Against a *single* reference, a realistic frame-level ceiling for "is there a 7th, and which one" on real pop or rock is therefore roughly **60–70 % for state-of-the-art systems**, and agreement between humans is not much higher. An engine that adds sevenths to a triad decoder should aim to stay within a few points of its own majmin score, not for perfect seventh recall. Song-level questions ("does this song use seventh chords?") are much easier than frame-level labels, because errors average out over many chords. Our 62 % vs 25 % separation is a reasonable starting point at that level.

---

## Ranked actions for our engine

| # | Action | Expected gain | Cost | Evidence |
|---|---|---|---|---|
| 1 | **Triad-conditioned leakage model plus a tighter window for the 7th.** Estimate global tuning, then score the 7th within ±20–25 cents (this rejects h7 at −31 cents). Subtract the leakage the decoded triad predicts at the 7th pitch class (E h3 / G h5 for maj7, E♭ h3 / C h7 for m7), using a per-song harmonic rolloff fitted on frames with confident triads. Decide on the per-song z-score of the excess, not on a fixed ratio. | Large cut in false 7ths on triad songs (the 25 %). Small loss on true 7ths. | Low (a few dozen lines) | Q1 table; Gómez HPCP; Mauch & Dixon 2010 harmonic dictionary and tuning |
| 2 | **Power-chord and distortion guard.** If the 3rd is weak relative to root and 5th and the frame is high-flatness or odd-harmonic heavy (distorted), label the chord "5" (or triad) and forbid 7ths. Alternatively, cancel the IM series by explaining the frame as a harmonic series on root/2. | Removes the 100 % false-7th case in rock | Low | IM computation in §1.4; Herbst; Juchniewicz & Silverman |
| 3 | **Keep only sustained notes.** Apply a time-median (about 1 beat) to note activations, or HPSS with a residual, and accept the 7th only if it starts within one beat of the chord onset and is active for at least about 50 % of the beat-synchronous span. | Stops melody and passing tones from producing 7ths. Recovers jazz sevenths that frame-by-frame rules lose, because evidence is pooled over the sustained span instead of requiring every frame. | Medium | FitzGerald 2010; Driedger 2014; Ueda 2009; Bello & Pickens 2005; Q3 passing-tone theory |
| 4 | **Joint note estimation instead of greedy cancellation.** Solve non-negative least squares (NNLS) for activations over a note dictionary (semitone spectrum, geometric harmonic decay), or re-check each greedily chosen note by removing it and re-fitting. | Fewer spurious B/B♭ notes created by triad partials. Better maj7/7 discrimination (Mauch reports up to about 12 points on difficult chords). | Medium (an NNLS solver for about 84 notes per frame, fine in TypeScript) | Mauch & Dixon 2010; Klapuri 2006; Duan et al. 2010 |
| 5 | **Hierarchical decision with priors, bass and voice leading.** Decode root and triad first, then make the 7th a separate binary decision whose prior depends on the song (a song-level "seventh-style" score) and on harmonic function (V → dom7). Add bass/treble chroma and a voice-leading bonus when the 7th resolves down by step to the next chord's 3rd. Output a calibrated P(7th) with an abstain band. | Better 7th precision and recall trade-off, plus calibrated confidence. Addresses class imbalance. | Medium | McFee & Bello 2017; Deng & Kwok 2017; Jiang et al. 2019; Mauch thesis (bass/treble); Open Music Theory and Puget Sound (guide tones); Koops et al. 2019 (abstain region) |

Gains are qualitative estimates based on the literature. None has been measured on our corpus. The suggested order of work is 1 → 2 → 3, because each is cheap and targets one of the failure modes we measured.
