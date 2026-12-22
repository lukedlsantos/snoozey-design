---
name: snoozey-design
description: snoozey's way of designing, building and checking a website on any platform. It covers a sourced brief, references studied rendered and in motion, a token system with one signature moment, premium GSAP/Lenis motion, no AI tells or invented facts, platform-native delivery, headless-Chrome proof at real widths, a noindex client review link with a built-in review tool, launch prep and handoff. Use it to build, redesign, restyle or refine a website, landing page or a chosen concept; to add a loader, scroll effects or page transitions; to make a site feel premium or like a reference site you name; to send the client a preview or review link, or read their review codes (HOME-1, SITE-2); or to check and hand one off, even if nobody says "design". For picking between options, snoozey-website-samples makes the concepts first.
---

# snoozey design

A way of designing and building websites that stays out of the way of the client's own brand:
- a sourced brief, so no fact is invented;
- references that are watched in motion, not just looked at;
- a token system and one signature moment per site;
- proof from a real browser at real widths before anyone is shown anything;
- a private review link the client can answer item by item.

Carry over the process and the taste, never snoozey's own look. Every client gets their own brand, palette and signature. Copying your own colours or button style onto a client site would be the same mistake as copying a reference site. snoozey branding belongs on your delivery material (documents, decks, the review tool), not on client websites.

## Working style

- **Review by looking.** Show screenshots, a local server or a preview link, then let the owner decide. Bring pictures, not descriptions of code. Concepts are shown in the project's review hub (`snoozey-website-samples`).
- **Plan together first.** For anything bigger than a tweak, give options with a recommendation and wait for the pick.
- **Take instructions literally.** "Move the headline lower" means only the headline. When a request could cover one element or several, do the narrow one, or ask.
- **A look can beat a rule, knowingly.** If the owner keeps a hero line at 2.5:1 contrast for the cleaner look, measure it, report the number, let them decide, record it in `DECISIONS.md`, and don't raise it again.
- **Approved copy is fixed.** Approved strings stay word for word. They are listed in `BRIEF.md`.
- **No silent skips (hard rule).** If time, cost or a broken tool would cut any step in this skill, stop and ask the owner first, in plain words: which step, why, and what is lost without it. Work around nothing quietly. A tool that crashes is reported as "not run", never as passed. The owner's OK goes on that step's line in `review/CHECKS.md` with the date and time. Why: under deadline, builds get shown as ready with the extra reference, the side-by-side, the reviewer and the finish-check table quietly skipped, and a crashed tool passed over. A written rule alone didn't stop it, so the gate below does.

## The checks gate

Every build, redesign or concept round keeps `review/CHECKS.md` in the project: one line per required step, each `done` with a proof path or `skipped` with the owner's OK.

```sh
node <skill>/scripts/checks-gate.mjs init <project>   # once, at the start of the build
node <skill>/scripts/checks-gate.mjs <project>        # before any "ready" or "done" message
```

- The steps: brief, reference map, extra library moment, per-part references, side-by-side capture, reviewer, finish-check table, Design finish by the lead's own eye, rule checks.
- A line reads `- reviewer: done | review/reviewer.md`, or `- side-by-side: skipped | Owner OK'd 2026-01-15 14:30 | what is lost`. Proof is a file or folder in the project (or the shared references) that exists and isn't empty; a link, a blank, or "skipped" without the owner's OK fails. Set `CHECKS_OWNER` to use another word than "Owner".
- **Only "GATE OPEN" lets you say it's ready.** Paste the gate's last line into the message, and name any skipped step. "GATE CLOSED" means finish the missing steps, or ask about them.
- Fill a line when its step is finished, not all at the end. The gate checks that proof is there, not that it is good; the lead still opens it.
- **A small change** to a built site keeps the file and updates the lines it touches (finish-check, Design finish, rule checks). A small change in a project with no `CHECKS.md` asks the owner once to skip the reference lines, and records that.

## Project files

Each project folder carries a few plain files. The skills read and write them.
- `BRIEF.md`: what the client does, the job of the site, approved copy, and the source of every fact.
- `DECISIONS.md`: choices the owner or client made, dated.
- `TASKS.md`: what is open.
- `HANDOFF.md`: newest entry first; what changed, how to preview it, checks with evidence, open gaps, the next task.
- `review/`: evidence (screenshots, reports). Gitignored, never committed.

