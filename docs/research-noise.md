# Research notes: key detection in noisy environments (physics)

Collected by a research agent on 2026-11-29. Numbers marked [computed] come from the agent's own numpy check; [snippet] numbers were seen only in search snippets and need checking. Methods only, no code.

# Tonality detection in noisy environments — physics and signal theory for the Tonic Engine

Scope: what each kind of real-world noise does to each stage of the engine (8192-pt FFT @ 44.1 kHz, Blackman-Harris 4-term, peak picking with log-parabolic interpolation, circular-mean tuning, harmonic-explanation chroma, Krumhansl-Kessler (KK) key correlation, YIN, calibrated confidence / conformal sets), and the physically optimal response.

Conventions. fs = 44 100 Hz, N = 8192, Δf = fs/N = 5.383 Hz, frame 186 ms, hop 93 ms. "SNR_bin" = (peak power of a partial in its FFT bin) / (mean noise power in that bin). Numbers marked **[computed]** come from a script I ran in this session (numpy/scipy; `scratchpad/calc/calc.py`, a throwaway, no external code). Numbers marked **[snippet]** were seen only in search-result snippets and not verified in the full text. Network note: the full-text PDF host for Harris 1978 (amst.ece.iastate.edu) was not reachable from this session, so the window figures below were recomputed rather than read from Harris's table.

Source tags: [peer-reviewed] [textbook] [datasheet] [thesis] [standard/docs] [blog/forum] [encyclopedia] [patent].

---

## 0. The five physical facts that drive everything (summary)

1. **The detection bandwidth is ~10.8 Hz, not the audio band.** For a stable partial in white noise, SNR_bin = SNR_time · N/(2·ENBW). With BH4 (ENBW = 2.00 bins) the processing gain is **33.1 dB** [computed]. For coloured noise the relevant quantity is the *local* noise PSD times ENBW·Δf = **10.79 Hz** [computed]: SNR_bin(f) = P_partial / (S_n(f) · 10.79 Hz).
2. **Detecting a partial at P_fa = 10⁻³ per bin and P_d = 0.9 needs SNR_bin ≈ 10.8 dB** in one frame (Rice/Marcum-Q) [computed]. Incoherent integration over M frames or H harmonics lowers the per-partial requirement by roughly 5·log10(M) dB at large M (e.g. 8 frames → 4.0 dB; 8 harmonics → 4.0 dB) [computed].
3. **Frequency precision follows the CRLB, which is constant in Hz, hence 10× worse in cents at 80 Hz than at 800 Hz:** σ_f ≈ 0.39·Δf/√SNR_bin. At SNR_bin = 10 dB: σ_f = 0.66 Hz → **14 cents at 80 Hz, 1.4 cents at 800 Hz** [computed].
4. **Pearson correlation with KK profiles is invariant to adding a constant to the chroma.** Broadband noise that spreads evenly over the 12 pitch classes costs *nothing in expectation*; only its *fluctuation* (which falls as 1/√M) and any *non-flat* (tonal) noise component hurts. Hence tonal interferers (mains hum, fridge/HVAC tones, alarms, IMD products) are far more dangerous than loud broadband noise. 50 Hz mains harmonics land on **G, G, D, G, B, D** (+21…+37 cents): a G-major triad [computed].
5. **Reverberation is convolutive, not additive.** Beyond the critical distance r_c ≈ 0.057·√(Q·V/T60) m the reverberant field dominates (bar: V = 500 m³, T60 = 1 s → r_c = 1.27 m; DRR at 3 m = −7.4 dB) [computed]. It smears notes forward by 60·hop/T60 dB per hop (5.6 dB/hop at T60 = 1 s) — nearly harmless for *key* (same pitch classes), harmful for *chords/onsets*, and below the Schroeder frequency 2000·√(T60/V) Hz (≈ 90–180 Hz in bars/rehearsal rooms) room modes impose ±10 dB-class colouration on bass notes.

---

## 1. Noise types, spectra, stationarity, and which stage they hurt

| Noise | Spectrum / where | Stationarity | Mechanism | Stages hurt |
|---|---|---|---|---|
| White (mic self-noise, ADC) | flat PSD | stationary | thermal/acoustic noise of MEMS membrane + ASIC; ~25–35 dB(A) SPL equivalent | peak detection only at very quiet levels; irrelevant at gigs |
| Pink (1/f power, −3 dB/oct) | rises toward low f | quasi-stationary | generic ambient, many uncorrelated sources | low-frequency partials (bass) |
| Brown (1/f², −6 dB/oct) / traffic rumble | concentrated < 200 Hz | slowly varying | engines, tyres, distant traffic; air absorption removes highs | bass peaks, YIN (less than one would expect, see §3), low "fundamentals" in harmonic explanation |
| Babble (crowd) | speech-like LTASS, energy 100 Hz–4 kHz, peaks ~500 Hz, falls faster than pink above ~1 kHz | non-stationary at syllable rate (4–8 Hz), stationary-ish in sum of many talkers | sum of many voices; with few talkers it is *pitched* (voiced speech has an F0 85–255 Hz and harmonics) | false peaks with harmonic structure → false notes; worst for chroma because it is *tonal-ish* |
| Mains hum (50/60 Hz + harmonics, 100/120 Hz from rectifiers, transformer magnetostriction) | exact lines at k·50 or k·60 Hz | perfectly stationary, frequency locked to grid (±0.1–0.2 %) | electrical, ground loops, PA buzz, fluorescent ballasts | **chroma and key directly** (consistent, non-flat pitch-class bias), tuning estimate |
| HVAC / fridge compressor | broadband + tonal lines from fan blade-pass and motor | stationary | rotating machinery | same as hum when tonal |
| Wind on MEMS port | strong < 300–1000 Hz, flat at the lowest frequencies then ~1/f regimes, level ∝ (flow speed)² (stagnation pressure ½ρU²) | highly non-stationary (gusts, 0.1–10 s) | turbulent pressure fluctuations at the port; stagnation pressure on a bare mic | saturates low band, can **clip the ADC/AGC**, ruins bass, YIN, low partials; pumps AGC |
| Drums / percussion (bleed) | broadband transients, kick 50–100 Hz with pitched decay, toms are *pitched* | impulsive | membranes; cymbals broadband 3–15 kHz | broadband false peaks in onset frames; tuned toms add real pitch classes; onset/tempo |
| Reverberation | same spectrum as the music, coloured by room | follows music; decays exponentially with T60 | convolution with room impulse response | chords (smearing), onsets, partial-level fading → harmonic-explanation errors; key mostly OK |
| Clipping / AGC / voice processing | harmonics and IMD (clip), gain pumping (AGC), high-pass and spectral gating (voice processing) | signal-dependent | nonlinearity or adaptive processing in phone | false pitch classes from IMD, broken level statistics, suppressed sustained notes (noise suppressors treat sustained tones as noise!) |

