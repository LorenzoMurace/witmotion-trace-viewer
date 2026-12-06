# Architecture

## Contents
1. Build and files
2. Data flow
3. Global state
4. Code map of `src/ui.js`
5. Code map of `src/core.js`
6. Page structure (element ids)
7. Analysis modes: how a setting is wired
8. Test hook `window.__viewer`
9. Conventions
10. Browser features and where they work

## 1. Build and files

`build.py` reads `src/template.html` and replaces `/*__CORE__*/` with `src/core.js`, `/*__UI__*/`
with `src/ui.js`, `__SAMPLE_NAME__` / `__SAMPLE_B64__` with the embedded sample recording. Without
`--debug` it strips the `window.__viewer = …` line from ui.js and the `module.exports` line from
core.js. Output: `index.html` (~220 kB), the entire app. Line counts: template ~280, core ~210,
ui ~2400.

`ui.js` is one IIFE with `var`/`function` declarations in ES5 style. Function declarations are
hoisted; top-level `var` objects (e.g. `V3`, `LIVE`) are assigned when the script runs, before any
user action.

## 2. Data flow

```
file (.txt/.wplay) ─► core.parseFile ─► devices[] ─► core.buildDataset ─► DS
                                                         (even time axis at the sensor rate,
                                                          dropouts as gaps, groups of series)
DS ─► addVelocity() adds Velocity and Displacement groups (filled later)
   ─► buildPanels() one canvas panel per group + 3D panel
   ─► changed()  ─► computeVelocity()  (orientation, ground-frame acceleration, velocity,
                                        displacement, contacts, bar data, sagittal rotation)
                ─► analyse() ─► AN.res (events, rows, jumps, ankle, thigh, bar)
                ─► renderAnalysis() (stats + tables HTML) and draw()
```

`changed()` is called after anything that alters the window or a setting (markers, buttons,
mode). It recomputes everything for the current window: whole recording, or A–B when both markers
are set (`windowIdx()`).

Live recording fills a ring buffer (`LIVE.ring`) from Bluetooth/USB packets (`ingest()`), draws
a scrolling trace (`drawLive`), and on Stop builds a .txt file (`recFile()`), saves it, and loads
it into the viewer like any opened file.

## 3. Global state (in `ui.js`)

| Name | Holds |
|---|---|
| `DS` | dataset: `t` (Float64Array of times), `fs`, `N`, `dur`, `gaps`, `groups[]` each `{name, unit, series:[{label, data, on}]}` |
| `view`, `marks`, `active` | visible time span; marker sample indices `{A, B}`; which marker is selected |
| `panels[]` | one per plot: `{g, canvas, ctx, sec}` |
| `AN` | analysis settings and results: `mode` (steps/jumps/bar), `place` (trunk/leg/thigh), `method` (fall/cal/benson), `lift` (squat/snatch/lpss/up), `depth`, `thr`, `res` |
| `VEL` | velocity results and options: `rest`, `level`, `axes` (motion/sensor), `info`, `contacts`, `flights`, `bar`, `sag`, `p3`, `method`, `win` |
| `DS._ori` | cached whole-recording orientation from `recOrient()` (key `r` normal, `b` bar mode) |
| `V3` | 3D view: `yaw`, `pitch`, `play`, `t` (play head), `speed` |
| `LIVE`, `BLE`, `DIR` | live connection state; Bluetooth UUIDs; chosen save folder |
| `TH` | theme colours read from CSS variables (`readTheme()`) |

## 4. Code map of `src/ui.js` (top to bottom)

- **Helpers**: `esc`, `readTheme`, `tokenFor` (series colour), `lowerBound`, `nearestIndex`,
  `niceStep` (axis steps), `fmtVal`, `fmtMs`, `minus` (typographic minus).
- **View and markers**: `setView`, `zoom`, `setMark`, `placeMark`, `nudge`, `changed`,
  `updateButtons`, `updateReadout` (Δt between markers), `updateChips`.
- **Drawing**: `sizeCanvas`, `resizeAll`, `draw` (one rAF for all panels + mini + 3D), `drawPanel`
  (traces, dropouts shading, contact bars, flight bands, bar bands, event triangles, play head,
  markers), `drawMini` (overview strip).
