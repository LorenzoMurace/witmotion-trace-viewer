"""Scores page results against the photocell reference.

    python3 validation/score.py work/results_lb_fall.json          # lower back (sees both feet)
    python3 validation/score.py work/results_sh_leg.json --one-foot  # shank: one foot only

Alignment: the page's touchdowns are not time-locked to the photocell, so each trial is aligned by
matching stride times (every second step for the lower back, every stride for the shank) to the
reference strides, within 30 ms. Trials that cannot be aligned are counted as "not aligned".
Error = page contact − photocell contact, in ms. Reported: median (bias), IQR (spread), share of
steps within 20 ms, 5th–95th percentile, and the split of spread into between-trial (per-runner
offsets) and within-trial parts.
"""
import collections, json, os, sys
import numpy as np

HERE = os.path.dirname(os.path.abspath(__file__))
META = os.path.join(HERE, 'work', 'trials', 'meta.json')


def align(IC, st, sd, tol=0.03, parities=(0, 1)):
    best = None
    for par in parities:
        ic = IC[par::2] if len(parities) > 1 else IC
        if len(ic) < 2:
            continue
        d = np.diff(ic)
        for shift in range(-(len(d) - 1), len(sd)):
            pairs = [(i, i + shift) for i in range(len(d)) if 0 <= i + shift < len(sd)]
            if not pairs:
                continue
            e = max(abs(d[i] - sd[r]) for i, r in pairs)
            if e < tol and (best is None or len(pairs) > best[1] or (len(pairs) == best[1] and e < best[2])):
                best = (shift, len(pairs), e, par)
    return best


def rows(path, both=True, side='R'):
    """Matched steps: dict(nm, v, k, est ms, ref ms, per = stride ms (lower back) / step ms (shank))."""
    meta = json.load(open(META))
    res = json.load(open(path))
    out, used = [], 0
    for nm, c in res.items():
        m = meta[nm]
        st, sd = (m['st'], m['sd']) if side == 'R' else (m.get('stL', []), m.get('sdL', []))
        if len(sd) == 0 or len(st) != len(sd) + 1:
            continue
        c = [x for x in c if x[0] is not None]
        IC = np.array([x[0] for x in c])
        TO = np.array([np.nan if x[1] is None else x[1] for x in c])
        b = align(IC, st, sd, parities=(0, 1) if both else (0,))
        if b is None:
            continue
        used += 1
        ic = IC[b[3]::2] if both else IC
        to = TO[b[3]::2] if both else TO
        for i in range(len(ic)):
            r = i + b[0]
            if 0 <= r < len(st) and not np.isnan(to[i]):
                pp = (ic[i + 1] - ic[i]) if i + 1 < len(ic) else (ic[i] - ic[i - 1])
                out.append(dict(nm=nm, v=m['v'], k=m['k'], est=(to[i] - ic[i]) * 1000, ref=st[r] * 1000,
                                per=pp * 1000 * (1 if both else 0.5), par=b[3]))
    # the page uses the median stride of the window (function calibrated in src/ui.js)
    med = collections.defaultdict(list)
    for r in out: med[r['nm']].append(r['per'])
    for r in out: r['stride'] = float(np.median(med[r['nm']]))
    return out, used, len(res)


def summary(R):
    e = np.array([r['est'] - r['ref'] for r in R])
    q = lambda x: np.percentile(x, 75) - np.percentile(x, 25)
    by = collections.defaultdict(list)
    for r in R:
        by[r['nm']].append(r['est'] - r['ref'])
    tm = np.array([np.median(v) for v in by.values()])
    w = np.concatenate([np.array(v) - np.median(v) for v in by.values()])
    return ('median %+.1f ms, IQR %.1f, within 20 ms %.0f%%, 5–95%% %+.0f..%+.0f, n %d | between-trial IQR %.1f, within-trial IQR %.1f'
            % (np.median(e), q(e), 100 * (np.abs(e) <= 20).mean(), np.percentile(e, 5), np.percentile(e, 95), len(e), q(tm), q(w)))


def cv(R, cols, folds=5):
    """Linear model ref ~ 1 + cols, cross-validated over blocks of consecutive trial numbers."""
    Y = np.array([r['ref'] for r in R])
    X = np.array([[r[c] for c in cols] for r in R]).reshape(len(R), len(cols))
    g = np.array([r['k'] * folds // 60 for r in R])
    pred, W = np.zeros(len(Y)), []
    for f in np.unique(g):
        tr = g != f
        Z = np.c_[np.ones(tr.sum()), X[tr]]
        w = np.linalg.lstsq(Z, Y[tr], rcond=None)[0]
        W.append(w)
        pred[~tr] = np.c_[np.ones((~tr).sum()), X[~tr]] @ w
    return [dict(r, est=p) for r, p in zip(R, pred)], np.mean(W, 0)


if __name__ == '__main__':
    path = sys.argv[1]
    both = '--one-foot' not in sys.argv
    R, u, n = rows(path, both)
    print('trials aligned %d/%d  %s' % (u, n, summary(R)))
    if both:
        RL, uL, _ = rows(path, both, side='L')
        if RL:
            print('left foot      %d/%d  %s' % (uL, n, summary(RL)))
