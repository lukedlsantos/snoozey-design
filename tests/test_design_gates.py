"""The checks gate, finish-check on pages that navigate, the touch scroll probe and the review button that keeps
clear of cookie banners. Browser tests run in headless Chrome once `npm install` has run in the skill's lib/qa
folder (or QA_KIT points to a harness with the same exports) and Chrome is found (set DESIGN_BROWSER=0 to skip). Each new check is shown failing on a page with
the bug and passing on one without it."""
import datetime as dt
import functools
import http.server
import json
import os
from pathlib import Path
import shutil
import subprocess
import tempfile
import threading
import unittest

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import skill  # noqa: E402

SKILL = skill("design")
SCRIPTS = SKILL / "scripts"
NODE = shutil.which("node")
HARNESS_READY = (SKILL / "lib/qa/node_modules/puppeteer-core").exists() or Path(os.environ.get("QA_KIT", "/nonexistent")).exists()
CHROME = os.environ.get("CHROME_PATH") or next((c for c in ("/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
    "/usr/bin/google-chrome", "/usr/bin/chromium", "/usr/bin/chromium-browser") if Path(c).exists()), "")
BROWSER = bool(NODE and HARNESS_READY and CHROME and os.environ.get("DESIGN_BROWSER") != "0")
STEPS = ["brief", "reference-map", "extra-moment", "part-references", "side-by-side", "reviewer",
         "finish-check", "design-finish", "rule-checks"]


def node(*args, timeout=600):
    return subprocess.run([NODE, *map(str, args)], capture_output=True, text=True, timeout=timeout, check=False)


class Server:
    """A quiet static server for a fixture folder, on a free local port."""

    def __init__(self, folder):
        class Quiet(http.server.SimpleHTTPRequestHandler):
            def log_message(self, *a):
                pass

        handler = functools.partial(Quiet, directory=str(folder))
        self.httpd = http.server.ThreadingHTTPServer(("127.0.0.1", 0), handler)
        self.url = f"http://127.0.0.1:{self.httpd.server_address[1]}"
        threading.Thread(target=self.httpd.serve_forever, daemon=True).start()

    def close(self):
        self.httpd.shutdown()
        self.httpd.server_close()


