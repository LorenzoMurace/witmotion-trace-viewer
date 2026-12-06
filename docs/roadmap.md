# Roadmap and open questions

## Owner's stated next steps

- **Athlete accounts** (deferred by him: “I need to think more about what could be actually
  needed”). Ideas discussed: per-athlete storage of recordings and bests, comparison to bests,
  and a **personal contact-time offset** per athlete and mounting (the lower-back error is a
  stable personal offset; see `validation.md`). Storage options: IndexedDB in the page, or files
  in the chosen folder (portable, shareable). Ask him before designing.
- Push the repo to GitHub and host on GitHub Pages (enables Bluetooth/folder/USB outside iframes
  and “Add to Home screen”).

## Untested on real hardware or data

- Snatch setting (simulation only).
- Jump squat untested on a real recording (simulation only). Also untested: going straight from
  a landing into the next jump (depth then measured from the last still moment), and a bar that
  bounces on the shoulders.
- Leg press with the sensor on the pad (simulation only; his recordings were ankle and thigh).
- Thigh mode on a real drill.
- “Connect USB” with the real dongle; “Share file” button.
- Bluetooth range with the dongle.

## Recordings that would settle open questions

1. A few running steps filmed at 240 fps side-on, with the lower-back sensor (and ideally the ankle
   sensor on another day) → his personal offset; check of the Linear formula on a sprinter.
2. A fast run/sprint with the ankle sensor (+ video) → ankle toe-off at speed above 25 km/h.
3. Maximal bounds with the ankle sensor → widen the touchdown window after the swing peak.
4. A real thigh drill; a real snatch; a leg press with the sensor on the pad.
5. A steady section of running with the sensor taped on the sacrum → Benson again.
6. The true length of the run `rec_20261114_122557` (asked, never answered) → horizontal
   speed/length check.
7. A few jump squats at a known load: 1–2 s still before the set, bar held tight on the
   shoulders, ideally with a phone video → check take-off, flight and both heights.

## Offers made, not taken up

- First lift row in the thigh table.
- “Fastest three strides in a row” rate.
- Fixed bias correction for lower-back contact (superseded by the Linear formula option).
- Python receiver/dashboard on the laptop.
- Lee 2010 option for a fixed, known mounting.

## Known limitations worth working on

- Horizontal velocity/displacement drift (no magnetometer; tilt error leaks gravity).
- Displacement trace can step after a landing in bar mode (per-rep numbers unaffected).
- 16 g clipping at the shank (hardest landing capped).
- Bar mode's still-block test can accept a slow, smooth stand-up as still, which biases the
  recording-wide gravity level (0.8% low on the jump-squat simulation). Squat is protected by the
  linear correction between still moments, Jump squat by its per-rep sum; Any lift and Snatch
  across a landing are not. Real recordings have more tremor, so the size there is unknown.
- A full-range leg press (feet stay on the pad) has no setting; LPSS is push and release only.
