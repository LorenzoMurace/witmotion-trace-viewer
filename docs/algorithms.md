# Algorithms

Every rule the page uses, with its parameters and the reason for them. Function names refer to
`src/ui.js`. Accuracy figures are in `validation.md`.

## Contents
1. Time axis and dropouts
2. Orientation, “up”, gravity removal
3. Velocity and displacement
4. Steps, lower back: Original (free fall), Linear formula, Benson 2019
5. Steps, ankle
6. Steps, thigh (rapidity drills)
7. Jumps
8. Bar: zero-velocity anchors
9. Bar: Squat, Snatch, Any lift
10. Bar: Leg press (LPSS)
11. 3D view and Forward/Side axes
12. Things tried and rejected

## 1. Time axis and dropouts (`core.buildTimeline`)

The phone app stamps each Bluetooth burst, not each sample, so many rows share a timestamp. The
page rebuilds an even axis at the nominal rate closest to the observed rate (e.g. 200 Hz), and
detects dropouts where the stamps jump: those spans become gaps (shaded, no data). Live recordings
are stamped the same way.

## 2. Orientation, “up”, gravity removal

**Whole-recording orientation (`recOrient`)**: the gyroscope is integrated from the first sample
(quaternion, trapezoid of successive readings) after removing its offset. **Still stretches** are
0.25 s blocks (0.3 s in bar mode) with total acceleration within 0.08 g of 1 g, its SD < 0.03 g
(< 0.02 in bar mode) and rotation RMS < 25 °/s (bar mode: gyro SD < 3 °/s). **Up** is the average
gravity direction over all still stretches anywhere in the recording, carried back to the first
sample with the gyroscope. If there is no still stretch, it averages the first 60 s.

Why: the owner objected to “average the first 10 s” (“I will be moving for sure”), and noise at a
window start used to tip the vertical axis (contact times changed by ~27 ms with the window
start; after the fix ~1 ms).

**Gyroscope offset**: median over still blocks where gravity also stays fixed in the sensor
(first-half minus second-half mean acceleration < 0.004 g on every axis), so a slowly rolling bar
or a swaying body is not mistaken for rest; discarded if any axis exceeds 2 °/s.

**Within the window (`computeVelocity`)**: orientation starts from “up” at the window start and is
tracked with a Mahony-style filter (gain KP = 0.05) that gently pulls toward the measured gravity.
Each acceleration sample is rotated into the ground frame; subtracting gravity gives the motion.

## 3. Velocity and displacement (`computeVelocity`, `pinned`)

- Trapezoid integration of ground-frame acceleration (m/s²).
- **Zero-velocity anchors**: still stretches (1 g steady, gyro < 25 °/s, 0.25 s) reset velocity to
  zero; the error between anchors is removed linearly (`pinned`).
- **Level ground** (default on, Steps/Jumps): vertical velocity is pinned to zero at the middle of
  every flight (apex) and vertical position at landings.
- **End at rest** (option): treat the last sample as still.
- Bar mode uses its own anchors (section 8).
- Validated on a synthetic jump: peak up 1.95 vs 1.96 m/s, displacement 0.788 vs 0.785 m
  (regression case `velocity`).
- Horizontal velocity is rough: gravity leaking through a 1° tilt error adds ~0.17 m/s² of fake
  acceleration; impacts and bias drift add more. Step speed and length are shown only when a still
  moment anchors the window, and are labelled rough.

## 4. Steps, lower back

Sensor on the sacrum (taped to skin) or waistband. Landings = peaks of total acceleration above an
adjustable threshold (`autoThr`: max(1.5 g, 1 + 0.4 × (max − 1)), steps of 0.05 g; buttons −/+/Auto),
at least 0.12 s apart (`detectSteps`). Step rate = 1 / interval; table per step: interval, contact,
flight, speed and length (rough).

### 4a. Original (free-fall rule, `findContacts`) — default

On the ground-frame vertical acceleration `av` (g), 10 Hz low-pass `af`:
- Peaks of `af` > 1.5 g, ≥ 0.15 s apart.
- Flight floor: `TH` = 20th percentile of `af` between first and last peak + 0.5 g, clamped to
  0.2–0.8 g (default 0.3).