@unittest.skipUnless(NODE, "node not installed")
class ChecksGateTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.root = Path(self.temp.name)
        (self.root / "BRIEF.md").write_text("# Brief\n")
        (self.root / "review/motion").mkdir(parents=True)
        (self.root / "review/motion/scroll-sheet-1.png").write_bytes(b"png")
        (self.root / "review/empty").mkdir()

    def tearDown(self):
        self.temp.cleanup()

    def gate(self, *args):
        return node(SCRIPTS / "checks-gate.mjs", *args, self.root)

    def write(self, lines):
        (self.root / "review/CHECKS.md").write_text("# Checks\n" + "\n".join(lines) + "\n")

    def all_done(self):
        return [f"- {k}: done | BRIEF.md" for k in STEPS]

    def test_no_file_and_a_fresh_file_both_close_the_gate(self):
        res = self.gate()
        self.assertEqual(res.returncode, 1)
        self.assertIn("GATE CLOSED", res.stdout)
        self.assertEqual(self.gate("init").returncode, 0)
        self.assertEqual(self.gate("init").returncode, 1)  # never overwrites
        res = self.gate()
        self.assertEqual(res.returncode, 1)
        for key in STEPS:
            self.assertIn(f"FAIL {key}: blank", res.stdout)

    def test_every_line_proven_opens_the_gate(self):
        lines = self.all_done()
        lines[4] = "- side-by-side: done | review/motion; review/motion/scroll-sheet-1.png"
        self.write(lines)
        res = self.gate()
        self.assertEqual(res.returncode, 0, res.stdout)
        self.assertIn("GATE OPEN: 9 steps proven, 0 skipped", res.stdout)

    def test_unproven_lines_close_the_gate(self):
        future = (dt.datetime.now() + dt.timedelta(days=2)).strftime("%Y-%m-%d %H:%M")
        cases = {
            "- reviewer: done | review/reviewer.md": "proof not found: review/reviewer.md",
            "- reviewer: done | review/empty": "proof is empty",
            "- reviewer: done": "no proof path",
            "- reviewer: done | https://example.com/report": "is a link",
            "- reviewer: done | review/CHECKS.md": "not proof of itself",
            "- reviewer: done | review": "too broad",
            "- reviewer: skipped | no time": "Ask Owner first",
            "- reviewer: skipped | Owner OK'd 2026-13-40 10:00": "Ask Owner first",
            f"- reviewer: skipped | Owner OK'd {future} | lost": "dated in the future",
            "- reviewer: n/a": "starts with",
        }
        for line, why in cases.items():
            with self.subTest(line=line):
                lines = self.all_done()
                lines[5] = line
                self.write(lines)
                res = self.gate()
                self.assertEqual(res.returncode, 1, res.stdout)
                self.assertIn(why, res.stdout)

    def test_proof_must_be_inside_the_project_or_shared_references(self):
        self.write([f"- {k}: done | /etc/hosts" for k in STEPS])
        res = self.gate()
        self.assertEqual(res.returncode, 1, res.stdout)
        self.assertEqual(res.stdout.count("is outside the project"), len(STEPS))
        outside = self.root.parent / f"{self.root.name}-outside.md"
        outside.write_text("x")
        self.addCleanup(outside.unlink)
        lines = self.all_done()
        lines[0] = f"- brief: done | ../{outside.name}"
        self.write(lines)
        res = self.gate()
        self.assertEqual(res.returncode, 1, res.stdout)
        self.assertIn("is outside the project", res.stdout)

    def test_shared_references_above_the_project_count_as_proof(self):
        ws = self.root / "ws"
        project = ws / "clients/acme"
        (project / "review").mkdir(parents=True)
        (project / "BRIEF.md").write_text("x")
        (ws / "references/shots/example.com").mkdir(parents=True)
        (ws / "references/shots/example.com/scroll-sheet-1.png").write_bytes(b"png")
        lines = [f"- {k}: done | BRIEF.md" for k in STEPS]
        lines[1] = "- reference-map: done | ../../references/shots/example.com/scroll-sheet-1.png"
        (project / "review/CHECKS.md").write_text("\n".join(lines) + "\n")
        res = node(SCRIPTS / "checks-gate.mjs", project)
        self.assertEqual(res.returncode, 0, res.stdout)

    def test_missing_doubled_and_unknown_lines_close_the_gate(self):
        lines = self.all_done()
        self.write(lines[:-1] + [lines[0], "- reveiwer: done | BRIEF.md"])
        res = self.gate()
        self.assertEqual(res.returncode, 1)
        for why in ("rule-checks: line is missing", "brief: listed twice", "reveiwer: not a step"):
            self.assertIn(why, res.stdout)

    def test_skip_with_the_owners_ok_passes_and_is_named(self):
        lines = self.all_done()
        lines[2] = "- extra-moment: skipped | Owner OK'd 2026-01-15 14:30 | the site keeps the reference's own moments"
        self.write(lines)
        res = self.gate()
        self.assertEqual(res.returncode, 0, res.stdout)
        self.assertIn("skipped: extra-moment", res.stdout)
        self.assertIn("1 skipped with Owner's OK", res.stdout)

    def test_owner_word_is_taken_literally(self):
        lines = self.all_done()
        lines[2] = "- extra-moment: skipped | A.B (lead) OK'd 2026-01-15 14:30 | lost"
        self.write(lines)
        env = dict(os.environ, CHECKS_OWNER="A.B (lead)")
        ok = subprocess.run([NODE, str(SCRIPTS / "checks-gate.mjs"), str(self.root)], capture_output=True, text=True, env=env)
        self.assertEqual(ok.returncode, 0, ok.stdout)
        lines[2] = "- extra-moment: skipped | AxB (lead) OK'd 2026-01-15 14:30 | lost"  # "." must not match any character
        self.write(lines)
        bad = subprocess.run([NODE, str(SCRIPTS / "checks-gate.mjs"), str(self.root)], capture_output=True, text=True, env=env)
        self.assertEqual(bad.returncode, 1, bad.stdout)

    def test_skill_text_carries_the_rules(self):
        skill = (SKILL / "SKILL.md").read_text()
        for needle in ("checks-gate.mjs", "review/CHECKS.md", "No silent skips", "Builder ticks aren't proof",
                       "Per-part references", "touch-check.mjs"):
            self.assertIn(needle, skill)
        qa = (SKILL / "references/qa.md").read_text()
        for needle in ("1180x820", "820x1180", "390x667", "touch-check.mjs", "See-through"):
            self.assertIn(needle, qa)
        motion = (SKILL / "references/motion.md").read_text()
        self.assertIn("height-only", motion)
        self.assertIn("onRefresh", motion)
        review = (SKILL / "references/client-review.md").read_text()
        self.assertIn("`avoid`", review)
        self.assertIn("--config", review)


