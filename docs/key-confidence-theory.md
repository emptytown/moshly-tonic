# Why the key confidence is low, how much is irreducible, and what to build

Notation: K in {24 keys}; a recording is cut into windows t = 1..n of 5 s; r_t(k) is the profile correlation of window t with key k.
The rival of K* that matters most is its **relative key** R(K*) (same seven notes: A minor / C major).

## 1. Three different causes, told apart by one statistic

Per-window evidence for the truth against its relative: d_t = r_t(K*) - r_t(R(K*)). Let mu = E[d], sigma = sd[d], rho = lag-1 autocorrelation,
n_eff = n(1 - rho)/(1 + rho). The sign of the summed evidence is right with probability

    P(correct) = Phi( mu * sqrt(n_eff) / sigma )          time to reach 1 - alpha:  T = 5 s * (z_alpha * sigma / mu)^2 * (1 + rho)/(1 - rho)

(z_0.05 = 1.645). The signal-to-noise ratio mu/sigma separates the causes:

| Regime | Signature | Cure |
|---|---|---|
| A. **Identifiability**: the audio really carries little information about the mode | mu > 0 but mu/sigma small (T larger than the song) | no amount of time; new information (section 4) or an honest set (section 5) |
| B. **Model bias** | mu <= 0: the rival wins on average | change the model or the front-end, not the time |
| C. **Short evidence** | mu/sigma decent, n small | integrate longer |

Measured on the confirmed songs (`scripts/eval/evidence.ts`; "own" = our chroma, "ess" = Essentia):

| Song | truth | mu/sigma own | mu/sigma ess | windows right (own) | time to 95 % (own / ess) |
|---|---|---|---|---|---|
| I Can See Clearly Now | D major | 6.0 | 7.5 | 100 % | 5 s / 5 s |
| November Rain | B major | 1.6 | 0.9 | 88 % | 5 s / 15 s |
| Bala Perdida | D major | 0.85 | 0.45 | 76 % | 25 s / 60 s |
| Blur - Song 2 | C minor | 0.64 | 0.59 | 79 % | 25 s / 25 s |
| ZZOO - Before The World Ends | D minor | 0.54 | **-0.20 (regime B)** | 63 % | 25 s / never |
| Stairway to Heaven | A minor | **0.21 (regime A)** | 0.13 | 57 % | **250 s** / 435 s |

Reading: low confidence on *Stairway* is the truth about the signal (a 4-minute excerpt would still not settle it at 95 %); low confidence on *ZZOO* with Essentia
was a bias (the sign of mu flips with our chroma); low confidence on a short clip is only regime C. Synthetic corpus, same statistic: progressions with a dominant
resolving to the tonic have mu/sigma = 1.1 (25 s to 95 %), progressions made only of the relative key's chords have 0.23 (160 s).

## 2. An information-theoretic floor

If the only thing we know about a key is its pitch-class profile p_K, then telling two keys apart by a sequential probability ratio test (Wald) needs on average
E[N] ~ ln((1 - alpha)/alpha) / D notes, with D the Kullback-Leibler divergence between the profiles (nats per independent note):

| Pair | D (Temperley) | D (Krumhansl-Kessler) | notes for alpha = 5 % |
|---|---|---|---|
| C major vs A minor (relative) | 0.078 / 0.068 | 0.032 | 40 to 91 |
| C major vs F# major (distant) | 0.253 | | 12 |

A relative pair carries 3-8 times less information per note than a distant one, because the two profiles differ only in how much weight the shared notes get.
Real notes are not independent, so the true cost is higher. This bounds every method that looks only at *which notes are used how much*. To beat it you need
information that the note histogram throws away.

## 3. What the histogram throws away (and where the new information is)

Zeroth-order statistics (how much of each pitch class) are nearly identical for a relative pair. First- and second-order statistics are not:
which chord the music **rests** on (duration weighting of I against vi), **cadences** (V to I against III to vi: the leading tone G# resolves up in A minor), the **bass
line** (roots on the tonic), **phrase endings** and **where a loop starts**. Chord-level evidence is a bigram model of chord roots, so it is estimated from
chord sequences, which we already extract (`estimateChordsInKey`). This is the information that moves mu/sigma for regime A.

## 4. The answer should be a set with a guarantee (conformal prediction)

A single label with a percentage hides the structure above. Split conformal prediction answers with the smallest set C(x) such that P(K* in C(x)) >= 1 - alpha for
exchangeable data and any model. Score s = r_top - r_true; q is the ceil((n + 1)(1 - alpha))-th smallest calibration score; C(x) = {k : r_top - r_k <= q}.
Size 1 means decisive, size 2 is the relative pair, size 24 means "no information". `src/analysis/conformal.ts`, fitted by `pnpm eval:conformal`.

Measured (alpha = 0.10; two synthetic calibration corpora of 96 clips; test on a third):

| Front-end | q | coverage (synthetic test) | mean set size | real songs covered | mean set size on real songs |
|---|---|---|---|---|---|
| Essentia | 0.189 | 88.5 % | 1.58 | 6/6 | 2.33 |
| Own chroma | 0.050 | 90.6 % | 1.19 | 6/6 | 1.00 |

Caveats, in order of importance: (1) the guarantee needs exchangeability with the calibration data, and the calibration data is **synthetic**, so on real music the coverage is a
claim to check, not a fact; (2) six songs cannot verify a 90 % guarantee; (3) 88.5 % vs 90 % on 96 clips is inside sampling error (about 3 points).

## 5. A design for evolution: the posterior engine

1. **A generative model instead of a score.** Latent (key_t, chord_t) with a sticky key transition (modulation prior) and a chord grammar conditioned on the key; emissions on
   the chroma sphere (von Mises-Fisher or Dirichlet). Forward algorithm gives P(key_t | audio so far) online, in log-sum-exp. The state space is 24 x 24, so it is cheap. This replaces
   "agreement between windows" with a principled accumulation of evidence and handles modulations.
2. **Learn from confirmed songs, on the device.** Profiles and chord grammar are Dirichlet posteriors; each confirmed song is a conjugate update. Nothing but the 12-number
   chroma statistics ever needs to be stored, never audio, which fits the privacy rule of the product.
3. **Every confirmed song also grows the conformal calibration set**, moving q from "synthetic" to "your music", and the reliability of the sets is tracked by genre.
4. **Watch for drift.** A conformal martingale test on the stream of (score, outcome) pairs flags when the music no longer looks like the calibration data, so the UI can say
   "the confidence is not reliable for this kind of music" instead of staying silent.
5. **Tempo, same pattern.** P(tau | tempogram) proportional to L(tau) * pi(tau) over the octave classes {tau/2, tau, 2 tau}, with pi a log-normal prior learned from confirmed songs
   and extra evidence about perceived tempo (harmonic rhythm: a ballad changes chord every 2-4 s; onset density). Answer with a conformal set {75.7, 151} when it is genuinely both.
   Motivation in the data: two slow ballads (November Rain, Stairway) came out at twice their felt tempo with 35-61 % confidence.

Gates for each stage (all on `scripts/eval/real-set.ts`): key-set coverage >= 90 % on real songs, expected calibration error <= 0.05, octave-aware tempo accuracy, no regression on the synthetic corpus.

## 6. What this does not claim

No real-music accuracy figure exists yet. Six songs, three of them in D major, with truths of mixed quality (Spark, a chord chart read from a video, a tab, the author). The
point of the harness is that this number gets better every time a confirmed song is added.