Supporting evidence:
- Wind physics: on a bare microphone wind noise is mainly stagnation pressure; intrinsic turbulence pressure sets a lower bound; outdoors the turbulence of the flow usually dominates (Morgan & Raspet 1992, as cited) — [peer-reviewed] KU ScholarWorks paper https://kuscholarworks.ku.edu/server/api/core/bitstreams/a7826beb-31c8-4f4b-b0f3-d0d3af46264d/content ; spectrum has three regimes (flat low band, two 1/f-like bands) and collapses on Strouhal number — [peer-reviewed] UTS JASA 2018 https://opus.lib.uts.edu.au/bitstream/10453/129858/1/Seipei%20JASA%202018%20b.pdf and https://opus.lib.uts.edu.au/bitstream/10453/138522/1/20191212-Manuscript%c2%a0for%c2%a0JASA-EL.pdf [snippet for the three-regime and Strouhal statements]. The (flow speed)² scaling is the Bernoulli stagnation pressure ½ρU² (my derivation; the cited source notes Bernoulli is only valid for non-turbulent flow).
- MEMS port makes phones more susceptible; wind non-stationary; flatter at high wind speed; phone high-pass attenuates wind band; modified spectral subtraction below ~1200 Hz — [patent] https://patents.google.com/patent/US8433564B2/en ; [patent] https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/10917716 [snippet]. Neural reconstruction of wind-affected regions — [peer-reviewed/preprint] https://arxiv.org/pdf/1710.00082
- Speech LTASS and its slope (IEC 60268-16 male spectrum uses −6 dB/oct for practical reasons; measured LTASS differs) — [peer-reviewed] https://salford-repository.worktribe.com/OutputFile/1491320 [snippet]. Pink = −3 dB/oct is definitional.
- Critical distance, Sabine basis and its diffuse-field limits — [encyclopedia] https://en.wikipedia.org/wiki/Critical_distance ; [peer-reviewed] Archives of Acoustics 2015 https://acoustics.ippt.pan.pl/index.php/aa/article/view/1461 ; course note https://www.montana.edu/rmaher/eele217_fl19/lectures/lecture_12a.html [textbook-style lecture]. Constant 0.057 derived: r_c = √(Q·A/(16π)) with Sabine A = 0.161·V/T60 → r_c = √(0.161/(16π))·√(QV/T60) = 0.0566·√(QV/T60).
- Schroeder frequency f_S ≈ 2000·√(T60/V); below it modes dominate; small rooms (<300 m³) ~200 Hz — [peer-reviewed] IOA small music rooms https://www.ioa.org.uk/system/files/publications/E%20Arvidsson%2C%20V%20Aasb%C3%B8%20%28Sandaker%29%20and%20JH%20Rindel%20ACOUSTICS%20IN%20SMALL%20MUSIC%20ROOMS%20-%20EVALUATION%20OF%20%20SUBJECTIVE%20RATINGS%20AND%20LOW%20FREQUENCY%20RESPONSE.pdf ; course notes https://moodle2.units.it/pluginfile.php/849559/mod_resource/content/3/Room%20Acoustics.html [textbook-style, snippet].

