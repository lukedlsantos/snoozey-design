# Client review mode

Every website goes to the client first as a private preview link with a built-in review tool. The client taps "Review this site", approves or asks for a change on each numbered item, and sends back one text with codes you can act on.

It belongs to the coded preview stage, whatever the site ends up on. WordPress, GHL, Framer and Webflow builds still start as a coded preview here; the review happens on that preview, then the approved version moves to the platform.

## The pieces

- `assets/review/review.js` and `review.css`: the tool. Client-agnostic; everything client-specific comes from the config.
- `assets/review/review.config.example.json`: copy it to the project's site folder as `review.config.json`.
- `scripts/review-inject.mjs <dist>`: adds review mode to a built preview folder.
- `scripts/review-check.mjs <url>`: tests the deployed link; `--launch` checks the launch build has none of it.

What the client sees:
- a "Review this site" button, bottom left;
- a numbered box over every item to confirm, drawn in a separate overlay layer, so the page layout never changes. Items inside a fixed or sticky bar (a sticky header) get an outline instead, because a box would slide away from them;
- a side panel (a bottom sheet on phones; tap its top to raise it, "Show me" lowers it). It has three tabs:
  - **This page**: a "This page overall" card, then one card per item, each with Approve / Change this and a note, plus the site-wide items under "Every page";
  - **All pages**: progress per page, grouped, in a suggested order, with a "Next page" link;
  - **Send**: one plain-text summary, with Copy and Open WhatsApp (and Open email if set) buttons.
- Answers stay in that browser (localStorage), so the client can review in several sittings and resend.

**Look.** The review tool is your tool, so it always wears snoozey's look, never the client's brand: a gradient head with the snoozey wordmark, a paper-coloured panel, ink buttons and tabs, the accent colour for open and approved items (soft accent fill when approved), the alert colour for changes, and the brand font served from `/_review/fonts/`. There is no per-client accent setting; the injector warns if a config still has one. The colours come from the brand (see `brands/<brand>/brand.json`) and match `snoozey-docs`; rebuild both together.

Built in, don't remove: `data-lenis-prevent` on the panel (without it Lenis swallows the panel's wheel scrolling, a real bug), 44px+ tap targets, 16px inputs (phones zoom in on smaller ones), the overlay layer, the sticky-bar outline.

## 1. While building: mark what the client must confirm

Put `data-confirm="<what to confirm>"` on every element the client has to check or supply: hero wording, service lists, prices, FAQ answers, anything that is a placeholder, every stand-in photo or logo, and every fact from the brief marked as a guess or a question.
- Put it on the smallest element that holds the thing (the hero copy block, not the whole section).
- The label is our internal name ("Hero wording for the client to approve"). Give it a client-friendly name in the config's `names` ("Top section wording"). The injector lists labels with no friendly name.
- The same label on several pages (contact details in the footer, licence lines) goes in `siteWide`. It becomes one SITE-n item, reviewed once, shown under "Every page".
- Things with no element of their own to mark (the logo in a shared header, a map) can be `extras` in the config, by CSS selector, per page.
- Each page also gets "This page overall" (code -0) automatically.
- Labels must be in the prerendered HTML. A page that only renders in the browser shows no items, and the injector warns about it.
- On editor platforms (WordPress, GHL, Webflow), the review happens on the coded preview, before the platform build. Don't add `data-confirm` to the platform build.

## 2. Before the client first sees a build

1. **Config.** Copy the example to `review.config.json` next to the build. Fill in `site`, `send.to` (who the client sends the reply to), `names`, `siteWide`, short page `code`s and `title`s (HOME, ABOUT, FL, DSCR), `groups` in the order the client should go, and `guide` (one sentence on where to start). Pages not in a group are listed under "Other pages". Use `hideWhileReviewing` for sticky call bars or chat widgets that would cover the button, and `toggleOffset` to lift the button above anything that stays.
   - Use `avoid` (a list of CSS selectors) for anything that comes and goes at the bottom of the screen: a cookie banner, a bar that slides in (`.book-bar.is-on`). While one shows under the button, the button sits 10px above it, steps above any page button it would then cover, and comes back down when it goes. Common cookie banners (a `role="region"` with "cookie" in its label, OneTrust, CookieYes, Cookiebot) and everything in `hideWhileReviewing` are avoided without listing them. Keep `toggleOffset` for bars that never move. Never hide a cookie banner in review mode: it is the visitor's real choice, and hiding it would test a different site.
