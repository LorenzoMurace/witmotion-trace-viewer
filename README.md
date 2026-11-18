# WitMotion trace viewer

A single web page for recording and analysing data from a WitMotion WT9011DCL
inertial sensor (it identifies itself as WT901BLE67) in track and field training.
It runs entirely in the browser: nothing is uploaded anywhere.

The whole app is `index.html`. Open it in Chrome, or host it (see below).

## What it does

- **Opens recordings**: the `.txt` and `.wplay` files saved by the WitMotion app, and
  the `.txt` files this page saves itself.
- **Records live**: over Bluetooth ("Connect sensor") or through WitMotion's USB dongle
  ("Connect USB"), with a live trace, start/stop, and saving to Downloads or a chosen folder.
- **Plots**: acceleration, angular velocity, angle, velocity and displacement on a real
  time axis, with pinch zoom, pan, and two markers (A, B) to measure intervals.
- **Analysis modes**
  - *Steps*, with the sensor on the **lower back** (contact and flight per step, step
    rate, speed and length per step), the **ankle** (stride rate, contact and swing per
    stride) or the **thigh** (cycle rate, range of motion, knee-lift angle, rotation
    speeds, for rapid-skipping drills).
  - *Jumps*: contact, flight, height from flight time, and reactive strength index.
  - *Lifting*: for a sensor fixed to a barbell, with five settings. *Squat* counts each
    descent followed by a rise (adjustable minimum depth), reports depth, descent time and
    the velocity of the rise, and notes when the bar leaves the shoulders at the top.
    *Jump squat* counts each countermovement and push that ends in a flight: take-off
    velocity, flight time, jump height from flight time and from take-off velocity (with a
    note when they disagree), depth, and the velocity, force and power of the push.
    *Snatch* follows the bar from the floor: peak velocity, peak height, drop under the
    bar, catch and finish height, recovery. *LPSS* (leg press, push and release, for a sensor
    on the pad; not for a normal full-range press) gives push time, release speed and, with the moving mass, the force profile,
    peak and mean force, impulse, rate of force development and power. *Any lift* counts
    every upward movement.
    Mean, mean propulsive and peak velocity, velocity loss, and force and power from the load.

## How far to trust it

