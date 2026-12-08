# Notice and credits

The code and text in this repo are MIT licensed (see LICENSE). It depends on the third-party parts below, each under its own licence.

## Fonts bundled in this repo (`snoozey-design/assets/review/fonts/`)

| Part | Licence | Notes |
| --- | --- | --- |
| Inter Tight, Copyright 2022 The Inter Project Authors (https://github.com/rsms/inter-tight) | SIL Open Font License 1.1 | woff2 subsets. The licence text ships beside the fonts as `OFL-inter-tight.txt`. |
| Geist Mono, Copyright 2024 The Geist Project Authors (https://github.com/vercel/geist-font) | SIL Open Font License 1.1 | woff2 subsets. Licence text: `OFL-geist-mono.txt`. |

The fonts are served from the skill's own folder and never loaded from the internet. Any font you add must come with a licence that lets you ship it.

## Installed by `npm install` in `lib/qa/` (not bundled)

| Package | Licence | Used for |
| --- | --- | --- |
| puppeteer-core | Apache-2.0 | driving Chrome for screenshots, captures and checks |
| pngjs | MIT | composing contact sheets |
| axe-core | MPL-2.0 | optional accessibility scan in the QA helpers |

## Tools the scripts call if present (not bundled)

- Google Chrome or Chromium.
- ffmpeg (LGPL or GPL, depending on the build).
- Python 3 with Pillow (contact sheets).

## Libraries the skill recommends but does not ship

GSAP (including ScrollTrigger and SplitText) and Lenis are referred to in `references/motion.md`. Check their current licences before using them on a client site.
