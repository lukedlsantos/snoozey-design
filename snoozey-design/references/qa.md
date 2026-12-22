# QA and launch

Judge by what you see, so look first. This is the checklist and the traps, plus the launch plumbing.

## Capture

`scripts/shots.mjs` covers the common case:

```sh
node <skill>/scripts/shots.mjs <url> [--out <dir>] [--vp phone,desktop|all] [--top | --at <selector,...>] [--reduced] [--wait <selector>] [--no-sheet]
```

- **Default:** a full sweep at phone 390 and desktop 1440, one viewport per stop with 15% overlap. Each width is composed into a contact sheet, `sheet__<vp>.png`. Run from a project folder, it saves to `review/<date time> shots`.
- **`--top`:** the first screen only.
- **`--at '#work,footer'`:** only those sections. Use it after a small edit.
- **`--vp all`:** phone, 320, 768 and desktop. Use it for the final round, or when a layout breaks in between.
- **`--reduced`:** emulates reduced motion.
- **`--wait`:** the site's own "ready" selector.
- **Other viewports:** `phone-short` 390×667, `phone-l` 430, `phone-land` 844×390, `tablet` 768, `ipad` 820×1180 and `ipad-land` 1180×820 (both with touch), `laptop` 1366, `desktop-l` 1920, `wide` 2560, or a custom size such as `2048x1100`.
- **Static folders without a dev server:** serve them first with `python3 -m http.server 8000 -d <folder>`. `file://` pages break ES modules.

Read the printed summary first; it's text and costs almost nothing. Then look at the sheets, and open a single shot only where a sheet shows a problem or you need to read small text. Images are the expensive part of every check (see SKILL.md, step 6).

`scripts/touch-check.mjs <url> [--vp 820x1180,1180x820,390x844,390x667] [--ignore <selector>]` scrolls down and back up with touch on and an iPad or iPhone user agent, changing the window height by 70px at every stop as the browser bar does. It fails on any heading, `[data-split]` or `[data-reveal]` that is on screen but still hidden on the way up, or that goes blank the moment only the height changes. It also warns when ScrollTrigger refreshes on a height-only change. Use `--ignore` only for a held scene that fades its own text on purpose, after looking at it, and say so in the report.

`scripts/motion-capture.mjs` records how a page moves (scroll video, frame sheets, hover and menu sheets, measured timings). Use it on references (SKILL.md step 2) and on a finished build for the side-by-side check. `scripts/finish-check.mjs <url> [--menu <toggle>] [--contrast 'sel1|sel2']` prints the measurable "Design finish" numbers as JSON.

For anything else (clicking through a menu, recording a transition, contrast, axe), write a short script on the bundled harness, `lib/qa/harness.mjs` in this skill's folder (run `npm install` in `lib/qa` once). Its header comment documents each helper:

| Helper | What it does |
|---|---|
| `launch`, `open(browser, url, vp, opts)` | Start Chrome and open a page. `opts` include `reducedMotion`, `javaScript: false`, `cpu`, `network` and `headers`. |
| `waitReady`, `jumpTo`, `wheelTo`, `sweepStops` | Wait for the page to settle, then scroll by jumping or with real wheel input. |
| `shot`, `record` | Viewport stills, and frame-by-frame capture of motion. |
| `contrast(page, selector)` | Real-pixel contrast over images and gradients. Report `p5`. |
| `axe(page)` | WCAG A/AA scan of the current state. |
| `tabWalk(page, n)` | Keyboard focus order. |

If the harness can't run on this machine (no Node, no Chrome), use whatever browser tooling is available and report which checks couldn't run.

## Checklist before saying done

- [ ] The project's own build and lint pass.
- [ ] Real screen sizes: 1440x820 and 1440x760 (desktop), 390 (phone), a short phone 390x667, and the iPad both ways, 820x1180 and 1180x820, with touch on. `touch-check.mjs` passes on every page with scroll effects (iPad browser bars change the height while you scroll).
- [ ] Every width: no horizontal overflow and no clipped or overlapping text. The overflow check is in the printed summary. Look at 320 and 768 (`--vp all`) once per round, not after every edit.
- [ ] Hero calls to action sit above the fold on short phones and clear any fixed bar.
- [ ] No console errors, page errors, failed requests or 404s. Third-party failures are listed separately.
- [ ] Navigation, menus, anchors and the main call to action work.
  - Forms in concepts show a preview state and never send.
  - Real forms are tested on a staging or sandbox route, never with a live message as a routine check.
