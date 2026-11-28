# Research notes: low bass notes through a phone microphone

Collected by a research agent on 2026-11-28 after a user report (iPhone, unplugged Music Man StingRay: E1-G#1 wrong, A1 up right). Page fetching was blocked for most academic hosts, so paper numbers marked [snippet] or [not fetched] must be checked before quoting. Methods only, no code.

# Detecting low bass notes (B0–A1) from a phone microphone — research notes

Case: iPhone mic, Music Man StingRay played unplugged. The engine uses an 8192-point FFT at 44.1 kHz (5.38 Hz bins), log-parabolic peak interpolation and harmonic explanation of peaks into notes from MIDI 33 (A1) up, with ±40 cent tolerance. It fails on E1–G#1 (MIDI 28–32). A 5-string bass adds B0 (MIDI 23, 30.87 Hz).

## How to read this

- Tags: **[peer-reviewed]**, **[thesis]**, **[course/edu]**, **[vendor docs]**, **[blog/forum]**, **[patent]**.
- **[snippet]** means I saw the number only in a search-engine snippet, not in the full text.
- **[not fetched]** means the full text was out of reach in this session. The network sandbox blocked direct fetches of link.springer.com, pmc.ncbi.nlm.nih.gov, audition.ens.fr, cs.otago.ac.nz, audiolabs-erlangen.de, arxiv.org and faberacoustical.com. For those papers I describe the method as it is published and widely cited, and every such paper-level number is flagged. Check them before you quote them.
- **[computed]** means I worked the number out here from physics or arithmetic.

---

## 0. The most likely root cause (read first)

1. **The candidate set starts at MIDI 33 (A1 = 55 Hz).** E1–G#1 are MIDI 28–32, so the explanation stage cannot name them at all. When E1 sounds, its partials sit at 82.4, 123.6, 164.8 and 206 Hz. The stage then explains them as E2 (82, 165), B2 (124) and G#3 (206). That is an octave error, plus phantom fifth and third notes. **[computed]**
2. **The fundamental is weak or missing at the phone.** The phone's high-pass filtering and the poor radiation of a solid-body bass below about 100 Hz together put 41 Hz roughly 20–40 dB below the 2nd–4th harmonics (sections 1–2). So a spectral-peak method has to accept candidates whose fundamental is missing.
3. **Why tuner apps still work.** Tuners typically use time-domain periodicity: autocorrelation, YIN or MPM ([JUCE forum: YIN, MPM etc. are correlation at each lag, then normalise and threshold](https://forum.juce.com/t/pitch-detection-of-guitar-signal/58423) **[blog/forum]**; [29a.ch tuner write-up](https://29a.ch/2020/04/15/guitar-tuner) **[blog]**; [dev.to: FFT bins too coarse for low notes, use the period](https://dev.to/sendotltd/why-your-web-audio-tuner-sucks-at-low-notes-and-what-to-use-instead-of-fft-391h) **[blog]**). The period of a waveform made of harmonics 2, 3, 4… is still 1/f0 even with no energy at f0. That is why these methods "hear" a missing fundamental.

---

## 1. Phone microphones and OS processing

### What is known
- **Older iOS applied a software high-pass filter.** Before iOS 6 a high-pass filter was applied to both the built-in and headset mic signals, and the inputs were "of limited value for frequencies below about 200 Hz". iOS 6 added a "measurement mode" API that also disables AGC. Source: [Acoustics Today 2017 (Faber)](https://acousticstoday.org/issues/2017AT/2017Summer/files/basic-html/page14.html) **[peer-reviewed magazine / vendor author]**.
- **Measured rolloffs on early models.** iPhone 4: more than 20 dB/octave rolloff starting near 250 Hz. iPhone 3GS: another 12 dB/octave from 250 Hz. At least part of the filter was enabled in software. Source: [Apple coreaudio-api list, 2010](https://lists.apple.com/archives/coreaudio-api/2010/Dec/msg00190.html) and [2009](https://lists.apple.com/archives/Coreaudio-api/2009/Jun/msg00153.html) **[blog/forum]** **[snippet]**.
- **iPhone 3G** low end "rolls off by 15 dB or more at 20 Hz". Source: [Faber iPhone mic comparison](https://www.faberacoustical.com/blog/?p=178) **[vendor blog]** **[snippet]**.
- **Modern anechoic measurements exist** for the iPhone 15 Pro Max, 16 Pro and 17 Pro (against a PCB 378B02 reference): [16 Pro](https://blog.faberacoustical.com/wpblog/2024/ios/iphone/measured-iphone-16-pro-microphone-frequency-response-and-directivity), [15 Pro Max](https://www.faberacoustical.com/blog/2024/ios/iphone/measured-iphone-15-pro-max-microphone-frequency-response-and-directivity/), [17 Pro](https://www.faberacoustical.com/blog/?p=2361) **[vendor blog]**. **I could not read the curves below 100 Hz** because the host was blocked. Reading those three charts is the first thing to do.
- **Measurement mode bypasses system processing, including "the notorious high-pass filter".** Source: [Faber forum](https://www.faberacoustical.com/vforum/discussion/comment/916) **[vendor forum]** **[snippet]**. Apple's own wording is that `AVAudioSession.Mode.measurement` "minimize[s] the amount of system-supplied signal processing" ([Apple dev forums quoting the docs](https://developer.apple.com/forums/thread/695892) **[vendor docs]** **[snippet]**). A Core Audio list post says it removes AGC and EQ ([lists.apple.com](https://lists.apple.com/archives/coreaudio-api/2013/Feb/msg00062.html)) **[forum]**.
- **MEMS capsule physics.** The −3 dB low corner is fc = 1/(2π·R_vent·C_backvolume), and the vent corner is typically 10–40 Hz ([J. Smart Systems Research 2023](https://dergipark.org.tr/en/download/article-file/3485914) **[peer-reviewed]** **[snippet]**). One patent gives "typical" roll-off below 75–100 Hz ([USPTO 9344809](https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9344809) **[patent]**). Leaks in the device's acoustic port and the phone body also change the low end ([Infineon AN557](https://www.mouser.com/pdfDocs/Infineon-AN557_MEMS_microphone_mechanical_and_acoustical_implementation-AN-v01_01-EN.pdf) **[vendor docs]**).
- **iOS mic modes (Standard / Voice Isolation / Wide Spectrum)** are chosen by the user. Apps can read the mode and show the system picker, but no public setter was found ([Apple AVCaptureDevice.MicrophoneMode](https://developer.apple.com/documentation/avfoundation/avcapturedevice/microphonemode.md) **[vendor docs]**; [dev forum 844448](https://developer.apple.com/forums/thread/844448) **[forum]**; [Apple support 101993](https://support.apple.com/101993) **[vendor docs]**). Voice Isolation will remove sustained instrument tones. Tell users to pick Standard or Wide Spectrum.
- **Web (Safari/WebKit).** The `getUserMedia` constraints `echoCancellation:false, noiseSuppression:false, autoGainControl:false` are the standard request. WebKit bugs report that they have been ignored on iOS ([WebKit 179411](https://bugs.webkit.org/show_bug.cgi?id=179411), [192932](https://bugs.webkit.org/show_bug.cgi?id=192932)) **[vendor bug tracker]**. One report says echoCancellation was the only constraint Safari honoured ([WebKit 262759](https://bugs.webkit.org/show_bug.cgi?id=262759)), and `{exact:false}` can throw OverconstrainedError ([discuss-webrtc](https://groups.google.com/g/discuss-webrtc/c/PDZYMzAI-_Y)) **[forum]**. No standard constraint disables a high-pass filter. `googHighpassFilter` is Chrome-legacy only. Constraint background: [addpipe](https://blog.addpipe.com/getusermedia-audio-constraints.md) **[blog]**, [Mozilla WebRTC blog](https://blog.mozilla.org/webrtc/fiddle-of-the-week-audio-constraints/) **[vendor blog]**.
- **Android.** The CDD for `UNPROCESSED` requires about ±10 dB from 100 Hz to 7 kHz and looser limits outside that band ([CDD 9 §5.11](https://android.googlesource.com/platform/compatibility/cdd/+/refs/tags/android-9.0.0_r9/5_multimedia/5_11_unprocessed-audio.md)) **[vendor docs]**. `VOICE_RECOGNITION` is ±3 dB from 100 Hz to 4 kHz ([AOSP pre-processing](https://source.android.com/devices/audio/implement-pre-processing)) **[vendor docs]**. **Nothing is guaranteed below 100 Hz.**

### Expected attenuation at 30–60 Hz (estimate, flagged)
Measured 30–60 Hz figures for current iPhones were not readable here. From the facts above **[computed / estimate]**:
- Measurement mode / Wide Spectrum: MEMS corner around 20–50 Hz, so roughly −3 to −10 dB at 41 Hz and −6 to −15 dB at 31 Hz, relative to 1 kHz.
- Default voice processing or a browser path that keeps a speech high-pass filter (typical speech HPFs are 80–200 Hz, 2nd–4th order): roughly −15 to −40 dB at 41 Hz.
- **Design consequence:** assume the fundamental may be absent and that the 2nd harmonic (82 Hz) may itself be down 5–15 dB. Rely on harmonics 2–6.

---

## 2. Physics of an unplugged solid-body bass

- A solid-body electric "radiates very little sound" by design. The body is mainly a stiff, low-damping support, and sustain is tied to low bridge damping ([Materials 2021, PMC8465587](https://pmc.ncbi.nlm.nih.gov/articles/PMC8465587)) **[peer-reviewed]** **[snippet]**. A vibro-acoustic study of a solid body is at [Chalmers thesis](https://odr.chalmers.se/items/dcfa1872-5e9e-4823-8f51-acfcf0c18577/full) **[thesis]** **[not fetched]**. A string–body–pickup transfer-path method is in the [Salford IOA 2018 paper](https://salford-repository.worktribe.com/OutputFile/1490211) **[conference]**.
- **Radiation efficiency.** At low ka a baffled piston behaves as a monopole ([arXiv 2403.13401](https://pdf.arxiv.org/abs/2403.13401) **[preprint]**). Plate modes radiate as monopoles or dipoles, and efficiency rises steeply towards coincidence ([Acoustics Today 2007](https://acousticstoday.org/issues/2007AT/Apr2007/files/basic-html/page17.html) **[magazine]**). Textbook scaling: monopole σ ∝ (ka)², i.e. ∝ f². An unbaffled body or a vibrating string acts as a dipole, σ ∝ (ka)⁴. **[course/textbook-level; verify in Fahy, *Sound and Structural Vibration*]**.
  - **[computed]** Body half-width a ≈ 0.15 m gives ka = 0.11 at 41 Hz. That is far below 1, so the body radiates very inefficiently. With equal surface velocity, the 41 Hz component is radiated about 6 dB/oct (monopole) to 12 dB/oct (dipole) weaker than 82 Hz. Much of the "acoustic" sound comes from the strings themselves, which are thin dipole line sources and very poor radiators at low frequency. So the fundamental is acoustically weak even before the microphone.
- **Plucking.** A finger pluck at about 1/5 to 1/10 of the scale length from the bridge gives a spectrum rich in harmonics 2–8, with nulls near the harmonic numbers that are multiples of 1/(pluck position) **[textbook: Fletcher & Rossing, *Physics of Musical Instruments*, not fetched]**.
- **Expected spectrum at the phone, E1 [estimate]:** f0 (41 Hz) is 20–40 dB below the strongest partial. The strongest partials are usually the 2nd–4th (82–165 Hz). The 3rd (124 Hz = B2) and 5th (206 Hz ≈ G#3) are clearly present and are what distinguish E1 from E2.
- **Inharmonicity.** Partials follow f_n = n·f0·√(1+B·n²). For wound strings B depends mostly on core diameter ([Fastl & Völk, TUM](https://www.ce.cit.tum.de/fileadmin/w00cgn/mmk/Lehre/Musikalische_Akustik/PDF/1048.pdf) **[course/edu]**). Electric guitar E2 is B ≈ 1.1·10⁻⁴ (same source, **[snippet]**).
  - Bass guitar: [Kemp 2020, SN Applied Sciences](https://link.springer.com/article/10.1007/s42452-020-2391-2) **[peer-reviewed]** **[snippet]** reports **low inharmonicity on the open B0 string of a 5-string bass**, but about **100 cents at the 10th partial when stopped at the 12th fret**.
  - **[computed]** Halving the length multiplies B by 4. "100 cents at n=10" means B ≈ 1.2·10⁻³ at the 12th fret, so the open string is about B ≈ 3·10⁻⁴. A direct estimate gives B = π³E d⁴/(64 T L²) ≈ 4.7·10⁻⁴, using a 0.9 mm steel core, T = 182 N and L = 0.864 m (34"). **Use B ≈ 2–5·10⁻⁴ for open E/B bass strings.**
  - Deviation of partial n from n·f0, in cents, ≈ 866·B·n². For B = 3·10⁻⁴: n=2 → 1 c, n=4 → 4 c, n=6 → 9 c, n=8 → 16 c, n=10 → 26 c. For B = 1.2·10⁻³ (high frets): n=6 → 37 c, n=8 → 64 c. **[computed]**
  - Consequence: ±40 cents is fine for harmonics 2–6 on low frets. Use stretched comb positions or n-dependent tolerance for n ≥ 7 or high fret positions. In time-domain methods inharmonicity smears the periodicity peak a little but rarely changes the chosen period at low frets.
  - Measured B for wound strings agrees poorly with theory ([Murray & Whitfield, Am. J. Phys. 2022](https://bvbvf1.bib-bvb.de/vufind/PrimoRecord/cdi_scitation_primary_10_1119_5_0064373) **[peer-reviewed]**; [USC notes](https://dornsife.usc.edu/sergey-lototsky/wp-content/uploads/sites/211/2023/06/Musical-string-inharmonicity-Chris-Murray.pdf) **[course/edu]**). Better to estimate B online from the partial positions.

---

## 3. Pitch detection methods for low notes and missing fundamentals

Window arithmetic **[computed]**:

| Note | f0 (Hz) | Period | 2 periods | Samples per period @44.1 kHz | @2756 Hz (÷16) |
|---|---|---|---|---|---|
| B0 | 30.87 | 32.4 ms | 64.8 ms | 1429 | 89.3 |
| E1 | 41.20 | 24.3 ms | 48.5 ms | 1070 | 66.9 |
| A1 | 55.00 | 18.2 ms | 36.4 ms | 802 | 50.1 |

The semitone step E1→F1 is 2.45 Hz at f0, 4.9 Hz at h2 and 9.8 Hz at h4. In bins of 5.38 Hz that is 0.46, 0.9 and 1.8 bins. So the 8192-point FFT cannot reliably separate E1 from F1 on the fundamental, but it can on harmonics 3–5, especially with interpolation.

| Method | Principle / key source | Min. buffer, B0 / E1 | Missing fundamental | Octave behaviour | Inharm. / noise | CPU |
|---|---|---|---|---|---|---|
| **Autocorrelation (ACF)** | lag of max r(τ) ([Rabiner 1977 notes, UCSB](https://www.ece.ucsb.edu/Faculty/Rabiner/ece259/Reprints/092_sapd%20pitch%20detector.pdf) **[course/edu]**) | ≥2T: 65 / 49 ms (3T+ better) | yes, uses periodicity | too-high errors (picks τ/2) and sub-octave errors; windowed ACF tapers long lags | moderate | O(N log N) via FFT |
| **AMDF** | mean abs difference | same | yes | similar, noisier | lower | cheap |
| **YIN** | difference function → cumulative mean normalised d′(τ) → absolute threshold (0.1 in paper) → parabolic interpolation → best local estimate. [de Cheveigné & Kawahara 2002, JASA](https://cagnazzo.wp.imt.fr/files/2013/05/2002_JASA_YIN.pdf) **[peer-reviewed]** **[not fetched]**. Error rates "about three times lower than the best competing methods" **[snippet]**. Gross error 1.03% in a later comparison ([Eurospeech 2003](https://www.isca-archive.org/eurospeech_2003/cheveigne03_eurospeech.pdf) **[peer-reviewed]** **[snippet]**) | integration window W ≥ T_max plus lag range T_max, so ≥ 65 / 49 ms. Use about 3–4 T: 100–130 ms for B0 | yes | threshold picks the *first* dip, so it avoids sub-octave errors. Main remaining errors are too-high (the 2nd harmonic's period) when h2 dominates and the signal is not quite periodic | robust to noise; mild sensitivity to amplitude decay (bass notes decay) | O(N log N) with FFT difference |
| **MPM / NSDF** | n′(τ)=2r(τ)/m(τ) in [−1,1]; "key maxima" between zero crossings; choose the first key max ≥ k·(highest). [McLeod & Wyvill 2005 DAFx; McLeod PhD thesis](https://www.cs.otago.ac.nz/graphics/Geoff/tartini/papers/Philip_McLeod_PhD.pdf) **[thesis]** **[not fetched]**. k typically 0.8–1.0, 0.9 commonly used (**unverified**). NSDF form also in [AES 2014 SuperCollider paper](https://ccrma.stanford.edu/~kermit/website/papers/scpitch_AES2014.pdf) **[peer-reviewed]** | designed for about 2 periods: 65 / 49 ms | yes | the k rule balances octave-up and octave-down errors. Normalisation removes the ACF taper bias | good; the NSDF value is a clarity/voicing score | O(N log N) |
| **Cepstrum** | IFFT of log magnitude | needs several periods in-frame: ≥ 4T, about 130 / 100 ms | yes | depends on many harmonics; poor with few partials | poor with noise and with only 3–4 partials | O(N log N) |
| **HPS** | product of downsampled spectra (Noll) | spectral resolution: harmonics must resolve, ≥ ~4·fs/f0 samples, about 130 / 97 ms Hann | **fails if any partial in the product is missing** (multiplies by ~0) ([MASP arXiv 2510.06625](https://arxiv.org/pdf/2510.06625) **[preprint]** **[snippet]**) | sub-octave peaks | weak with inharmonicity at high n | cheap |
| **SHS** (subharmonic summation) | sum of compressed spectrum at subharmonics with weight hⁿ⁻¹ (h ≈ 0.84 commonly quoted, **unverified**), on a log-frequency axis. [Hermes 1988, JASA 83:257](https://research.tue.nl/en/publications/measurement-of-pitch-by-subharmonic-summation/) **[peer-reviewed]** **[not fetched]** | same as spectral resolution | yes, explicitly a virtual-pitch model | weights reduce sub-octave errors; still octave-prone without a check | tolerant if bins are wide | cheap |
| **SWIPE / SWIPE′** | match the √-spectrum against a sawtooth-like kernel of decaying cosine lobes at harmonics, on an ERB scale. SWIPE′ uses only the first and **prime** harmonics, which cuts subharmonic errors. Window about 8 periods for Hann in the paper (**unverified**). [Camacho & Harris 2008, JASA 124:1638](https://audiolabs-erlangen.de/content/05_fau/professor/00_mueller/02_teaching/2024s_sarntal/01_group_F0/2008_CamachoH_SWIPE_JASA.pdf) **[peer-reviewed]** **[not fetched]**. Author claim: about 2× lower gross error than the best competitor on instruments ([auditory list 2009](https://auditory.org/postings/2009/279.html) **[forum]** **[snippet]**) | long: 8T ≈ 260 / 195 ms | yes | the prime-harmonic idea is directly useful for our octave test | good | moderate to high (multi-window) |
| **pYIN** | YIN with a prior distribution over thresholds → several F0 candidates with probabilities → HMM Viterbi (pitch states + unvoiced states). [Mauch & Dixon, ICASSP 2014](https://core.ac.uk/download/30696897.pdf) **[peer-reviewed]**; [QMUL record](https://qmro.qmul.ac.uk/xmlui/handle/123456789/6040) **[snippet]**. Higher pitch recall than any fixed-threshold YIN | as YIN | yes | HMM removes isolated octave jumps | robust | YIN + small Viterbi |
| **Instantaneous frequency on harmonics 2–6** | phase difference between FFTs one hop apart. [Brown & Puckette 1993, JASA 94:662](https://next.sciencegate.app/document/10.1121/1.403348) **[peer-reviewed]** **[not fetched]**. Errors under 0.5 cents on partials reported by a citing paper ([Brown 1996](https://www.scribd.com/document/502219435/freqRatV99P1210-P1218) **[snippet]**) | the frame only needs to *resolve* the chosen harmonic (h4 of E1 at 165 Hz), much less than resolving f0 | n/a (refines a known candidate) | n/a | divide by n√(1+Bn²) | one extra FFT, or reuse hop |

**Tuner apps.** Proprietary implementations are undocumented. Public write-ups and forums point to ACF/YIN/MPM-family periodicity with interpolation, and note that harmonic (octave) confusion is the main failure ([JUCE forum](https://forum.juce.com/t/pitch-detection-of-guitar-signal/58423); [KVR thread](https://www.kvraudio.com/forum/viewtopic.php?p=4930716); [Raspberry Pi tuner](https://magazine.raspberrypi.com/articles/automatic-guitar-tuner); [KTH student report using YIN](https://intra.kth.se/polopoly_fs/1.1078138.1622115157!/gr08rapport2021-02.pdf)) **[blog/forum, thesis-level report]**. The open-source Tartini (MPM) is GPL: name only, do not copy. The `pitchy` npm package implements MPM ([socket.dev](https://socket.dev/npm/package/pitchy)); check its licence before looking at it.

---

## 4. Polyphonic context: bass line inside a mix

- **Goto, PreFEst** ([Speech Communication 43, 2004](https://staff.aist.go.jp/m.goto/PAPER/SPECOM2004goto.pdf) **[peer-reviewed]**). Models the spectrum in a band-limited low-frequency region as a weighted mixture of harmonic-structure tone models (EM). The predominant F0 in the low band is the bass. Multiple-agent tracking over time. Detected melody and bass "about 80% of the time" on 10 CD excerpts **[snippet]**. Project page: [AIST](https://staff.aist.go.jp/m.goto/PROJ/f0.html).
- **Ryynänen & Klapuri.** "Automatic bass line transcription from streaming polyphonic audio" ([ICASSP 2007, pp. 1437–1440](https://researchr.org/publication/RyynanenK07)), plus the melody/bass/chords journal paper ([CMJ 32(3) 2008](https://dblp.uni-trier.de/rec/journals/comj/RyynanenK08.html)) **[peer-reviewed]**. Method: multi-F0 salience (Klapuri harmonic summation) → note HMMs + musicological key/transition model → Viterbi. Thesis: bass-line F-measure **51%** (note level, hours of music) ([Ryynänen PhD, Tampere](https://trepo.tuni.fi/handle/10024/114671) **[thesis]** **[snippet]**).
- **Klapuri harmonic-amplitude summation** ([ISMIR 2006](https://archives.ismir.net/ismir2006/paper/000125.pdf) **[peer-reviewed]** **[not fetched]**). Salience is a weighted sum of partial amplitudes, with weights of the form (f0+α)/(n·f0+β) as commonly cited (**unverified**). Cheap and works on our existing FFT peaks.
- **Salamon.** Chroma/HPCP-based predominant melody *and bass* extraction ([MSc thesis 2008](https://zenodo.org/records/3744783/files/2008-Salamon-Justin-Master-Thesis.pdf) **[thesis]**). Melodia contour method ([TASLP 2012](https://audiolabs-erlangen.de/content/05_fau/professor/00_mueller/02_teaching/2024s_sarntal/01_group_F0/2012_SalamonG_Melodia_TALSP.pdf) **[peer-reviewed]** **[not fetched]**). Essentia defaults: 20 harmonics, weight decay 0.8 per harmonic ([Essentia PredominantMelody](https://essentia.upf.edu/reference/std_PredominantMelody.html) **[vendor docs]**).
- **Abeßer.** Bass-guitar transcription thesis (TU Ilmenau 2014), which outperformed three earlier bass transcribers ([core.ac.uk PDF](https://core.ac.uk/download/224752097.pdf) **[thesis]** **[snippet]**). Note-wise F = 0.901 on solo bass tracks in a related AES 2014 paper ([AES e-lib 17104](https://aes2.org/publications/elibrary-page/?id=17104)) **[peer-reviewed]** **[snippet]**.
- **Cheapest method that would work for us.** A band-limited harmonic-sum salience (SHS/Klapuri-style) over candidates MIDI 23–52 (B0–E3), computed from the peaks we already have. Use odd/prime-harmonic weighting against octave errors, take the *lowest* salient F0 as the bass, and smooth with a Viterbi/HMM over semitone states. In the solo-bass case, cross-check with the time-domain tracker from section 5. Expect about 50–80% frame accuracy in full mixes (Goto ~80%, Ryynänen note-F 51%), and much higher on solo bass.

---

## 5. Recommended design: bass pitch tracker for the engine

**Step 0 — capture.**
- Native iOS: `AVAudioSession` category playAndRecord/record with mode `.measurement`.
- Web: request `{echoCancellation:false, noiseSuppression:false, autoGainControl:false}` with plain (non-`exact`) values, and wrap it in a try/catch.
- Tell users to avoid Voice Isolation.
- Read the actual `track.getSettings()`. Never depend on the low end being present.

**Step 1 — bass branch, decimation.**
- High-pass at 25 Hz (2nd-order Butterworth) to drop handling rumble.
- Decimate 44.1 kHz by **16** to **fs_b = 2756.25 Hz**: four cascaded half-band FIR stages, or a polyphase low-pass with cutoff about 1.1 kHz and ≥60 dB stopband. This keeps harmonics 1–25 of E1 and 1–35 of B0. Cost is trivial.

**Step 2 — frame.**
- **N = 512 samples at fs_b = 186 ms.** That is 5.7 periods of B0 and 7.7 of E1, which covers YIN's 2·T_max with margin and is roughly SWIPE-like.
- Hop 128 (46 ms). For lower latency on guitar-range notes, run a second short frame of 256 (93 ms) and use it only when f0 > 55 Hz.
- Lag range τ ∈ [6, 100] samples, i.e. 27.6–460 Hz.

**Step 3 — periodicity.**
- Compute the YIN difference function through an FFT of size 1024 (r(τ) via the Wiener–Khinchin theorem, plus running energy terms).
- From it, form the CMNDF d′(τ) (YIN) and also the NSDF (MPM).
- Candidate selection:
  - YIN: first τ with d′(τ) < **0.15**. If none, use the global minimum and mark the frame low-confidence.
  - Equivalent MPM rule: first key maximum ≥ **0.9 ×** the largest NSDF peak.
- Parabolic interpolation on the three samples around the chosen τ. One lag sample is about 26 c at E1, and interpolation gives a few cents.
- Clarity c = 1 − d′(τ*) (or the NSDF peak).

**Step 4 — octave check against the 8192-point FFT (prime-harmonic test, SWIPE′-inspired).**
- Let f be the candidate. Score S(f) = Σ over n ∈ {1,2,3,5,7} of w_n·A(n·f·√(1+B n²)), with B = 3·10⁻⁴, A = interpolated peak magnitude within ±(40 + 866·B·n²) cents, and w_n = 1/n^0.5.
- **Down-octave test.** Replace f by f/2 if the odd harmonics of f/2 (3f/2, 5f/2, i.e. 1.5f and 2.5f) have energy within **15 dB** of the even ones, and f/2 ≥ 27.5 Hz. *This is the E1-vs-E2 test:* E1 has B2 (123.6 Hz) and G#3 (206 Hz); E2 does not.
- **Up-octave test.** Replace f by 2f if the partials at odd multiples of f (f, 3f, 5f) are all more than 25 dB below the even ones (2f, 4f, 6f). This catches sub-octave errors.

**Step 5 — refine the pitch (optional, for tuner-grade cents).**
- On the full-rate stream, compute instantaneous frequency from the phase difference of two FFTs offset by hop H = 256 at the bins of harmonics 2–4. Divide each by n√(1+Bn²) and take an amplitude-weighted median.
- Optionally fit B online: least squares of (f_n/(n f0))² − 1 against n².

**Step 6 — voicing and temporal model.**
- Voiced if clarity c ≥ **0.7** and frame RMS ≥ −50 dBFS (adapt the RMS gate to the noise floor).
- Skip the first ~30 ms after an onset (pluck transient).
- Tracking, either:
  - pYIN-style: take 2–3 lowest-dip candidates per frame, then run Viterbi over 1-semitone (or 20-cent) states, an unvoiced state, and a transition cost that penalises octave jumps; or
  - cheaper: a 5-frame median on MIDI value, plus hysteresis (a new note must hold 2 frames).

**Step 7 — integration with the polyphonic engine.**
1. Extend the candidate range of the harmonic explanation stage to **MIDI 23 (B0)**. Allow "virtual-pitch" candidates whose fundamental peak is missing, but only if harmonics 2 and 3 are both explained (or 2, 4 and 5).
2. When the bass tracker reports a voiced note with clarity c, **assign its partials n·f0·√(1+Bn²), n = 1…12, to that note before explaining the other peaks.** This stops E1's 3rd and 5th harmonics (B2, G#3) being named as separate notes and biasing the chord to E major / E5.
3. Bass chroma: add c × (salience) to the pitch class of the tracked note in the "bass chroma" vector feeding key/chord. Keep the polyphonic lowest-note chroma as a fallback when the tracker is unvoiced (full mixes).
4. In full mixes, replace step 3 with the band-limited harmonic-sum salience of section 4 (MIDI 23–52, lowest-salient rule) and keep the same octave test and Viterbi.

**Expected latency.** About 186 ms window + 46 ms hop, plus 2-frame hysteresis: about 280 ms to a stable note name. For comparison, the current 8192-point frame is 186 ms.

---

## 6. Evaluation

- **Recorded set (phone).** iPhone plus one Android phone, at 0.3 m and 1 m, in measurement/default modes and in Safari.
  - 4- and 5-string bass: open strings B0, E1, A1, D2, G2 (10 plucks each, finger and pick).
  - Chromatic runs E1→A2 and B0→E1, 1 note per second.
  - Fretted 12th-fret notes (high inharmonicity).
  - Ground truth: a clip-on or reference tuner and the known fret.
  - Also record the bass DI simultaneously when possible. Run the tracker on the DI to produce a frame-level f0 reference.
- **Synthetic set.**
  - Additive/Karplus–Strong bass with stretched partials (B = 2·10⁻⁴…1.5·10⁻³), pluck-position comb, and exponential decay (T60 2–6 s).
  - Pass it through phone models: (a) HPF 2nd order at 30 Hz (measurement), (b) HPF 4th order at 120 Hz (voice), and an f² radiation tilt below 200 Hz.
  - Add pink noise at 10/20/30 dB SNR and a drums/guitar mix at −6 dB.
  - Replace the models with the Faber iPhone curves once they can be read.
- **Metrics** (as in [mir_eval melody](https://mir-eval.readthedocs.io/latest/api/melody.html) **[vendor/library docs]**):
  - Raw Pitch Accuracy (within 50 c) and Raw Chroma Accuracy (octave-tolerant). The gap between them is the octave-error rate.
  - Voicing recall and false alarm.
  - Overall accuracy.
  - For notes: onset-F within 50 ms and 50 c (mir_eval transcription).
  - Report per note (B0…A2), per capture mode, and per SNR.
  - Track latency to a stable name.
  - Note the voicing-handling caveat in [mir_eval PR 312](https://github.com/craffel/mir_eval/pull/312).
- **Targets:** RPA ≥ 95% on solo open strings in measurement mode, ≥ 90% in voice mode, octave errors ≤ 2%.

---

## 7. Ranked actions

| # | Action | Expected gain | Cost |
|---|---|---|---|
| 1 | Extend note candidates to MIDI 23, allow missing-fundamental (h2+h3) candidates, add the odd/prime-harmonic down/up-octave test on the existing 8192 FFT | Likely fixes most E1–G#1 errors (they are currently impossible to name); some B0 | Low (about 1 day) |
| 2 | Add the decimated (÷16, fs 2756 Hz) YIN/NSDF bass tracker, 512-sample (186 ms) window, threshold 0.15 / k = 0.9, parabolic interpolation, clarity ≥ 0.7, 5-frame median or Viterbi | Tuner-grade robustness on solo bass including B0; immune to a missing fundamental | Medium (2–3 days), negligible CPU |
| 3 | Claim the bass note's stretched partials (B ≈ 3·10⁻⁴, tolerance 40 + 866·B·n² c) before polyphonic explanation; feed tracker output into bass chroma weighted by clarity | Removes phantom B/G# notes and fixes chord/key bias from the bass | Low–medium |
| 4 | Capture hygiene: AVAudioSession `.measurement`; getUserMedia processing constraints off (non-exact), check `getSettings()`, warn against Voice Isolation | +5…+30 dB at 30–60 Hz where honoured; uncertain on Safari | Low |
| 5 | Build the test set (phone + DI references + synthetic with phone filters) and an RPA/RCA/voicing harness; read the Faber iPhone 15/16/17 low-frequency curves to calibrate the synthetic models | Makes 1–4 measurable; prevents regressions | Low–medium (1–2 days) |
