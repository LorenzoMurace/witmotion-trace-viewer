#!/usr/bin/env python3
"""Quick look at a WitMotion recording (.txt or .wplay): summary numbers and a plot.

    python3 .claude/skills/analyse-recording/scripts/inspect_recording.py FILE [--from S --to S] [--out plot.png]

Prints: samples, rate, duration, dropouts, still share, peaks of |a| and |gyro|, the mean
acceleration of the first still stretch (sensor orientation), the main rotation axis.
Plot: acceleration X/Y/Z and total; gyroscope X/Y/Z; ground-vertical acceleration (gyro-tracked,
up from still stretches) with still stretches shaded.
"""
import datetime as dt, os, struct, sys
import numpy as np


def load(path):
    if path.lower().endswith('.wplay'):
        b = open(path, 'rb').read()
        i = b.index(b'$\r\n') + 3
        rows, stamps = [], []
        sc = [16] * 3 + [2000] * 3 + [180] * 3
        while i + 14 <= len(b) and b[i] == 0x24:
            ms = struct.unpack_from('<q', b, i + 1)[0]
            ln = struct.unpack_from('<I', b, i + 10)[0]
            p, end = i + 14, min(i + 14 + ln, len(b))
            while p + 20 <= end:
                if b[p] == 0x55 and b[p + 1] == 0x61:
                    v = struct.unpack_from('<9h', b, p + 2)
                    rows.append([v[k] / 32768 * sc[k] for k in range(9)]); stamps.append(ms / 1000); p += 20
                elif b[p] == 0x55 and b[p + 1] == 0x71:
                    p += 20
                else:
                    p += 1
            i = end + 3
        return np.array(stamps), np.array(rows)
    ts, rows = [], []
    with open(path, encoding='utf-8', errors='replace') as f:
        head = next(f).rstrip('\r\n').split('\t')
        ia = [k for k, h in enumerate(head) if h.startswith('Acc')][:3]
        ig = [k for k, h in enumerate(head) if h.startswith('As') or h.startswith('Gyro')][:3]
        for line in f:
            c = line.rstrip('\r\n').split('\t')
            try:
                ts.append(dt.datetime.fromisoformat(c[0]).timestamp())
                rows.append([float(c[k]) for k in ia + ig])
            except (ValueError, IndexError):
                pass
    return np.array(ts), np.array(rows)


def main():
    a = sys.argv[1:]
    path = a[0]
    t_from = float(a[a.index('--from') + 1]) if '--from' in a else None
    t_to = float(a[a.index('--to') + 1]) if '--to' in a else None
    out = a[a.index('--out') + 1] if '--out' in a else os.path.splitext(os.path.basename(path))[0] + '.png'
    ts, d = load(path)
    N = len(d)
    u = np.unique(ts)
    fs = round((N - 1) / (ts[-1] - ts[0]) / 10) * 10 if ts[-1] > ts[0] else 200
    t = np.arange(N) / fs
    gaps = np.diff(u)
    acc, gyr = d[:, :3], d[:, 3:6]
    mag = np.linalg.norm(acc, axis=1)
    m = int(0.25 * fs)
    still = np.zeros(N, bool)
    for k in range(0, N - m + 1, m):
        s = mag[k:k + m]; g = np.linalg.norm(gyr[k:k + m], axis=1)
        if s.std() < 0.03 and abs(s.mean() - 1) < 0.08 and np.sqrt((g ** 2).mean()) < 25:
            still[k:k + m] = True
    gb = gyr[still].mean(0) if still.any() else np.zeros(3)
    # gyro-only orientation from the first sample; vertical = projection on mean still gravity
    q = np.array([1., 0, 0, 0]); W = np.zeros((N, 3)); D = np.pi / 180
    for k in range(N):
        if k:
            w = ((gyr[k] + gyr[k - 1]) / 2 - gb) * D; n = np.linalg.norm(w); h = n / fs
            if h > 1e-12:
                s = np.sin(h / 2) / n; e, f, g2, hh = np.cos(h / 2), *(w * s)
                aa, b, c, dd = q
                q = np.array([aa*e-b*f-c*g2-dd*hh, aa*f+b*e+c*hh-dd*g2, aa*g2-b*hh+c*e+dd*f, aa*hh+b*g2-c*f+dd*e]); q /= np.linalg.norm(q)
        w0, x, y, z = q; v = acc[k]
        W[k] = [(1-2*(y*y+z*z))*v[0]+2*(x*y-w0*z)*v[1]+2*(x*z+w0*y)*v[2],
                2*(x*y+w0*z)*v[0]+(1-2*(x*x+z*z))*v[1]+2*(y*z-w0*x)*v[2],
                2*(x*z-w0*y)*v[0]+2*(y*z+w0*x)*v[1]+(1-2*(x*x+y*y))*v[2]]
    up = W[still].mean(0) if still.any() else W[:int(fs)].mean(0)
    vert = W @ (up / np.linalg.norm(up))
    C = (gyr - gyr.mean(0)).T @ (gyr - gyr.mean(0)); ev, evec = np.linalg.eigh(C)
    print('%s: %d samples, %d Hz, %.1f s, %d dropouts > 0.2 s (longest %.2f s)' % (os.path.basename(path), N, fs, N / fs, (gaps > 0.2).sum(), gaps.max() if len(gaps) else 0))
    print('still: %.0f%% of the recording; first still stretch at %s s' % (100 * still.mean(), ('%.1f' % t[np.argmax(still)]) if still.any() else 'none'))
    print('|a| max %.2f g (16 g = clipping), min %.2f g; |gyro| max %.0f deg/s; mean gyro in still stretches %s deg/s (the page uses a stricter offset estimate)' % (mag.max(), mag.min(), np.linalg.norm(gyr, axis=1).max(), np.round(gb, 2)))
    if still.any():
        print('gravity in sensor axes at first still stretch: %s g' % np.round(acc[still][:m].mean(0), 2))
    print('main rotation axis (sensor frame) %s, carries %.0f%% of rotation variance' % (np.round(evec[:, -1], 2), 100 * ev[-1] / ev.sum()))
    import matplotlib; matplotlib.use('Agg'); import matplotlib.pyplot as plt
    sel = np.ones(N, bool)
    if t_from is not None: sel &= t >= t_from
    if t_to is not None: sel &= t <= t_to
    fig, ax = plt.subplots(3, 1, figsize=(16, 10), sharex=True)
    for i, c in enumerate('rgb'): ax[0].plot(t[sel], acc[sel, i], c, lw=.6, label='acc ' + 'XYZ'[i])
    ax[0].plot(t[sel], mag[sel], 'k', lw=.6, label='|a|'); ax[0].set_ylabel('g')
    for i, c in enumerate('rgb'): ax[1].plot(t[sel], gyr[sel, i], c, lw=.6, label='gyro ' + 'XYZ'[i])
    ax[1].set_ylabel('deg/s')
    ax[2].plot(t[sel], vert[sel], 'k', lw=.7, label='vertical (ground frame)'); ax[2].set_ylabel('g')
    for a_ in ax:
        a_.fill_between(t[sel], 0, 1, where=still[sel], transform=a_.get_xaxis_transform(), color='g', alpha=.1)
        a_.grid(True); a_.legend(loc='upper right', fontsize=8)
    ax[2].set_xlabel('s (green = still)')
    plt.tight_layout(); plt.savefig(out, dpi=70)
    print('plot ->', out)


if __name__ == '__main__':
    main()
