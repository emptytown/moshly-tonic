# Research notes: musical mode (music-theory and music-cognition sources)

Collected by a research agent on 2026-11-29. Full texts could not be opened from the session, so every claim and number comes from search summaries and is flagged; check the PDFs before quoting. The thresholds in the mode table are proposals, not published values. Methods only, no code.

# Mode: how it is defined, heard and detected, and what our engine should do about it

Research note, 29 November 2026. No repository files were changed.

## Read this first: what was and wasn't checked

- **Full texts were not read.** WebFetch could not reach any outside host in this session: escholarship.mcgill.ca, midside.com and rockcorpus.midside.com all failed DNS. Every claim below comes from search-engine summaries of the cited pages, so treat all numbers as **[snippet]** until someone checks the full text. To check the primary PDFs, the session's network settings need these hosts allowed: `www.midside.com`, `rockcorpus.midside.com`, `escholarship.mcgill.ca`.
- **[recall]** marks something I know from background knowledge and could not verify this session.
- **[proposal]** marks thresholds and weights I designed. The literature does not give them.
- Source tags: PR = peer-reviewed, TH = thesis, CN = course notes or open textbook, BK = book, BL = blog/forum.

---

## 1. Theory: how mode is defined and recognised

### 1.1 Two meanings of "mode"
- Harold Powers (New Grove, "Mode") says "mode" has a twofold sense: a **"particularized scale"** (a pitch collection with a fixed tonic) or a **"generalized tune"** (stock melodic and cadential behaviour), or both. [snippet] — https://www.wikiwand.com/en/Modal_music (secondary summary of Powers; BK citation)
- In Renaissance and Gregorian theory a mode is identified by its **final** (finalis), its **reciting tone** (tenor/cofinal) and its **ambitus** (authentic vs plagal). The textbook rule for classifying chant uses the final, the range and the initial note. [snippet] — https://en.wikipedia.com/wiki/Plagal_modes ; Cornelissen et al. ISMIR 2020 (PR) https://program.ismir2020.net/static/posters/232.pdf
- **For the engine:** "tonic" maps to the final, and "pitch collection" maps to the particularized scale. We already have both. The *generalized tune* part is what we lack: the characteristic progressions and cadences that give each mode its identity. Our 93–97 % single-collection cases fail exactly on this.

### 1.2 Rock and pop
- **Everett (2004, MTO 10.4, PR, open):** rock has no single tonal behaviour, only a spectrum of six tonal systems. They run from major-mode-with-mixture, through modal systems (mixture from modal degrees) and blues-based systems, to minor-pentatonic power-chord systems. — https://www.mtosmt.org/issues/mto.04.10.4/mto.04.10.4.w_everett.php , table: https://mtosmt.org/issues/mto.04.10.4/w_everett_table1.html
- **Moore (1992 "Patterns of Harmony"; *Rock: The Primary Text*):** many rock progressions can be understood modally, usually as Ionian, Mixolydian, Dorian or Aeolian, with one governing mode assigned to each pattern. Critics say the taxonomy sometimes ignores chromaticism. [snippet, via Temperley 2011 and Biamonte 2010] — https://mtosmt.org/issues/mto.11.17.4/mto.11.17.4.temperley.html
- **Biamonte (2010, Music Theory Spectrum 32/2, PR):** gives a functional reading of rock-specific triadic modal and pentatonic patterns. These include the double-plagal ♭VII–IV–I and the Aeolian ♭VI–♭VII–i. — https://escholarship.mcgill.ca/downloads/73666866p (could not open); summarised in Open Music Theory (CN) https://viva.pressbooks.pub/openmusictheory/chapter/modal-schemas/
- **Temperley (2011, "Scalar Shift in Popular Music", MTO 17.4, PR, open):**
  - The usual scale categories do not capture popular music's variety of collections.
  - A *scalar shift* is felt when the music moves outside the prevailing collection, **especially when the move is emphasised (rhythmically or texturally) and involves several pitch classes**.
  - Shifts often mark section boundaries or a change of mood.
  - He concedes that "the role of modal organization in rock has been somewhat overstated by these authors, myself included."
  - https://mtosmt.org/issues/mto.11.17.4/mto.11.17.4.temperley.html
