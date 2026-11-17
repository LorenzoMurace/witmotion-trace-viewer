#!/usr/bin/env python3
"""Runs the page on one recording in every relevant setting and prints its results.

    python3 .claude/skills/analyse-recording/scripts/page_report.py FILE [--mass KG] [--window A B]

Needs the debug build: python3 build.py --debug --out build/viewer-test.html
Prints steps (lower back: Original / Linear formula / Benson; ankle; thigh), jumps, and bar
(squat, snatch, leg press, any lift). Read only the parts that match what the recording is.
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

ROOT = os.path.abspath(os.path.join(os.path.dirname(__file__), '..', '..', '..', '..'))
a = sys.argv[1:]
F = os.path.abspath(a[0])
MASS = a[a.index('--mass') + 1] if '--mass' in a else ''
WIN = (float(a[a.index('--window') + 1]), float(a[a.index('--window') + 2])) if '--window' in a else None
ms = lambda x: None if x is None else round(x * 1000)


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
        errs = []; pg.on('pageerror', lambda e: errs.append(str(e)))
        await pg.goto('file://' + os.path.join(ROOT, 'build', 'viewer-test.html')); await pg.wait_for_timeout(400)
        async with pg.expect_file_chooser() as fc: await pg.click('#open')
        await (await fc.value).set_files(F)
        await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(os.path.basename(F))); await pg.wait_for_timeout(300)
        if WIN: await pg.evaluate('window.__viewer.set(%f,%f)' % WIN); await pg.wait_for_timeout(200)
        st = lambda: pg.evaluate('JSON.stringify(window.__viewer.state())')
        async def click(s): await pg.click(s); await pg.wait_for_timeout(150)
        s = json.loads(await st()); print('file %s: %d samples at %s Hz, %.1f s, %d dropouts' % (s['file'], s['N'], s['fs'], s['dur'], s['gaps']))
        print('velocity info:', s['vel'])
        await click('[data-mode="steps"]'); await click('[data-place="trunk"]')
        for m in ('fall', 'cal', 'benson'):
            await click('[data-method="%s"]' % m); s = json.loads(await st())
            rows = s['an']['rows'] or []
            print('lower back %-6s contact ms %s' % (m, [ms(r['contact']) for r in rows]))
        print('           interval ms %s  (threshold %s g)' % ([ms(r['interval']) for r in rows], s['an']['thr']))
        await click('[data-method="fall"]'); await click('[data-place="leg"]'); s = json.loads(await st())
        print('ankle      contact ms %s' % [None if c.get('to') is None else ms(c['to'] - c['td']) for c in (s['an']['ankle'] or [])])
        await click('[data-place="thigh"]'); s = json.loads(await st())
        cyc = [c for c in (s['an']['thigh'] or []) if c.get('ok')]
        print('thigh      cycles %d, times ms %s, ranges deg %s' % (len(cyc), [ms(c['time']) for c in cyc], [round(c['rom']) for c in cyc]))
        await click('[data-place="trunk"]'); await click('[data-mode="jumps"]'); s = json.loads(await st())
        print('jumps      [flight, contact] ms %s' % s['an']['jumps'])
        await click('[data-mode="bar"]')
        for lift in ('squat', 'snatch', 'lpss', 'up'):
            await click('[data-lift="%s"]' % lift)
            if MASS: await pg.fill('#barLoad', MASS); await pg.wait_for_timeout(150)
            bar = json.loads(await st())['an']['bar']
            keep = ('t0', 't1', 'mean', 'peak', 'rom', 'depth', 'off', 'height', 'drop', 'catchH', 'finishH', 'push', 'v', 'vAir', 'air', 'Fpk', 'fpk')
            print('bar %-6s %d found%s' % (lift, len(bar['reps']), (' | axis share %.2f, incline %s, rotation %.0f deg/s' % (bar['lpss']['share'], bar['lpss']['incline'] and round(bar['lpss']['incline']), bar['lpss']['rot'])) if lift == 'lpss' and bar.get('lpss') else ''))
            for r in bar['reps']:
                print('     ', {k: round(v, 3) for k, v in r.items() if k in keep and isinstance(v, (int, float))})
        print('page errors:', errs or 'none')
        await b.close()

asyncio.run(main())
