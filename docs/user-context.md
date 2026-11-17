# User context

## Who

The owner is an Italian 400 m hurdler with technical skills (he reads code, understands signal
processing at a practical level, and runs things himself). He trains with teammates and coaches;
recordings so far include himself and three lifters: Lollo, Mati and Enea.

## What he wants from the project

- Cheap inertial sensors for training analysis: hurdles, bounds, rapidity drills (skipping),
  sprints, and weightlifting.
- Numbers that are easy to share with coaches (the “Share summary” text, saved files).
- Ideally real-time use; priority on cost and a do-it-yourself interface he controls.
- Accuracy he can trust, stated honestly. He repeatedly asks “how big is the error?” and pushes
  back when a number looks implausible (e.g. a calibrated contact of 190 ms on his own run).
- Later: athlete accounts with stored personal bests and comparisons (not started; see
  `roadmap.md`). He said he still needs to think about what is actually needed.

## Devices and usage

- Main device: an Android phone with Chrome. He opens `index.html` as a local file (sent to him as
  an attachment) or from the published artifact link; GitHub Pages hosting is planned.
- Also a Windows laptop, with WitMotion's USB Bluetooth dongle.
- He does not want to carry the phone while running (it disturbs the movement), so recording is
  limited by Bluetooth range (~20 m measured).
- Sensor: WitMotion WT9011DCL (identifies itself as WT901BLE67). See `hardware.md`.

## Communication

- Writes in Italian or English, partly by voice dictation: expect garbled words and cut-off
  sentences. Known mappings: “Bessem”/“Ben” = Benson (2019); “Coscia” = thigh; “Sollevamento” =
  lift; “LPSS” = leg press “solo staccare” (push and release); “American tape” = duct tape.
- Answer in the language of his message. Be direct, concise, mobile-readable.
- When delivering a new version of the page, always give him the built `index.html` file (he
  asked explicitly to receive the file every time).
- He prefers being told clearly when something is uncertain or untested, and what recording
  would settle it.
- Do not change choices he made without asking (see `decisions.md`).

## Recording conventions he uses

- Phone app exports `.txt` (tab separated) and `.wplay` (raw packets).
- Files from the page: a typed name is used as the file name exactly
  (e.g. `bounds left ankle.txt`); without a name, `WitMotion_YYYY-MM-DD_HH-MM-SS.txt`.
- Lifting sets in the squat files: exactly 2 reps per set.
- He has been advised to stand still for 1–2 s somewhere in every recording (the page needs a
  still moment to know which way is up and to reset velocity).
