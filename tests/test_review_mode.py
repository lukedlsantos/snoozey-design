import json
from pathlib import Path
import shutil
import subprocess
import tempfile
import unittest

import sys
sys.path.insert(0, str(Path(__file__).resolve().parent))
from helpers import skill

SKILL = skill("design")
INJECT = SKILL / "scripts/review-inject.mjs"
NODE = shutil.which("node")

HOME = """<!doctype html><html><head><title>Home | Example</title><meta name="robots" content="index, follow"></head><body>
<header style="position:sticky;top:0"><a class="logo" data-confirm="Contact details">Call 555</a></header>
<h1>Example</h1><div data-confirm="Hero wording">Hi</div><div data-confirm='Hero wording'>Again</div>
<footer data-confirm="Contact details">555</footer></body></html>"""
ABOUT = """<!doctype html><html><head><title>About</title></head><body><h1>About us</h1>
<p data-confirm="Owner&#39;s own words">x</p><footer data-confirm="Contact details">555</footer></body></html>"""


@unittest.skipUnless(NODE, "node not installed")
class ReviewModeTests(unittest.TestCase):
    def setUp(self):
        self.temp = tempfile.TemporaryDirectory()
        self.dist = Path(self.temp.name) / "dist"
        (self.dist / "about").mkdir(parents=True)
        (self.dist / "index.html").write_text(HOME)
        (self.dist / "about/index.html").write_text(ABOUT)
        (self.dist / "404.html").write_text("<html><body>Not found</body></html>")
        self.config = Path(self.temp.name) / "review.config.json"
        self.config.write_text(json.dumps({
            "site": "Example",
            "names": {"Hero wording": "Top section wording"},
            "siteWide": [{"label": "Contact details", "name": "Phone and email"}],
            "pages": {"/": {"code": "HOME", "extras": [{"sel": ".logo", "name": "The logo"}]}},
            "groups": [{"name": "Start here", "pages": ["/"]}],
        }))

    def tearDown(self):
        self.temp.cleanup()

    def run_inject(self, *extra):
        return subprocess.run([NODE, str(INJECT), str(self.dist), *extra], capture_output=True, text=True, check=False)

    def review_config(self):
        text = (self.dist / "_review/config.js").read_text()
        return json.loads(text.split("=", 1)[1].strip().rstrip(";"))

    def test_inject_counts_noindex_and_is_safe_to_rerun(self):
        res = self.run_inject("--config", str(self.config))
        self.assertEqual(res.returncode, 0, res.stderr)
        cfg = self.review_config()
        pages = {p["path"]: p for p in cfg["pages"]}
        self.assertEqual(sorted(pages), ["/", "/about/"])  # 404 skipped
        # home: overall + 1 extra + 2 hero marks (site-wide contact details not counted per page)
        self.assertEqual(pages["/"]["count"], 4)
        self.assertEqual(pages["/about/"]["count"], 2)
        self.assertEqual(pages["/about/"]["code"], "ABOUT")
        self.assertEqual([g["name"] for g in cfg["groups"]], ["Start here", "Other pages"])
        self.assertEqual(cfg["siteWide"][0]["name"], "Phone and email")
        home = (self.dist / "index.html").read_text()
        self.assertIn('content="noindex, nofollow"', home)
        self.assertNotIn("index, follow", home)
        self.assertIn("/_review/review.js", home)
        self.assertEqual((self.dist / "robots.txt").read_text(), "User-agent: *\nDisallow: /\n")
        vercel = json.loads((self.dist / "vercel.json").read_text())
        self.assertEqual(vercel["headers"][0]["headers"][0]["value"], "noindex, nofollow")
        self.assertIn("X-Robots-Tag: noindex", (self.dist / "_headers").read_text())
        for name in ("review.js", "review.css", "fonts/inter-tight-latin-600-v5.3.0.woff2"):
            self.assertTrue((self.dist / "_review" / name).is_file())
        self.assertIn("no friendly name", res.stdout)  # "Owner's own words" has no friendly name
        again = self.run_inject("--config", str(self.config))
        self.assertEqual(again.returncode, 0, again.stderr)
        self.assertEqual((self.dist / "index.html").read_text().count("/_review/review.js"), 1)
        self.assertEqual(len(json.loads((self.dist / "vercel.json").read_text())["headers"]), 1)

    def test_review_tool_wears_the_brand_look(self):
        cfg = json.loads(self.config.read_text())
        cfg["accent"] = "#b26b00"
        self.config.write_text(json.dumps(cfg))
        res = self.run_inject("--config", str(self.config), "--dry")
        self.assertIn("accent is ignored", res.stdout)
        self.assertFalse((self.dist / "_review").exists())
        css = (SKILL / "assets/review/review.css").read_text().lower()
        colors = {"paper": "#f5f2f6", "ink": "#1b1830", "accent": "#7d6bea", "accent_soft": "#bcaef7", "highlight": "#ffd27d", "alert": "#f76b8a", "sky_from": "#ab9ef3", "sky_mid": "#f0a8cf", "sky_to": "#ffbf86"}
        for key in ("paper", "ink", "accent", "accent_soft", "highlight", "alert", "sky_from", "sky_mid", "sky_to"):
            self.assertIn(colors[key].lower(), css, key)
        for off_brand in ("#b26b00", "#2b59c3", "#25d366", "#1f7a4d", "#c0392b"):
            self.assertNotIn(off_brand, css)
        self.assertNotIn("{{", css)
        self.assertNotIn("http", css.replace("https://", "").split("*/", 1)[1])  # fonts are local
        for weight in (400, 500, 600):
            self.assertTrue((SKILL / f"assets/review/fonts/inter-tight-latin-{weight}-v5.3.0.woff2").is_file())
        self.assertIn('class="rv-mark"', (SKILL / "assets/review/review.js").read_text())
        self.assertIn("snoo", (SKILL / "assets/review/review.js").read_text())  # the brand wordmark is filled in

    def test_strip_cleans_launch_build_and_refuses_review_build(self):
        res = self.run_inject("--strip")
        self.assertEqual(res.returncode, 0, res.stderr)
        self.assertNotIn("data-confirm", (self.dist / "index.html").read_text())
        self.run_inject("--config", str(self.config))
        self.assertEqual(self.run_inject("--strip").returncode, 1)

    def test_skill_documents_review_mode_rules(self):
        skill_md = (SKILL / "SKILL.md").read_text()
        ref = (SKILL / "references/client-review.md").read_text()
        self.assertIn("data-confirm", skill_md)
        self.assertIn("never ships in the launch build", skill_md)
        for needle in ("data-lenis-prevent", "44px", "16px", "review-check.mjs", "Site version", "--launch"):
            self.assertIn(needle, ref)
        js = (SKILL / "assets/review/review.js").read_text()
        self.assertIn("data-lenis-prevent", js)
        self.assertIn("SITE_REVIEW", js)


if __name__ == "__main__":
    unittest.main()
