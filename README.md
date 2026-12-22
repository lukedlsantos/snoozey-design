# snoozey-design

A Claude Code skill that designs, builds and checks a website the careful way: a sourced brief, references watched in motion, proof from a real browser, and a private review link for the client.

Free, from [snoozey](https://snoozeyai.com). More free skills: [snoozey-skills](https://github.com/lukedlsantos/snoozey-skills).

## Who it is for

Web designers, agencies and freelancers who build client sites with Claude Code and want one repeatable process that catches the usual problems of AI-made sites before the client sees them.

## What it does

- Starts from a written brief where every fact has a source, so no number, testimonial or year in business is invented.
- Captures reference sites in motion (desktop and phone), writes down how each one moves, and has the builder map every section before any code.
- Sets a token system and one signature moment per site, with motion rules for GSAP and Lenis and a list of AI tells to reject.
- Checks the build in headless Chrome at real widths: overflow, console errors, failed requests and measured numbers for a design finish checklist.
- Keeps screenshots cheap: read the text summary first, use contact sheets instead of single shots, shoot only the sections you changed.
- Keeps a checks file with one line per required step and a gate script that refuses a "ready" message while any step has no proof or no recorded OK to skip it.
- Scrolls each page down and back up on iPad and phone sizes with touch on and a changing window height, and catches titles that vanish when the browser bar moves.
- Builds a noindex preview with a built-in review tool, so a client can approve or ask for changes item by item and send back one text with codes (HOME-1, SITE-2).
- Routes the work by platform (custom code, WordPress, Webflow, Shopify, Framer and others), then covers launch checks and handoff notes.

## See it work

What you get when you use it:

- `shots.mjs` opens a local URL at phone and desktop width. It prints a short summary of overflow, missing sections, console errors and failed requests, and writes one contact sheet per width plus a `report.json`.
- `motion-capture.mjs` records a reference site scrolling. You get `scroll.mp4`, scroll sheets, hover and menu sheets and a `motion.json` with the measured timings, for desktop and for phone.
- `finish-check.mjs` prints a JSON summary of the things that can be measured on a page, so the checklist table carries real numbers instead of opinions. Anything it couldn't measure is named, with exit code 2.
- `checks-gate.mjs` prints GATE OPEN or GATE CLOSED with the missing proof for each step.
- `touch-check.mjs` prints "All touch checks passed" or each heading that vanished, with its size and scroll position.
- `review-inject.mjs` turns a built site into a noindex review build. `review-check.mjs` then tests it headless on desktop, phone and iPad sizes (including that the review button never covers a cookie banner or bottom bar) and prints "All checks passed" or the failures.

## Install

Clone the repo and copy the skill folder into Claude Code's skills folder:

```sh
git clone https://github.com/lukedlsantos/snoozey-design.git
cp -R snoozey-design/snoozey-design ~/.claude/skills/
```

To use it in one project only, copy it into `.claude/skills/` inside that project instead. Start a new Claude Code session so the skill is picked up.

The scripts that drive Chrome need a one-time install of their helpers:

```sh
cd ~/.claude/skills/snoozey-design/lib/qa && npm install
```

## Requirements

- Claude Code.
- Node 18 or newer, and a one-time `npm install` in the skill's `lib/qa` folder (puppeteer-core, pngjs, axe-core).
- Google Chrome or Chromium. Set `CHROME_PATH` if it is in an unusual place.
- ffmpeg and Python 3 with Pillow, for `motion-capture.mjs` only (`FFMPEG` points to ffmpeg if it is not on your PATH).
- No API keys.

## Works with other skills

- [snoozey-website-samples](https://github.com/lukedlsantos/snoozey-website-samples): makes the five page styles and the concepts you pick, then hands the chosen one back to this skill to build.
- [snoozey-docs](https://github.com/lukedlsantos/snoozey-docs): gives your delivery documents and decks a consistent look.
- [snoozey-seo](https://github.com/lukedlsantos/snoozey-seo): runs the SEO pre-launch checks on a build before it goes live.

This skill works on its own. The links above are optional partners it mentions.

## Make it yours

Client sites always get the client's own brand, never snoozey's. Only the review tool wears the snoozey look. Its colours and fonts are in `assets/review/review.css` if you want to change them. The starter reference library in `assets/starter-references/` is empty on purpose: copy it once to a folder of your own and it fills up as you use the skill. A brand-free edition for partner agencies is available on request.

## Tests

Two test files: the review build (counts, noindex output, rerun safety, strip mode) and the checks (the gate, plus headless Chrome tests that show finish-check, touch-check and the review button check failing on a page with the bug and passing on one without it). The Chrome tests run once `npm install` has run in `lib/qa`; set `DESIGN_BROWSER=0` to skip them.

```sh
python3 -m unittest discover -s tests -v
```

## More snoozey skills

Website skills:

- [snoozey-website-samples](https://github.com/lukedlsantos/snoozey-website-samples): five page styles, your picks, a local review hub
- [snoozey-quiet-minimal](https://github.com/lukedlsantos/snoozey-quiet-minimal): quiet minimal homepages
- [snoozey-showcase-video](https://github.com/lukedlsantos/snoozey-showcase-video): a cinematic video of a finished site
- [snoozey-seo](https://github.com/lukedlsantos/snoozey-seo): SEO and local SEO checks
- [snoozey-docs](https://github.com/lukedlsantos/snoozey-docs): proposals, one-pagers and decks

Other skills:

- [snoozey-reels](https://github.com/lukedlsantos/snoozey-reels)
- [snoozey-carousel](https://github.com/lukedlsantos/snoozey-carousel)
- [snoozey-captions](https://github.com/lukedlsantos/snoozey-captions)
- [snoozey-gtm](https://github.com/lukedlsantos/snoozey-gtm)
- [snoozey-capcut-editor](https://github.com/lukedlsantos/snoozey-capcut-editor)
- [snoozey-reel-copy](https://github.com/lukedlsantos/snoozey-reel-copy)
- [reanimate-snoozey](https://github.com/lukedlsantos/reanimate-snoozey)
- [snoozey-humanizer](https://github.com/lukedlsantos/snoozey-humanizer)

## Licence

MIT, copyright snoozey. Third-party parts keep their own licences; see [NOTICE.md](NOTICE.md).
