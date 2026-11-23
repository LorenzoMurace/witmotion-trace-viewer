---
name: analyse-recording
description: Look at a WitMotion sensor recording (.txt or .wplay) the owner sends or that sits in data/private, work out what it contains, and report what the page finds in it. Use this whenever a new recording arrives, whenever the owner asks "what do you see", "why does it find N reps/steps", "is this number right", or reports that a detection looks wrong, and before changing any detection rule because of a specific recording.
---

# Analyse a recording

Goal: understand a recording well enough to tell the owner, with numbers, what happened in it,
what the page reports, and whether to trust it.

## Steps

1. **Ask what it is if you don't know**: movement, athlete, sensor position and orientation,
   number of reps/steps, distance, load, whether there is video. The file name often hints
   (`Sollevamento` = lift, `Coscia` = thigh, `LPSS` = leg press). Note it in `data/README.md`.
2. **Quick look**: `python3 .claude/skills/analyse-recording/scripts/inspect_recording.py FILE`
   → rate, dropouts, still share, clipping, sensor orientation, main rotation axis, and a plot
   (acc, gyro, ground-vertical acc, still stretches). View the PNG. Zoom with `--from/--to`.
3. **What the page says**: build the debug page
   (`python3 build.py --debug --out build/viewer-test.html`) then
   `python3 .claude/skills/analyse-recording/scripts/page_report.py FILE [--mass KG] [--window A B]`.
   It runs every mode; read only the parts that match the movement.
4. **Cross-check with physics**, not just plots:
   - flight time vs take-off speed (v = g·t/2) for jumps; integrated velocity vs flight time for
     the bar;
   - a leg-press pad's air time vs release speed (with incline);
   - counts against what the owner says (e.g. squats: exactly 2 reps per set);
   - no still moment → velocity unanchored → speed/length meaningless.
5. **Decide**: is the page right, is the rule wrong for this case, or is the recording unsuitable
   (sensor position, no still moment, clipping, dropouts)? Say which, with the evidence.
6. If a rule must change, follow `change-analysis` and add the recording to the regression suite
   with golden values (and a truth check if you know the true answer).

## Things to know

- Sensor axes differ between recordings (mounting); the page works in the ground frame for
  vertical things and finds main axes itself. Do not assume X is forward.
- 16 g clipping shows as flat tops at ±16 g; 200 Hz → 5 ms resolution.
- Bluetooth dropouts appear as gaps (stamp jumps > a few samples); rules skip them.
- Common confusions that have happened: the bar leaving the shoulders looked like a jump squat;
  leg sensors in a leg press do not move with the pad; the lower-back sensor sees both feet;
  Benson's rule needs a clear fore-aft signal.
- Report to the owner in his language, short, with numbers and what would settle remaining doubt.
