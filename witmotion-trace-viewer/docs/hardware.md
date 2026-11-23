# Hardware and mounting

## Sensor: WitMotion WT9011DCL

- Identifies itself as **WT901BLE67**; Bluetooth 5 (BLE); rechargeable.
- Output up to 200 Hz; accelerometer ±16 g; gyroscope ±2000 °/s; angles from WitMotion's own
  Kalman-type fusion (not used by the page's analysis).
- No onboard memory (as far as known): everything is streamed.
- Settings (WitMotion app): 200 Hz output; bandwidth 98 Hz suggested (owner had 256 Hz; avoid
  ≤ 42 Hz, it smears impacts); 6-axis mode (no magnetometer); accelerometer calibration on a
  level table each session; keep the sensor still at the start for the gyro.
- Range: ~20 m measured by the owner; WitMotion advertises 50 m (open air, best case). The body
  blocks the signal. Tape does not matter unless metal-backed. No repeaters exist; options for
  whole-lap recording: a USB adapter with external antenna on a laptop, or an onboard-logging
  sensor (Movella DOT ~€150 at ~120 Hz, Movesense).
- 200 Hz and 16 g are the main limits: shank impacts reach 21–40 g (clipped), and one sample is
  5 ms.

## USB dongle (WitMotion Bluetooth adapter) on Windows

- Driver: CH340 (VID 1A86) or CP210x (VID 10C4); Windows showed it unrecognised until installed.
- WitMotion desktop app: choose the WT901BLE / BWT901BLE model (WT9011 is not listed), port at
  115200 baud. Only one program can hold the port; close the phone app (the sensor accepts one
  connection).
- SmartScreen warning on WitMotion's installer: “More info → Run anyway”; check with VirusTotal.
- In the page: “Connect USB” (Chrome/Edge on a computer). Untested on the real dongle.
- Chrome on Android most likely cannot open USB serial: do not recommend an OTG cable.

## Mounting by purpose

| Placement | How | Best for | Not for |
|---|---|---|---|
| Lower back | sacrum, taped to skin (waistband works but wobbles) | flight time, rhythm, both legs, jumps, bounds | precise contact time; left/right asymmetry |
| Ankle | above the outer malleolus, on bone, taped | contact time (validated), stride time | flight (only one foot), bounds with active free leg (untested) |
| Thigh | front/side of the thigh, mid-length | rapidity drills (knee lift rate, range) | contact, force |
| Barbell | on the bar near the sleeve, not on a plate (plates spin) | squat, snatch, any lift velocity | — |
| Leg press pad | fixed to the moving pad, rigid | leg press force profile | — |

Advice that applies to everything: stand still for 1–2 s somewhere in each recording; with a bar,
pause half a second before each rep.