A shared `references/` folder (outside any one project) holds the reference library: `websites.md` (sites worth studying, by client type), `motion-notes.md` (how each one moves) and `shots/<host>/` (their captures). These files don't ship filled in: copy the starter set once with `cp -R <skill>/assets/starter-references <your-references-folder>`, and it fills up as you use the kit. `references/qa.md` and `scripts/shots.mjs` are part of this skill and need no copying.

## The flow

1. Brief
2. References: watched in motion, mapped section by section
3. Direction: the proposal comes first, and the owner picks
4. System
5. Build off the references on the right platform, then the side-by-side check
6. Prove it rendered
7. Review, then the checklist recheck, then the owner looks (the review hub for concepts)
8. Share with the client on a noindex review link, then build and launch for real on an explicit yes

Small changes skip straight to 5 to 7. Never skip 6. Every round ends with the checks gate.

### 1. Brief

Read the project's `BRIEF.md`, `DECISIONS.md`, `TASKS.md` and the newest `HANDOFF.md` entry. Each fact in the brief carries its source. Fill gaps only from what the owner said and from the client's real material (their site, socials, documents). Where a fact is missing, write the question, never a plausible guess. Ask only when the gap affects the work.

In code, keep all copy and data in one module (for example `src/content.js`) so facts can be checked and changed in one spot.

Why: on one real site, every number on the first live version had been invented by an earlier pass (+210%, 99.9% uptime, <100ms). Each one had to be traced and replaced.

### 2. References

The reference library is the shared `references/websites.md`. How each one moves is in `references/motion-notes.md`.

**Why this step is strict.** Builds go wrong when builders only have still screenshots. A hero that is a wall of photo columns drifting up and down looks like three photos side by side in a still, so the build makes a static triptych. Stills show layout and colour. They don't show motion, pacing or what is alive on the page.

- **A reference counts as captured only with a motion capture:** `references/shots/<host>/<date>-motion/<desktop|phone>/` holding `scroll.mp4`, `scroll-sheet-*.png`, hover and menu sheets and `motion.json`. Still sheets alone count as missing.
  - Make one with `node <skill>/scripts/motion-capture.mjs <url> <references>/shots/<host>/<date>-motion --vp desktop`, then again with `--vp phone`. Options: `--menu-xy x,y` for a menu with no label, `--timed 15` for a slider page that doesn't scroll. It sends a normal browser user agent, so sites that refuse headless Chrome still load.
  - Then add the site's entry to `references/motion-notes.md`, in the same shape as the others.
  - **Capture only when it's missing** or older than 90 days. Save it in the shared references folder, never in the project, so every project reuses it.
  - **Check the robots file first.** Never capture or fetch a site that blocks AI agents by name (`websites.md` lists them).
- **Read before you build:** the site's entry in `motion-notes.md`, then its scroll sheets. Open `scroll.mp4` only where a sheet leaves the motion unclear (`ffmpeg -i scroll.mp4 -ss <t> -t 2 -vf fps=8,scale=480:-1,tile=4x4 -frames:v 1 out.png`).
- **Write a reference map before any code:** one line per section saying what the reference does there (layout, what moves, timing) and what this build does instead. It goes in the brief or the builder's report.
- **Per-part references.** The page-level reference rarely has the best header, footer, form, FAQ, stats or results block and CTA band. For each of those parts the site has, pick 1 to 3 parts from `references/websites.md` and `references/motion-notes.md` (other library sites, not only the page reference), and write them in the reference map: part, reference, what you take. A part with nothing good in the library says so, with the reason.
- **Build off it, don't copy it.** See "Building off a reference" below.

#### Building off a reference

Aim for the reference's quality, not its identity. The split between the reference's structure, pacing and motion and your own work runs anywhere from 90/10 to 30/70. It depends on how much of the reference actually applies to this client, which you judge section by section. Write the split and the reason in the reference map. The identity is always 100% the client's.

- **Keep what applies:** the section order and pacing, the motion mechanisms with their real timings (from `motion.json`), the density and richness. A sample stripped down just to look different is a worse sample.
- **Change:** palette, type, photos, copy and the signature moment, all from the client's brand and real material.
- **Add:** at least one moment of your own that fits this client, chosen from `references/motion.md` or another library reference.
- **Fix:** anything that breaks the rules below (wheel hijack, timed scenes, shades behind text, chips, bounce). Keep the idea and change that part. That's the "improved".
- **Never:** the reference's images, video, code, fonts, copy, logo or its exact layout with the names swapped. A first version that leans on one reference's layout and button style reads as a copy.
- **Side-by-side check.** When the build is done, capture it with `motion-capture.mjs` too and compare its scroll sheets with the reference's at the same points. A section that came out flatter, emptier or more static than the reference is fixed, or the reason is written down.

