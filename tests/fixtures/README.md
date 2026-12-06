# Test fixtures (simulated recordings with known answers)

All in the WitMotion `.txt` format with bursty timestamps like the real app (10 samples per stamp).

| File | Simulates | True values (checked by `tests/regression.py`) |
|---|---|---|
| `sim-velocity.txt` | a still start, then a jump with known motion | peak up velocity 1.96 m/s; peak horizontal 1.47 m/s; up displacement 0.785 m; horizontal 0.735 m |
| `sim-bar.txt` | 4 barbell reps with decreasing speed | peak within 1% and mean ~5% high at acceptance; now golden values |
| `sim-thigh.txt` | rapid skipping, thigh sensor | 3.00 cycles/s; range (top − previous low) 80°; 755 °/s peak |
| `sim-snatch.txt` | two snatches from the floor, controlled lowering, bar rotating 120° in the turnover | peak 2.05 m/s; peak height 1.091 m; drop 0.255 m; catch 0.836 m; finish 1.304 m |
| `sim-jumpsquat.txt` | three jump squats, bar tight on the shoulders, tilted and rocking sensor: countermovement from standing (unweighting down to 0.52–0.61 g), push, flight, 30 ms landing impact, absorb, slow stand, 1.5 s pause | take-off velocity 1.2 / 1.5 / 1.8 m/s; flight 0.2447 / 0.3059 / 0.3671 s; height (both ways) 7.34 / 11.47 / 16.52 cm; depth from standing 0.35 / 0.40 / 0.45 m |
| `sim-legpress-pad.txt` | sensor on a leg-press pad, 150 kg on a 45° rail, three pushes | peak force 3200 / 3600 / 4000 N; release speed 1.669 / 1.749 / 1.856 m/s; push time 0.248 / 0.209 / 0.187 s |

Generators: `generators/gen_snatch.py`, `generators/gen_legpress.py`, `generators/gen_jumpsquat.py` (deterministic: they
reproduce the fixture files byte for byte and print the truths). The generators for velocity, bar
and thigh were not kept; those files are frozen.

For the leg press, “release” is where the foot's force returns to zero (end of the push), not
where the sled is fastest: between the two, the foot still pushes with less than the weight.

When adding a simulation: make it physical (integrate a force or acceleration profile), add noise
and a gyro offset like the real sensor (0.004 g, 0.15 °/s, offsets of a few tenths of °/s), use a
non-trivial sensor orientation, and write its truths here and as `truth(...)` checks.