- **Toe-off**: first downward crossing of `TH` after the peak on `af`, then re-timed on the raw
  signal (nearest raw crossing within ±40 ms). The low-pass only chooses which fall it is.
- **Touchdown**: walk back from the peak to where `af` < `TH`; then, on the raw signal, the foot
  of the steep rise to 2 g (interpolated crossing of `TH`).
- Flights = toe-off to next touchdown (`flightsFrom`).
Same family as Patoz 2022 and Wixted 2010 thresholds. It is precise within a runner (step-to-step
spread ~7 ms), but each runner gets an offset (−45 to +25 ms), see validation.

### 4b. Linear formula (`calibrated`)

`contact = −15.0 ms + 0.3674 × Original contact + 0.2031 × stride time`, where stride time is
twice the median step interval in the window (needs ≥ 3 steps, intervals 0.15–1 s). Touchdown is
kept; toe-off is moved. Fitted on the dataset (`validation/fit_formula.py`). Better absolute
accuracy at 15–25 km/h, but only ~1/3 of the number comes from the athlete's own signal: it pulls
everyone toward the dataset's average runner at that cadence and shrinks real differences
between athletes to ~0.4×. Less certain outside 15–25 km/h (held-out speeds: −17 to +10 ms bias).
The owner found 190 ms on his own run “too high”; for trained sprinters the Original reading may
be closer. Kept as a separate button, not the default.

### 4c. Benson 2019 (`bensonContacts`, `bensonCore`)

Ported from the REID MATLAB adaptation (GPL-3.0) of Benson et al., Sensors 19:1483. 10 Hz
4th-order zero-phase low-pass; vertical peaks ≥ 1.5 g, ≥ 0.25 s apart; touchdown = braking minimum
of fore-aft acceleration between peaks (rank rule); toe-off = earlier minimum ≥ 0.1 s after the
previous contact, else jerk peak. The page finds the fore-aft axis itself: the horizontal
direction whose pattern repeats each step (5° search); sign from travel direction if anchored,
else braking-before/push-after (88% correct). Unstable on the owner's waistband run (175–315 ms):
small fore-aft signal (±0.5 g), several braking dips per step, side-to-side wobble.

## 5. Steps, ankle (`sagittalGyro`, `ankleStrides`)

Sensor taped above the outer malleolus, on bone. Recommended for contact time.
- **Sagittal rotation**: the axis along which the gyroscope varies most (power iteration on the
  covariance), signed so the long forward swing is positive; 5 Hz copy `s5`, 25 Hz copy `sl`.
- **Swing peaks**: `s5` peaks ≥ max(100 °/s, half the 99th percentile), ≥ 0.3 s apart.
- **Touchdown**: within 0.35 s after a swing peak, the biggest sample-to-sample jump of the
  acceleration vector (≥ 0.5 g per 5 ms); touchdown is the start of that jump (first sample above
  max(0.3, 0.2 × jump) in the 8 samples before), at the half-sample. The impact must exceed the
  landing threshold.
- **Toe-off**: find the early-swing trough by walking back from the next swing peak to where `s5`
  stops falling; between touchdown + 50 ms and that trough, take the push-off bump (max of the
  raw rotation), then the steepest fall of `sl` within 80 ms after it. Contact accepted if
  50–450 ms.
- Stats: contact and swing per stride, one leg only.
Limits: tested at 15–25 km/h on the shank; bounds with an active free-leg swing may miss the
0.35 s touchdown window; impacts reach 21–40 g at the shank, so the 16 g sensor clips
(timing unaffected, “hardest landing” capped).

## 6. Steps, thigh (`thighCycles`)

