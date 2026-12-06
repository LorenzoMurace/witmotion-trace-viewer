#!/usr/bin/env python3
"""Regression suite for the WitMotion trace viewer.

Builds the test page (src/ -> build/viewer-test.html, debug hook kept), opens it in headless
Chromium at phone size, loads recordings through the real file picker, and reads results through
window.__viewer. Two kinds of check:

  truth   simulated recordings with known answers (tests/fixtures/README.md); tolerances are
          the accuracy the page has been shown to reach. A failure here is a real regression.
  golden  values the page produced on real recordings when they were last accepted
          (tests/expected.json). A failure means "the output changed": look at why, and only if
          the change is intended, accept it with  --update.

Usage (from the repo root):
  python3 tests/regression.py              run everything, exit 1 on any failure
  python3 tests/regression.py -k squat     only cases whose name contains "squat"
  python3 tests/regression.py --update     re-record golden values (never changes truth checks)
  python3 tests/regression.py --shots      also save phone screenshots to build/shots/

Real recordings live in data/private/ (not committed). Cases that need them are skipped when
the files are missing.
Needs: pip install playwright && python3 -m playwright install chromium
"""
import asyncio, json, math, os, subprocess, sys

ROOT = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
FIX = os.path.join(ROOT, 'tests', 'fixtures')
PRIV = os.path.join(ROOT, 'data', 'private')
PAGE = os.path.join(ROOT, 'build', 'viewer-test.html')
EXPECTED = os.path.join(ROOT, 'tests', 'expected.json')
SHOTS = os.path.join(ROOT, 'build', 'shots')

args = sys.argv[1:]
UPDATE = '--update' in args
SHOT = '--shots' in args
FILTER = args[args.index('-k') + 1] if '-k' in args else None

results = []          # (case, check, ok, detail)
golden_now = {}       # case -> {key: value} recorded this run
golden = json.load(open(EXPECTED)) if os.path.exists(EXPECTED) else {}


def report(case, check, ok, detail=''):
    results.append((case, check, ok, detail))
    print(('  ok   ' if ok else '  FAIL ') + check + ('  ' + detail if detail else ''))


def truth(case, name, got, want, tol):
    ok = got is not None and abs(got - want) <= tol
    report(case, name, ok, 'got %s, true %s, tolerance ±%s' % (rnd(got), want, tol))


def gold(case, key, got, tol):
    """Compare with the recorded value; record the new one."""
    golden_now.setdefault(case, {})[key] = got
    want = golden.get(case, {}).get(key, None)
    if UPDATE:
        return
    if want is None:
        report(case, key, False, 'no golden value yet (run with --update to record %s)' % rnd(got))
        return
    if isinstance(want, list):
        ok = isinstance(got, list) and len(got) == len(want) and all(
            (a is None and b is None) or (a is not None and b is not None and abs(a - b) <= tol) for a, b in zip(got, want))
    elif isinstance(want, (int, float)) and got is not None:
        ok = abs(got - want) <= tol
    else:
        ok = got == want
    report(case, key, ok, '' if ok else 'got %s, golden %s (tolerance ±%s)' % (rnd(got), rnd(want), tol))


def rnd(x):
    if isinstance(x, float):
        return round(x, 4)
    if isinstance(x, list):
        return [rnd(v) for v in x]
    return x


def ms_list(xs):
    return [None if x is None else round(x * 1000) for x in xs]


# ---------------------------------------------------------------- page helpers
class Page:
    def __init__(self, pg):
        self.pg = pg

    async def open(self, path):
        name = os.path.basename(path)
        async with self.pg.expect_file_chooser() as fc:
            await self.pg.click('#open')
        ch = await fc.value
        await ch.set_files(path)
        await self.pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(name))
        await self.pg.wait_for_timeout(250)

    async def click(self, sel):
        await self.pg.click(sel)
        await self.pg.wait_for_timeout(150)

    async def state(self, expr='window.__viewer.state()'):
        return json.loads(await self.pg.evaluate('JSON.stringify(%s)' % expr))

    async def shot(self, name, selector=None):
        if not SHOT:
            return
        os.makedirs(SHOTS, exist_ok=True)
        if selector:
            await self.pg.locator(selector).first.scroll_into_view_if_needed()
            await self.pg.wait_for_timeout(150)
        await self.pg.screenshot(path=os.path.join(SHOTS, name + '.png'))


def need(*files):
    missing = [f for f in files if not os.path.exists(f)]
    if missing:
        print('  skip  (missing %s)' % ', '.join(os.path.relpath(m, ROOT) for m in missing))
        return False
    return True


