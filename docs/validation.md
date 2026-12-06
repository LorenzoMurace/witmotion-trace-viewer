# Validation

How accurate each rule is, how it was measured, and on what. Reproduce with `validation/`
(see its README) and `tests/regression.py`.

## Reference dataset

Lubrano M. et al. (2026), J. Biomech. 206:113539, “contact time” study. Data:
https://github.com/MyriamLubrano/Running_IMU (MIT). 10 runners on a treadmill at 15, 20 and
25 km/h; 800 Hz APDM OPAL sensors on the foot dorsum, heel, forefoot, shank (lateral and medial
tibia) and lower back; OptoJump photocell reference (stance and stride time per foot). The PDF is
in `data/private/` (copyrighted, not to be redistributed).

Paper's best methods: foot dorsum, Rossanigo 2025 template, 0 ms (IQR 22); shank, Schmidt 2016,
+4 ms (IQR 29); lower back, Benson 2019, −9 ms (IQR 26). Minimal detectable change of the
reference comparison: 17–35 ms.

## Method

- Each trial is degraded to look like the WitMotion: 100 Hz anti-alias filter, resampled to
  200 Hz, clipped at ±16 g and ±2000 °/s (`validation/dataset.py: degrade`).
- Exported as WitMotion .txt files and run **through the page itself** in headless Chromium
  (`page_eval.py`), not through a Python copy.
- Alignment: page touchdowns are matched to photocell strides by stride time (tolerance 30 ms);
  trials that cannot be aligned are reported as not aligned.
- Error = page contact − photocell contact (ms). Reported: median (bias), IQR (spread), share of
  steps within 20 ms, 5th–95th percentile, n.
- Formula fits: 5-fold cross-validation over blocks of consecutive trial numbers (trials have no
  runner id; consecutive trials appear to belong to the same runner), each speed held out in
  turn, and the left foot (never in the fit) as an extra check.

## Results (page, 200 Hz, 16 g)

| Placement / rule | Median | IQR | Within 20 ms | 5–95% | Trials aligned | Notes |
|---|---|---|---|---|---|---|
| Ankle (shank) | −4 ms | 13 | 84% | −22..+26 | 112/135 | toe-off window was adjusted while looking at this data: slightly flattering; stride ±1 ms |
| Lower back, Original | −12 ms | 41 | 46% | −45..+32 | 130/135 | between-trial IQR 42, within-trial 7 |
| Lower back, Linear formula (CV) | −1 ms | 21 | 76% | −30..+26 | 130/135 | cross-validated; in-sample 80% |
| Lower back, Linear formula, left foot | +2 ms | 25 | 73% | | 108/135 | left foot not in the fit |
| Lower back, Benson 2019 | +14 ms | 31 | 62% | | 112/135 | true axis: +10, IQR 27 |

Earlier Python-port figures for the Original rule (−17 ms, IQR 36) differ slightly from the page
figures above (ground-frame vertical and the robust gyro offset); the page figures are the ones
to quote.

### Linear formula held out by speed

| Held out | Median | IQR | Within 20 ms |
|---|---|---|---|
| 15 km/h | −17 ms | 20 | 53% |
| 20 km/h | +6 ms | 19 | 81% |
| 25 km/h | +10 ms | 26 | 68% |

Interpretation: inside the fitted range it works; extrapolated to an unseen speed it carries a
10–17 ms bias. Sprinting is outside the range.

## Regularities of the lower-back error (`validation/regularities.py`)

1. **Personal offset**: within one run the error is stable (halves of a run: correlation 0.84,
   median difference 7.5 ms); between runners it ranges from about −45 to +25 ms. Most of the
   spread is a per-runner (and per-mounting) offset, not step-to-step noise.
2. **Left ≠ right**: right-step error minus left-step error per trial: IQR 29 ms, > 15 ms in 50%
   of 46 trials. The lower back cannot measure left/right contact asymmetry.
3. **Cadence explains part of the offset** → the Linear formula. A model from cadence alone
   (no contact signal) already gives IQR 31 ms, close to the Original rule's 41: the Original rule
   adds limited absolute information, but it tracks changes within one athlete well.
