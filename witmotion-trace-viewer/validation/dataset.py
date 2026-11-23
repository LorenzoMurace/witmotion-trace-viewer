"""Loader for the Lubrano et al. 2026 running dataset (https://github.com/MyriamLubrano/Running_IMU, MIT).

10 runners on a treadmill at 15, 20 and 25 km/h, 800 Hz OPAL sensors at several positions, OptoJump
photocell reference (stance and stride times, right and left foot). Trials carry no runner id;
trials are probably ordered by runner, so cross-validation uses blocks of consecutive trial numbers.

Set DATASET_DIR to the cloned repository (default: validation/Running_IMU).
"""
import os
import numpy as np
import scipy.io as sio
from scipy.signal import butter, filtfilt

G = 9.81
HERE = os.path.dirname(os.path.abspath(__file__))
DATASET_DIR = os.environ.get('DATASET_DIR', os.path.join(HERE, 'Running_IMU'))
POSITIONS = ('right_dorsum', 'left_dorsum', 'heel', 'forefoot', 'lateral_tibia', 'medial_tibia', 'lower_back')
_cache = {}


def _load():
    if not _cache:
        d = os.path.join(DATASET_DIR, 'Data')
        if not os.path.exists(os.path.join(d, 'data_OJ.mat')):
            raise SystemExit('Dataset not found in %s. Clone it:\n  git clone https://github.com/MyriamLubrano/Running_IMU %s'
                             % (DATASET_DIR, os.path.join(HERE, 'Running_IMU')))
        _cache['oj'] = sio.loadmat(os.path.join(d, 'data_OJ.mat'))['data_OJ'][0, 0]
        _cache['im'] = sio.loadmat(os.path.join(d, 'data_IMU.mat'))['data_IMU'][0, 0]
    return _cache['oj'], _cache['im']


def reference(speed, k, side='R'):
    """Photocell stance and stride times (s) for one trial and foot."""
    oj, _ = _load()
    O = oj[speed][0, k]
    st, sd = O['stance_' + side], O['stride_' + side]
    return (st[0, 0].ravel() if st.size else np.array([])), (sd[0, 0].ravel() if sd.size else np.array([]))


def trials(position):
    """Yields (speed, k, acc m/s² Nx3, gyro rad/s Nx3, stance_R, stride_R) at 800 Hz."""
    oj, im = _load()
    P = im[position][0, 0]
    for v in ('v15', 'v20', 'v25'):
        A = P['acceleration'][0, 0][v]
        W = P['angular_velocity'][0, 0][v]
        for k in range(A.shape[1]):
            st, sd = reference(v, k, 'R')
            yield v, k, A[0, k].astype(float), W[0, k].astype(float), st, sd


def lp(x, fc, fs, order=2):
    b, a = butter(order, fc / (fs / 2))
    return filtfilt(b, a, x, axis=0)


def degrade(A, W, fs=800, out=200, clip_g=16, bw=100):
    """Make an 800 Hz OPAL recording look like the WitMotion: band-limit, resample to 200 Hz,
    clip at ±16 g and ±2000 °/s."""
    Af = lp(A, bw, fs, 4)[::fs // out]
    Wf = lp(W, bw, fs, 4)[::fs // out]
    return np.clip(Af, -clip_g * G, clip_g * G), np.clip(Wf, -np.radians(2000), np.radians(2000))
