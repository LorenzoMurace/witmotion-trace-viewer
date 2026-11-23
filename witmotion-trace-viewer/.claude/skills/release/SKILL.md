---
name: release
description: Build the shipped index.html, check it, commit, push to GitHub and publish on GitHub Pages, and hand the file to the owner. Use this whenever a change is ready for the owner, when he asks for "the latest version", or when setting up hosting.
---

# Release

1. `python3 tests/regression.py` and `node tests/test_core.js` pass (or failures are explained).
2. `python3 build.py` → `index.html`. Check it is not a debug build:
   `grep -c "window.__viewer" index.html` must print 0.
3. Open `index.html` once (`--shots` screenshots, or a browser) and check the version runs.
4. Update `README.md` (user-facing feature list) and `docs/` if behaviour changed.
5. Commit with a message that says what changed for the athlete/coach, and any golden values
   that moved. `data/private/` must never be staged (`git status` should not list it).
6. Push. GitHub Pages: Settings → Pages → Deploy from branch → `main` / root. The page is
   `https://<user>.github.io/<repo>/`. Bluetooth, folder saving and USB need https or file://,
   which Pages provides; on Android, Chrome's menu → “Add to Home screen”.
7. Give the owner the built `index.html` file as well (he asked to always receive the file), with
   2–4 lines on what changed and anything still untested.