- **Temperley's "supermode"** (2001; reprised in *The Musical Language of Rock*, 2018): rock's primary collection is the union of the major and minor ("Mixolydian + Dorian") pitch classes around one tonic. [snippet, via review] — https://mtosmt.org/issues/mto.23.29.1/mto.23.29.1.heetderks.html
- **de Clercq & Temperley (2011, Popular Music 30/1, PR):**
  - Corpus: 100 Rolling Stone songs, analysed in Roman numerals by both authors, who agreed **over 90 %**. [snippet] — https://core-prod.cambridgecore.org/core/journals/popular-music/article/corpus-analysis-of-rock-harmony/C5210A8EC985DDF170B53124F4464DA4
  - Finding: IV > V, and **♭VII is the most frequent non-diatonic root**.
  - Root counts in the RS 5×20 corpus: 1 = 3,058 (.328); 4 = 2,104 (.226); 5 = 1,516 (.163); ♭7 = 748 (.081). [snippet] — de Clercq 2021, https://www.midside.com/publications/declercq_2021_fdomc.pdf ; slides: https://www.midside.com/presentations/declercq_2010_nemcog_slides.pdf
- **Doll (*Hearing Harmony*, 2017, BK, open access on Fulcrum):** IV, V and ♭VII are the most common **pre-tonic** chords. [snippet, via the MTO review] — https://www.mtosmt.org/issues/mto.18.24.1/mto.18.24.1.declercq.php
- **Clement (*Rock Tonality Amplified*, 2023, BK):** a full method of "position finding" and tonicization for Ionian, Aeolian, Dorian, Mixolydian, Lydian and Phrygian tonics, plus "steady-scale" vs "steady-tonic" systems. [snippet: table of contents only] — https://www.routledge.com/Rock-Tonality-Amplified-A-Theory-of-Modality-Harmonic-Function-and-Tonal/Clement/p/book/9781032291444
  - The steady-scale vs steady-tonic distinction is precisely the distinction between our two failure types.
- **McDonald (2000, Popular Music 19/3, PR):** in guitar-based alternative rock, **power chords (no third) and cross relations obscure the sense of mode** on purpose. This matters for Thurston Moore. — https://core-prod.cambridgecore.org/core/journals/popular-music/article/exploring-modal-subversions-in-alternative-music/450EC79D7F4973638E6A8CE66D0DE2EE
- **Double tonic and multiple centres:**
  - Nobile (2020, MTS 42/2, PR): relative major and minor can coexist as a "double-tonic complex", with neither superior. [snippet] — https://theory.esm.rochester.edu/integral/35-2022/ferrandino
  - Ferrandino (2022, Intégral 35, PR): "multi-centric complexes", including cases where the melody centres on G while the bass and harmony give B minor. — same URL
  - Spicer (2017, MTO 23.2, PR): fragile, emergent and absent tonics. — https://mtosmt.org/ojs/index.php/mto/article/view/342
  - de Clercq (2021, MTO 27.4, PR): "six-based minor", i.e. treat the minor tonic as vi of the relative major, as Nashville numbers do. — https://mtosmt.org/issues/mto.21.27.4/mto.21.27.4.de_clercq.html
- **Tagg (*Everyday Tonality II*, BK, CC-licensed):**
  - "Tonal" is classical-centric. In rock and country, **Dorian and Mixolydian are extremely important**.
  - V→I does not trump other cadences.
  - "Dual tonicity": two modes with their own tonics in superposition.
  - Groove shuttles such as Gm7–C7 (Pink Floyd) are heard as one tonal entity.
  - [snippet, via IASPM review and Ethan Hein blog] — https://iaspmjournal.net/index.php/IASPM_Journal/article/download/594/pdf_1/0 ; https://ethanhein.com/wp/2017/philip-taggs-everyday-tonality/ (BL)

### 1.3 Characteristic progressions (Open Music Theory, Lavengood, CN)
Source: https://viva.pressbooks.pub/openmusictheory/chapter/modal-schemas/ (mirror: https://human.libretexts.org/Bookshelves/Music/Music_Theory/Open_Music_Theory_2e_(Gotham_et_al.)/07%3A_Popular_Music/7.12%3A_Modal_Schemas)

- **Aeolian:**
  - subtonic shuttle i–♭VII
  - Aeolian shuttle i–♭VII–♭VI–♭VII
  - Aeolian cadence ♭VI–♭VII–i (or I)
  - lament
- **Mixolydian:**
  - subtonic shuttle with a *major* tonic (I–♭VII)
  - double plagal ♭VII–IV–I