2. **Build the preview, then inject.** `node <skill>/scripts/review-inject.mjs dist --config review.config.json`. It writes noindex meta on every page, `/_review/`, `robots.txt` blocking everything, a `vercel.json` X-Robots-Tag header (merged into any existing one) and a `_headers` file for Netlify or Cloudflare Pages. Read its printed page codes and counts. Wire it into the project's preview script (for example `"build:review": "node build.mjs && node <path>/review-inject.mjs dist"`) so it can't be forgotten. Never into the launch build.
3. **Deploy the preview.** A separate noindex preview project (Vercel `<client>-preview`, say), never the client's domain. Deploying and redeploying noindex preview/review links is low risk. Agree with your own process whether it needs approval. Real domains, DNS, the client's own hosting and messaging the client always wait for an explicit yes.
4. **Test it headless:** `node <skill>/scripts/review-check.mjs <preview url>`. At desktop 1440 and phone 390 it checks every page: no JS errors, no sideways scroll, page height unchanged with review on, DOM item cards equal to the build's count, noindex meta, the X-Robots-Tag header and robots.txt. Once per width it checks the panel scrolls with the wheel and the page doesn't, answers carry to the next page and reach the Send text, and on phones every panel control is 44px+ and inputs 16px+. At 390x844, a short 390x667, 820x1180 and 1180x820 with touch and no cookie choice stored, it checks at the top, mid-page and the end that the "Review this site" button covers no fixed thing at the bottom (banner, call bar, chat widget) and, once lifted, no page button. A build served from a subfolder (`/round-2/`) is injected with `review-inject.mjs <folder> --base /round-2/` (copy its robots.txt to the site root) and checked with `--config /round-2/_review/config.js`. It prints text only. Add `--shots <dir>` for one screenshot per width when you need to look; don't take more.
5. **Only on "All checks passed"** does the link go in a message for you to send. Write the link and the check result in `HANDOFF.md`.

## 3. The message for the client

You send it, in your own channel; the agent drafts it. Adapt the button wording and channel, keep it short:

> You can also click through the site yourself here: <preview link>
> Tap "Review this site" at the bottom left. Each part to check has a number. Tap Approve or Change this, and add a note if you like. When you're done, open Send, copy the text and paste it here. You can do it in a few sittings; it remembers your answers on that phone or computer.

If the message says where the site lives, say "on a private preview link for now, hidden from Google". Never call a preview "live".

## 4. Reading the client's reply

The reply looks like this:

```
RIVERSIDE PLUMBING SITE REVIEW
Site version: 2026-01-15
Reviewed: 12 items on 3 of 22 pages

[EVERY PAGE]
SITE-1 Phone, email and office: CHANGE
   Use 555 0100, not the old number

[HOMEPAGE  /]
HOME-0 This page overall: APPROVED
HOME-2 Top section wording: CHANGE
   Say "commercial and residential plumbing"
```

- Each code is one item on one page: `HOME-2` is the 2nd numbered item on the homepage; `-0` is "This page overall"; `SITE-n` is a site-wide item, fixed for every page.
- Codes follow page order. If the page's items changed since the client's "Site version", numbers may have shifted, so match on the item name too, not the code alone.
- APPROVED goes in `DECISIONS.md` as the client's approval with the date. CHANGE becomes a task in `TASKS.md` (or an issue). NOTE is a comment without a choice: read it, and ask if it isn't clear.
- When an approved item ships, take its `data-confirm` off, so the next round only shows what's still open. Bump the config's version or let it default to today.
- Answers live only in the client's browser. If they say they lost them (new phone, cleared browser), they start again; nothing is stored on our side.

## 5. Never in the launch build

Review mode is for the preview link only. The launch build:
- runs without `review-inject.mjs`;
- strips `data-confirm` attributes (they are our internal notes, so they shouldn't be in public HTML): `node <skill>/scripts/review-inject.mjs dist --strip`, or leave them out of the production templates;
- has real robots.txt, sitemap and no noindex (except pages meant to stay out of Google).

Check it after launch with `node <skill>/scripts/review-check.mjs <live url> --launch`. It fails if `/_review/` is served, a page loads review mode, a noindex header is sent or robots.txt still blocks everything, and it warns about leftover `data-confirm` or noindex meta.
