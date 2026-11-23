"""Re-fits the lower-back Linear formula and tests it honestly.

    python3 validation/fit_formula.py            # uses work/results_lb_fall.json

contact = a + b × Original contact + c × stride time   (all ms)
Reports: 5-fold cross-validation over blocks of consecutive trials (≈ leave runners out), each
speed held out in turn, and the left foot (never used in the fit) scored with the fitted formula.
Current coefficients in src/ui.js (function calibrated): a = −15.0 ms, b = 0.3674, c = 0.2031.
"""
import os, sys
import numpy as np
from score import rows, summary, cv, HERE

R, u, n = rows(os.path.join(HERE, 'work', 'results_lb_fall.json'), True)
print('Original rule       ', summary(R))
for cols in (['est'], ['est', 'stride'], ['stride']):
    R2, w = cv(R, cols)
    print('CV %-17s' % '+'.join(cols), summary(R2), '| coefficients', np.round(w, 4))
Y = np.array([r['ref'] for r in R])
X = np.c_[np.ones(len(R)), [r['est'] for r in R], [r['stride'] for r in R]]
w = np.linalg.lstsq(X, Y, rcond=None)[0]
print('fit on all steps: a %.4f, b %.4f, c %.4f' % tuple(w))
for hold in ('v15', 'v20', 'v25'):
    tr = np.array([r['v'] != hold for r in R])
    w2 = np.linalg.lstsq(X[tr], Y[tr], rcond=None)[0]
    e = X[~tr] @ w2 - Y[~tr]
    print('  %s held out: median %+.0f ms, IQR %.0f, within 20 ms %.0f%%' % (hold, np.median(e), np.subtract(*np.percentile(e, [75, 25])), 100 * (abs(e) <= 20).mean()))
RL, _, _ = rows(os.path.join(HERE, 'work', 'results_lb_fall.json'), True, side='L')
if RL:
    eL = np.array([w[0] + w[1] * r['est'] + w[2] * r['stride'] - r['ref'] for r in RL])
    print('left foot (not in the fit): median %+.1f ms, IQR %.1f, within 20 ms %.0f%%, n %d'
          % (np.median(eL), np.subtract(*np.percentile(eL, [75, 25])), 100 * (abs(eL) <= 20).mean(), len(eL)))