**Mains hum mapped to pitch classes (A4 = 440 Hz) [computed]:**
- 50 Hz series: 50 G+35c, 100 G+35c, 150 D+37c, 200 G+35c, 250 B+21c, 300 D+37c, 350 F+4c, 400 G+35c → **G major triad (+F)**. Because the series is exactly harmonic, harmonic explanation credits it all to one 50 Hz "fundamental" → a strong, perfectly stable **G** (and G as bass), i.e. it biases toward G major / C major / E minor.
- 60 Hz series: 60 B−49c, 120 B−49c, 180 F#−47c, 240 B−49c, 300 D+37c, 360 F#−47c → sits on the **quarter-tone between B♭ and B**: it also drags the circular-mean tuning by ±50 cents if it has many peaks.
- Distinguishing physical signature: frequency stable to <0.1 Hz over minutes (music isn't), exact integer multiples of 50.0 or 60.0 Hz, present in silent gaps.

---

## 2. Peak detection in noise

### 2.1 Processing gain (derivation)
Windowed DFT of x[n] = A·cos(ω0 n) + v[n], v white with variance σ²:
- Signal at the peak bin (on-bin): |X| = (A/2)·Σw[n] = (A/2)·N·CG.
- Noise: E|V[k]|² = σ²·Σw[n]².
- SNR_bin = (A²/4)(Σw)²/(σ²Σw²) = (A²/(2σ²)) · N/(2·ENBW), with ENBW (bins) = N·Σw²/(Σw)².
- Processing gain G_p = 10·log10(N/(2·ENBW)). For BH4, ENBW = 2.004 bins, CG = 0.359, scalloping loss 0.83 dB, so **G_p = 33.1 dB**; worst-case (half-bin) processing loss = 10log10(ENBW) + scallop = 3.0 + 0.83 = 3.85 dB [computed; matches the values tabulated by Harris].
- Coloured noise generalisation: SNR_bin(f) = (A²/2) / (S_n(f)·ENBW·Δf) with ENBW·Δf = 10.79 Hz [computed]. **So what matters is the noise PSD within ±5 Hz of each partial**, which is why a per-bin noise-floor estimate (not a global relative floor) is the right detection reference.
- References: Harris 1978, catalogue of window ENBW/scallop/overlap correlation — [peer-reviewed] https://apps.dtic.mil/sti/pdfs/ADA034956.pdf (1976 tech report version, open) ; Heinzel, Rüdiger, Schilling, "Spectrum and spectral density estimation by the DFT" (ENBW, BH appendix) — [textbook/tech report] https://holometer.fnal.gov/GH_FFT.pdf
- BH4 overlap correlation at 50 % overlap: 0.038 (amplitude) [computed; Harris gives 3.8 %] → successive frames are effectively **independent** noise realisations, so M frames give M independent looks (important for §4 averaging).

### 2.2 Probability of detection / false alarm (Rice)
Noise-only bin power |V|² is exponential (χ² with 2 dof) with mean σ_b². Threshold T = σ_b²·ln(1/P_fa) in power: P_fa = e^{−T/σ_b²}. With a partial present, |X| is Rician; P_d = Q₁(√(2·SNR_bin), √(2·ln(1/P_fa))) (Marcum Q). [CFAR exponential threshold α = ln(1/P_fa) ≈ 6.91 at 10⁻³ — [textbook] TU Berlin radar detection chapter https://platform.commit.tu-berlin.de/en/book/rfi/chapter/ch09/section/s05 ; [preprint] https://arxiv.org/pdf/2605.16159 [snippet]].

Required SNR_bin [computed]:

| P_fa / bin | threshold above mean noise | P_d 0.5 | P_d 0.9 | P_d 0.99 |
|---|---|---|---|---|
| 10⁻² | 6.6 dB | 6.1 dB | 9.4 dB | 11.4 dB |
| 10⁻³ | 8.4 dB | 8.1 dB | **10.8 dB** | 12.5 dB |
| 10⁻⁴ | 9.6 dB | 9.4 dB | 11.7 dB | 13.3 dB |

False-alarm budget: 30 Hz–5 kHz is ~925 bins; at P_fa = 10⁻³ that is ~0.9 noise peaks per frame before the local-maximum constraint (multiple testing; for an exact family-wise test on the maximum, Fisher's g-statistic).

### 2.3 How long must a note last
- Within one frame: a note centred in the window that lasts 50 ms keeps 66 % of the coherent amplitude (−3.6 dB); 93 ms keeps 93 % (−0.6 dB) [computed for BH4]. The BH window concentrates weight in the middle third, so ≥ ~100 ms notes are "full-strength" if they hit the centre of some frame (with 93 ms hop they always nearly do).
- Across frames (incoherent integration of M frame powers, χ²_{2M}): per-frame SNR_bin needed for P_d = 0.9, P_fa = 10⁻³ [computed]: M=1: 10.8 dB; 2: 8.4; 4: 6.2; 8: 4.0; 16: 2.0; 32: 0.1 dB. Rule: **a note sustained for T seconds gains ≈ 5·log10(T/0.093) dB of detectability** (asymptotically; slope is −2.2 dB per doubling here). A held 1.5 s chord (16 frames) is detectable at a per-frame SNR_bin of 2 dB, i.e. a broadband SNR of about 2 − 33 = −31 dB in white noise.

### 2.4 Frequency estimation: CRLB, in cents
Real sinusoid, unknown A, f, φ, white noise, N samples (Rife & Boorstyn 1974; Kay 1993 Vol. I, §3): var(f̂) ≥ 12 / ((2π)²·η·N·(N²−1)) in (cycles/sample)², η = A²/(2σ²).
In Hz, for large N: σ_f ≥ (fs/2π)·√(12/(η N³)) = Δf·(√12/2π)/√(ηN). With the rectangular-window SNR_bin,r = ηN/2: **σ_f ≥ 0.39·Δf/√SNR_bin,r**. In cents: σ_c = (1200/ln 2)·σ_f/f = 1731·σ_f/f.

| SNR_bin | σ_f | cents @ 80 Hz | cents @ 800 Hz |
|---|---|---|---|
| 0 dB | 2.10 Hz | 45 | 4.5 |
| 10 dB | 0.66 Hz | 14 | 1.4 |
| 20 dB | 0.21 Hz | 4.5 | 0.45 |
| 30 dB | 0.066 Hz | 1.4 | 0.14 |
[computed]. A BH4 window costs ~3 dB of effective SNR (ENBW = 2) relative to this bound. Below a threshold SNR (roughly the detection SNR of §2.2) the ML/peak estimator leaves the CRLB and outliers (picking a noise peak) dominate — the Rife–Boorstyn threshold effect.
- References: Rife & Boorstyn, IEEE Trans IT 20(5) 1974 (no open copy found; bibliographic) — [peer-reviewed] https://scilit.com/publications/a05c8c2689621351d47838828a99e843 ; CRLB lecture notes — [textbook-style] https://home.engineering.iastate.edu/namrata/EE527_Spring08/l2.pdf ; tutorial "Frequency estimation in noise" — [blog/talk] https://files.tapr.org/meetings/DCC_2020/AD8Y/Frequency%20estimation%20in%20noise.pdf ; NMR-signal frequency CRLB with T³ form — [preprint] https://arxiv.org/pdf/1305.3676 ; Kay's exact formula was not visible in snippets (from my knowledge of Kay Vol. I, Example 3.14 region; verify).
- **Consequence:** bass pitch (and tuning from bass) is intrinsically ~10× noisier in cents. Weight tuning and pitch-class assignment by 1/σ_c² ∝ SNR_bin·f².
- Log-parabolic interpolation: for Gaussian-like main lobes (BH4 is close) parabolic interpolation on dB is nearly unbiased; noise adds variance roughly at the CRLB scale above the threshold but also *pulls the estimate toward bin centres* when the noise is comparable to the peak (picket-fence bias), because the neighbouring bins' noise is symmetric about the true peak only on average.

### 2.5 The circular-mean tuning estimate under noise
Map each peak deviation d_i (cents from nearest equal-tempered note) to θ_i = 2π·d_i/100. Circular mean direction θ̄ = arg Σ w_i e^{iθ_i}; mean resultant length R̄ = |Σ w_i e^{iθ_i}|/Σ w_i.
- True musical peaks with frequency error σ_c have wrapped-normal spread: E[cos(θ − θ_true)] = exp(−σ_θ²/2), σ_θ = 2πσ_c/100. At σ_c = 14 cents (80 Hz, 10 dB) R = exp(−0.39) = 0.68; at 45 cents R ≈ 0.02 — **bass peaks in noise carry essentially no tuning information.**
- Noise peaks (false alarms) have θ uniform on the circle: they add zero in expectation (no bias of the direction in expectation) but **dilute R̄** by (1−ε) when a fraction ε of peaks are spurious, and increase the variance of θ̄ ≈ 1/(2nR̄²) (large-n approximation).
- "Bias toward 0": the direction itself is unbiased; the bias appears (a) if the engine shrinks to 0 cents when R̄ is small or mixes the mean with a prior at 0, (b) through picket-fence bias in interpolation, (c) through hum lines at fixed ±35/−49 cents (§1) — a *real* bias.
- **Rayleigh test** for a significant tuning: Z = n·R̄², P ≈ e^{−Z}(1 + (2Z − Z²)/(4n) − …). Declare a tuning only if Z > ~3 (p < 0.05); else report A = 440 Hz. Circular statistics reference: Berens, CircStat, J. Stat. Software 31(10) 2009 — [peer-reviewed] https://www.jstatsoft.org/article/view/v031i10 (not fetched in this session; standard result).

---

## 3. Harmonic structure as a matched filter; time-domain alternatives

### 3.1 Gain of summing harmonics (derivation)
A note = H partials with per-partial SNR_h (bin powers). Two extremes:
- **Coherent combining** (phases known/aligned, true matched filter over the full harmonic template, like a long time-domain comb): SNR_total = Σ_h SNR_h → **gain 10·log10 H** (9 dB for H = 8). Not available in practice from magnitude spectra: partial phases are unknown and drift.
- **Incoherent (energy) combining** of the H bin powers (harmonic sum, subharmonic summation): statistic S = Σ|X_h|², χ²_{2H} under noise. The deflection d² = (E[S|signal]−E[S|noise])²/var(S|noise) = (Σ SNR_h)²/H → for equal SNR, d = √H·SNR → **gain ≈ 5·log10 H** (the √H argument). Exact Marcum-type numbers (P_d 0.9, P_fa 10⁻³) [computed]: per-partial SNR needed H=1: 10.8 dB; 2: 8.4; 4: 6.2; 6: 4.9; 8: 4.0; 12: 2.8 dB. **Six harmonics buy ~6 dB.**
- **Harmonic product spectrum** (sum of logs): equivalent to a geometric mean — great rejection of octave errors at high SNR, but one missing or masked partial (log of noise) collapses the score; it degrades fastest at low SNR.
- Weighted sums (Klapuri's 1/(h·something) weighting learned from data) are the practical optimum: weight each partial by its expected amplitude and **by its local SNR** — this is the matched filter for unequal partials: optimal incoherent weights w_h ∝ SNR_h/(1+SNR_h) (low-SNR limit ∝ SNR_h).
- References: Hermes 1988, subharmonic summation, JASA 83(1):257 — [peer-reviewed] https://research.tue.nl/en/publications/measurement-of-pitch-by-subharmonic-summation/ ; Klapuri 2006 "Multiple F0 estimation by summing harmonic amplitudes" (salience = weighted sum of partial amplitudes; iterative estimation-and-cancellation, which is what our harmonic explanation is) — [peer-reviewed] https://archives.ismir.net/ismir2006/paper/000125.pdf ; SWIPE (Camacho & Harris 2008) on HPS/SHS failing for inharmonic signals — [peer-reviewed] https://audiolabs-erlangen.de/content/05_fau/professor/00_mueller/02_teaching/2024s_sarntal/01_group_F0/2008_CamachoH_SWIPE_JASA.pdf

### 3.2 Limits
- **Inharmonicity** (stiff strings): f_n = n·f0·√(1+B n²). B ~ 10⁻⁴ for mid-range piano strings (1.1×10⁻⁴ computed for a Broadwood string), up to 0.024 for the highest piano note (Fletcher 1964) [snippet] — [peer-reviewed] https://www.southasianist.ed.ac.uk/esjs/article/view/9815 ; [encyclopedia] https://en.wikipedia.org/wiki/Inharmonicity ; [textbook demo] https://www.acs.psu.edu/drussell/Demos/Stiffness-Inharmonicity/Stiffness-B.html. Example: f0 = 55 Hz, B = 4×10⁻⁴, n = 10 → +1.98 % = 10.9 Hz = 2 bins off the harmonic grid (my arithmetic). A fixed ±½-bin harmonic search window misses it; widening the window to ±k bins admits k× more noise power (incoherent gain falls). Remedy: estimate B per note (or per frame for the strongest note) and search on the stretched grid.
- **Missing partials** (clarinet even harmonics, voice formants) and **partials in noisy bands** (wind < 300 Hz, babble 300–3 kHz): with SNR weighting they simply drop out instead of injecting noise.
- **Room fading:** above the Schroeder frequency, a reverberant room's magnitude response at a fixed position is roughly Rayleigh-distributed across frequency (std ≈ 5.6 dB in level, Schroeder's statistical theory — from my knowledge, not verified this session), so individual partials randomly dip by 10+ dB. Harmonic summation is the natural remedy (diversity across H partials).

### 3.3 Time domain (YIN/autocorrelation) versus spectral under noise
- YIN = difference function d(τ) = Σ(x_t − x_{t+τ})² with cumulative-mean normalisation; it is mathematically tied to the autocorrelation, which is the inverse FFT of the power spectrum, i.e. an implicit *harmonic sum with cosine weights over all frequencies including noise bands*. White noise adds 2σ² to d(τ) at all τ>0 (flattens the dip); low-frequency noise adds slow structure to d(τ) at large τ — de Cheveigné & Kawahara 2002 — [peer-reviewed] https://cagnazzo.wp.imt.fr/files/2013/05/2002_JASA_YIN.pdf
- Measured curves:
  - CREPE paper (arXiv 1802.06182): CREPE best at most SNRs for pub and white noise, smaller advantage for pink; for **brown noise pYIN nearly unaffected** (YIN robust to low-frequency energy); CREPE better at all SNR < 10 dB — [peer-reviewed] https://arxiv.org/pdf/1802.06182
  - MIR-1K with accompaniment (HarmoF0): raw pitch accuracy at 10/0 dB: CREPE 94.5/84.2 %, **pYIN 74.1/14.7 %**, SWIPE 83.6/39.4 % — [peer-reviewed] https://arxiv.org/pdf/2205.01019 [snippet numbers]
  - MIR-1K + white noise (SWIPE-kernel paper): pYIN ~95 % at 0 dB and 85.8 % at −10 dB; SWIPE 75.2 % at −10 dB — [preprint] https://arxiv.org/pdf/2507.11233 [snippet numbers]
  - Plain YIN much worse than SRH/HPS/CREPE in a 2023 noise study — [preprint] https://arxiv.org/pdf/2305.03982 [snippet]
- Interpretation: time-domain periodicity degrades gracefully in *white or low-frequency* noise (a single long autocorrelation lag integrates many periods coherently) but collapses with **harmonic interference** (accompaniment, babble), where the summed spectrum has competing periodicities — i.e. exactly the polyphonic bar/gig case. Spectral harmonic sum with per-partial SNR weighting + polyphonic cancellation is the more robust choice for chroma; keep YIN only for monophonic bass lines and only on a band-limited signal (e.g. 40–400 Hz after hum notching) with a periodicity-confidence gate (YIN aperiodicity d'(τ*) < ~0.15–0.2).

---

## 4. Optimal noise handling for chroma and key

### 4.1 Noise-floor estimation
- **Minimum statistics** (Martin 2001): recursively smooth the periodogram with a time-varying optimal α(k,λ), track the minimum over a window D (~1.5 s), and multiply by a bias-compensation factor; no VAD needed. Physics of the bias: the minimum of D independent exponential variables with mean σ² is exponential with mean σ²/D; smoothing reduces the variance and so the bias. — [peer-reviewed] https://www.iks.rwth-aachen.de/publikationen/publications-detail//martin01c/ ; group page https://www.ruhr-uni-bochum.de/ika/forschung/forschungsbereich_martin/speech_audio_processing/noise_power.htm ; IMCRA improvement (Cohen) — [peer-reviewed] https://webee.technion.ac.il/Sites/People/IsraelCohen/Publications/sp_Nov2001.pdf
- **Music-specific danger:** a sustained note or drone that occupies a bin for longer than D *is* the minimum → floor overestimated → note suppressed. Physically safer floor for music: **min(temporal minimum-statistics floor with D ≥ 3 s, spectral order-statistic floor)**. Spectral OS-CFAR: median of the ±16 neighbouring bins (excluding ±3 guard bins) scaled by 1/ln 2 (median of an exponential = σ² ln 2). OS-CFAR is robust to neighbouring strong lines (CA-CFAR suffers masking) — [preprint] https://arxiv.org/pdf/2605.16159 [snippet]. Harmonic peaks are sparse (≤ 6 notes × ~10 partials in ~900 bins) so the median is dominated by noise.

### 4.2 Spectral subtraction / Wiener / MMSE gains and "musical noise"
- Wiener gain G = ξ/(1+ξ), ξ = a priori SNR. Ephraim–Malah MMSE-STSA with decision-directed ξ (α ≈ 0.98) — [peer-reviewed] https://malah.net.technion.ac.il/files/2017/12/Ephraim_Speech_Enhancement_ASSP84.pdf
- Musical noise = residual isolated sinusoid-like components with random frequencies that appear/disappear per frame; eliminated by the decision-directed smoothing of the Ephraim–Malah rule — Cappé 1994 — [peer-reviewed] https://www.di.ens.fr/olivier.cappe/Publications/Self-archive/ephma94.pdf
- **For us, musical noise is literally fake notes**: each residual is a short spectral peak that the peak picker detects. Therefore: **do not resynthesise or subtract**; use the noise floor only to *set thresholds and weights* (detection-theoretic use). If any gain is applied, use a smoothed (decision-directed) a-priori SNR and a gain floor (e.g. −15 dB), never a hard subtraction.

### 4.3 Whitening and log compression
- Dividing the spectrum by the estimated noise floor (pre-whitening) turns any coloured noise into unit-mean exponential bins → a single CFAR threshold works at all frequencies, and per-partial SNR becomes the natural weight. This is the optimal pre-processing for detection in Gaussian coloured noise (classical result).
- Log compression (log(1+γ|X|)) before chroma compresses dynamic range so that a loud bass doesn't dominate; but it *expands* the relative contribution of noise bins near the floor. Apply compression **after** gating by detection (only to detected, SNR-weighted peaks).
- Chroma variants robust to timbre/noise: CENS (quantised, smoothed chroma statistics) and CRP — Müller & Ewert 2011 — [peer-reviewed] https://archives.ismir.net/ismir2011/paper/000072.pdf

### 4.4 Harmonic-percussive separation (HPSS)
- Median filter along time (keeps horizontal = harmonic lines) and along frequency (keeps vertical = percussive), soft masks — FitzGerald 2010 — [peer-reviewed] https://www.audiolabs-erlangen.com/resources/aps-w23/papers/2010_FitzGerald_HarmonicPercussiveSep_DAFx.pdf
- Physics: drums and impulsive crowd noise are broadband in a frame (vertical), notes are narrow and persistent (horizontal). A cheap equivalent inside our pipeline: require a peak to persist ≥ 2–3 frames at consistent frequency (±1 bin) to count for chroma (time-median of peak presence), and down-weight frames with high spectral flatness (transient frames).

### 4.5 Time averaging and key identifiability (derivation of a bound)
Model the averaged chroma over M (independent, §2.1) frames as c̄ = g·p_a + b·1 + e, with p_a the true key's profile, b a flat offset (broadband noise, harmless because Pearson correlation is invariant to b), and e zero-mean with per-pitch-class variance σ²/M. Let z_a, z_b be the z-scored profiles (mean 0, ‖z‖² = 12), ρ_ab their correlation, σ_p the std of the profile across pitch classes, and define the **per-frame chroma SNR** ρ_c = (g·σ_p)²/σ² (variance of the tonal pattern across pitch classes over noise variance per pitch class).
Decision statistic D = ⟨c̄, z_a − z_b⟩: E[D] = 12·g·σ_p·(1−ρ_ab); var D = (σ²/M)·24(1−ρ_ab).
→ **d′ = √(6·M·(1−ρ_ab)·ρ_c)**. Pairwise 90 % correct needs d′ ≥ 1.28 → **M ≥ 0.273 / ((1−ρ_ab)·ρ_c)**; for 90 % against all 23 competitors (union bound over the ~4 dominant neighbours) use z ≈ 1.96 → M ≥ 0.64/((1−ρ_ab)ρ_c).
KK profile correlations with C major [computed]: A minor 0.650, G major 0.591, F major 0.591, E minor 0.536, C minor 0.512. Frames/seconds for pairwise 90 % [computed, hop 0.093 s]:

| chroma SNR ρ_c | vs A minor (ρ=0.65) | vs G major (ρ=0.59) |
|---|---|---|
| +5 dB | 0.2 frames | 0.2 frames |
| 0 dB | 0.8 fr (0.07 s) | 0.7 fr (0.06 s) |
| −10 dB | 7.8 fr (0.73 s) | 6.7 fr (0.62 s) |
| −15 dB | ~25 fr (2.3 s) | ~21 fr (2.0 s) |
| −20 dB | ~78 fr (7.3 s) | ~67 fr (6.2 s) |

Interpretation (important and honest):
- Acoustic noise alone is *cheap* for key once the averaging time exceeds a few seconds, **if** the music's pitch-class distribution matches the key profile. Variance falls as 1/M; additive flat noise costs nothing in expectation.
- The real error floor is (i) **model mismatch** — real pieces deviate from KK profiles (clean-audio KK accuracy is well below 100 %), a *bias* that doesn't average away; and (ii) **non-flat noise** (hum, tonal machinery, babble pitch, IMD), also a bias. Neither falls with M. So the dominant engineering goals are: keep noise from becoming *structured* chroma, and estimate ρ_c to know when the bound says "not enough data".
- ρ_c can be *estimated online*: signal pattern variance from the across-pitch-class variance of c̄, noise variance from the frame-to-frame variance of chroma (or from the chroma of noise-only bins). This gives the theoretical "too noisy / too short" verdict: if √(6M(1−ρ_ab)ρ̂_c) < 1.28 for the best competitor, the key is not identifiable from these data.

---

## 5. Reverberation

- **Forward smearing:** the energy of a note decays at 60/T60 dB/s → 60·0.093/T60 dB per hop [computed]: T60 0.5 s → 11.2 dB/hop; 1 s → 5.6 dB/hop; 2 s → 2.8 dB/hop. In a 1 s room the previous chord is still at −5.6, −11, −17 dB in the next three frames: with a relative magnitude floor of −40 dB or so it will be detected for ~7 frames (0.65 s).
- **Key:** the smeared notes belong to the same piece → chroma histogram is time-blurred but its *pitch-class distribution* is barely changed (slightly more weight to sustained/repeated notes). Mostly harmless.
- **Chords:** bleed of chord n into n+1 adds wrong chord tones → chord confusion with relatives/neighbours. Remedy: chord smoothing (HMM/Viterbi with self-transition prior) plus late-reverb suppression on the chroma.
- **DRR / critical distance:** DRR = 20·log10(r_c/r) for r > r_c. Examples [computed]: rehearsal room 60 m³, T60 0.5 s: r_c = 0.62 m, f_S = 183 Hz, DRR(3 m) = −13.6 dB; bar 500 m³, 1 s: r_c = 1.27 m, f_S = 89 Hz, DRR −7.4 dB; club 3000 m³, 1.5 s: r_c = 2.55 m, f_S = 45 Hz, DRR −1.4 dB. Phone on a table at a gig is almost always beyond r_c.
- **Cheap dereverberation (statistical late-reverb model):** Lebart et al. 2001: the late-reverb PSD is the reverberant PSD delayed by T_l and attenuated by e^{−2Δ·T_l}, Δ = 3·ln10/T60; suppress by spectral subtraction — [peer-reviewed] https://www.ee.columbia.edu/~dpwe/papers/LebBD01-ssdereverv.pdf ; Habets et al. 2009 frequency-dependent and DRR-aware generalisation (valid beyond a source distance threshold) — [peer-reviewed] https://cris.fau.de/publications/212164651 ; thesis https://typeset.io/pdf/single-and-multi-microphone-speech-dereverberation-using-81pl8h93qv.pdf [thesis]. For us: λ_late(k,m) = e^{−2Δ·(m−m₀)·hop}·|X(k,m₀)|² for a delay of 1–2 hops; subtract from the *chroma-weighting SNR*, not from the audio (avoid musical-noise artefacts). T60 can be estimated blindly from decay slopes at note offsets (ML decay fitting, as referenced in the Habets literature [snippet]).
- **Onsets in reverb:** reverb fills in the energy dips between onsets; use *log-spectral flux with positive rectification* (rises survive, decays are removed) and an adaptive threshold relative to the local median of the novelty function; percussive (vertical) energy survives reverb better than harmonic energy, so compute onset/tempo novelty from the HPSS-percussive part or from >2 kHz bands.

---

## 6. Phone microphone physics

- **Self-noise / SNR / AOP:** typical modern MEMS: SNR 65–70 dB(A) re 94 dB SPL → self-noise ≈ 25–29 dB(A) SPL; AOP 120–135 dB SPL (10 % THD). Examples: Infineon IM69D120: sensitivity −26 dBFS, AOP 120 dB SPL, SNR 69 dB(A) — [datasheet] https://infineon.com/cms/en/product/sensor/mems-microphones/mems-microphones-for-consumer/im69d120 ; Infineon IM67D120A: DR 93 dB, AOP 120 dB SPL @10 % THD, SNR 67 dB(A) — [datasheet] https://www.infineon.com/dgdl/Infineon-IM66D130A-DataSheet-v01_00-EN.pdf [snippet; datasheet family]; Knowles MM20: AOP 122 dB SPL, EIN 25 dB(A) — [datasheet] https://www.mouser.com/datasheet/2/218/know_s_a0010757064_1-2271750.pdf [snippet]; Knowles selection guide (AOP definition at 10 % THD @ 1 kHz) — [datasheet] https://www.mouser.com/datasheet/2/218/mic_selection_guide_v121222-3223927.pdf ; ADI ADMP621: AOP 133 dB SPL, SNR 65 dB(A) — [datasheet] https://analog.com/en/products/admp621.html. InvenSense AN-1112 (spec definitions) — [datasheet/app note] https://invensense.tdk.com/?p=6991
- **Low-frequency roll-off:** the vent/back-volume forms an acoustic high-pass (corner tens to a couple of hundred Hz; e.g. ADMP404 100 Hz vs ADMP405 200 Hz chosen to reduce wind noise) — [app note] https://www.analog.com/cn/resources/app-notes/an-1326.html [snippet]; vent-as-HPF — [patent] https://image-ppubs.uspto.gov/dirsearch-public/print/downloadPdf/9002037. Plus OS-level high-pass. Consequence: bass fundamentals below ~80–100 Hz arrive attenuated → harmonic explanation must infer missing fundamentals from upper partials (it already does; good).
- **Does the phone clip at a gig?** Audience exposure: mean L_Aeq 99.6 dB(A) at UK pop concerts — [peer-reviewed] https://www.ioa.org.uk/system/files/publications/JET%20GRIFFITHS%20JG%20STAUNTON%20AUDIENCE%20EXPOSURE%20TO%20SOUND%20AT%20POP%20CONCERTS%20AND%20THE%20IMPACT%20OF%20PROPOSED%20GUIDELINES.pdf [snippet]; festival average 95 dB(A), 8 % above 100 dB(A) — [peer-reviewed] https://pubmed.ncbi.nlm.nih.gov/12804212/ [snippet]; WHO 2022 guidance 100 dB L_Aeq,15min; A-weighting hides most bass — monitoring review https://pmc.ncbi.nlm.nih.gov/articles/PMC5187664 [peer-reviewed, snippet]. Estimate (mine): near a PA at 105–115 dB(A), the *unweighted* level with kick/sub content is typically 5–15 dB higher (C- vs A-weighting) and music peaks have a 10–20 dB crest factor over L_eq, so instantaneous peaks of 125–140 dB SPL are plausible → **a 120 dB-AOP mic distorts on kick peaks near the PA; a 130–135 dB part survives**. Before the mic's AOP, the codec/ADC gain stage and OS AGC usually clip or compress first (device-dependent).
- **Distortion products and pitch classes:**
  - Harmonic distortion of a single note (k·f0) falls on its own harmonic series → harmonic explanation credits it to the *same* note: almost harmless for chroma (changes timbre only). Hard clipping is odd-symmetric: 3rd harmonic = octave+fifth (same note's 3rd partial), 5th = two octaves + major third (−14 cents).
  - **Intermodulation between notes** is what creates *new* pitch classes: f2−f1, 2f1−f2, 2f2−f1, f1+f2. For a just fifth (3:2) these land on octaves of existing notes (harmless); for a major third (5:4), 2f1−f2 = ¾·f1 = the fourth below (a new pitch class, the subdominant of the lower note); with equal temperament the products are additionally mistuned (beating, scattered cents → hurts the tuning estimate). Clipping of a full mix with bass + kick generates dense IMD skirts around strong partials.
  - **Detection of clipping**: count samples within 0.1 % of full scale (runs ≥ 3), and/or a sudden rise in the ratio of energy at odd harmonics of the strongest partial; also AGC pumping = frame RMS that tracks inversely to kick envelope.
- **Voice processing / AGC must be off.** Speech noise suppressors treat *stationary tones* as noise and attenuate sustained notes; AGC changes level statistics frame-to-frame. Web: getUserMedia constraints `echoCancellation:false, noiseSuppression:false, autoGainControl:false` (support/default varies by browser; Chrome AGC historically tied to echoCancellation) — [docs] https://developer.mozilla.org/en-US/docs/Web/API/Media_Capture_and_Streams_API/Constraints ; [blog] https://blog.addpipe.com/audio-constraints-getusermedia/ ; Mozilla recommends noise suppression off for musicians — [blog] https://blog.mozilla.org/webrtc/fiddle-of-the-week-audio-constraints/. Android: `AudioSource.UNPROCESSED` (API 24+, falls back to DEFAULT if unsupported) or `VOICE_RECOGNITION` (only EC allowed, no other processing per AOSP) — [docs] https://developer.android.com/reference/android/media/MediaRecorder.AudioSource ; https://source.android.com/docs/automotive/audio/microphone-input ; https://source.android.com/devices/audio/implement-pre-processing . iOS: AVAudioSession mode `.measurement` minimises system signal processing and disables AGC/high-pass — [forum] https://developer.apple.com/forums/thread/693208 ; [forum] https://forum.juce.com/t/disable-agc-and-highpass-filter-on-ios/12812 [snippet].
- **Pocket / table / body (estimates, not measured in sources found):** fabric over the port acts as an acoustic low-pass (cotton/denim: a few dB loss above ~2 kHz, more for multiple layers) and adds rubbing noise (broadband, impulsive); a phone face-down on a table couples structure-borne vibration (low-frequency boost, plus handling/table knocks) and may half-seal the port (comb-filtering/resonance). Upper partials (where pitch-class information is cleanest in noise) are lost first → rely more on mid partials 200–2000 Hz. No primary measurement source was found in this session; treat as qualitative.

---

## 7. Design for the engine

### 7.1 Noise type → stage hurt → physical remedy → cost

| Noise type | Stage it hurts | Physical remedy | CPU/latency cost |
|---|---|---|---|
| White / mic self-noise | peak detection at low levels | per-bin noise floor + CFAR threshold (P_fa fixed) | low (median filter over ~32 bins/frame) |
| Pink / brown / traffic rumble | bass peaks, low "fundamentals", YIN | whitening by floor; SNR-weighted harmonic credit; ignore candidate fundamentals whose own bin is below floor unless ≥3 upper partials support them; band-limit YIN | low |
| Babble (crowd) | false notes, chroma bias | persistence gate (≥2–3 frames), SNR weights, formant-agnostic harmonic template; long averaging (babble pitch is not key-consistent over seconds) | low |
| Mains hum 50/60 Hz | chroma bias (G / B♭–B), tuning | detect lines at k·50/60 ±0.3 Hz that are stable >5 s (and present in gaps) → exclude those bins (notch) from peaks & tuning | very low |
| HVAC / machinery tones | chroma bias | generic "stationary-line" detector: any peak whose frequency variance over ≥10 s < 0.2 Hz and amplitude CV < 0.1 → flag as non-musical | low |
| Wind | low band saturation, clipping, AGC pumping, YIN | wind detector: high energy below 200 Hz with high frame-to-frame variance and low spectral coherence/periodicity; zero-weight bins < ~300 Hz while active; user hint "shield the mic" | low |
| Drums / percussion | broadband false peaks, onset frames | spectral-flatness weighting; time-median HPSS (or the persistence gate) | low–medium (HPSS median over 9–17 frames) |
| Reverberation | chords, onsets, partial fading | late-reverb model (Lebart/Habets) applied to chroma weights; chord HMM smoothing; onset from log-flux on percussive part | low |
| Clipping / AGC / voice processing | IMD false pitch classes, suppressed sustains | request raw input (UNPROCESSED / .measurement / constraints off); clip detector → mark frames, drop them; warn "too loud, move away from PA" | very low |
| Pocket / table | loss of high partials, rubbing noise | treat as reduced SNR (handled by SNR weights); detect rubbing as impulsive broadband frames | none extra |

### 7.2 Ranked list of 6 concrete changes (expected gain and cost)

1. **CFAR detection on a per-bin noise floor (replace the fixed relative floor).** Floor = min(minimum-statistics temporal floor, D ≈ 3 s; OS-CFAR spectral floor = median of ±16 bins excl. ±3 guard bins ÷ ln 2). Threshold = floor·ln(1/P_fa) with P_fa ≈ 10⁻³ (8.4 dB above floor). *Physics:* makes P_fa constant regardless of noise colour/level; the relative floor either admits ~hundreds of noise peaks in loud broadband noise or rejects real quiet partials in quiet passages. *Gain:* order-of-magnitude fewer false peaks in loud rooms at the same P_d; detection of partials down to ~11 dB SNR_bin per frame. *Cost:* one 33-tap running median per frame (~0.3 M ops) + recursive smoothing; trivial.
2. **SNR-aware weighting everywhere (the matched-filter weight).** For each peak: SNR_k = |X_k|²/floor_k − 1. Harmonic credit weight w_h ∝ SNR_h/(1+SNR_h) (Wiener-like, bounded); tuning weight ∝ SNR·f² (CRLB: σ_c² ∝ 1/(SNR·f²)); note salience = Σ_h w_h·A_h. *Gain:* up to ~5·log10(H) dB (≈4–6 dB) effective SNR for notes, much cleaner bass under rumble, tuning not polluted by bass. *Cost:* negligible.
3. **Tonal-interference (hum/machinery) detector and notch.** Track peaks that are frequency-stable (<0.2 Hz std) for >5–10 s, especially at k·50 or k·60 Hz, and present in low-energy frames; exclude their bins from peak lists, tuning and chroma. *Gain:* removes a systematic, non-averaging bias (50 Hz → G-major triad; 60 Hz → B♭/B quarter-tone and ±50-cent tuning errors) that otherwise flips keys in bars/rehearsal rooms. *Cost:* small state per tracked line.
4. **"Identifiable or not" verdict from estimated chroma SNR and duration.** Estimate ρ̂_c (across-pitch-class variance of the mean chroma / per-pitch-class frame-to-frame variance ÷ M), compute d′ = √(6M(1−ρ_ab)ρ̂_c) against the best competitor (relative minor 0.65, dominant/subdominant 0.59); report "need ~X more seconds" or "too noisy" when d′ < 1.28 (or 1.96 for 90 % vs all). Feed d′ into the calibrated confidence and the conformal set size. Combine with a clip/wind/tonal-interference flag set. *Gain:* honest output; no confident wrong keys in hopeless recordings. *Cost:* negligible.
5. **Raw capture + clipping/wind guard.** Request unprocessed audio (Web constraints off, Android UNPROCESSED/VOICE_RECOGNITION, iOS .measurement). Clip detector (runs at ±full scale) and wind detector (LF energy, high variance, low periodicity) → drop or down-weight frames, zero bins < 300 Hz during wind. *Gain:* prevents IMD-generated pitch classes and suppression of sustained notes by speech noise suppressors; the largest single failure mode at loud gigs and outdoors. *Cost:* very low (platform flags + counters).
6. **Persistence/HPSS + reverb-aware chord smoothing.** Count a peak toward chroma only if it persists ≥2 frames within ±1 bin (time median); weight frames by (1 − spectral flatness); for chords subtract a Lebart late-reverb estimate e^{−2Δ·Δt}·past power from the SNR used in weights (T60 from offset decay slopes, default 0.8 s) and smooth chords with an HMM. *Gain:* removes drum/crowd transients and musical-noise-like flicker; better chord boundaries in reverberant rooms; small effect on key. *Cost:* low–medium (a 3–9 frame buffer; adds ~0.2–0.8 s latency for chords only).

### 7.3 Quality meter for the user (during recording)
Show three live physically meaningful numbers, mapped to plain words:
- **Tonal SNR** (median SNR_bin of detected harmonic peaks, dB): >15 good, 8–15 OK, <8 poor.
- **Key certainty progress** d′ (from 7.2-4) as a filling bar with "~N s more needed" — directly from M ≥ 0.64/((1−ρ_ab)ρ̂_c).
- **Hazard flags**: "Too loud / clipping — move away from speakers", "Wind — cover the mic", "Hum detected (50 Hz) — ignored", "Very reverberant — chords less reliable".

---

## 8. Caveats
- The key-identifiability bound assumes the music's pitch-class distribution matches KK profiles; it bounds the *noise-limited* time, not musical ambiguity.
- CRLB figures use the rectangular-window bound; BH4 costs ~3 dB.
- Some numeric claims (pitch-tracker accuracies, concert levels, datasheet values, inharmonicity extremes, wind spectral regimes) were seen only in snippets and are marked [snippet].
- No code was copied from any project; the Audio Degradation Toolbox (GPL) is mentioned only as a reference — https://code.soundsoftware.ac.uk/projects/audio-degradation-toolbox ; Mauch & Ewert 2013 https://archives.ismir.net/ismir2013/paper/000145.pdf [peer-reviewed] (it tested chords/beats/fingerprinting/alignment, not key).
