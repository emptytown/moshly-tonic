# Research notes: Indian universities on acoustics and Indian music

Collected by a research agent on 2026-11-28. Full texts could not be opened from the session (zenodo.org, archives.ismir.net, repositori.upf.edu and others refused), so almost every number is marked [snippet] and must be checked against the papers before quoting. Methods only, no code; no datasets downloaded. Saraga / CompMusic data are NonCommercial: commercial evaluation needs written permission.

# Indian research on acoustics and Indian music: findings for the Tonic Engine

Date: 2026-11-28. Prepared for Tonic Engine / Tonic / Pressure / alignment tool.

## Method and limits (read first)

- **Every full-text fetch failed.** The session cannot resolve these hosts: zenodo.org, mtg.github.io, essentia.upf.edu, eurasip.org, repositori.upf.edu and archives.ismir.net. To open the PDFs they have to be allowed in the session's network settings. **All findings below come from web-search result snippets and abstracts, not from reading the papers.** Numbers are marked **[snippet]** where a search snippet is the only source. Nearly every number is in that situation, so please check the PDFs before quoting them anywhere public.
- Source tags: **[PR]** peer-reviewed, **[thesis]**, **[gov]** government or court document, **[news]** journalism or blog, **[slides]** talk slides, **[preprint]** arXiv not yet peer-reviewed.
- No code was read or copied. Essentia (AGPL) is mentioned only as a description of a method.
- No datasets were downloaded and no sign-ups were made.

---

## Q1. Tonic identification (finding Sa)

**What the research shows**

- **Indian art music has no fixed reference pitch.** The reference is the lead performer's tonic, and the tanpura is tuned to it rather than to A440.
  - Approximate tonic ranges from one source: male vocalists about 100–180 Hz, female vocalists about 160–280 Hz, instruments about 140–200 Hz **[snippet]**. Source: Gulati et al. / arXiv 1906.08916, https://arxiv.org/pdf/1906.08916 [preprint].
  - Implication for us: a "tuning offset from A440" figure means nothing for this music. What matters is **the tonic frequency itself, in Hz**.
- **Multipitch + histogram + learned rules (Salamon, Gulati, Serra, ISMIR 2012)** **[PR]**: https://archives.ismir.net/ismir2012/paper/000499.pdf
  1. A harmonic-summation salience function, computed over the whole mix, captures the drone even when it sits under the voice.
  2. A pitch histogram is built from salience peaks.
  3. A small decision tree picks the tonic among the histogram peaks, using the salience and frequency of the Sa and Pa candidates.
  - Reported 93% accuracy, including the correct octave **[snippet]**.
  - Gulati's slides say the tree is sensitive to the candidate range, and that **110–370 Hz works best** **[slides, snippet]**: https://de.slideshare.net/SankalpGulati/tonic-identification-system-for-indian-art-music
- **Comparative evaluation (Gulati, Bellur, Salamon, Ranjani, Ishwar, Murthy, Serra, JNMR 43(1), 2014; UPF with IIT Madras and IISc co-authors)** **[PR]**: https://repositori.upf.edu/handle/10230/25675 and https://compmusic.upf.edu/node/323
  - Compares the approaches on six datasets. Multipitch combined with machine learning was best, at about 90% average accuracy **[snippet]**.
  - Accuracy was 95% for male singers and 88% for female singers. Errors cluster on recordings where the tanpura is tuned to **Ma instead of Pa**, and on female singers **[snippet]**.
- **Group-delay processing of pitch histograms (Bellur and Murthy, IIT Madras, EUSIPCO 2013)** **[PR]**: https://www.eurasip.org/Proceedings/Eusipco/Eusipco2013/papers/1569745887.pdf and https://publications.iitm.ac.in/publication/a-novel-application-of-group-delay-function-for-identifying-tonic
  - The pitch histogram is treated as the magnitude response of parallel resonators. The group-delay function is then taken, which sharpens and separates the peaks.
  - Reported 90.70% accuracy on a large, varied database **[snippet]**.
  - Follow-up: Rajan and Aiswarya, JNMR 2025, apply modified-group-delay gram summation to Indian and Turkish music **[PR, snippet]**.
- **Knowledge-based strategies (Bellur, Ishwar, Serra, Murthy 2012)** **[PR]**: https://repositori.upf.edu/items/16f2e245-f7fa-4128-a083-bad394d56e63
  - Three strategies: the "concert method", template matching, and segmented pitch histograms.
  - Underlying idea: Sa and Pa (a fifth above) are the stable anchors. The Sa–Pa pair is the template to look for.