- The sensor outputs 200 samples per second, so any single time is good to about 5 ms.
- Contact time was checked against the open dataset of Lubrano et al. (Journal of
  Biomechanics 206, 2026, 113539; https://github.com/MyriamLubrano/Running_IMU):
  10 runners at 15, 20 and 25 km/h with OptoJump photocells as reference. The data were
  resampled to 200 Hz and clipped to 16 g to mimic this sensor.
  - **Ankle** (sensor above the lateral malleolus): median error −4 ms, interquartile
    range 13 ms, 84% of 277 contacts within 20 ms.
  - **Lower back, Original**: median error −12 ms, interquartile range 41 ms, 46% of 354
    contacts within 20 ms. Within one runner it is precise (about 7 ms step to step), but
    each runner gets an offset of −45 to +25 ms, and left and right steps differ.
  - **Lower back, Benson 2019** (selectable under Steps): median error +14 ms,
    interquartile range 31 ms, 62% of 287 contacts within 20 ms, on the 112 of 135 trials
    where it gave a usable result. With the true fore-aft axis supplied it reaches +10 ms
    and 27 ms; here the axis is found from the data.
  These figures cover the trials whose strides could be lined up with the reference
  (112 and 130 of 135). The toe-off window of the ankle rule was adjusted while looking
  at this dataset, so it is not a fully independent test. Faster sprinting, bounds and
  hops are not covered.
- Lower-back contact has two rules side by side: *Original* (default, the free-fall rule) and
  *Linear formula*: the free-fall reading corrected with the stride
  time, contact = −15 ms + 0.367 × free-fall contact + 0.203 × stride time, fitted on the
  Lubrano et al. data. On trials left out of the fit: median −1 ms, IQR 21 ms, 76% of steps
  within 20 ms. It pulls everyone toward the dataset's average runner, shrinks differences
  between athletes, and is less certain outside 15–25 km/h. Full details: `docs/validation.md`.
- Squat detection was tuned on eight real squat recordings (three lifters). Leg press was
  checked on a simulated pad. The jump squat and snatch
  settings, the thigh mode and the USB connection have only been tested on simulated
  data.
- Integrated velocity and displacement drift. Vertical values are corrected at flights
  and still moments; horizontal speed stays rough.
- At the shank, impacts in that dataset reached 21 g (median) at 15 km/h and 40 g at
  25 km/h, so a 16 g sensor clips there. The timing rules do not depend on the peak
  height, but "hardest landing" values at the ankle are capped.

## Methods and credits

- "Up" is found once per recording from every still stretch in it, and tracked with the
  gyroscope, so results do not depend on where an analysis window starts. A recording
  with no still moment falls back to an average and is less reliable while speed changes.
- The lower-back "Benson 2019" option is a JavaScript port of the algorithm of Benson,
  Clermont, Watari, Exley and Ferber, Sensors 19 (2019) 1483,
  https://doi.org/10.3390/s19071483, following the MATLAB adaptation in the REID package
  of Kiernan, Dunn Siino and Hawkins (https://github.com/DovinKiernan/REID_IMU_Running_Event_ID),
  which is distributed under GPL-3.0. If you publish this repository, choose a licence
  compatible with that (GPL-3.0 is the simple choice) and keep this attribution.
- The other rules (free fall, ankle, thigh, bar) are this project's own and are not
  published methods.
- Validation data: Lubrano et al., Journal of Biomechanics 206 (2026) 113539,
  https://github.com/MyriamLubrano/Running_IMU (MIT licence).

## Browser support

| Feature | Needs |
|---|---|
| Opening files, plots, analysis | Any modern browser |
| Connect sensor (Bluetooth) | Chrome on Android, or Chrome/Edge on a computer |
| Connect USB (serial dongle) | Chrome/Edge on a computer |
| Saving into a chosen folder | A browser with folder access; otherwise files go to Downloads |

The connection features need the page to be opened as a normal page (hosted, or as a
local file), not inside another app's embedded viewer.

## Hosting on GitHub Pages

1. Push this repository to GitHub.
2. In the repository, open **Settings**, then **Pages**.
3. Under "Build and deployment", choose **Deploy from a branch**, branch `main`,
   folder `/ (root)`, and save.
4. After a minute the page is at `https://<your-user>.github.io/<repository>/`.
   On a phone, open it in Chrome and use "Add to Home screen".

## Layout

```
index.html                 the built page (this is what you open or host)
build.py                   joins the sources into index.html
src/template.html          page structure and styles
src/core.js                file readers and the time-axis rebuild
src/ui.js                  plots, gestures, live recording, analysis
sample/sample-recording.wplay   the recording shown when the page first opens
tests/test_core.js         checks for the readers and the time axis (Node)
tests/regression.py        the whole page in a headless browser, on simulated and real recordings
tests/fixtures/            simulated recordings with known answers, and their generators
validation/                accuracy against the Lubrano et al. photocell dataset
data/private/              your own recordings (not committed; see data/README.md)
docs/                      architecture, algorithms, validation, formats, hardware, decisions, roadmap
CLAUDE.md, .claude/skills/ briefing and workflows for working on it with Claude Code
```

## Changing it

Edit the files in `src/`, then rebuild and test:

```
pip install -r requirements.txt && python3 -m playwright install chromium   # once
python3 build.py
node tests/test_core.js
python3 tests/regression.py
```

Commit `index.html` together with the sources, since it is the file that gets served.
The page itself has no dependencies. It loads one font from Google Fonts and falls back to a
system font when offline.

### With Claude Code

Open a terminal in this folder and run `claude`. It reads `CLAUDE.md` automatically (rules,
commands, where everything is) and has project skills in `.claude/skills/`:
`analyse-recording`, `run-tests`, `validate-running`, `change-analysis`, `release`.
Your recordings in `data/private/` stay on your computer: they are listed in `.gitignore`.

## Data format

The sensor sends 20-byte packets: `0x55 0x61`, then nine little-endian 16-bit values
(acceleration x, y, z in units of 16 g / 32768; angular velocity x, y, z in units of
2000 °/s / 32768; angle x, y, z in units of 180° / 32768). Samples arrive in bursts, so
the page spaces them evenly at the sensor's rate and marks real dropouts as gaps.
