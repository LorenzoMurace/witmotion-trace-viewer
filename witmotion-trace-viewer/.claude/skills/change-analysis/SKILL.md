---
name: change-analysis
description: Checklist for adding or changing an analysis in the page — a new lift, placement, contact rule, metric, table column, or plot feature in src/ui.js and src/template.html — so every place it touches is wired and tested. Use this whenever you modify detection logic, add a setting/button, or add a metric, even for a "small" change.
---

# Change or add an analysis

Read `docs/architecture.md` §7 and the relevant part of `docs/algorithms.md` first.

## Checklist

1. **Before**: `python3 tests/regression.py` — note the starting state.
2. **Markup** (`src/template.html`): button in the right segment (`data-mode`, `data-place`,
   `data-method`, `data-lift`); `aria-pressed` on the default. New CSS uses theme variables and
   works at 390 px.
3. **State**: default in `AN` (or `VEL`); listener in the wiring section that updates state and
   calls `changed()`; reset on file load if needed (`show()` resets `AN.thr`, `AN.depth`).
4. **Computation**: in `computeVelocity()` if it needs the ground frame or velocity, else in
   `analyse()` / `barReps()` / a new function placed next to its siblings with a block comment
   explaining the rule in plain words, its parameters, and its validation status.
5. **Visibility**: `renderAnalysis()` shows/hides `placeSeg`, `methodSeg`, `liftSeg`, `thrBox`,
   `loadBox`, sets `loadLabel`.
6. **Output HTML**: stats (`stat()`), tables (one table per 3–5 columns so it fits a phone),
   notes that say what the numbers mean, the rule, and its limits. Visible text follows the
   typography rules in CLAUDE.md.
7. **Plots**: shading (`r.bands` for bar lifts), triangles (`AN.res.events`), contact bars.
8. **Share summary**: `summaryText()`.
9. **Help text**: the paragraph in `show()` (`note` element).
10. **Test hook**: results reachable via `window.__viewer.state()`.
11. **Tests**: a truth case with a simulation if you can build one (see
    `tests/fixtures/README.md`), golden values on real recordings, `--shots` and look at them.
12. **Accuracy**: if it estimates something with a reference available, validate (skill
    `validate-running`) and write the numbers in `docs/validation.md`.
13. **Docs**: `docs/algorithms.md`; `docs/decisions.md` if the owner chose something;
    `docs/roadmap.md` if something stays untested.
14. **Build** `python3 build.py` and give the owner `index.html` with a short note of what changed.

## Pitfalls seen in this project

- Variable name clashes inside `computeVelocity()` (it is long): check before adding a `var`.
- Filtering shifts timing: use zero-phase `lowpass()`; read final event times on the raw signal
  when possible (the free-fall rule does).
- Thresholds tuned on one recording: test on all of them (`tests/regression.py`) and on the
  dataset.
- A bar or pad moving at constant speed reads 1 g: never treat “1 g” alone as still.
- Do not change defaults the owner chose (`docs/decisions.md`).
