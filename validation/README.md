# Validation against the Lubrano et al. 2026 dataset

Runs the page itself on 135 lower-back and 135 shank trials degraded to the WitMotion's limits,
and compares contact times with the OptoJump photocells. Method and results: `docs/validation.md`.

```bash
git clone https://github.com/MyriamLubrano/Running_IMU validation/Running_IMU   # once, ~300 MB, MIT licence
pip install -r requirements.txt && python3 -m playwright install chromium
python3 build.py --debug --out build/viewer-test.html
python3 validation/export_trials.py                     # -> validation/work/trials/ (270 files)
python3 validation/page_eval.py lb trunk fall           # Original
WTV_THMODE=auto python3 validation/page_eval.py lb trunk fall   # Original, Flight p95 level
python3 validation/page_eval.py lb trunk cal            # Linear formula
python3 validation/page_eval.py lb trunk benson         # Benson 2019
python3 validation/page_eval.py sh leg                  # ankle rule on the shank
python3 validation/score.py validation/work/results_lb_fall.json
python3 validation/score.py validation/work/results_sh_leg.json --one-foot
python3 validation/fit_formula.py                       # refit and cross-validate the formula
python3 validation/regularities.py --like 694 178       # personal offset, left/right, similar steps
```

Each `page_eval.py` run takes ~20 s. `DATASET_DIR` overrides the dataset location.
`validation/work/` and `validation/Running_IMU/` are git-ignored.

Expected output (current code): lower back Original −12.1 ms / IQR 40.7 / 46% within 20 ms;
Linear formula −1.6 / 21.3 / 80% (in-sample) and −1.1 / 21.2 / 76% cross-validated; shank −4.0 /
13.0 / 84%. If these move after a change, say so and update `docs/validation.md`.

Rules for honest numbers:
- Never report a figure measured on the data used for tuning as a test result. Use
  cross-validation over blocks of consecutive trials (`score.cv`) or held-out speeds, and say
  which.
- Score through the page, not through a Python re-implementation (they drift apart).
- Report median, IQR, within-20-ms share and trials aligned; note the between-trial vs
  within-trial split.