- **Gestures**: `hitMarker`, `attach` (pointer events: pan, pinch zoom, tap to place, drag marker).
- **Analysis**: `AN`, `accTotal`, `windowIdx`, `autoThr`, `stats`, `detectSteps`, `detectJumps`,
  `rangeRows`, `stepRows` (per-step table incl. speed/length), `sagittalGyro`, `ankleStrides`,
  `thighCycles`, `thighHtml`, `analyse` (dispatch by mode/place), `stat`, `ms`,
  `renderAnalysis` (stats, tables, notes, show/hide of selector rows), `summaryText` (share text),
  `toast`, `share`.
- **Velocity**: `VEL`, `grp`, `addVelocity` (Up/Forward/Side/Horizontal series), `lowpass`
  (2nd-order zero-phase), `findContacts` (lower-back free-fall rule), `calibrated` (Linear
  formula), `flightsFrom`, `flightsNow`, `pinned` (drift correction through anchor points),
  `recOrient` (whole-recording orientation and up), Benson 2019 (`lowpass4`, `peaksApart`,
  `bensonCore`, `bensonContacts`), `computeVelocity` (the main pipeline), bar anchors
  (`barAnchors`, `barCorrect`), `velocityHtml`.
- **Lifting** (mode `bar`): `barReps` (squat / jump squat / snatch / any lift), `legPress`, `profSvg` (one
  array per rep against time, as SVG), `forceSvg` (leg-press force), `powerSvg` (lift power), `lpssHtml`,
  `barHtml`, `jumpHtml`.
- **Page building**: `shortName`, `buildPanels`, `hiddenSet`, `hideButton` (panel Hide/Show,
  remembered in localStorage key `wtv-hidden`), 3D view (`V3`, `build3d`, `togglePlay`,
  `cursor3d`, `draw3d`), `show` (load a device into the page), `notice`, `loadBuffer`,
  `handleFile`.
- **Wiring**: button listeners, selectors (`data-mode`, `data-place`, `data-method`,
  `data-lift`), threshold/depth buttons (`depthNow`), theme change.
- **Live**: `BLE`, `SCALE`, `LIVE`, `nowMs`, `stdCols`, `wake` (wake lock), `liveMode`,
  `updateLive`, `onData`, `ingest` (packet parser), `connect` (Web Bluetooth), `onGone`,
  `recStart`, `recStop`, `recFile`, saving (`DIR`, `dirSupported`, `dirStore` in IndexedDB,
  `setDir`, `pickDir`, `freeName`, `saveToDir`, `saveRec`, `downloadRec`, `shareFile`,
  `canShareFiles`, `shareRec`), `drawLive`, `liveLoop`, USB (`pumpSerial`, `closeSerial`,
  `connectSerial`).
- **Last line**: the `window.__viewer` test hook (stripped in normal builds).

## 5. Code map of `src/core.js`

`parseStamp`, `parseTxt` (header-driven, tab or comma), `parseWplay` (blocks of raw packets),
`parseFile` (by extension/content), `median`, `buildTimeline(batches, N)` (even time axis at the
nominal sensor rate from bursty timestamps; detects dropouts), `buildDataset(dev, fileName)`.
Exports for Node at the end (`module.exports`), used by `tests/test_core.js`.

## 6. Page structure (ids in `template.html`)

Top: `connect` (Bluetooth), `connectUsb`, `open`, `file` (hidden input), `notice`. Live block:
`live`, `liveInfo`, `liveDisc`, `recBtn`, `recClock`, `recName`, `saveBtn`, `dirBtn`,
`shareFileBtn`, `saveNote`, `liveCanvas`. Viewer: `meta`, `devices`, `readout`, `nudgeL`,
`nudgeR`, `clear`, `zoomOut`, `zoomIn`, `fitAB`, `fitAll`, `mini`, `panels` (host for plot
panels). Analysis: `analysis`, `winLabel`, `placeSeg`, `methodSeg`, `liftSeg`, `thrBox`
(`thrDown`, `thrVal`, `thrUp`, `thrAuto`), `loadBox` (`loadLabel`, `barLoad`), `metrics`,
`share`. Then `note` (help text, written in `show()`), `toast`.