- **Dorian:** the Dorian shuttle i–IV. **A major IV over a minor tonic is "the primary marker" of a Dorian song**, which would otherwise sound minor or Aeolian.
- **Lydian:** shuttle I–II♯; cadence II♯–IV–I.
  - **If II♯ goes to V, read it as V/V (tonal), not Lydian.** Resolution decides the label. — Open Music Theory (CN), same chapter
  - The Gamut article (2011) argues Lydian matters more in 1970s–80s rock than was thought. — https://voljournals.utk.edu/gamut/vol6/iss1/4 (PR)
- **Caveat from the same chapter:** "a modal schema may be used without the entire song being strictly within that mode." This is the textbook basis for reporting "major with borrowed ♭VII".

### 1.4 Phrygian vs Neapolitan
- ♭II in a minor key is the Neapolitan, also called "Phrygian II". Schenkerians such as Schachter **do not take it as a shift to Phrygian**; the label refers to colour only. [snippet] — https://wikipedia.com/wiki/Neapolitan_chord ; Aldwell–Schachter ch. 29 workbook (TX) https://sfcm.edu/node/26090
- In tonal use, N moves to **V** (often through a cadential 6/4). A **direct ♭II→i**, with no major V and no leading tone, is the Phrygian marker. [recall: standard textbook doctrine]
- The **Andalusian cadence** (iv–♭III–♭II–I in Phrygian terms) is Phrygian with a variable third: a "Phrygian dominant" flavour. — https://en.wikipedia.org/wiki/Andalusian_cadence (BL-level)

### 1.5 Jazz chord-scale theory (Dorian)
- Chord-scale theory (Russell → Berklee, Aebersold, Baker, Coker) assigns **Dorian, Phrygian or Aeolian to a m7 chord** depending on its function. **Chord-scales are not key centres.** — Open Music Theory (CN) https://viva.pressbooks.pub/openmusictheory/chapter/chord-scale-theory/
- Dorian is the default over ii and the most common jazz minor sound. "So What" has AABA form, D Dorian with a bridge in E♭ Dorian. — https://open.maricopa.edu/mtc130/chapter/what-is-a-mode/ (CN); https://blog.uvm.edu/tgcleary/2016/11/08/now-what-a-modal-melody-collage/ (BL, academic author)
- **For the engine:** a one-chord m7 vamp whose collection includes the major 6th should be reported as Dorian. This is the normal case in jazz, funk and soul, not an exception.

### 1.6 Modal mixture vs a real mode change
- Mixture means borrowing from the parallel mode. A borrowed chord **keeps its function**. Shifting to the parallel minor is **not** a modulation, because the tonic is unchanged. — Open Music Theory "Modal mixture" (CN) https://viva.pressbooks.pub/openmusictheory/chapter/modal-mixture/ ; intmus lesson (CN) https://intmus.github.io/inttheory/17-mode-mixture/a1-ex-intromodemix.html
- Analysis rule: label ♭VII as **V/♭III** when it resolves to ♭III, otherwise as ♭VII. — intmus (CN), same URL
- Temperley's criterion for a *shift*: the new degrees are emphasised, several pitch classes change, and the change aligns with a section boundary (§1.2).

---

## 2. Perception and cognition

- **Tonal hierarchy (Krumhansl–Kessler)** comes from probe tones with classical cadences. In **rock**, probe-tone ratings give a **significantly less differentiated hierarchy** than classical ones (Vuvan & Hughes 2021, Music Perception 38/5, PR). — https://opus.uleth.ca/items/03f77b2d-110b-46b6-866a-c7fcf63027a6
  - Consequence: K-K profiles will under-separate modes in rock. Our tonic success suggests the centre survives; the mode does not.
