---
name: run-tests
description: Run and interpret the project's tests (Node parser tests and the headless-browser regression suite on simulated and real recordings). Use this before and after every change to src/, before building index.html for the owner, whenever a test fails, and whenever golden values might need updating.
---

# Run the tests

```bash
node tests/test_core.js                 # parsers, time axis; seconds
python3 tests/regression.py             # full page in Chromium at 390 px; ~1 minute
python3 tests/regression.py -k legpress # one group (case names: sample velocity thigh bar-any snatch legpress squats run-lower-back ankle jumps legpress-on-leg ui)
python3 tests/regression.py --shots     # + screenshots in build/shots/ — look at them for visible changes
```

First time: `pip install -r requirements.txt && python3 -m playwright install chromium`.
(If Chromium is installed elsewhere, set `PLAYWRIGHT_BROWSERS_PATH`.)

## Reading failures

- **truth** checks (line says “true …, tolerance ±…”): simulated recordings with known answers.
  A failure is a real regression. Fix the code; never loosen the tolerance to pass, unless you
  can show the old tolerance was wrong and write why in `tests/fixtures/README.md`.
- **golden** checks (“golden …”): values on the owner's real recordings when last accepted. A
  failure means the output changed. Find out why (diff the lists; run `page_report.py` from the
  analyse-recording skill). If the change is intended and better, run
  `python3 tests/regression.py --update` and state in the commit message which values moved, by
  how much, and why.
- “skip (missing data/private/…)”: the private recordings are not on this machine; those cases
  did not run. Say so when reporting results.
- “no JavaScript errors” failing: open `build/viewer-test.html` cases with `--shots`, or add a
  `console` listener; errors stop later cases from computing.
- Squats: every set has exactly 2 reps (owner's ground truth). Any other count is a failure.

## Adding a case

Add an `async def case_x(P, c)` in `tests/regression.py` and append it to `CASES`. Use
`truth()` for known answers, `gold()` for recorded values, `report()` for yes/no checks. Load
files with `P.open(path)`, click with `P.click(selector)`, read results with `P.state()`.