# ---------- fixtures ----------

FINISH_PAGE = """<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>Fixture</title>
<style>body{margin:0;font:18px sans-serif}.btn{display:inline-block;padding:14px 22px;background:#123;color:#fff;transition:transform .12s ease-out}
.btn:active{transform:scale(.97)}section{min-height:120vh;padding:40px}</style></head><body>
<header><button aria-expanded="false" aria-controls="m" onclick="this.setAttribute('aria-expanded', this.getAttribute('aria-expanded') !== 'true'); document.getElementById('m').hidden = !document.getElementById('m').hidden">Menu</button>
<nav id="m" hidden><a href="next.html">Next</a></nav></header>
<main><section><h1>Hello</h1><p>Body text</p><a class="btn" href="next.html" %s>Book a call</a></section><section><h2>More</h2></section></main></body></html>"""
NEXT_PAGE = "<!doctype html><html><body><h1>Another page</h1></body></html>"

TOUCH_PAGE = """<!doctype html><html><head><meta name="viewport" content="width=device-width"><title>Touch</title>
<style>body{margin:0;font:18px/1.4 sans-serif}section{min-height:85vh;padding:40px 24px;box-sizing:border-box}
h1,h2{font-size:44px;margin:0 0 16px}[data-reveal]{transition:opacity .25s}.hide{opacity:0}</style></head><body>
<section><h1>Top of the page</h1><p>Scroll down.</p></section>
<section><h2 data-reveal>Workshops</h2><p>One</p></section>
<section><h2 data-reveal>Up next</h2><p>Two</p></section>
<section><h2 data-reveal>Gallery</h2><p>Three</p></section>
<section><h2>The end</h2></section>
<script>
// A stand-in for ScrollTrigger: it only counts refreshes.
var hooks = []; window.ScrollTrigger = { addEventListener: function (n, f) { hooks.push(f); }, refresh: function () { hooks.forEach(function (f) { f(); }); } };
var els = [].slice.call(document.querySelectorAll('[data-reveal]')), FIXED = %s;
var vhAt = innerHeight, lastY = scrollY, lastW = innerWidth;
function update() {
  els.forEach(function (el) {
    var t = el.getBoundingClientRect().top;
    if (FIXED) { if (t < innerHeight * 0.88) el.classList.remove('hide'); }   // checks where it really is
    else if (t + (scrollY - lastY) >= innerHeight * 0.88 && t < innerHeight * 0.88) el.classList.remove('hide');   // enter events only
  });
  lastY = scrollY;
}
els.forEach(function (el) { if (el.getBoundingClientRect().top >= innerHeight * 0.88) el.classList.add('hide'); });
addEventListener('scroll', update, { passive: true });
addEventListener('resize', function () {
  if (FIXED && matchMedia('(pointer: coarse)').matches && innerWidth === lastW) return;   // height-only on touch: ignore
  lastW = innerWidth;
  if (!FIXED) els.forEach(function (el) { el.classList.add('hide'); });   // "refresh": re-arms every reveal
  ScrollTrigger.refresh(); lastY = scrollY; update();
});
</script></body></html>"""

