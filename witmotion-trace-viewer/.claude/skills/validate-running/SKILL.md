---
name: validate-running
description: Measure the accuracy of running contact-time rules (lower back, ankle) against the Lubrano et al. 2026 photocell dataset by running the page itself on 135 trials per position, and refit or test any correction honestly with cross-validation. Use this whenever a step/contact rule is changed or proposed, whenever the owner asks how accurate contact or flight times are, or asks to "improve the algorithm with the dataset".
---

# Validate running rules on the dataset

Full commands: `validation/README.md`. Method and current numbers: `docs/validation.md`.

## Workflow

1. Clone the dataset once into `validation/Running_IMU` (MIT licence).
2. Build the debug page, export trials, run `page_eval.py` for the rules involved, `score.py`.
3. Compare with the current numbers in `docs/validation.md`. A change is an improvement only if
   it holds **on data it was not tuned on**: use `score.cv` (5 folds of consecutive trials ≈
   leave runners out), held-out speeds (`fit_formula.py` shows how), and the left foot as an
   extra check for lower-back rules.
4. Check the owner's own recordings too (`tests/regression.py -k run`, `page_report.py`): a rule
   that is better on the dataset but unstable on his data (as Benson 2019 was) is not better for
   him.
5. Report: median, IQR, % within 20 ms, 5–95%, trials aligned, between- vs within-trial spread,
   and how it was cross-validated. Update `docs/validation.md`, `docs/algorithms.md`, the
   comments above the function in `src/ui.js`, and the help text in the page if numbers are
   quoted there.

## Known facts that frame any attempt

- Lower back, Original rule: precise within a runner (~7 ms) but with a per-runner offset (−45 to
  +25 ms); left and right steps carry different errors. Changing the toe-off level or shape only
  moves the bias. What helps is information about the runner: cadence (Linear formula) or a
  personal reference.
- The Linear formula shrinks differences between athletes (~0.4×) and is biased outside
  15–25 km/h. The owner found its 190 ms on his run too high; it is a separate button, not the
  default.
- Ankle: −4 ms, IQR 13 — near the reference's own limits (MDC 17–35 ms). Cadence correction makes
  it worse.
- Rejected ideas and why: `docs/algorithms.md` section 12. Do not re-propose without new evidence.
- The dataset is 15–25 km/h treadmill running by 10 runners, not sprinters or hurdlers; say so
  when results are applied to the owner.