### 3. Direction

If a concept was chosen, build that one together with the agreed edits. If the look is still open and the owner wants options, use `snoozey-website-samples`. It first makes a strategy page of five styles (references, elements, fonts, colour scheme), the owner picks, and only those get built. Small updates keep the existing direction.

**Refining a client's current site** treats that site as a reference: capture it in motion and map it like any other.

### 4. System before pages

- **Tokens.** Name colours by role and brand (for example `paper`, `ink`, `mist`, and a named accent family). Also define:
  - a display and h2 scale with `clamp()`;
  - letter-spacing;
  - radii;
  - one ease curve (for example `cubic-bezier(0.16, 1, 0.3, 1)`);
  - a gutter (`max(16px, 5vw)`);
  - a container width.

  On code platforms these live in the Tailwind config and CSS custom properties. On editor platforms they live in the platform's global styles.
- **Type.** Pick a display face with character, chosen for this business rather than out of habit, and set it tight (for example weight 400 at -0.05em, line-height 0.92, with `text-wrap: balance`). Self-host and preload the faces the hero uses. Balance headings so no line ends on a lonely word.
- **One signature moment.** One memorable thing per site: a mascot that follows the cursor, a typographic finale with photo trails, a product that draws itself. Spend the effort there and keep the rest calm.
- **Primitives as components.** Write Tailwind variant classes out literally, because Tailwind purges class names built at runtime.
- **Taste is per project.** One site is built on pill buttons; on another, pills are banned. Record a stated preference in that project's `DECISIONS.md` and its `AGENTS.md`/`CLAUDE.md`, and never carry it to another client unless the owner says so.

### 5. Build on the right platform

Read [platform routing](references/platforms.md) for the project's platform, and keep the existing stack. A static mockup is not a WordPress theme, a Webflow build or a Shopify store. Read the platform's current official docs for steps that change between versions. Listing a platform here doesn't mean you have experience with it.

For a new custom build:
- **Marketing site with real motion:** React + Vite + Tailwind 3 + GSAP (ScrollTrigger, SplitText) + Lenis, prerendered per page.
- **One-page pitch or concept:** hand-written static HTML/CSS/JS.

Read [motion](references/motion.md) before building any loader, scroll reveal, sticky scene, cursor effect or page transition. The short version:
- Lenis runs on GSAP's ticker.
- Headings reveal through masked lines.
- Content waiting to reveal stays in the accessibility tree.
- Never hijack the wheel.
- GSAP transforms and CSS animations go on different elements.
- Reduced motion turns it all off.

#### What gets rejected (AI tells)

- **Invented specifics:** numbers, testimonials, reviews, client names, years in business, certifications. Use real facts, or counts and commitments instead.
  - Label estimates as estimates and keep their inputs in the brief.
  - Keep anonymous clients anonymous everywhere that ships (the page, share images, sitemap and bundle; grep the build output).
- **Fake live widgets:** "All systems operational · 99.9% uptime" chips, or clocks with a made-up status. They are giveaways of an AI-made site.
- **Decorative labels:** badges, tag chips, caveat notes and boxed labels that carry no information.
- **Shades behind text:** scrims, hazes, glows or blurred patches added for contrast. They read as noise. Change the text colour, weight or image placement instead, or report the ratio and let the owner choose.
- **Default AI layouts:** a centred hero over three icon cards, a purple-on-white gradient, emoji icons, a "Trusted by" row with no real logos.
- **Generic finish:** one random italic word in a headline, mono type everywhere, vague headlines, mixed icon sets, mismatched nested corners. The "Design finish" list in [QA and launch](references/qa.md) is the full pass.

Use real, permissioned imagery, or clearly labelled stand-ins.

#### Mark what the client must confirm

While building, put `data-confirm="<what to confirm>"` on every element the client has to check or supply: wording to approve, placeholders, stand-in photos or logos, and every fact the brief marks as a guess or a question. Use the smallest element that holds it. The same label on every page (footer contact details) becomes one site-wide item. These marks drive the client review link in step 8; see [client review](references/client-review.md). The launch build strips them.

### 6. Prove it rendered

Nothing is done until you've seen it rendered, and seeing is the expensive part. Every image an agent opens costs about as much as a page of text, and it stays in the conversation, so it is paid again on every later turn. A build with hundreds of screenshots can burn most of a month's credits. Look at as few images as will actually show the problem.