WRAP_PAGE = """<!doctype html><html><head><meta name="viewport" content="width=device-width"><style>
html,body{margin:0;height:100%%;overflow:hidden}#wrap{height:100%%;overflow-y:auto}section{height:90vh;padding:24px}h2{font-size:40px}
.gone{opacity:0}%s</style></head><body><div id="wrap"><section><h1>Top</h1></section>
<section><h2 class="gone">Hidden 1</h2></section><section><h2 class="gone">Hidden 2</h2></section><section><h2>End</h2></section></div></body></html>"""

REVIEW_PAGE = """<!doctype html><html><head><meta name="viewport" content="width=device-width, initial-scale=1"><title>%s | Fixture</title>
<style>body{margin:0;font:17px/1.4 sans-serif}.hero{min-height:100vh;min-height:100svh;display:flex;flex-direction:column;justify-content:flex-end;padding:0 16px 150px;box-sizing:border-box}
.btn{display:inline-block;padding:14px 18px;background:#234;color:#fff;margin:4px 0;width:100%%;box-sizing:border-box;text-align:center}
section{min-height:80vh;padding:24px}
.consent{position:fixed;left:12px;right:12px;bottom:12px;padding:16px;background:#fff;border:1px solid #999;box-shadow:0 4px 20px #0003}
.consent button{min-height:44px;margin-right:8px}</style></head><body>
<main><div class="hero"><h1 data-confirm="Hero wording">%s</h1><a class="btn" href="#book">Book a session</a></div>
<section><h2 data-confirm="Prices">Prices</h2></section><section id="book"><h2>Book</h2></section></main>
<div class="consent" %s>We use cookies. <button type="button" onclick="this.parentNode.hidden = true">Refuse</button><button type="button" onclick="this.parentNode.hidden = true">Accept</button></div>
</body></html>"""