# ---------------------------------------------------------------- cases
async def case_sample(P, c):
    st = await P.state()
    truth(c, 'embedded sample: samples', st['N'], 1000, 0)
    truth(c, 'embedded sample: rate (Hz)', st['fs'], 200, 0)


async def case_velocity(P, c):
    """Synthetic jump with known velocity and displacement (README in fixtures)."""
    await P.open(os.path.join(FIX, 'sim-velocity.txt'))
    v = (await P.state())['vel']
    truth(c, 'peak upward velocity (m/s)', v['peakUp'], 1.96, 0.03)
    truth(c, 'peak horizontal velocity (m/s)', v['peakH'], 1.47, 0.05)
    truth(c, 'upward displacement (m)', v['dUp'], 0.785, 0.02)
    truth(c, 'horizontal displacement (m)', v['dH'], 0.735, 0.03)
    gold(c, 'vel info', {k: (round(x, 3) if isinstance(x, float) else x) for k, x in v.items() if isinstance(x, (int, float))} if v else None, 0)
    await P.shot('velocity', '.panel >> nth=3')


async def case_thigh(P, c):
    await P.open(os.path.join(FIX, 'sim-thigh.txt'))
    await P.click('[data-mode="steps"]')
    await P.click('[data-place="thigh"]')
    cyc = [x for x in ((await P.state())['an']['thigh'] or []) if x.get('ok')]
    rate = len(cyc) / sum(x['time'] for x in cyc) if cyc else None
    rng = sum(x['rom'] for x in cyc) / len(cyc) if cyc else None
    truth(c, 'cycle rate (/s)', rate, 3.00, 0.03)
    truth(c, 'mean range, top minus previous low (deg)', rng, 80, 2)
    await P.click('[data-place="trunk"]')