```sh
node <skill>/scripts/shots.mjs <url> --top                 # first screen, phone + desktop: 2 images
node <skill>/scripts/shots.mjs <url> --at '#pricing,footer'  # only the sections you just changed
node <skill>/scripts/shots.mjs <url>                       # full sweep, composed into 1 sheet per width
```

**Touch screens.** Before anyone else sees a build, run `node <skill>/scripts/touch-check.mjs <url>`. It scrolls down and back up on an iPad (820x1180, 1180x820) and phones (390x844, short 390x667) with touch on, changing the window height as the browser bar does, and fails on any heading or reveal that is on screen but gone. Fixed-size checks never see this: on a real iPad review, titles vanished when the client scrolled back up. A ScrollTrigger warning in its output needs a look too.

`<skill>` is the folder containing this file. `shots.mjs`:
- waits for loaders and intros;
- defaults to phone (390) and desktop (1440); `--vp all` adds 320 and 768;
- composes a full sweep into one contact sheet per width (`sheet__<vp>.png`);
- reports overflow, missing sections, console errors and failed requests in its printed summary and `report.json`;
- saves into the project's `review/`.

How to check without burning credits:
- **Read the printed summary first.** Overflow, errors and failed requests are text, so they need no images.
- **After a small edit,** use `--at` on the changed sections, or `--top` for the hero.
- **Once per round** (before showing the owner, or before the reviewer signs off), run a full sweep and look at the sheets. Open a single `<vp>__<nn>.png` only where a sheet shows a problem or you need to read small text.
- **Use `--vp all`** only for that final round, or when a layout breaks between phone and desktop.
- **Don't re-shoot to confirm a fix you can verify another way.** For example, re-run the overflow check (it's text) instead of looking again.
- **Builders return paths, not images.** The lead and reviewer open only the sheets they need.

The scripts use the bundled QA helpers in `lib/qa` (puppeteer-core with the Chrome already on the machine; run `npm install` in `lib/qa` once). Where Node or Chrome is missing, use whatever browser tooling you have, and say which checks you couldn't run. Never report a check as passed when it wasn't run.

[QA and launch](references/qa.md) has the full checklist, the "Design finish" pass to run before showing the owner, contrast reporting, the headless-Chrome traps and the launch plumbing.

### 7. Review and hand off

- **Evidence** goes in this project's `review/`, which is gitignored and never committed. Reveal what the owner should look at (`open -R <file>` on macOS).
- **Reviewer.** Before delivery, a separate reviewer agent checks the work against the actual brief and evidence, not against the builder's summary. It also puts the build's motion capture beside each reference's and flags any section that lost the reference's motion or richness, or copies it too closely. Resolve its findings, or list them as open.
- **Checklist recheck.** After the review fixes, run [QA and launch](references/qa.md) again: "Checklist before saying done" and "Design finish", with `finish-check.mjs` numbers in a ticked table. An item is dropped only when following it looks worse, with the reason written down. If `finish-check.mjs` exits with code 2 or prints `notMeasured`, those items stay unticked: fix the cause or ask the owner. Then run the checks gate. Only on "GATE OPEN" does the owner see it.
- **`HANDOFF.md`** gets a newest-first entry recording:
  - what changed and the selected direction;
  - the preview command or link;
  - checks with evidence;
  - open gaps;
  - the next task.

  The owner's choices go in `DECISIONS.md`.
- **Commits.** Commit by explicit path, and only when committing is in scope. Other sessions may have half-finished edits in the same folder.

### 8. Share, then ship, only on an explicit yes

**Sharing with the client** comes first, on a review link: a noindex preview build with review mode on, so the client can approve or ask for changes item by item and send back one text with codes. Follow [client review](references/client-review.md):
1. Fill the project's `review.config.json` (friendly names, site-wide items, page codes and order). The tool always wears snoozey's look, not the client's brand.
2. Build the preview, then `node <skill>/scripts/review-inject.mjs dist`. It adds review mode, noindex meta and headers, and a robots.txt that blocks everything.
3. Deploy it to a separate preview project, never the client's domain.
4. Test it headless with `node <skill>/scripts/review-check.mjs <preview url>`: desktop and phone, every page, with no JS errors, no sideways scroll, a panel that scrolls, and DOM card counts equal to the build's. At touch sizes it also checks the "Review this site" button covers no cookie banner, bottom bar or page button. A build served from a subfolder is injected with `--base /<folder>/` and checked with `--config /<folder>/_review/config.js`. Only "All checks passed" goes to the client.
5. Draft the how-to message for the owner to send, from the reference. Read the reply by code and item name.