@unittest.skipUnless(BROWSER, "needs node, Chrome and npm install in lib/qa (DESIGN_BROWSER=0 skips)")
class BrowserChecks(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dir = Path(self.temp.name)
        self.server = Server(self.dir)

    def tearDown(self):
        self.server.close()
        self.temp.cleanup()

    # finish-check: a press test on a real link used to navigate away and kill the run
    def finish(self, extra):
        (self.dir / "index.html").write_text(FINISH_PAGE % extra)
        (self.dir / "next.html").write_text(NEXT_PAGE)
        res = node(SCRIPTS / "finish-check.mjs", self.server.url + "/")
        return res, json.loads(res.stdout or "{}")

    def test_finish_check_survives_a_link_button(self):
        res, out = self.finish("")
        self.assertEqual(res.returncode, 0, res.stderr[-800:])
        self.assertNotIn("notMeasured", out)
        self.assertTrue(out["press"]["found"])
        self.assertIn("0.97", out["press"]["transform"])
        self.assertTrue(out["menu"]["found"])
        self.assertEqual(out["structure"]["h1"], 1)
        self.assertIn("invisibleText", out["reduced"])

    def test_finish_check_names_what_it_could_not_measure(self):
        # this page leaves on mousedown, before any click can be blocked: the run carries on and says so
        res, out = self.finish("onmousedown=\"location.href='next.html'\"")
        self.assertEqual(res.returncode, 2, res.stdout[-800:])
        self.assertIn("NOT MEASURED", res.stderr)
        self.assertTrue(any(x.startswith("press:") for x in out["notMeasured"]))
        self.assertTrue(out["menu"]["found"])  # measured on the reopened page
        self.assertIn("invisibleText", out["reduced"])

    # touch-check: titles that vanish when the browser bar moves
    def touch(self, fixed, sizes):
        (self.dir / "index.html").write_text(TOUCH_PAGE % ("true" if fixed else "false"))
        return node(SCRIPTS / "touch-check.mjs", self.server.url + "/", "--vp", sizes)

    def test_touch_check_fails_on_the_ipad_bug(self):
        res = self.touch(False, "1180x820,390x667")
        self.assertEqual(res.returncode, 1, res.stdout)
        self.assertRegex(res.stdout, r"FAIL 1180x820: h2\.hide \"(Workshops|Up next|Gallery)\" is on screen but gone on the way up")
        self.assertRegex(res.stdout, r"FAIL 390x667: h2\.hide ")
        self.assertIn("ScrollTrigger refreshed", res.stdout)

    def test_touch_check_follows_an_inner_scroll_container(self):
        # the body doesn't scroll; #wrap does, and its titles never show: the old script passed this page unchecked
        (self.dir / "index.html").write_text(WRAP_PAGE % "")
        res = node(SCRIPTS / "touch-check.mjs", self.server.url + "/", "--vp", "390x667")
        self.assertEqual(res.returncode, 1, res.stdout)
        self.assertIn("scrolls inside #wrap", res.stdout)
        self.assertRegex(res.stdout, r'FAIL 390x667: h2.gone "Hidden \d" is on screen')

    def test_touch_check_never_passes_a_page_it_could_not_scroll(self):
        (self.dir / "index.html").write_text(WRAP_PAGE % "#wrap{overflow:hidden}")
        res = node(SCRIPTS / "touch-check.mjs", self.server.url + "/", "--vp", "390x667")
        self.assertEqual(res.returncode, 2, res.stdout)
        self.assertIn("NOT CHECKED 390x667", res.stdout)
        self.assertNotIn("All touch checks passed", res.stdout)
        (self.dir / "index.html").write_text("<!doctype html><html><body><h1>One screen</h1></body></html>")
        res = node(SCRIPTS / "touch-check.mjs", self.server.url + "/", "--vp", "390x667")
        self.assertEqual(res.returncode, 0, res.stdout)
        self.assertIn("fits on one screen", res.stdout)

    def test_touch_check_passes_on_the_fixed_page(self):
        res = self.touch(True, "820x1180,390x844")
        self.assertEqual(res.returncode, 0, res.stdout)
        self.assertIn("All touch checks passed.", res.stdout)

    # review-check: the button against a cookie banner, a subfolder build and --config
    def review_build(self, avoid, banner_attr=""):
        site = self.dir / "site"
        for rel, title in (("round-2/index.html", "Home"), ("round-2/about/index.html", "About")):
            (site / rel).parent.mkdir(parents=True, exist_ok=True)
            (site / rel).write_text(REVIEW_PAGE % (title, title, banner_attr))
        cfg = self.dir / "review.config.json"
        cfg.write_text(json.dumps({"site": "Fixture", "avoid": avoid, "names": {"Hero wording": "Top", "Prices": "Prices"},
                                   "pages": {"/round-2/": {"code": "HOME"}}}))
        # the build is served from /round-2/: the injector writes its paths and tags for that subfolder
        res = node(SCRIPTS / "review-inject.mjs", site / "round-2", "--config", cfg, "--base", "/round-2/")
        self.assertEqual(res.returncode, 0, res.stdout + res.stderr)
        self.assertIn('src="/round-2/_review/review.js"', (site / "round-2/about/index.html").read_text())
        self.assertIn('"/round-2/about/"', (site / "round-2/_review/config.js").read_text())
        shutil.copy(site / "round-2/robots.txt", site / "robots.txt")  # robots.txt belongs at the site root
        server = Server(site)
        self.addCleanup(server.close)
        return node(SCRIPTS / "review-check.mjs", server.url + "/round-2/", "--config", "/round-2/_review/config.js")

    def test_review_button_covering_a_banner_fails(self):
        res = self.review_build([])
        self.assertEqual(res.returncode, 1, res.stdout)
        self.assertIn("the review button covers div.consent", res.stdout)
        self.assertIn("390x667", res.stdout)

    def test_review_button_clear_of_banner_and_page_buttons_passes(self):
        res = self.review_build([".consent:not([hidden])"])
        self.assertEqual(res.returncode, 0, res.stdout)
        self.assertIn("All checks passed.", res.stdout)
        self.assertIn("touch sizes 390x844, 390x667, 820x1180, 1180x820", res.stdout)

    def test_cookie_regions_are_avoided_by_default(self):
        res = self.review_build([], 'role="region" aria-label="Cookie consent"')
        self.assertEqual(res.returncode, 0, res.stdout)


if __name__ == "__main__":
    unittest.main()