- **Stochastic models (Ranjani, Arthi, Sreenivas, IISc, WASPAA 2011)** **[PR]**: https://dblp.dagstuhl.de/rec/conf/waspaa/RanjaniAS11.html
  - Shadja (Sa) identification from alapana using a semi-continuous GMM fitted to the pitch histogram.
  - Reported 90–100% on Carnatic music **[snippet]**.
- **Benchmark data:** the CompMusic "Indian Art Music Tonic Datasets" give a tonic in Hz plus tradition and singer gender: https://compmusic.upf.edu/ar/iam-tonic-dataset. The audio comes from commercial releases (see Q6).

**What it means for the Tonic Engine**

- **Our chroma-by-harmonic-explanation step is close to the salience step these methods use.** The missing pieces are:
  1. A **continuous pitch histogram** in cents relative to an arbitrary reference (for example 10 cents per bin), rather than 12-TET bins.
  2. A **tonic search over the 110–370 Hz range** that scores each candidate *f* by the salience at *f*, at 1.5*f* (Pa) or 4/3*f* (Ma), and at 2*f*.
  3. **Output: the tonic in Hz, plus the cents offset of that tonic from the nearest 12-TET note.** The offset can be shown as information only, not as "out of tune".
- **This fixes tuning estimates for drone-based music generally,** not just Indian music: Arabic, Turkish, Celtic pipes, Indian film songs with a drone.
- **It also gives a robust tuning reference for Western music.** A drone or a long sustained bass note is the strongest stable salience peak.
- **Failure modes to show to users:** the fifth (Pa) and the fourth (Ma) are the classic confusions. We should present the tonic as a set ("Sa = 146.8 Hz, or possibly 196 Hz if the drone is tuned to Ma"), which fits our existing conformal-prediction-set style.

---

## Q2. Raga, microtones and pitch-class distributions

**What the research shows**

- **Pitch-distribution raga recognition (Koduri, Gulati, Rao, Serra, JNMR 41(4) 2012)** **[PR]**: https://repositori.upf.edu/items/42366ae1-64ee-434a-a6c9-a903f9e1cb7b
  - Reviews 12-bin versus fine-grained (kernel-density) pitch distributions for Hindustani and Carnatic music. Preeti Rao (IIT Bombay) is a co-author.
- **12-bin vs fine-grained histograms (Ganguli and Rao, IIT Bombay)** **[PR]**:
  - ISMIR 2017: https://archives.ismir.net/ismir2017/paper/000089.pdf
  - TISMIR 2018, "On the distributional representation of ragas: experiments with allied raga pairs": https://doaj.org/article/e626ba0a809f4d709ae42e8d9c26913e
  - Uses **12-bin distributions taken only from detected stable-svara regions** as a strong baseline. Fine-grained histograms (bin width, smoothing, stable-only or all frames) are tuned to separate *allied* ragas that share the same scale, such as Deshkar and Bhupali.
  - Key lesson: ragas that share a scale differ in tonal hierarchy and phrase shape, not in their pitch set.
  - I could not confirm an exact "1200 bins per octave" figure in a primary source. 1-cent or 10-cent bins are typical in this literature.