async def case_bar_any(P, c):
    await P.open(os.path.join(FIX, 'sim-bar.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="up"]')
    await P.pg.fill('#barLoad', '100')
    await P.pg.wait_for_timeout(150)
    b = (await P.state())['an']['bar']
    gold(c, 'reps', len(b['reps']), 0)
    gold(c, 'peak (m/s)', [round(r['peak'], 3) for r in b['reps']], 0.01)
    gold(c, 'mean (m/s)', [round(r['mean'], 3) for r in b['reps']], 0.01)
    # the power profile (W/kg per sample) must agree with the per-rep power figures at 100 kg
    for i, r in enumerate(b['reps']):
        truth(c, 'rep %d profile length (samples)' % (i + 1), len(r['pprof']), round(r['time'] * (await P.state())['fs']) + 1, 1)
        truth(c, 'rep %d peak of power profile (W)' % (i + 1), max(r['pprof']) * 100, r['pp'], 0.5)
        truth(c, 'rep %d mean of power profile (W)' % (i + 1), sum(r['pprof']) / len(r['pprof']) * 100, r['mp'], 0.5)
    svgs = await P.pg.evaluate('document.querySelectorAll("#analysis svg.fprof").length')
    truth(c, 'power profile plot drawn', svgs, 1, 0)


async def case_snatch(P, c):
    await P.open(os.path.join(FIX, 'sim-snatch.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="snatch"]')
    b = (await P.state())['an']['bar']
    truth(c, 'lifts found', len(b['reps']), 2, 0)
    for i, r in enumerate(b['reps'][:2]):
        truth(c, 'lift %d peak velocity (m/s)' % (i + 1), r['peak'], 2.05, 0.03)
        truth(c, 'lift %d peak height (m)' % (i + 1), r['height'], 1.091, 0.02)
        truth(c, 'lift %d drop (m)' % (i + 1), r.get('drop'), 0.255, 0.02)
        truth(c, 'lift %d catch height (m)' % (i + 1), r.get('catchH'), 0.836, 0.02)
        truth(c, 'lift %d finish height (m)' % (i + 1), r.get('finishH'), 1.304, 0.03)
    await P.shot('snatch', '#metrics')


async def case_jumpsquat(P, c):
    """Three simulated jump squats, bar tight on the shoulders; true values from generators/gen_jumpsquat.py."""
    await P.open(os.path.join(FIX, 'sim-jumpsquat.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="jump"]')
    await P.pg.fill('#barLoad', '60')
    await P.pg.wait_for_timeout(150)
    b = (await P.state())['an']['bar']
    G = 9.80665
    T = [(1.2, 0.35), (1.5, 0.40), (1.8, 0.45)]
    truth(c, 'jump squats found', len(b['reps']), 3, 0)
    for i, (r, (v, d)) in enumerate(zip(b['reps'], T)):
        tf = 2 * v / G
        truth(c, 'rep %d take-off velocity (m/s)' % (i + 1), r.get('vto'), v, 0.05)
        truth(c, 'rep %d flight time (s)' % (i + 1), r.get('flight'), round(tf, 4), 0.010)
        truth(c, 'rep %d height from flight time (m)' % (i + 1), r.get('hF'), round(G * tf * tf / 8, 4), 0.015)
        truth(c, 'rep %d height from take-off velocity (m)' % (i + 1), r.get('hV'), round(v * v / (2 * G), 4), 0.02)
        truth(c, 'rep %d depth (m)' % (i + 1), r.get('depth'), d, 0.03)
    report(c, 'heights agree (no disagreement note)', not any(r.get('hDiff') for r in b['reps']))
    for i, r in enumerate(b['reps']):
        truth(c, 'rep %d peak of power profile (W)' % (i + 1), max(r['pprof']) * 60, r['pp'], 0.5)
    truth(c, 'power profile plot drawn', await P.pg.evaluate('document.querySelectorAll("#analysis svg.fprof").length'), 1, 0)
    text = await P.pg.inner_text('#metrics')
    report(c, 'load convention explained', 'system' in text and 'velocity-based-training' in text)
    await P.shot('jumpsquat', '#metrics')
    await P.pg.fill('#barLoad', '')


async def case_legpress(P, c):
    """Simulated pad on a 45 deg rail, 150 kg; true values from generators/gen_legpress.py."""
    await P.open(os.path.join(FIX, 'sim-legpress-pad.txt'))
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="lpss"]')
    await P.pg.fill('#barLoad', '150')
    await P.pg.wait_for_timeout(150)
    b = (await P.state())['an']['bar']
    T = [(3200, 0.248, 1.669), (3600, 0.209, 1.749), (4000, 0.187, 1.856)]
    truth(c, 'pushes found', len(b['reps']), 3, 0)
    truth(c, 'rail incline (deg)', b['lpss']['incline'], 45, 1)
    for i, (r, (F, push, v)) in enumerate(zip(b['reps'], T)):
        truth(c, 'push %d peak force (N)' % (i + 1), r['Fpk'], F, 0.02 * F)
        truth(c, 'push %d release speed (m/s)' % (i + 1), r['v'], v, 0.03)
        truth(c, 'push %d push time (s)' % (i + 1), r['push'], push, 0.015)
        truth(c, 'push %d speed from air time (m/s)' % (i + 1), r.get('vAir'), v, 0.12)
    await P.shot('legpress', '#metrics')


async def case_squats(P, c):
    files = sorted(f for f in os.listdir(PRIV) if f.startswith('Sollevamento_')) if os.path.isdir(PRIV) else []
    if not files:
        need(os.path.join(PRIV, 'Sollevamento_*.txt'))
        return
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="squat"]')
    for f in files:
        await P.open(os.path.join(PRIV, f))
        b = (await P.state())['an']['bar']
        truth(c, f + ': squats found', len(b['reps']), 2, 0)      # every set had exactly 2 reps
        gold(c, f + ' mean (m/s)', [round(r['mean'], 3) for r in b['reps']], 0.02)
        gold(c, f + ' depth (m)', [round(r['depth'], 3) for r in b['reps']], 0.02)


async def case_run_lower_back(P, c):
    f = os.path.join(PRIV, 'rec_20261114_122557.txt')
    if not need(f):
        return
    await P.open(f)
    await P.click('[data-mode="steps"]')
    await P.click('[data-place="trunk"]')
    for m in ('fall', 'benson'):
        await P.click('[data-method="%s"]' % m)
        rows = (await P.state())['an']['rows']
        gold(c, 'contact %s (ms)' % m, ms_list([r['contact'] for r in rows]), 2)
    gold(c, 'interval (ms)', ms_list([r['interval'] for r in rows]), 2)
    await P.click('[data-method="fall"]')
    await P.shot('run-lower-back', '#metrics')


async def case_ankle(P, c):
    for name in ('rec_20261114_152904.txt', 'rec_20261114_153626.txt'):
        f = os.path.join(PRIV, name)
        if not need(f):
            continue
        await P.open(f)
        await P.click('[data-mode="steps"]')
        await P.click('[data-place="leg"]')
        a = (await P.state())['an']['ankle'] or []
        gold(c, name + ' contact (ms)', [None if x.get('to') is None else round((x['to'] - x['td']) * 1000) for x in a], 3)
        await P.click('[data-place="trunk"]')


async def case_jumps(P, c):
    f = os.path.join(PRIV, 'rec_20261114_101300.txt')
    if not need(f):
        return
    await P.open(f)
    await P.click('[data-mode="jumps"]')
    j = (await P.state())['an']['jumps']
    gold(c, 'bounds [flight, contact] (ms)', [x for pair in j for x in pair], 3)
    await P.click('[data-mode="steps"]')


async def case_legpress_on_leg(P, c):
    """On the ankle the sensor turns with the limb: the page must warn."""
    f = os.path.join(PRIV, 'LPSS_Mati_Ankle.txt')
    if not need(f):
        return
    await P.open(f)
    await P.click('[data-mode="bar"]')
    await P.click('[data-lift="lpss"]')
    b = (await P.state())['an']['bar']
    lp = b.get('lpss') or {}
    report(c, 'warns that the sensor is not on the pad', lp.get('share', 1) < 0.8 or lp.get('rot', 0) > 60,
           'share %.2f, rotation %.0f deg/s' % (lp.get('share', 0), lp.get('rot', 0)))
    text = await P.pg.inner_text('#metrics')
    report(c, 'warning text shown', 'Fix it to the pad' in text)


async def case_ui(P, c):
    """Phone layout and controls."""
    await P.open(os.path.join(FIX, 'sim-snatch.txt'))
    w = await P.pg.evaluate('document.documentElement.scrollWidth')
    truth(c, 'no sideways scrolling at 390 px (page width)', w, 390, 0)
    n = await P.pg.locator('.panel .hide').count()
    report(c, 'every panel has a Hide button', n >= 6, '%d buttons' % n)
    await P.pg.locator('.panel .hide').nth(1).click()
    await P.pg.wait_for_timeout(100)
    hid = await P.pg.evaluate('JSON.parse(localStorage.getItem("wtv-hidden")||"[]")')
    report(c, 'hidden panel remembered', len(hid) == 1, str(hid))
    await P.pg.locator('.panel .hide').nth(1).click()
    rd = await P.pg.inner_text('.p3-read')
    report(c, '3D view shows speed readout', 'm/s' in rd, rd[:60])
    for sel in ['.p3 button[aria-label="Zoom in"]', '.p3 button[aria-label="Zoom out"]', '.p3 button[aria-label="Reset zoom and position"]', '[data-method="fall"]', '[data-method="benson"]', '[data-lift="squat"]', '[data-lift="jump"]',
                '[data-lift="snatch"]', '[data-lift="lpss"]', '[data-lift="up"]', '[data-place="thigh"]']:
        report(c, 'control exists ' + sel, await P.pg.locator(sel).count() == 1)
    report(c, 'lifting mode button reads Lifting', (await P.pg.inner_text('[data-mode="bar"]')).strip() == 'Lifting')
    report(c, 'leg press button reads LPSS (push and release only)', (await P.pg.inner_text('[data-lift="lpss"]')).strip() == 'LPSS')


CASES = [('sample', case_sample), ('velocity', case_velocity), ('thigh', case_thigh), ('bar-any', case_bar_any),
         ('snatch', case_snatch), ('jumpsquat', case_jumpsquat), ('legpress', case_legpress), ('squats', case_squats),
         ('run-lower-back', case_run_lower_back), ('ankle', case_ankle), ('jumps', case_jumps),
         ('legpress-on-leg', case_legpress_on_leg), ('ui', case_ui)]


async def main():
    from playwright.async_api import async_playwright
    subprocess.check_call([sys.executable, os.path.join(ROOT, 'build.py'), 'test', PAGE], cwd=ROOT, stdout=subprocess.DEVNULL)
    async with async_playwright() as p:
        b = await p.chromium.launch()
        ctx = await b.new_context(viewport={'width': 390, 'height': 844}, device_scale_factor=2, has_touch=True, is_mobile=True)
        pg = await ctx.new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file://' + PAGE)
        await pg.wait_for_timeout(400)
        P = Page(pg)
        for name, fn in CASES:
            if FILTER and FILTER not in name:
                continue
            print('[%s]' % name)
            try:
                await fn(P, name)
            except Exception as e:  # a crash in one case should not hide the others
                report(name, 'case ran', False, repr(e)[:300])
        report('page', 'no JavaScript errors', not errs, '; '.join(errs[:3]))
        await b.close()
    if UPDATE:
        merged = dict(golden)
        merged.update(golden_now)
        json.dump(merged, open(EXPECTED, 'w'), indent=1, sort_keys=True)
        print('golden values written to tests/expected.json')
    bad = [r for r in results if not r[2]]
    print('\n%d checks, %d failed' % (len(results), len(bad)))
    for r in bad:
        print('  FAIL [%s] %s  %s' % r[0:2] + (r[3],) if False else '  FAIL [%s] %s  %s' % (r[0], r[1], r[3]))
    sys.exit(1 if bad else 0)


if __name__ == '__main__':
    asyncio.run(main())