For rapidity drills (skipping). Sagittal angle = integrated main-axis rotation with 0.3 Hz drift
removal, 12 Hz low-pass. Turning points where the angle reverses by ≥ 15°. A cycle runs from one
top of the knee lift to the next (0.12–1.5 s). Per cycle: time, **Range = top minus the
immediately previous low** (owner's definition), Lift (3D tilt from the standing start), Up/Down
peak °/s. Stats: cycle rate mean/max, both-legs rate (×2). The first lift is not listed (no
previous top) — offered to add, not requested. Simulation: 3.00/s, 80°, 755 °/s exact.

## 7. Jumps (`detectJumps`)

Total acceleration: flight where it stays below 1 g and dips below 0.7 g for 0.08–1.5 s; bumps
under 2 g shorter than 50 ms inside a flight are ignored; spans with dropouts are rejected.
Contact = time between flights (≤ 1.5 s). Height = g·t²/8; RSI = height / contact; take-off
speed from integration when anchored.

## 8. Bar: zero-velocity anchors (`barAnchors`, `barCorrect`)

A bar moving at constant speed also reads 1 g, so bar mode is stricter:
- **Strict** stillness: 0.3 s blocks, SD < 0.02 g, gyro SD < 3 °/s.
- **Loose**: vertical acceleration smoothed at 1.5 Hz within 0.025 g of gravity for ≥ 0.5 s with
  smoothed rotation < 15 °/s (a lifter standing with the bar).
- **Consistency guard**: a candidate is accepted only if the velocity summed since the last
  accepted anchor is small (< min(0.35, 0.08 + 0.03 × Δt) m/s), or if an impact (free fall
  ≥ 0.12 s, total < 0.45 g at 10 Hz) lies between them. Long quiet stretches (≥ 3 strict blocks
  or ≥ 2 s loose) are always accepted. Four or more rejected candidates that agree with each other
  for 2 s are accepted together (the sum went wrong earlier, e.g. re-racking).
- **Correction**: between anchors the error is removed linearly, except across an impact, where
  it is placed at the landing (weighted by fall duration, over 0.25 s), because sharp landings
  are where the sensor's limits corrupt the sum.

## 9. Bar: Squat, Snatch, Any lift (`barReps`, `powerSvg`)

Upward phases: velocity > 0.03 m/s, extended to where it falls below 0.01 m/s.
For each lift, `phase()` gives: mean velocity (range / time), mean propulsive velocity (up to
where the bar first decelerates faster than gravity), peak velocity, time to peak, range, peak
acceleration, and with the load: force = load × g × (vertical acc in g), power = force × velocity,
mean/peak power, peak force. Velocity loss = best mean to last mean.
- **Power profile**: `phase()` also keeps power per kilogram of load sample by sample along the
  rise (`pprof` = g × vertical acc in g × velocity, W/kg). `powerSvg` draws it against time from
  the start of the rise (0 ms), one line per rep, numbered and coloured; × load when the load is
  entered (W), else in W/kg. Negative values (bar slowing faster than gravity, no force on it)
  are drawn as zero. Peak and mean of the profile × load equal the peak and mean power in the
  table (checked in `tests/regression.py`, bar-any case, within 0.5 W).

**Any lift**: every upward phase ≥ 0.15 s, ≥ 8 cm, peak ≥ 0.2 m/s.

**Squat** (default): each qualifying rise with the descent before it (back through a pause of up
to 1.5 s at the bottom). Depth = drop from the start of the descent to the bottom. Depth threshold
adjustable (−/+ in 5 cm, Auto = half the deepest descent, min 10 cm). Auto also drops rises
slower than 35% of the best peak, and sink-and-stand after a landing unless ≥ 50% of the best.
**Bar off the shoulders**: if free fall starts during the rise, the bar left the shoulders through
its own speed (not a jump squat — the owner corrected this); the rise ends there and the off time
is reported. Tuned on 8 real recordings: exactly 2 reps found in each (truth from the owner).

**Snatch**: an upward phase ≥ 45 cm with peak ≥ 0.9 m/s from the bar at rest. Peak height = top
of the pull; catch = first low point after the top that the bar then rises from by ≥ 4 cm; drop =
peak height − catch; finish = highest point after the catch; recovery speed; under = time from
top of pull to catch; lift over when the bar is back below 30% of peak height (controlled
lowering, the bar is not dropped). Simulation: within 1 cm and 0.01 m/s. **Not yet checked on a
real snatch.**

## 10. Bar: Leg press, push and release (`legPress`, `forceSvg`, `lpssHtml`)

`forceSvg` and `powerSvg` share `profSvg`, which draws one array per rep against time.

For a sensor **fixed on the moving pad**. Frame: the sensor at the first sample, tracked with the
gyroscope only (the tilt correction would lean the frame during a long push). Gravity-free
acceleration low-passed at 20 Hz.
- **Rail axis**: principal direction of the acceleration where |a| > 0.1 g (power iteration),
  signed so the first excursion > 0.1 g is positive. `share` = fraction of motion along it.
- **Incline**: sin θ = rail axis · gravity direction (reported in degrees).
- **Push**: starts where `a` rises above 0.1 g, walked back to its foot (0.02 g); peak; **release**
  where `a + sin θ ≤ 0.03` (force on the pad back to ~zero; within 0.8 s).
- **Return**: next rising crossing of max(0.15 g, 0.4 × peak) within 1.5 s (pad hitting the
  stops). Air time = release → return.
- Release speed = ∫a over the push; push displacement xp; **speed from air time** =
  (½·g·sin θ·t² − xp)/t (the pad rises, stops, and slides back past the release point).
- With the moving mass m (sled + plates): F = m·g·(a + sin θ); peak and mean force, impulse,
  peak RFD (20 ms slope), peak power F·v. Without mass: force in multiples of the sled's weight.
- **Force profile**: SVG overlay of every push from its start to release + 60 ms.
- Warning if share < 0.8 or rotation > 60 °/s: the sensor is on a limb, not the pad.
Limits: force built up before the pad leaves the stops is invisible; friction ignored (force
reads a little low). Simulation (150 kg, 45°): peak force within 0.3%, release speed exact, push
time 7–11 ms long, air-time speed within ~5%. On Mati's ankle/thigh recordings the sensor turned
at up to 340 °/s and moved far less than the pad (0.15 vs ~1 m/s), so leg placement cannot give
force.

## 11. 3D view and Forward/Side axes

Horizontal velocity is rotated by a fixed angle for the whole window: **Axes: motion** (default)
= principal direction of horizontal velocity (sign so net motion is positive); **Axes: sensor** =
the sensor's X axis at the window start projected horizontally. Side = across it, positive left.
No magnetometer is used, so heading drifts slowly. The 3D panel draws the displacement (orthographic,
drag sideways to turn, mouse drag also tilts; preset views 3D/Side/Front/Top), the floor shadow,
a grid sized by `niceStep`, and the velocity arrow at the selected marker or the play head (Play at
1×, ¼×, ⅒×). The play head is also drawn on the traces.

## 12. Things tried and rejected (do not re-propose without new evidence)

- **Schmidt 2016 (shank)**: could not reproduce the paper; published code breaks after the first
  stride. Page's own ankle rule is better on the dataset.
- **Lee 2010 (lower back, fore-aft)**: −20 ms, IQR 24 with the true axis, but IQR 44 when the
  axis is found automatically; needs a known mounting.
- **Bergamini 2012 (trunk, 2nd derivative of gyro magnitude)**: paper lacks feature details;
  nothing consistent on the owner's data.
- **Lowering the free-fall level**: removes bias but widens spread (floor + 0.0 g: 0 ms, IQR 50).
- **Tangent extrapolation / other toe-off levels on the lower back**: shift bias only; spread
  stays 36–40 ms because it is between runners, not between steps.
- **Correction of the ankle rule with cadence**: makes it worse (IQR 13 → 15–18).
- **Averaging left+right pairs on the lower back**: helps the Original rule (IQR 37 → 29) but adds
  nothing after the Linear formula.
- **Calibration with more signal features** (mean acceleration in contact, time to peak, …): IQR
  18 vs 21 for the two-term formula in cross-validation; not worth the complexity.

## Lower-back contact level (Nov 2026)
The level TH has three settings, shown as "Level" under the contact rule:
- **0.5 g** (default): floor + 0.5 g, clamped 0.2–0.8 g. Floor = 20th percentile of the 10 Hz signal between first and last peak.
- **− / +**: floor + margin in 0.05 g steps (0–1.5 g), no clamp except ≥ 0.05 g. Manual, for comparing.
- **Flight p95**: run the rule once, take the raw samples of every flight from toe-off to 30 ms before the next touchdown (the landing edge is excluded; nothing is trimmed after toe-off, by the owner's choice), set TH at their 95th percentile (0.05–0.8 g), then detect touchdown and toe-off again.
On his run rec_20261114_122557 each −0.05 g adds about 2 ms of contact; Flight p95 gave 0.13 g and about +6 ms.
Flight p95 is not the default: on the dataset it was worse (see validation.md).
