"""Runs the page (build/viewer-test.html) on every exported trial and stores the detected contacts.

    python3 validation/page_eval.py lb trunk fall     # lower back, Original rule
    python3 validation/page_eval.py lb trunk cal      # lower back, Linear formula
    python3 validation/page_eval.py lb trunk benson   # lower back, Benson 2019
    python3 validation/page_eval.py sh leg            # shank (ankle placement)

Writes validation/work/results_<tag>_<rule>.json : {trial file: [[touchdown s, toe-off s], ...]}.
Build the test page first:  python3 build.py --debug --out build/viewer-test.html
"""
import asyncio, json, os, sys
from playwright.async_api import async_playwright

HERE = os.path.dirname(os.path.abspath(__file__))
ROOT = os.path.dirname(HERE)
TR = os.path.join(HERE, 'work', 'trials')
tag, place = sys.argv[1], sys.argv[2]
method = sys.argv[3] if len(sys.argv) > 3 else None
THMODE = os.environ.get('WTV_THMODE')  # 'auto' or 'fixed': lower-back level mode, for testing
OUT = os.path.join(HERE, 'work', 'results_%s_%s%s.json' % (tag, method or place, '_' + THMODE if THMODE else ''))
meta = json.load(open(os.path.join(TR, 'meta.json')))


async def main():
    async with async_playwright() as p:
        b = await p.chromium.launch()
        pg = await (await b.new_context(viewport={'width': 390, 'height': 900})).new_page()
        errs = []
        pg.on('pageerror', lambda e: errs.append(str(e)))
        if THMODE:
            await pg.add_init_script('window.__thMode=%s' % json.dumps(THMODE))
        await pg.goto('file://' + os.path.join(ROOT, 'build', 'viewer-test.html'))
        await pg.wait_for_timeout(400)
        await pg.click('[data-place="%s"]' % place)
        if method:
            await pg.click('[data-method="%s"]' % method)
        res = {}
        for nm in sorted(m for m in meta if m.startswith(tag + '_')):
            async with pg.expect_file_chooser() as fc:
                await pg.click('#open')
            ch = await fc.value
            await ch.set_files(os.path.join(TR, nm))
            await pg.wait_for_function('window.__viewer.state().file==%s' % json.dumps(nm))
            await pg.wait_for_timeout(50)
            if place == 'leg':
                a = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state().an.ankle)')) or []
            else:
                a = json.loads(await pg.evaluate('JSON.stringify(window.__viewer.state().contacts)')) or []
            res[nm] = [[c.get('td'), c.get('to')] for c in a]
        json.dump(res, open(OUT, 'w'))
        print('%d trials -> %s' % (len(res), os.path.relpath(OUT, ROOT)), errs[:3])
        await b.close()

asyncio.run(main())