- **Phrase and time-delay features (Gulati et al., UPF with IIT Bombay co-author Ganguli)** **[PR]**:
  - TDMS, ISMIR 2016 (https://compmusic.upf.edu/node/300): 98% on 300 Hindustani recordings across 30 ragas, and 87% on 480 Carnatic recordings across 40 ragas, using k-NN **[snippet]**.
  - Phrase-based vector space model, ICASSP 2016 (https://repositori.upf.edu/handle/10230/32879): 70% on 40 ragas, 92% on 10 ragas **[snippet]**.
  - These numbers come from **full-length concert recordings with a known tonic**. A short phone clip would score far lower.
- **Intonation is a property of the raga (Koduri, Ishwar, Serrà, Serra, JNMR 43(1) 2014)** **[PR]**: https://repositori.upf.edu/items/7240fd78-c671-4ea0-9e1d-489141e481ca
  - Uses "context-based svara distributions": pitch contours are grouped by melodic context, then each svara's peak position, width and skew are measured.
- **Just intonation vs equal temperament (Serrà, Koduri, Miron, Serra, ISMIR 2011)** **[PR]**: https://archives.ismir.net/ismir2011/paper/000008.pdf
  - Carnatic tuning leans toward **just intonation**. Hindustani tuning shows **more equal-tempered influence** (probably from the harmonium).
  - There is **no strong evidence of finer, 22-step subdivisions** **[snippet]**.
- **22 shrutis in practice (ITC Sangeet Research Academy, Kolkata: Datta, Sengupta, Dey, Nag)** **[book / PR]**:
  - Monograph: *Experimental Analysis of Shrutis from Performances in Hindustani Music* (2006): https://saarcculture.org/?p=15166
  - Related arXiv paper: https://arxiv.org/pdf/1502.03679
  - Using phase-space analysis and clustering of performance pitches, they report **a slightly better fit for 12-interval scales than for 22-shruti models**, plus evidence of a "personal scale" for each singer (J. Acoust. Soc. India, 1997) **[snippet]**.
  - Another study states flatly that the "theory of 22 sruti-s is not valid in today's raga music". Intonation is dynamic **[snippet]**: https://www.scribd.com/document/448712018/SynopsisDoctoralThesis-pdf (Madras University thesis synopsis, authorship unverified) [thesis].
- **Gamakas: notes as regions, not points.** Carnatic svaras are regions. Viraraghavan, Murthy and Aravind (IIT Madras, ISMIR 2017 and 2018) **[PR]** split the pitch curve into:
  - **constant-pitch notes**, defined as staying within 0.3 semitones of their mean for at least 80 ms **[snippet]**;
  - **transients**, whose stationary points (zero crossings of the pitch gradient) carry the identity of the note.
  - Sources: https://archives.ismir.net/ismir2017/paper/000082.pdf and https://ismir2018.ismir.net/doc/pdfs/120_Paper.pdf
- **Tonic-invariant timbre features (Sarala and Murthy, IIT Madras)** **[PR]**:
  - Cent filterbank cepstral coefficients (CFCC): filterbank bands placed in cents relative to the tonic.
  - Sādhanā 2018 reports 99% applause detection and 93% item segmentation of concerts **[snippet]**: https://publications.iitm.ac.in/pdf/publisher-pdf-fulltext-segmentation-of-continuous-audio-recordings-of-carnatic-music

**Can we build a scale/mode detector for non-Western music?**

- **Yes, in a limited and honest form. No for full raga recognition.**
- **Feasible now:**
  1. Find the tonic (Q1).
  2. Build a pitch histogram in cents relative to the tonic, keeping only stable frames (pitch within about ±30 cents for 80 ms or more).
  3. Find histogram peaks and report the **scale degrees used**, each with its **measured offset in cents** from 12-TET and from just ratios.
  4. Match that set against a small library of named scales:
     - Hindustani thaats: Bilawal, Kafi, Bhairav, Todi and others (10 in total);
     - Carnatic melakartas: 72;
     - maqam skeletons.
- **This is a scale (pitch-set) detector, not a raga detector.** Ragas that share a scale need phrase and hierarchy models plus long recordings, which is beyond our scope.
- **Honest presentation to musicians:**
  - "Scale degrees heard: S r G M P d N (matches thaat Bhairav). Ga is sung 14 cents flat of equal temperament." Show the histogram itself.
  - Never claim a raga name from 10 seconds of audio. Say instead "this pitch set is compatible with these ragas…", using conformal sets over scales.
  - Do not display 22-shruti labels as fact. The empirical evidence does not support fixed shruti positions.

---

## Q3. Melody extraction and pitch tracking with ornamentation

**What the research shows**

- **Vocal melody extraction with pitched accompaniment (V. Rao and P. Rao, IIT Bombay, IEEE TASLP 18(8) 2010)** **[PR]**: https://dblp.org/rec/journals/taslp/RaoR10
  - Uses a **two-way dynamic-programming predominant-F0 tracker**: it keeps two candidate F0 paths so it does not jump to a harmonium or sarangi of similar strength, then uses a voice-likeness criterion to pick the vocal path.
  - Designed for North Indian classical vocals, and **on par with the state of the art at MIREX** for Western music **[snippet]**.
  - Overview by P. Rao: https://arxiv.org/pdf/2204.03166
- **Modified group delay for melody extraction (Murthy group, IIT Madras)** **[PR]**: listed in Murthy's biodata at https://www.cse.iitm.ac.in/~hema/biodata.pdf
- **Deep vocal pitch trained on Carnatic-specific data (Plaja-Roglans et al., TISMIR 2023; UPF with Indian musician collaborators)** **[PR]**: https://doaj.org/article/cbc07560657d47dcb99434500de1f74c
  - Builds a synthetic dataset, Saraga-Carnatic-Melody-Synth, by resynthesising Saraga multitrack vocals.
  - **The trained models beat the heuristic pitch extractors** (Melodia-style) traditionally used for Carnatic music **[snippet]**.

**For our pitch tracker**

- YIN is a single-source tracker, and the problem these papers address is a voice competing with a drone and accompaniment.
- **Two ideas worth copying as methods, no code involved:**
  1. **Harmonic-summation salience over a log-frequency axis,** then **dynamic-programming (Viterbi) path tracking with a smoothness cost in cents.** This handles gamaka glides, which frame-wise YIN breaks into octave jumps. We already have harmonic peak explanation, so this is a natural extension.
  2. **Dual-path tracking** (keep the best two paths, decide later), which is the core of Rao and Rao's approach. It also helps our bass tracker resolve octave errors.
- **Low-register pitch:** I found no Indian work aimed specifically at bass tracking. Drone and tabla analysis (Q4) suggests a practical trick: **use the harmonics' common spacing rather than the fundamental's peak.** This is the same principle as the subharmonic-summation salience above.

---

## Q4. Percussion, tala and cyclic rhythm; Raman's drums

**Physics of the drums**

- **C. V. Raman** **[PR]**: "Musical drums with harmonic overtones" (with S. Kumar), *Nature* 104, 1920 (https://repository.ias.ac.in/52555), and "The Indian musical drums", Proc. Indian Acad. Sci. A 1, 179–188, 1934 (https://link.springer.com/article/10.1007/BF03035705).
  - The loaded central patch (*syahi* / *soru*) makes the membrane produce **five harmonic tones from nine nearly-degenerate modes**. Overtones above the ninth mode are suppressed **[snippet]**.
- **Ramakrishna and Sondhi, JASA 26(4) 1954 (IISc)** **[PR]**: https://repository.ias.ac.in/39763
  - Model the head as a composite membrane with two densities, and derive the patch density ratio and diameter that give integer harmonics.
  - Ramakrishna 1957: the left-hand drum (bayan / dugga) has an **eccentric** load and is not separable **[snippet]**: https://repository.ias.ac.in/39762
- **Sathej and Adhikari (arXiv 0809.1320)** **[preprint]**: https://arxiv.org/abs/0809.1320
  - A smoothly varying density, solved by spectral collocation, matches measured eigenspectra.
- **Malu and Siddharthan, "Acoustics of the Indian drum"** **[preprint]**: https://arxiv.org/pdf/math-ph/0001030
- **What this implies for us:**
  - Tabla dayan and mridangam strokes are **genuinely pitched, harmonic sources tuned to the tonic.** A harmonic-explanation chroma will see them as notes, usually on Sa (sometimes Pa).
  - That is useful, not noise: in a tabla-accompanied track, the dayan's harmonic strokes are **another vote for the tonic.**
  - The bayan is inharmonic and glides in pitch when the player presses the head with the palm. It must be **excluded from pitch and key analysis**, but it is a strong low-band onset feature.
  - For Pressure and the alignment tool this has no direct effect. For Tonic, add a "pitched percussion" flag, so a decaying, harmonic, tonic-locked event is not counted as a melody note.

**Stroke recognition**

- **Mridangam strokes**, from IIT Madras (Anantapadmanabhan, Bellur, Murthy) with NYU (Bello) **[PR]**:
  - NMF over the modal spectral bases of the instrument, with HMMs: 88.4% **[snippet]**. ICASSP 2013: https://repositori.upf.edu/handle/10230/25756
  - Tonic-independent version: constant-Q features, NMF, then SVM. AES 2014: https://www.aes.org/e-lib/browse.cfm?elib=17102
- **Tabla strokes**, IIT Bombay (Rohit M.A. and P. Rao) **[preprint]**: https://arxiv.org/pdf/2104.09064
  - Classifiers trained on solo tabla transfer to accompaniment.
- **Tabla onset detection**, Vinutha et al., ISMIR 2016 **[PR]**: https://archives.ismir.net/ismir2016/paper/000151.pdf
  - Tabla onsets decay fast. The method separates tabla onsets from sitar and sarod plucks.

**Tempo, tala and cycles**

- **Metric vs surface tempo** (IIT Bombay, ISMIR 2016 above; Dhrupad paper, ISMIR 2020 **[PR]**: https://program.ismir2020.net/static/final_papers/110.pdf):
  - Laya ranges: vilambit **10.4–60 BPM**, madhya **40–175 BPM**, drut **170–500 BPM** **[snippet]**.
  - Surface tempo is an **integer multiple (2–16) of the metric tempo** **[snippet]**.
  - **This is exactly our "tempo octave error" problem, made explicit.** The Indian literature handles it by reporting both levels and naming their ratio.
- **Large-corpus tempo study (Srinivasamurthy, Clayton, Rao and others, Frontiers in Digital Humanities 2017)** **[PR]**: https://www.frontiersin.org/article/10.3389/fdigh.2017.00020
  - Covers tempo ranges and how tempo drifts within cycles in Hindustani music (tempo accelerates across a performance).
- **Bayesian meter and sama tracking with a known tala (Srinivasamurthy, Serra, Holzapfel, Cemgil)** **[PR]**:
  - ICASSP 2014: 176 pieces across 4 talas.
  - ISMIR 2015, particle filters: https://www.ismir2015.uma.es/articles/97_Paper.pdf
  - ISMIR 2017: https://archives.ismir.net/ismir2017/paper/000093.pdf
  - Recent deep-learning re-evaluation: arXiv 2509.11241 **[preprint]**.
  - Cycle lengths of 3, 5, 7, 8, 10, 12, 14 and 16 beats (adi = 8, rupaka = 3, misra chapu = 7, khanda chapu = 5, teentaal = 16, jhaptaal = 10, ektaal = 12). These are standard musicological facts, not taken from the snippets above.

**For our tempo module**

- Report tempo as a **hierarchy**: the best period, plus integer multiples and divisions with their scores. Do not report a single number.
- Let the user choose a level by tapping.
- Extend the autocorrelation search to **long cycle periods** (up to about 10 s), and look for periodicity at 3, 5, 7, 10, 12, 14 and 16 times the beat, as well as 4 times.
- This reduces octave errors everywhere, and it lets Tonic say "cycle of 7 beats" honestly when the evidence supports it.

---

## Q5. Acoustics, noise rules and live sound (for Pressure)

**Regulation in India**

- **Noise Pollution (Regulation and Control) Rules, 2000** under the Environment (Protection) Act 1986 **[gov]**:
  - FAO copy: https://faolex.fao.org/docs/pdf/ind98218.pdf
  - Delhi Pollution Control Committee copy: https://dpcc.delhi.gov.in/sites/default/files/DPCC/generic_multiple_files/noisef.pdf
  - Indian Railways compilation, amended to 2017: https://rcf.indianrailways.gov.in/uploads/files/G-Branch/Noise%20Pollution.pdf
- **Ambient standards (Schedule), Leq in dB(A), day / night:**

  | Zone | Day | Night |
  |---|---|---|
  | Industrial | 75 | 70 |
  | Commercial | 65 | 55 |
  | Residential | 55 | 45 |
  | Silence zone | 50 | 40 |

  - Day is 06:00–22:00. Night is 22:00–06:00.
  - I checked industrial, commercial and residential against sources. The silence-zone row is the standard published value, but I did not confirm it in this session.
- **Loudspeakers and public-address systems:**
  - Need written permission from the authority.
  - **Not allowed at night (22:00–06:00)** except indoors (auditoriums, halls and similar).
  - States may allow 22:00–24:00 on up to 15 festival days a year (2002 amendment) **[snippet]**.
  - **At the boundary of a public place, the level must not exceed the ambient standard + 10 dB(A), or 75 dB(A), whichever is lower.** The same rule covers drums, tom-toms, trumpets and bugles.
  - Complaints can be made when the level exceeds the ambient standard by 10 dB(A) or more.
- **Supreme Court of India, *In re: Noise Pollution*, WP(C) 72/1998, judgment of 18 July 2005** **[gov]**: https://www.indiaenvironmentportal.org.in/reports-and-documents/supreme-court-judgement-in-the-implementation-of-laws-for-restricting-use-of-loudspeakers-and-high-volume-producing-sound-systems-dated-18072005
  - Freedom from noise is part of the right to life under Article 21.
  - The detailed night-time and confiscation directions are reported only in press summaries **[snippet]**.
- **Measured festival levels:**
  - Maharashtra Pollution Control Board monitors the Ganesh festival every year at more than 100 locations **[gov]**. 2023 report: https://mpcb.gov.in/sites/default/files/Establishment%20of%20MPCB/Seniority%20list/2014/Final_Report_NLM_Ganesh_festival_2023.pdf
    - Example peak: 97.57 dB in Mumbai, 2023 **[snippet]**.
  - Assam data (Down To Earth analysis of a 2025 paper) **[news]**: https://www.downtoearth.org.in/pollution/beyond-decibels-indias-dj-processions-expose-gaps-in-noise-pollution-monitoring
    - Diwali Lmax 121.9 dB(A), hourly average 87.9 dB(A); LAeq 95–102 dB at 10 sites **[snippet]**.
    - The article argues that **fixed-point monitoring misses moving DJ processions**, and that personal dosimetry or mapping is needed.
- **Musicians' hearing:** a 2024 Chennai survey found Indian folk and light-music professionals rarely use hearing protection, and that published Indian exposure data is scarce **[PR]**: https://doaj.org/article/0fada06675664424a39fa0c7ac621a19
- **The WHO "Global standard for safe listening venues and events"** was first applied at a major Indian event, the Serendipity Arts Festival in Goa, December 2023 **[gov/WHO]**: https://www.who.int/news-room/feature-stories/detail/who-hearing-guidelines-implemented-at-major-arts-festival

**Phone-based measurement**

- **NISER (Odisha), Acta Acustica 2026** **[PR]**: https://acta-acustica.edpsciences.org/articles/aacus/abs/2026/01/aacus250096/aacus250096.html
  - Compared Android sound-level-meter apps with Class-1 meters. Accuracy depends on the app and on whether the signal is tonal or broadband **[snippet]**.
- **Lucknow crowdsourced noise mapping** (ISPRS 2020) **[PR]**: https://isprs-archives.copernicus.org/articles/XLIII-B4-2020/253/2020/isprs-archives-XLIII-B4-2020-253-2020.pdf
  - Phone readings were calibrated against a reference meter. Every site exceeded the CPCB limits.
- **NIOSH (US, for comparison):** apps were within ±1 dB when used with external calibrated microphones: https://cdc.gov/niosh/blogs/2014/sound-app.html

**Room and temple acoustics**

- South Indian heritage temples (ASA public summary) **[PR summary]**: https://acoustics.org/tag/hindu-temples/
  - Virupaksha, Pattadakal: RT about 2.1 s, C80 about −0.9 dB.
  - Vijaya Vittala, Hampi: RT about 2.5 s, C80 about −1.7 dB **[snippet]**.
- Musical pillars of the Vittala temple, Hampi (DA-IICT thesis; flexural modes) [thesis]: https://drsr.daiict.ac.in/items/d806ea35-8240-42f6-b093-bfd78f8c6b05
- Prasad and Rajavel, "Acoustical studies of worship spaces in Hindu temples" (IOA proceedings) **[PR]**: https://www.ioa.org.uk/system/files/publications/MG%20PRASAD%20B%20RAJAVEL%20ACOUSTICAL%20STUDIES%20OF%20WORSHIP%20SPACES%20IN%20HINDU%20TEMPLES.pdf
- I found **no Indian research on sound-system alignment** or large outdoor PA practice. This is a gap, and therefore an opportunity.

**For Pressure**

- Add an **"India (CPCB 2000)" regulation preset**:
  - zone selector (industrial, commercial, residential, silence);
  - automatic day/night switch at 06:00 and 22:00;
  - limit = min(ambient + 10, 75) dB(A) for PA at the boundary;
  - Leq integration over 1 h.
- Show the **WHO safe-listening thresholds**: 100 dB(A) LAeq over 15 min for venues, plus dose.
- A "procession / moving source" mode that logs a geotagged Leq track would answer the monitoring gap Down To Earth describes.
- Avoid presenting phone readings as legally valid. State the measurement class and the calibration status.

---

## Q6. Datasets and licences (commercial evaluation)

| Dataset | Content | Licence (as found) | Commercial evaluation? |
|---|---|---|---|
| **Saraga** (Carnatic + Hindustani; UPF / CompMusic; 168 Carnatic multitrack tracks) | Audio, tonic, raga, tala, sama, melody, sections | Annotations **CC BY-NC-SA 4.0** according to the mirdata loader (https://mirdata.readthedocs.io/en/latest/_modules/mirdata/datasets/saraga_hindustani.html). The paper itself is CC BY-NC 4.0 (https://repositori.upf.edu/items/d4721c01-e38d-490b-b2d1-889f6dcd211d). Zenodo asks users to email mtg-info@upf.edu (https://zenodo.org/records/4301737; page not reachable) | **No.** NonCommercial |
| **CompMusic Carnatic Rhythm** (4 talas, 118- and 176-piece sets) | sama and beat annotations | Annotations **CC BY-NC-ND 4.0** on Zenodo, or BY-NC-SA according to mirdata (they conflict). **Audio is copyrighted commercial-label material, research-only, available on request** (https://zenodo.org/records/1264394) | **No** |
| **CompMusic Hindustani Rhythm** | taal and sama | Not shown; same family (https://zenodo.org/record/1264741) | Assume no |
| **Indian Art Music Tonic Datasets** | tonic in Hz, gender, tradition | Not confirmed (https://compmusic.upf.edu/ar/iam-tonic-dataset); audio from commercial releases | Assume no for audio |
| **Saraga-Carnatic-Melody-Synth** (TISMIR 2023) | 30 s synthetic mixtures + vocal F0 | Not confirmed (https://zenodo.org/record/5553925) | Check |
| **IIT Bombay tabla strokes** (Rohit and Rao) | solo and accompaniment tabla, 4-way stroke labels | Not confirmed (https://zenodo.org/record/7110248) | Check |

- **Conclusion:** essentially all CompMusic and Indian datasets are **NonCommercial**, and the audio is mostly label-owned.
- An internal R&D benchmark run by a commercial company is a grey area under CC BY-NC. Shipping thresholds tuned on the data, or publishing marketing numbers from it, is more clearly commercial use.
- **Recommendation:** email MTG-UPF (mtg-info@upf.edu) and the IIT Bombay DAP lab for written permission to evaluate internally. Meanwhile, build our own small tonic and drone test set: our own recordings, plus synthetic tanpura (physics-based tanpura synthesis is documented in DAFx 2016, https://pureadmin.qub.ac.uk/ws/files/94023894/25_DAFx_16_paper_08_PN.pdf, a non-Indian paper).

---

## Q7. Other useful findings

- **Indian Art Music: A Computational Perspective** (edited by Preeti Rao, Hema A. Murthy and S. R. M. Prasanna) is a recent book and a single entry point to the field: https://www.cse.iitm.ac.in/~hema/biodata.pdf
- **Low-resource pitch work** at IISc SPIRE lab (Prasanta Kumar Ghosh): GRU networks pre-trained on *synthesized pitch patterns* for intonation classification (Interspeech 2019 poster). Synthetic-pitch pretraining is a cheap trick for small on-device models: https://spire.ee.iisc.ac.in/assets/PDFs/paper_posters/Atreyee_IS_2019_Poster.pdf [PR poster]
- **ShrutiSense** (arXiv 2508.01498, NeurIPS 2025 workshop; US-based authors of Indian origin, not an Indian institution): finite-state transducer and grammar-constrained HMM for correcting pitch to shrutis inside a raga grammar. 91.3% on *simulated* data **[preprint, snippet]**: https://arxiv.org/abs/2508.01498. Only of interest as an idea: snapping pitch to a raga's allowed set, not to 12-TET.
- **Tanpura spectra.** Raman (1921) showed the *jivari* bridge produces a rich, slowly evolving overtone series. Indian follow-ups include Bhattacharyya 1956, Sengupta 1983, and Bhaduri et al. 2020 on the "acoustical genesis of the tanpura drone" **[snippet; via UBC wiki https://wiki.ubc.ca/PHYS341/2024/Project10]**.
  - Implication: the drone gives **strong, very stable upper harmonics of Sa and Pa** for long periods. The best salience for the tonic is in the 2nd to 10th harmonics, not the fundamental, which is also good news for phone microphones that roll off below about 100 Hz.

---

## Key groups

| Institution | Lead researchers | Topic | Best paper for us |
|---|---|---|---|
| IIT Bombay, EE (DAP lab) | Preeti Rao; Kaustuv K. Ganguli; Vinutha T.P.; Rohit M.A. | Melody extraction, raga distributions, tabla, rhythm and tempo | V. Rao and P. Rao, TASLP 2010 (dual-path predominant F0); Ganguli and Rao, TISMIR 2018 (histogram design) |
| IIT Madras, CSE | Hema A. Murthy; Ashwin Bellur; Padi Sarala; V. S. Viraraghavan | Tonic by group delay, CFCC, concert segmentation, gamaka and stationary points, mridangam | Bellur and Murthy, EUSIPCO 2013 (group-delay tonic); Viraraghavan et al., ISMIR 2017/2018 |
| IISc Bangalore | T. V. Sreenivas; H. G. Ranjani; (historic) B. S. Ramakrishna and M. M. Sondhi; P. K. Ghosh | Tonic and svara stochastic models; drum physics; low-resource pitch | Ranjani et al., WASPAA 2011; Ramakrishna and Sondhi, JASA 1954 |
| IACS / Raman's Kolkata school; IAS | C. V. Raman | Harmonic drums, tanpura and veena | Raman, Proc. IAS 1934 |
| ITC Sangeet Research Academy, Kolkata | A. K. Datta; R. Sengupta; N. Dey | Empirical shruti measurement | *Experimental Analysis of Shrutis…* (2006) |
| UPF-MTG CompMusic (with Indian partners) | X. Serra; S. Gulati; J. Salamon; G. K. Koduri; A. Srinivasamurthy | Tonic, raga, intonation, tala; Saraga | Gulati et al., JNMR 2014 (tonic evaluation) |
| NISER Odisha | (Acta Acustica 2026 authors) | Phone SPL accuracy | Acta Acustica 2026 paper |
| CPCB, MPCB and state boards | — | Noise rules and festival monitoring | Noise Rules 2000; MPCB Ganesh reports |

Not covered: IIT Kharagpur, IIT Kanpur, IIIT Hyderabad and the Amrita music groups did not come up in the searches; I did not look at them separately.

---

## Six ranked actions

1. **Drone-aware tonic estimator (Tonic Engine). Gain: high. Cost: low to medium (about 1–2 weeks).**
   - Build a 10-cent pitch-salience histogram from our existing harmonic peak explanation.
   - Search for Sa in 110–370 Hz with a Sa + Pa (or Ma) + octave template.
   - Output the tonic in Hz and its offset in cents from 12-TET, as a conformal set (Pa and Ma alternatives).
   - Benefits: Indian, Arabic and Turkish music, drone-based folk, and general robustness of the tuning estimate.
2. **Tempo hierarchy instead of one BPM (Tonic Engine). Gain: high. Cost: low.**
   - Return candidate periods at integer ratios with scores, plus "surface vs metric" labels.
   - Search cycle lengths of 3, 5, 7, 10, 12, 14 and 16 beats.
   - Directly addresses the tempo octave weakness.
3. **India CPCB preset + WHO safe-listening mode in Pressure. Gain: medium to high for the India market. Cost: low.**
   - Zone and day/night limits.
   - PA boundary limit = min(ambient + 10, 75) dB(A).
   - 1 h Leq and dose, with a clear "not a certified meter" note.
4. **Tonic-relative scale detector (Tonic app). Gain: medium. Cost: medium.**
   - Pitch histogram from stable frames only (the ±0.3 semitone / 80 ms rule), relative to the detected tonic.
   - Match against thaats, melakartas and Western modes. Show the measured cents offset of each degree.
   - Wording: "compatible with…", never a raga claim.
5. **Viterbi / dual-path smoothing on top of YIN (bass and melody tracker). Gain: medium. Cost: medium.**
   - Harmonic-summation candidates, then a dynamic-programming path with a cents-continuity cost, keeping the two best paths.
   - Fixes octave jumps on gamakas and in the low register.
6. **Pitched-percussion handling + licence-safe test set. Gain: medium. Cost: low.**
   - Flag harmonic, fast-decaying, tonic-locked events (tabla dayan, mridangam) as extra tonic votes rather than melody notes. Keep the bayan out of pitch analysis.
   - Build our own drone, tabla and voice test clips.
   - Ask MTG-UPF and IIT Bombay for written internal-evaluation permission before using Saraga or CompMusic.
