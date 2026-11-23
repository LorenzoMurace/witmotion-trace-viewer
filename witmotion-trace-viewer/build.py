#!/usr/bin/env python3
"""Build the single-file page.

Joins src/template.html, src/core.js and src/ui.js, embeds the sample recording, and writes
index.html, which is the whole app: open it in a browser or host it as is.

    python3 build.py                    # normal build -> index.html
    python3 build.py --debug            # keeps the window.__viewer hook used by automated tests
    python3 build.py --debug --out P    # write somewhere else (the tests use build/viewer-test.html)
    python3 build.py test P             # same as --debug --out P (older spelling, kept for scripts)

Never ship a --debug build as index.html: the hook exposes internal state.
"""
import base64, pathlib, re, sys

root = pathlib.Path(__file__).parent
argv = sys.argv[1:]
debug = "--debug" in argv
out = root / "index.html"
if "--out" in argv:
    out = pathlib.Path(argv[argv.index("--out") + 1])
if len(argv) >= 2 and argv[0] == "test":
    debug, out = True, pathlib.Path(argv[1])

template = (root / "src" / "template.html").read_text(encoding="utf-8")
core = (root / "src" / "core.js").read_text(encoding="utf-8")
ui = (root / "src" / "ui.js").read_text(encoding="utf-8")
sample = root / "sample" / "sample-recording.wplay"

if not debug:
    ui = re.sub(r"\n\s*window\.__viewer = .*?\n", "\n", ui)
    core = re.sub(r"\nif \(typeof module.*?\n", "\n", core)

assert "</script>" not in core and "</script>" not in ui

page = (template
        .replace("/*__CORE__*/", core)
        .replace("/*__UI__*/", ui)
        .replace("__SAMPLE_NAME__", sample.name)
        .replace("__SAMPLE_B64__", base64.b64encode(sample.read_bytes()).decode()))

out.parent.mkdir(parents=True, exist_ok=True)
out.write_text(page, encoding="utf-8")
print(f"wrote {out}, {len(page):,} characters")