## 7. Analysis modes: how a setting is wired

A setting appears in several places; missing one gives silent bugs. For a new lift or placement:

1. Markup: a button in the right segment of `template.html` (`data-mode`, `data-place`,
   `data-method` or `data-lift`).
2. State: default in `AN`; listener in the wiring section updates `AN` and calls `changed()`.
3. Computation: in `computeVelocity()` (if it needs ground-frame data) and/or `analyse()` /
   `barReps()`.
4. Visibility of rows: `renderAnalysis()` shows/hides `placeSeg`, `methodSeg`, `liftSeg`,
   `thrBox`, `loadBox` and sets `loadLabel`.
5. Output: stats and tables HTML (e.g. `barHtml`, `lpssHtml`, `thighHtml`), notes explaining
   rules and limits in plain words.
6. Share text: `summaryText()`.
7. Help paragraph in `show()` (the `note` element).
8. Debug hook: make sure results are reachable through `window.__viewer.state()`.
9. Tests: a truth case (simulation with known answer) and, if real recordings exist, golden
   values in `tests/regression.py`.

The `change-analysis` skill walks through this.

## 8. Test hook `window.__viewer` (debug builds only)

- `set(ta, tb)`: place markers A and B at times (s); `null` clears.
- `state()`: `{view, marks, active, fs, N, file, live, dur, groups, gaps, vel: VEL.info,
  method: VEL.method, benson, contacts: VEL.contacts, an: {thigh, events, ankle, bar, rows, thr,
  jumps: [[flight ms, contact ms]…], rate, iv}}`.

Examples: `an.rows[i].contact` (s) for lower-back steps; `an.ankle[i].td/.to` for the ankle;
`an.bar.reps[i]` for lifts (fields in `algorithms.md`); `an.bar.lpss` for leg press axis info.

## 9. Conventions

- No libraries. Signal helpers are written out (`lowpass` = 2nd-order Butterworth applied forward
  and backward; `lowpass4` for Benson's 4th order).
- Sensor frame vs ground frame: raw series are in the sensor's axes; Vertical, Velocity,
  Displacement, Forward/Side are in the ground frame.
- Units: acceleration in g in the data, converted with G = 9.80665 where m/s² are needed.
- Times are seconds internally, shown in ms for contacts.
- Visible text: see CLAUDE.md rule 6.
- Colours: `--sx --sy --sz --sv --sf --ink --muted --line --grid --mark --band --gap` etc. on
  `:root`, with dark values under `prefers-color-scheme: dark`.

## 10. Browser features and where they work

| Feature | API | Works |
|---|---|---|
| Connect sensor | Web Bluetooth | Chrome on Android (and desktop Chrome); not inside in-app browsers or the Claude app's iframe |
| Connect USB | Web Serial (115200 baud) | Chrome/Edge on a computer; button hidden when `navigator.serial` is missing |
| Choose folder | File System Access (`showDirectoryPicker`), handle kept in IndexedDB | Chrome on Android and desktop; confirmed on his phone with the local file |
| Share file | Web Share Level 2 (`navigator.canShare({files})`) | Android Chrome; untested on real hardware |
| Keep screen on | Wake Lock | Chrome |
| Remember hidden panels | localStorage | everywhere, try/catch guarded |

## 3D path panel: scales, zoom and pan (Nov 2026)
`V3.view` ('3d' | 'side' | 'front' | 'top'), `V3.zoom` (0.25–200×), `V3.panX/panY` (screen px).
- Units are metres, positions from the start of the window; Up is measured from the lowest point in 3D.
- Flat views draw a labelled metre grid (equal scale on both axes) with axis names: Side = Forward → / Up ↑, Front = Side → / Up ↑, Top = Forward → / Side ↓ (same handedness as the 3D view).
- 3D labels the floor grid along two edges and draws an Up scale at the grid corner.
- Gestures: one finger or mouse drag turns the 3D view and moves the flat views (a vertical swipe still scrolls the page); two fingers pinch-zoom and move; wheel zooms at the pointer; chips −, +, Reset. Changing view resets the position, keeps the zoom.
