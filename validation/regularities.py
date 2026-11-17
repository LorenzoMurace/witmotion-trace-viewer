"""Regularities of the lower-back error (Original rule).

    python3 validation/regularities.py

1. Is the error stable within one run? (first vs second half of each trial)
2. Do left and right steps carry different errors? (right-foot error − left-foot error per trial)
3. What did the photocell say for steps like a given one? Pass --like STRIDE_MS ORIGINAL_MS.
"""
import collections, os, sys
import numpy as np
from score import rows, HERE

P = os.path.join(HERE, 'work', 'results_lb_fall.json')
R, _, _ = rows(P, True, 'R')
L, _, _ = rows(P, True, 'L')
q = lambda x: np.percentile(x, 75) - np.percentile(x, 25)
byR, byL, parR, parL = collections.defaultdict(list), collections.defaultdict(list), {}, {}
for r in R: byR[r['nm']].append(r['est'] - r['ref']); parR[r['nm']] = r['par']
for r in L: byL[r['nm']].append(r['est'] - r['ref']); parL[r['nm']] = r['par']
h = np.array([(np.median(v[:len(v) // 2 + 1]), np.median(v[len(v) // 2:])) for v in byR.values() if len(v) >= 4])
print('1. halves of the same run: correlation %.2f, median difference %.1f ms (n %d trials)'
      % (np.corrcoef(h[:, 0], h[:, 1])[0, 1], np.median(abs(h[:, 0] - h[:, 1])), len(h)))
both = [k for k in byR if k in byL and parR[k] != parL[k]]   # left and right matched to different steps
d = np.array([np.median(byR[k]) - np.median(byL[k]) for k in both])
print('2. right minus left error: median %+.1f ms, IQR %.1f, |difference| > 15 ms in %.0f%% of %d trials'
      % (np.median(d), q(d), 100 * np.mean(abs(d) > 15), len(d)))
if '--like' in sys.argv:
    s, o = float(sys.argv[sys.argv.index('--like') + 1]), float(sys.argv[sys.argv.index('--like') + 2])
    per = np.array([r['per'] for r in R]); est = np.array([r['est'] for r in R]); ref = np.array([r['ref'] for r in R])
    m = (abs(per - s) < 35) & (abs(est - o) < 12)
    print('3. steps with stride %.0f±35 ms and Original reading %.0f±12 ms: n %d, true contact median %.0f, range %.0f–%.0f'
          % (s, o, m.sum(), np.median(ref[m]), ref[m].min(), ref[m].max()))