- **Distributional vs structural cues:** key profiles predict key identification (Temperley & Marvin 2008, cited in Farbood ICMPC 2010). But structural and order factors also matter (Matsunaga & Abe; Butler's "rare interval" theory). Butler argued that K-K profiles leave out progressions and voice leading; Krumhansl replied that the tritone rule has limited reach.
  - Farbood ICMPC 2010 (PR): https://bpb-us-e1.wpmucdn.com/wp.nyu.edu/dist/f/11865/files/2020/08/Farbood-ICMPC2010-Keyfinding.pdf
  - Butler & Brown 1984 (PR): https://acousticslab.org/RECA293/293Files/293Downloads/ButlerAndBrown1984_Tonal.pdf
  - Parncutt 2011 (PR): https://static.uni-graz.at/fileadmin/_Persoenliche_Webseite/parncutt_richard/Pdfs/Pa11_tonic.pdf
- Listeners **infer a tonic early and keep it**, even against much diatonic contrary evidence (Brown, Butler & Jones 1994, summarised by Karpinski, MTO 27.2, PR). — https://mtosmt.org/issues/mto.21.27.2/mto.21.27.2.karpinski.html
  - This is an argument for weighting **the first tonic arrival and repetition**.
- **White (2018, MTO 24.2, PR):** contrasts *feedforward* key models (pitch distribution) with *feedback* models, where key is decided together with harmony, cadence and metre. The feedback models matched musicians' judgements better. — https://mtosmt.org/issues/mto.18.24.2/mto.18.24.2.white.php
- **Mode familiarity and affect (Temperley & Tan 2013; Tan & Temperley 2017, Music Perception, PR):**
  - Rated happiness: Ionian > Mixolydian > Lydian > Dorian > Aeolian > Phrygian. Happiness falls as degrees are lowered.
  - Ionian and Aeolian are the most familiar and highest-rated endings.
  - Implication: listeners **assimilate Mixolydian to major and Dorian to minor** unless the characteristic degree is salient.
  - Sources: https://davidtemperley.com/wp-content/uploads/2015/11/temperley-tan.pdf ; https://davidtemperley.com/wp-content/uploads/2017/01/tan-temperley17.pdf
- **Huron (*Sweet Anticipation*, BK):** scale-degree qualia (stability, attraction) are learned from statistics; major/minor affect is learned. [snippet] — https://www.frontiersin.org/articles/10.3389/fpsyg.2014.00072/full
- **Weighting of bass, final chord, metre and melody:**
  - I found **no controlled experiment that ranks these cues for popular music**. This is a real gap.
  - The best available evidence is computational. Temperley & de Clercq (2013, JNMR 42/3, PR) report that combining **melodic scale-degree distribution + chord-root distribution + metrical placement of chords** gives good key-finding. [snippet] — https://www.tandfonline.com/doi/abs/10.1080/09298215.2013.788039
  - The same paper finds **♭7 more frequent in melody than in harmony** ("melodic–harmonic divorce"). [snippet] — Semantic Scholar entry https://www.semanticscholar.org/paper/Statistical-Analysis-of-Harmony-and-Melody-in-Rock-Temperley-Clercq/ff6366e0e8d5a567cc5197f5f41ac352755b1b1a
  - A "87 % accuracy" figure appeared in one snippet with no context. **Unverified.**
  - Ferrandino shows bass/harmony and melody can project **different** centres (§1.2), so bass is not infallible.
  - Chant classification uses the **final** as its strongest cue (§3).

---

## 3. Computation: published methods

| Domain | Method | Result | Source |
|---|---|---|---|
| Rock (symbolic) | Melodic scale-degree + chord-root profiles + metrical weighting | "good" key-finding; exact % unverified [snippet] | Temperley & de Clercq 2013 (PR) https://www.tandfonline.com/doi/abs/10.1080/09298215.2013.788039 |
| Rock (symbolic) | k-means on melodic distributions | two clusters: major pentatonic vs pentatonic union [snippet] | Heetderks review (PR) https://mtosmt.org/issues/mto.23.29.1/mto.23.29.1.heetderks.html |
| Irish tunes (symbolic) | **Decision tree on a known tonic: 3rd (major vs minor), then 7th (Ionian vs Mixolydian) and 6th (Aeolian vs Dorian)** | ~half of TheSession tunes come out major; few ambiguous; **94 % of user annotations compatible** [snippet] | arXiv 2607.12673 (preprint) https://arxiv.org/pdf/2607.12673 |
| Irish (symbolic + audio) | New key profiles for modal Irish music | beat existing profiles [snippet; no %] | Beauguitte, Duggan & Kelleher SMC 2017 (PR) https://core.ac.uk/download/301311608.pdf |
| Irish (symbolic) | Unsupervised clustering into 4 modes; preprocessing matters | — | Navarro-Cáceres et al. 2025 Applied Sciences (PR) https://mdpi.com/2076-3417/15/6/3162 |
| Irish (data analysis) | Clustering by mode | Dorian ≈ minor, major ≈ Mixolydian; many tunes change mode between A and B parts | Substack (BL) https://cramerw.substack.com/p/how-can-we-use-data-to-determine |
| Gregorian chant | Textbook (final, range, initial) vs pitch profiles vs motif "natural units" | **86–90 % F1 pitch-based; 93–95 % with motifs; 81–83 % even without pitch** | Cornelissen, Zuidema, Burgoyne ISMIR 2020 (PR) https://program.ismir2020.net/static/posters/232.pdf |
| Audio, Western | Diatonic **scale** (collection) estimation by multiplicative chroma matching; tonic is a separate step | fewer errors than template matching [snippet] | Weiß 2013; Weiß & Habryka CIM 2014 (PR) https://www.audiolabs-erlangen.com/resources/MIR/SMD/western-music/2013_Weiss_GlobalKeyExtraction.pdf |
| Audio, Western | DBN jointly inferring metre, key, chord and bass from bass + treble chroma | 71 % chords (MIREX 2008) | Mauch & Dixon 2010 TASLP (PR) https://webspace.eecs.qmul.ac.uk/s.e.dixon/pub/2010/Mauch-Dixon-TASLP-2010-real.pdf |
| Audio, EDM | Corpus-derived profiles; argues major/minor is too narrow and calls for modal / "ambivalent" labels | — | Faraldo PhD 2017 (TH) https://zenodo.org/records/1154586 |
| Audio, classical vs pop | Cognitive profiles vs ML; profiles degrade on pop and rock | — | Gómez & Herrera ISMIR 2004 (PR) https://archives.ismir.net/ismir2004/paper/000164.pdf |
| Indian raga (audio) | **Tonic-normalised** pitch distributions | tonic error 4.2 %, raag error 10.3 % (21 raags) | Chordia & Şentürk 2013 CMJ (PR), via https://repositori.upf.edu/items/42366ae1-64ee-434a-a6c9-a903f9e1cb7b ; Koduri et al. 2012 JNMR (PR) |
| Indian raga | Tonic identification by multipitch + ML | ~90 % average over 6 datasets | Gulati et al. 2014 JNMR (PR) https://compmusic.upf.edu/node/323 |
| Indian raga | Time-delayed melody surfaces (sequential, not just distributional) | large gain over pitch-distribution methods | Gulati et al. ISMIR 2016 (PR) https://archives.ismir.net/ismir2016/paper/000030.pdf |

**Lessons from this table:**
1. Every successful mode system **finds the tonic first and normalises to it**: raga, maqam, Irish and chant all do this. Our architecture is already right.
2. **Distributions alone hit a ceiling.** Sequence and motif features add 5–10 points in chant and raga. Our counterpart is chord progressions and cadences.
3. Within one collection, the folk decision tree (3rd → 6th / 7th) is the simplest published method and matches annotators about 94 % of the time.

**Corpora:**
- **RS 200** (de Clercq & Temperley): Roman-numeral analyses by two annotators, melodic transcriptions, timing data. Licence **CC BY 4.0** per the project portal. Key changes are annotated; 31 of 200 songs modulate. — https://rockcorpus.midside.com/ ; unofficial JSON mirror https://github.com/danigb/rock-corpus
  - Mode is **not** an explicit label, but can be **derived** from the chord symbols (e.g. ♭VII share, IV-in-minor).
  - Key/tonic agreement between the two annotators is about **97 %**. [snippet]
- **McGill Billboard:** the header carries `# tonic:` only (pitch class of the opening key), `?` when unclear, and later `tonic:` lines for key changes. **No mode label.** Chords use Harte syntax. — https://ddmal.music.mcgill.ca/research/The_McGill_Billboard_Project_(Chord_Analysis_Dataset)
- **Annotator subjectivity in harmony:** about 10 % disagreement between experts; Krippendorff's α ≈ 0.667; 94 % root agreement in a Rolling Stone set. — Koops et al. 2019 JNMR (PR) https://www.tandfonline.com/doi/pdf/10.1080/09298215.2019.1613436
- **No published inter-annotator agreement on *mode* in popular music was found.**

---

## 4. Ambiguity, and how to report it honestly

- Theorists do not force one label:
  - Everett uses a spectrum of systems.
  - Temperley uses scalar shift at section boundaries.
  - Nobile and Ferrandino use double tonic and multi-centric complexes.
  - Spicer uses fragile and absent tonics.
  - Tagg uses dual tonicity.
  - Open Music Theory says a schema may appear without the whole song being in that mode.
  - Billboard writes "?" when no key dominates.
- **So reporting should be layered** [proposal]:
  1. **Centre** (tonic pitch class + confidence).
  2. **Collection** (the dominant pitch set and its coverage %).
  3. **Mode name**, chosen only when the characteristic degree is unambiguous; otherwise a family ("major-ish: Ionian/Mixolydian") or the *supermode*.
  4. **Exceptions:** borrowed chords with counts, or a per-section mode.
- Suggested phrasings:
  - "D — Mixolydian in the chorus (C major chord, 22 % of the chorus)"
  - "C major, with ♭VII borrowing (B♭ in 6 % of bars, never at cadences)"
  - "F minor (Dorian colour: D natural in 31 % of minor-chord time)"
  - "E♭ / G — same notes, centre ambiguous; bass favours E♭ 58/42"
- Inter-annotator agreement on mode: **not measured** in anything I found. Chord-level α is about 0.67 and key/tonic agreement about 90–97 % [snippet]. Expect mode agreement to be lower than tonic agreement. Use compatibility scoring (§5f).

---

## 5. Design for our engine

Notation: t = tonic from our existing tonic stage. E[d] = energy at scale degree d (0–11 semitones above t), after the noise floor, from three separate streams:
- **E_all**: full chroma.
- **E_bass**: bass chroma.
- **E_tonicChord**: chroma only in frames whose chord root is t (from our chord sequence).

### 5a. Mode decision for a known tonic: the characteristic-degree test

Five binary contrasts (degree pairs), following the Irish decision tree (arXiv 2607.12673) and the standard mode definitions:

| Contrast | Low / high | Separates |
|---|---|---|
| C2 | ♭2 (1) / 2 (2) | Phrygian & Locrian vs the rest |
| C3 | ♭3 (3) / 3 (4) | minor family vs major family |
| C4 | 4 (5) / ♯4 (6) | Lydian vs the rest (and ♭5 for Locrian) |
| C6 | ♭6 (8) / 6 (9) | Aeolian & Phrygian vs Dorian (minor family); harmonic-major / Mixolydian ♭6 in major |
| C7 | ♭7 (10) / 7 (11) | Mixolydian, Dorian & Aeolian vs Ionian & Lydian; harmonic and melodic minor |

For each contrast compute r = log((E_hi + ε) / (E_lo + ε)). Rules [proposal]:

1. **C3 is decided from E_tonicChord first, not from E_all.** The third of the tonic chord defines the family; the folk tree also puts the 3rd at its root.
   - This fixes the Fm7/Dm7 vamp: global A-natural from Dm7 must not flip F minor to F major.
   - Only fall back to E_all when tonic-chord frames are fewer than about 10 % of the time.
2. For C6, C7, C2 and C4, use E_all **minus the energy of chord tones of non-tonic chords that are themselves explained as borrowed** (iterate once). Also keep a separate melody/treble estimate, because ♭7 is over-represented in rock melody vs harmony (Temperley & de Clercq 2013).
3. **Decision bands per contrast:** |r| ≥ log 2 → decided; log 1.33 ≤ |r| < log 2 → "leaning"; below that → "both present" (mixture or supermode).
4. **Weights for the overall confidence:** C3 = 0.4, C7 = 0.2, C6 = 0.2, C2 = 0.1, C4 = 0.1. The weights follow each contrast's frequency in rock (Ionian, Mixolydian, Dorian and Aeolian dominate per Moore, Tagg and de Clercq–Temperley; Lydian and Phrygian are rarer). Tune them on data later.
5. The mode is the scale whose degree choices agree with every *decided* contrast. Undecided contrasts become alternatives in the output (e.g. "Dorian/Aeolian, 6th unclear").

This replaces "share of chroma energy covered by each scale": all diatonic modes on the same collection cover the same energy, so coverage cannot discriminate them.

### 5b. Chord-progression evidence

Count over the chord sequence, weighted by duration × metrical strength (Temperley & de Clercq: metrical placement helps). Add a bonus when the event sits at a section end or the tonic arrival follows it.

| Pattern | Votes for | Votes against / notes |
|---|---|---|
| ♭VII→I, I↔♭VII shuttle, ♭VII–IV–I | Mixolydian (if I is major) | — |
| V(major)→I, vii°→I | Ionian | Mixolydian |
| i↔IV(major), i–IV–i | Dorian | Aeolian |
| ♭VI–♭VII–i, i–♭VII–♭VI | Aeolian | Dorian |
| ♭II→i directly, i↔♭II, iv/♭vii minor chords | Phrygian | — |
| ♭II→V(major)→i | minor with Neapolitan (tonal) | Phrygian |
| I↔II(major), II→I or II→IV | Lydian | — |
| II(major)→V | V/V in major | Lydian |
| V(major)→i with ♭6 | harmonic minor | — |

- Combine as a log-likelihood ratio added to 5a. Proposed weight: progression evidence = 0.5 × degree evidence, per contrast. Sequence features gave chant and raga 5–10 points over distributions (Cornelissen 2020; Gulati 2016).

### 5c. "Major with borrowed ♭VII" vs "Mixolydian" [proposal, from Temperley's scalar-shift criteria and the mixture definition]

Let p7 = share of chord-time (or melody-time) containing ♭7, and q7 = share containing natural 7 (V major, vii°, maj7 on I, iii).

- **Mixolydian:** p7 ≥ 0.10 **and** q7 < 0.03, **or** ♭VII→I appears at ≥ 50 % of the section's cadences.
- **Major + borrowed ♭VII:** both present; V→I cadences dominate; ♭VII is short, weak-beat or mid-phrase.
- **Section shift (Mixolydian in the chorus):** the contrast flips sign between Viterbi key-path segments that line up with section boundaries, and ≥ 2 degrees or a cadence change are involved. This is Temperley's "emphasised, several pitch classes".
- **Same logic for the minor side:**
  - Dorian vs minor-with-IV: count IV(major) at cadence and loop positions.
  - Phrygian vs minor-with-N: whether ♭II goes to V or to i, and whether a major V (leading tone) exists.

### 5d. Mode per section
- Run 5a–5c **per segment** of the existing key-over-time path, with segments ≥ 8 bars, or per detected section if structure is available.
- Add a separate **mode-change** state to the Viterbi with a high switching cost: same tonic, different collection.
- Report a global mode only if ≥ 70 % of the duration agrees; otherwise report sections.
- This directly handles *Heaven or Las Vegas*: verse Ionian, refrain Mixolydian through C(add9) = ♭VII.

### 5e. Same collection, which centre? (Honest James; José Cid)
These are tonic/rotation disputes inside a collection, not mode disputes. Rank candidate centres within the collection by:
- bass time-share on the root
- chord-root time-share
- first and last tonic arrival
- cadence targets (any chord →X at section end)
- leading-tone resolution into X (e.g. E→F in "F–G♭–E–F" strongly supports F)
- melody final notes

If the top two are within about 15 %, report both, as in Nobile and Ferrandino. Example: "E♭ Ionian / G Phrygian — same notes; bass favours …". With power chords (no thirds; McDonald 2000) mark the C3 contrast as "undefined".

For José Cid: E-natural→F as a leading tone, plus ♭II = G♭, plus minor iv (B♭m) and ♭vii (E♭m), gives **F Phrygian with a raised-7 leading tone (Phrygian-dominant / Andalusian colour)**. Only call it B♭ minor if F is never a cadential goal and B♭ holds bass and root time.

### 5f. Presenting it to a musician
Show one line plus evidence:

> **A Mixolydian** (centre A, confident) · notes: A major scale with G♮ (G♮ 88 % / G♯ 12 %) · evidence: G→A ×9 at phrase ends, D–A shuttle · alt: A major with ♭VII (23 %)

Rules:
- Always give the *characteristic degree* in words ("♭7 instead of 7").
- Name borrowed chords as Roman numerals with counts.
- Show per-section bands on the timeline.
- Never print a mode name when its contrast is undecided; print the family or "same notes as C major".

### 5g. Evaluating with little labelled data
1. **Compatibility scoring**, as in the TheSession study:
   - An answer is *correct* if it equals the gold mode.
   - It is *compatible* if it differs only in a contrast the gold annotator marked as ambiguous.
   - Score tonic, family (C3) and full mode separately, plus a confusion matrix.
2. **Gold set:** 40–60 recordings chosen to stress each contrast (≥ 5 per mode: Mixolydian, Dorian, Phrygian, Lydian, plus mixture cases).
   - Two musicians label independently (centre, collection, mode, sections, "ambiguous" flags).
   - Report Cohen's κ, because no published baseline exists.
3. **Synthetic stress tests:** render known progressions with our own synth: ♭VII–IV–I; i–IV; ♭II–i vs ♭II–V–i; I–II–IV; Fm7–Dm7. Check each rule in isolation with no labels needed. Make these unit tests.
4. **Symbolic calibration** (licence permitting, CC BY 4.0): derive mode labels from RS 200 Roman numerals (♭VII share, IV in minor, ♭II) and use the derived chord-share distributions to set the 5c thresholds. Billboard gives tonic-only checks.
5. **Ablations:** degree test alone vs + tonic-chord C3 vs + progressions vs + sections, on the same gold set.

---

## Summary table

| Mode | Characteristic degree(s) vs nearest mode | Characteristic progressions | Common confusion | Discriminating test |
|---|---|---|---|---|
| Ionian | 7 (vs Mixolydian), 4 (vs Lydian) | V→I, vii°→I, IV–V–I | Mixolydian (♭VII borrowing); Lydian | C7 r ≥ log 2 and V→I cadences; C4 natural |
| Mixolydian | ♭7 with major 3 | I–♭VII, ♭VII–I, ♭VII–IV–I, v minor | Ionian + borrowed ♭VII | p7 ≥ 0.10 and q7 < 0.03, or ♭VII→I at ≥ 50 % of cadences |
| Lydian | ♯4 with major 3 | I–II(major), II–IV–I | V/V in major (II→V) | II resolves to I/IV, not V; C4 r ≥ log 2 |
| Dorian | major 6 with minor 3 | i–IV(major), i7 vamp, i–ii–i | Aeolian (minor key with borrowed IV); relative major (ii of ♭VII) | C3 from tonic chord = minor; C6 favours 6; IV major on loop/cadence positions |
| Aeolian | ♭6 with minor 3 (vs Dorian); 2 (vs Phrygian) | ♭VI–♭VII–i, i–♭VII–♭VI | Dorian; harmonic minor (V major); relative major | C6 favours ♭6; no V major (C7 low) |
| Phrygian | ♭2 with minor 3 | ♭II–i, i–♭II, iv/♭vii minor; Andalusian iv–♭III–♭II–I | minor key with Neapolitan; relative major (♭VI as I); iv as centre | ♭II→i directly and no ♭II→V(major); centre ranking (bass, cadence goal, leading tone) |
| Locrian | ♭2 and ♭5 | rare (i°–♭II) | Phrygian; relative major | C4 ♭5 vs 5 on tonic chord; report only if tonic triad is diminished |
| Harmonic minor | ♭6 + 7 | V(major)→i | Aeolian | C7 favours 7 within minor family, with V→i |
| Melodic / jazz minor | 6 + 7 with minor 3 | i(maj7), IV7–V | Dorian | C7 favours 7 and C6 favours 6 |

---

## Six changes, ranked by expected gain ÷ cost

1. **Decide the 3rd (major vs minor family) from tonic-chord frames and bass, not global chroma.**
   - Gain: fixes parallel confusions like the Fm7/Dm7 vamp; protects every downstream decision.
   - Cost: low (one weighted chroma over frames with root = t).
2. **Replace scale "coverage" ranking with the characteristic-degree contrast test** (5 log-ratios, decision bands, weights).
   - Gain: high. Coverage cannot separate modes of one collection; this is exactly what fails in Tender, So What and Heaven or Las Vegas.
   - Cost: low.
3. **Add progression evidence** from our chord sequence (the 5b pattern table, weighted by duration, metre and cadence position).
   - Gain: high for Mixolydian/Ionian, Dorian/Aeolian and Phrygian/Neapolitan. Literature reports +5–10 points from sequence features in comparable domains.
   - Cost: medium (pattern matcher over existing chords).
4. **Per-section mode** on the existing Viterbi key path, with a same-tonic mode-change state and a 70 % rule for a global label.
   - Gain: medium-high (Heaven or Las Vegas; verse/chorus shifts).
   - Cost: medium.
5. **Mixture-vs-mode rule** (p7/q7 shares, cadence position, section alignment) and **layered output**: centre → collection → mode/family → borrowed chords with counts, plus alternatives.
   - Gain: medium; mostly honesty and fewer "wrong" answers on borderline songs.
   - Cost: low-medium.
6. **Centre ranking inside a collection** (bass share, root share, cadence goals, leading-tone resolution, first/last tonic), with a "dual centre" report when within 15 %.
   - Gain: medium for Honest James and José Cid types.
   - Cost: medium.

Evaluation for all six: synthetic progression unit tests (free), a 40–60-song two-annotator gold set with compatibility scoring and κ, and optional threshold calibration on RS 200 chord statistics (CC BY 4.0).