4. For steps like the owner's run (stride ~694 ms, Original ~178 ms) the photocell said median
   197 ms, range 147–231 ms (n 45): the formula gives the dataset average; an individual can be
   far from it.

Practical consequence: one personal reference per athlete and mounting (a few steps at 240 fps,
or one run with the ankle sensor) would remove the offset. This fits the planned athlete accounts
(`roadmap.md`).

## Simulations with known answers (`tests/fixtures/README.md`)

| Case | Result |
|---|---|
| Velocity (synthetic jump) | peak up 1.95 vs 1.96 m/s; up displacement 0.788 vs 0.785 m; horizontal 1.45 vs 1.47 m/s |
| Bar, any lift | peak within 1%, mean ~5% high |
| Thigh drill | 3.00 cycles/s, 80°, 755 °/s exact |
| Snatch | peak 2.05 m/s, heights within 1 cm |
| Leg press pad, 150 kg, 45° | peak force within 0.3%, release speed exact, push time +7..+11 ms, air-time speed −5% |
| Leg press pad, peak RFD (10 ms window) | 31.3 / 41.9 / 52.7 kN/s vs true peak dF/dt 31.2 / 42.1 / 53.2 (within 1%); the former 20 ms window gave 30.8 / 41.3 / 51.5. The simulated pushes are smooth, so this shows the window is unbiased, not how it behaves on noisy real pushes |
| Jump squat, 3 reps, 60 kg entered (`sim-jumpsquat.txt`) | take-off velocity 1.204 / 1.504 / 1.776 vs 1.2 / 1.5 / 1.8 m/s; flight 245 / 305 / 366 vs 245 / 306 / 367 ms; height from flight 7.4 / 11.4 / 16.4 vs 7.3 / 11.5 / 16.5 cm; from take-off velocity 7.4 / 11.5 / 16.1 cm; depth 35.2 / 39.7 / 45.4 vs 35 / 40 / 45 cm. One simulation, rules not tuned on it except the local velocity sum (§9a), which was added after the first run showed +0.10 m/s on rep 1. Not a test on real data |

## Owner's recordings (no reference; consistency only)

- Lower-back run `rec_20261114_122557`: 12 steps, 2.88 steps/s; Original 178 ms mean (SD 9);
  Linear formula 190 ms (SD 3); Benson 175–315 ms (unstable). No odd/even alternation.
- Ankle `rec_20261114_153626` (strides): contacts 230, 210, 220, 230, 290 ms; `…152904`
  (bounces): 250, 255, 315 ms.
- Squats (8 files, 3 lifters): 2 reps found in each, matching the owner's count. Peak bar speeds
  1.3–1.7 m/s, depths 36–55 cm.
- Leg press on ankle/thigh: share of motion on the main axis ~0.55; force unreliable (warning
  shown).

## Contact level: Flight p95 vs 0.5 g (Nov 2026)
`WTV_THMODE=auto python3 validation/page_eval.py lb trunk fall`, scored with score.py. No parameters were tuned on this data (30 ms and p95 were the owner's choice), so these are test figures.

| Level | Median | IQR | Within 20 ms | 5–95% | n / trials |
|---|---|---|---|---|---|
| 0.5 g (default) | −12.1 ms | 40.7 | 46% | −45..+32 | 354; 130/135 |
| Flight p95 | −14.1 ms | 45.1 | 41% | −51..+33 | 356; 130/135 |
| Left foot, 0.5 g | −8.5 ms | 32.7 | 48% | | 240 |
| Left foot, Flight p95 | −10.2 ms | 40.7 | 40% | | 241 |

Between-trial IQR rose from 41.7 to 45.1; within-trial stayed about 7. The level does not fix the spread between runners, which is the main error. Kept as an option.

| Each flight (per-flight p95; touchdown uses the flight before, toe-off the flight after) | −10.7 ms | 44.6 | 41% | −49..+36 | 359; 130/135 |

Each flight: left foot −7.7 ms / IQR 36.0 / 44%. Between-trial IQR 44.8, within-trial 7.3. Kept as the "Each flight" button, not the default.
The "Linear formula" button was removed from the page at the owner's request (too crowded); `calibrated()` stays in ui.js, reachable with AN.method = 'cal'.