- [ ] Headings and intros don't end on a single word.
- [ ] Contrast is measured, not guessed, wherever text sits on an image, gradient or canvas.
- [ ] See-through display type over a photo grid (outlined or transparent letters): look at 1080 to 1200 wide that the grid's gaps don't show through the letters. A 4px column gap can show as a line through an O.
- [ ] Keyboard: focus is visible on every surface; menus and drawers trap focus and close on Escape; the Tab order makes sense.
- [ ] Headings, labels and alt text are in place.
- [ ] Reduced motion and no-JavaScript: all content is present and readable.
- [ ] Deep links land on their section, and Back restores the position.
- [ ] Platform-native behaviour is checked in the platform's own preview. A code concept passing doesn't verify a CMS theme or checkout.
- [ ] Before a launch or after a big round: Lighthouse on mobile, run several times, reported as the median.

## Design finish

A second pass before showing the work to anyone. It removes the generic "AI-made" look. A choice recorded in the project's `DECISIONS.md` wins over this list. For example, a brand that uses mono labels and pills on purpose keeps them.

**Take away**
- [ ] No filler badges, chips or kickers that carry no information.
- [ ] No labels that repeat what the heading or picture already says.
- [ ] No single italic word in a headline, unless the brand's type system really uses it.
- [ ] Mono type only where it means something: code, data, prices, times.
- [ ] No decoration that does nothing: stray lines, glows, blobs, floating shapes.

**Make it clear**
- [ ] Headlines say something specific to this business. A headline that would fit any competitor's site fails.
- [ ] The real product, service, place or work is shown, not abstract shapes or generic stock.
- [ ] The main feature is the largest thing in its section. Spacing groups related items and separates groups.
- [ ] One main call to action per screen, clearly the strongest button.
- [ ] One accent colour, used for emphasis and actions, never spread everywhere.

**Make it consistent**
- [ ] Everything follows the project's tokens: colours, type scale, spacing, radii. No one-off values.
- [ ] Icons come from one set, at one stroke weight and one size per use.
- [ ] Nested corners fit: inner radius = outer radius − padding. A 24px card with 12px padding holds a 12px inner corner.
- [ ] Text contrast is measured (see below). Grey body text on cream or white fails more often than it looks.
- [ ] Headlines wrap cleanly: balanced lines, no lonely last word, no break inside a name or a number.
- [ ] Alignment is checked by eye. Icons, play triangles, round shapes and big quote marks often need a small nudge to look centred.
- [ ] Numbers that change or sit in columns use tabular figures (`font-variant-numeric: tabular-nums`): prices, stats, counters, timers.

**Make it feel alive**
- [ ] Anything that loads or submits shows a loading state, then a clear success or error state.
- [ ] Motion gives feedback (hover, press, reveal, progress) or carries the signature moment. Remove motion that only decorates.

**Small motion** (the numbers and a tested recipe are in [Motion](motion.md), section 9)
- [ ] Things that appear ease out. Things that move from one place to another ease in and out. Nothing moves at a linear speed.
- [ ] Dropdowns and menus open in 150 to 250 ms. Exits run about 20% shorter than entrances: the closed state holds the exit time, the open state holds the entrance time.
- [ ] Popovers and menus scale up from 0.95, never from 0. They grow out of the control that opened them and close back into it. The origin is the centre of that control, measured, not the corner of the panel.
- [ ] Buttons scale to 0.97 while pressed, in about 120ms. Hover and colour transitions still work after the press rule is added.
- [ ] A success shows one small pulse as well as its label: about 3.5% larger, under 400ms. It plays again on every success, not only the first.
- [ ] No bounce or overshoot on everyday UI: buttons, panels, menus, settings.
- [ ] List rows and menu links enter 30ms apart, and leave together. Small details settle just after the main element.
- [ ] State changes overlap. The old state leaves as the new one arrives, with no empty frame between them. A swapped picture or panel settles in from 0.98.
- [ ] Swapped icons crossfade with a slight blur. They don't snap. No blur on SVG parts, where Safari is unreliable.
- [ ] Reveals and colour changes wipe in behind a mask. They don't just fade.
- [ ] A card that opens into a larger view is the same element growing, not a new one replacing it.
- [ ] Objects that travel across the screen follow a slight arc, not a straight line.
- [ ] Sliders and draggable parts, where the site has them:
  - the handle follows the pointer directly, with no easing while it is held;
  - a moving knob stretches about 12% in the direction of travel;
  - a drag past the limit meets growing resistance, not a hard stop.
- [ ] The small motion is measured, then seen. Pressed scale, open and close times, origin and stagger are read from computed styles. Then look at it in a real browser, because numbers can't judge feel.
- [ ] With reduced motion on, every state still changes and nothing moves.

## Reporting contrast