Deploying and redeploying noindex preview and review links is low risk, and your own process can allow it without a fresh approval. Real domains, DNS, the client's hosting and messages to the client always wait for an explicit yes. A self-contained HTML folder for a meeting is still fine when asked for one.

**Review mode never ships in the launch build.** The launch build runs without the injector, strips `data-confirm` (`review-inject.mjs dist --strip`), and is checked with `review-check.mjs <live url> --launch`.

**The real build and launch** come when the client signs: the chosen design built on the client's platform (step 5), checked again (steps 6 and 7), then launched.

Apart from noindex preview and review links, deploying, publishing, DNS and domain changes, client messages and account changes each wait for a yes, given for this project in the current session. A yes relayed from another session doesn't count. A push to an auto-deploying branch is a deploy.

If other sessions might have uncommitted edits, deploy a clean export of HEAD:

```sh
D=$(mktemp -d) && git archive HEAD | tar -x -C "$D"
```

After the deploy, check the live result and record the deployed commit. Vercel's free Hobby plan is non-commercial only, so client sites go on the client's host, Cloudflare or a paid plan.

## Lead, builders and reviewer

For several independent tasks, the lead hands bounded tasks to builder subagents (the Agent tool in Claude Code, subagents in other tools). Each builder gets:
- its exact scope and writable paths;
- the brief;
- this skill's text or path, because subagents don't inherit loaded skills.

**Each helper starts from nothing and re-reads everything,** so helpers multiply cost.
- **For one or two small tasks,** do them yourself instead of delegating.
- **Models** (defaults; change them if you prefer):
  - Builders run on your strongest model (`model: "opus"` in Claude Code's Agent tool), because they make the design itself.
  - Reviewers run on the same model; they check against the brief and evidence.
  - The lead keeps the session's model for planning, integration and judgement.
- **Brief helpers narrowly:** the files and sections they need, not "read everything".

Separate concept folders can share one checkout. Builders editing shared app files each need their own git worktree, cut from a committed base.

**Builder ticks aren't proof.** A builder's Design finish table and check results are inputs for the lead, not evidence. The lead re-runs `finish-check.mjs`, looks at the sheets and measurements, and fills the final Design finish table and `CHECKS.md` itself. Builders have ticked "no kickers, no stray lines" while every section had an eyebrow kicker and a stray line.

Builders return their changes, real check results, screenshot paths and limits. They never deploy, contact clients, edit `HANDOFF.md` or merge others' work. The lead integrates, verifies and keeps `HANDOFF.md`. If delegation isn't available, do the passes one after another and say so.

## Files

- `references/platforms.md`, `platforms.json`: platform routing and the platform IDs used at intake.
- `references/motion.md`: motion patterns with code.
- `references/qa.md`: the verification checklist, traps and launch plumbing.
- `scripts/shots.mjs`: screenshots at phone and desktop width (first screen, chosen sections, or a full sweep composed into contact sheets).
- `scripts/motion-capture.mjs`: records how a site moves (scroll video, frame sheets, hover and menu sheets, measured timings). Used on references, and on a finished build for the side-by-side check.
- `references/client-review.md`: the client review link: marking items, config, deploy and test, the client how-to message, reading their reply, keeping it out of the launch build.
- `assets/review/`: the review tool (`review.js`, `review.css`) and `review.config.example.json`.
- `scripts/review-inject.mjs`: adds review mode, noindex and robots blocking to a built preview folder, and prints each page's item count; `--strip` removes the marks from a launch build.
- `scripts/review-check.mjs`: tests a review link headless at desktop and phone width; `--launch` checks a launch build has none of it.
- `scripts/checks-gate.mjs`: writes and checks `review/CHECKS.md`; nothing is "ready" until it says GATE OPEN.
- `scripts/touch-check.mjs`: scrolls down and back up with touch and a changing window height (iPad and phones), and fails on text that vanishes.
- `scripts/finish-check.mjs`: measures the "Design finish" items that can be measured (h1, alt text, em dashes, overflow, transitions and easings, press scale, menu timings and origin, stagger, GSAP eases), so the checklist table carries real numbers. Its clicks never leave the page; anything it couldn't measure is listed under `notMeasured` with exit code 2.
- `lib/qa/`: the bundled headless-Chrome helpers the scripts use (`npm install` once).
