"""Writes every lower-back and shank trial as a WitMotion-format .txt file, so the page itself can
be run on them (validation/work/trials/, plus meta.json with the photocell reference).

    python3 validation/export_trials.py
"""
import datetime as dt, json, os
import numpy as np
from dataset import trials, degrade, reference, G, HERE

OUT = os.path.join(HERE, 'work', 'trials')
os.makedirs(OUT, exist_ok=True)
meta = {}
t0 = dt.datetime(2026, 11, 1, 10, 0, 0)
for pos, tag in (('lateral_tibia', 'sh'), ('lower_back', 'lb')):
    for v, k, A, W, st, sd in trials(pos):
        if len(sd) == 0 or len(st) != len(sd) + 1:
            continue
        Ad, Wd = degrade(A, W)
        a, w = Ad / G, np.degrees(Wd)
        nm = '%s_%s_%d.txt' % (tag, v, k)
        with open(os.path.join(OUT, nm), 'w', encoding='utf-8') as fo:
            fo.write('time\tDeviceName\tAccX(g)\tAccY(g)\tAccZ(g)\tAsX(°/s)\tAsY(°/s)\tAsZ(°/s)\tAngleX(°)\tAngleY(°)\tAngleZ(°)\r\n')
            for i in range(len(a)):   # 10 samples per Bluetooth burst, like the real sensor
                ts = (t0 + dt.timedelta(seconds=(i // 10) * 0.05)).isoformat(timespec='milliseconds')
                fo.write(ts + '\tWT901BLE67\t%.4f\t%.4f\t%.4f\t%.3f\t%.3f\t%.3f\t0\t0\t0\r\n' % (a[i, 0], a[i, 1], a[i, 2], w[i, 0], w[i, 1], w[i, 2]))
        stL, sdL = reference(v, k, 'L')
        meta[nm] = dict(st=list(map(float, st)), sd=list(map(float, sd)), stL=list(map(float, stL)), sdL=list(map(float, sdL)), v=v, k=int(k))
json.dump(meta, open(os.path.join(OUT, 'meta.json'), 'w'))
print('%d trials written to %s' % (len(meta), OUT))