Measure with `contrast()`, which reads real pixels; axe can't judge text over gradients or WebGL. Report p5 against the target: 4.5:1 for body text, 3:1 for large text and UI.

When text fails, offer in order:
1. a different text colour;
2. a heavier weight;
3. moving the text to a calmer part of the background.

Never a scrim, haze or glow. If the owner keeps it as it is, record "Kept X at N:1 by choice" in `DECISIONS.md`.

## Traps

- **Background tabs pause animation.** Chrome stops `requestAnimationFrame` in background tabs, so screenshots of your real browser stall mid-loader. Use headless Chrome for stills.
- **Intros lock scrolling.** Wait for the unlock before scrolling; `waitReady` does this. A long intro can need 9s or more at 1× DPR.
- **Full-page screenshots lie** about pinned and sticky sections and `100vh` heroes. Sweep viewport by viewport.
- **Smooth scroll.** Use `jumpTo` for stills (Lenis and ScrollTrigger follow a native jump) and `wheelTo` to watch scroll-driven motion.
- **`mailto:` from headless Chrome on a Mac really opens Mail.app.** `open()` guards against it by default; keep that on.
- **Puppeteer's `clip` uses document coordinates.**
- **Exact animation frames:** pause `el.getAnimations({ subtree: true })` and set `currentTime`.
- **`--virtual-time-budget` screenshots freeze intros.** Capture in real time.
- **Protected Vercel previews:** run scripts with `npx vercel env run -- env TARGET=<url> node <script>` from the site folder. A 302 means the token expired. Never print the token.
- **Lighthouse is noisy** while other work runs on the machine. Use several runs and cross-check at pagespeed.web.dev. Previews score low on SEO because they're `noindex`, so measure SEO on a local production build.
- **Don't name a zsh variable `path`.** It clobbers `PATH`.
- **Touch screens change only the height while you scroll.** The browser bar shows and hides. Fixed-size checks never see what that does to scroll effects; `touch-check.mjs` does.
- **A crashed check is not a passed check.** `finish-check.mjs` blocks link clicks and reopens the page if it leaves anyway; what it still couldn't measure comes back as `notMeasured` (exit code 2). Leave those items unticked, or ask the owner.

## Launch plumbing

Work through this before a first launch, on an explicit yes. On editor platforms, use the platform's own settings for each item.

- **One switch for the domain.** Keep a `SITE_URL` in the content module; canonicals, OG URLs, the sitemap and JSON-LD derive from it.
- **Per-page HTML for single-page apps.** Social crawlers don't run JavaScript. A post-build prerender script writes each route with its own title, description, canonical, `og:*` and `twitter:card` tags; JSON-LD on home; `404.html` with `noindex`; `sitemap.xml`; and `robots.txt`.
  - Serve with clean URLs and no catch-all rewrite, so unknown paths return a real 404.
  - The prerendered body is still empty. Offer build-time `renderToString` plus `hydrateRoot` when SEO matters.
- **Share images.** 1200×630, one per page, in the client's brand, around 170 KB each, rendered with puppeteer-core from an HTML template. Re-render when a title changes.
- **Icons.** An SVG tab icon and a 180×180 `apple-touch-icon.png`.
- **Fonts.** Self-host, and preload the hero faces. Anything that measures text waits for its faces, with a 1 to 2.5 s cap.
- **Headers.**
  - Hashed assets: `Cache-Control: public, max-age=31536000, immutable`.
  - Security: `nosniff`, `Referrer-Policy`, `Permissions-Policy` and frame protection.
  - Check them with `curl -sI`.
- **Forms** reach a real inbox through the agreed route, with announced errors. Send one real test only with the owner's OK.
- **Analytics and consent** follow the client's actual requirements.
- **Previews** of concepts are `noindex`. Client review links are built with `review-inject.mjs` and tested with `review-check.mjs` (see `client-review.md`).
- **No review mode at launch.** The launch build has no `/_review/`, no `data-confirm` attributes, no noindex header and an open robots.txt. Run `node <skill>/scripts/review-check.mjs <live url> --launch` after the launch.
- **Anonymity.** If a client must stay anonymous, grep the source, scripts and build output, including the share images.
- **Hosting** follows the client's assignment; don't assume an old project's host, plan or domain. Vercel Hobby is non-commercial only.
- **SEO basics.** Run `snoozey-seo`'s pre-launch check: `site_check.py` and its site basics table (`snoozey-seo/references/site-basics.md`). On a `noindex` preview, the noindex flag is expected; run it again on the live domain after launch.
- **After deploy:** pages return 200 and an unknown path 404, the change is in the shipped bundle, headers are present, share images load, `shots.mjs` is clean, and the deployed commit and numbers are recorded in `HANDOFF.md`.
