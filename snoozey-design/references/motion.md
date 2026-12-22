# Motion

These patterns come from real marketing sites built with React + GSAP, but the rules apply to any stack. On editor platforms (Webflow, Framer, WordPress builders), use their native interactions where they can do the job.

They are taste cues, not effects every client site must have. Prefer the motion tools the project already uses, and measure contrast against this client's real backgrounds; another project's numbers prove nothing here.

Aim for motion that feels premium and calm. What works:
- moving soft glows on dark panels;
- a gradient sweep across key words;
- a manifesto that fills in word by word;
- a scrambled intro line;
- a magnetic lean on buttons;
- a mascot with personality, when it fits the brand;
- the small interface motion in section 9: buttons that press in, a menu that grows out of its button, one pulse on success, links that arrive 30ms apart.

What tends to be turned down:
- a loader that is a gimmick (an alarm clock, say), which reads as "too much";
- a label roll on button hover, which reads as a weird wipe;
- any glow or haze behind text.

## Contents

1. Smooth scroll that shares one clock
2. Scroll reveals
3. Intro loader
4. Sticky scenes instead of pins
5. Page transitions
6. Cursor and hover
7. WebGL and canvas
8. Rules that prevent the usual bugs
9. Small interface motion
10. Reduced motion, no JavaScript and print

## 1. Smooth scroll that shares one clock

Lenis is driven by GSAP's ticker, so ScrollTrigger and Lenis never disagree about where the page is.

```js
import { gsap } from 'gsap';
import { ScrollTrigger } from 'gsap/ScrollTrigger';
import Lenis from 'lenis';
gsap.registerPlugin(ScrollTrigger);

export const prefersReducedMotion = () => matchMedia('(prefers-reduced-motion: reduce)').matches;
let lenis = null;
export function startSmoothScroll() {
  if (lenis || prefersReducedMotion()) return lenis;
  lenis = new Lenis({ lerp: 0.09, wheelMultiplier: 1 });
  lenis.on('scroll', ScrollTrigger.update);
  gsap.ticker.add((time) => lenis?.raf(time * 1000));
  gsap.ticker.lagSmoothing(0);
  return lenis;
}
export function lockScroll(locked) {
  document.documentElement.classList.toggle('scroll-locked', locked);
  if (lenis) locked ? lenis.stop() : lenis.start();
}
```

```css
html.lenis, html.lenis body { height: auto; }
.lenis.lenis-smooth { scroll-behavior: auto !important; }
.lenis.lenis-stopped { overflow: clip; }
html.is-loading, html.scroll-locked { overflow: hidden; }
```

Have one `finishLoading()` that runs once. It removes `is-loading`, unlocks scroll, starts Lenis and calls `ScrollTrigger.refresh()`. Every way into the site must call it: the intro ending, a deep link, reduced motion, or landing on any page other than home.

## 2. Scroll reveals

Mark elements with data attributes and run a single hook per page inside `gsap.context`, reverting it on unmount.

- **`data-split`, masked line reveal for headings.** Split by lines with `mask: 'lines'` and `autoSplit: true`, so the split redoes itself after the fonts swap in. Animate `yPercent: 105 → 0`, `expo.out`, 1.2s, stagger 0.09, trigger at `top 88%`, `once: true`.
  - Give each mask some room, so descenders (g, y, p, commas) and glyph overhang don't get clipped by tight line heights:
    ```js
    const MASK_ROOM = { paddingBottom: '0.12em', marginBottom: '-0.12em', paddingInline: '0.1em', marginInline: '-0.1em' };
    // in onSplit: gsap.set(self.masks, MASK_ROOM)
    ```
- **`data-reveal`, fade up.** Animate `opacity` and `y: 60`. Use `opacity`, not `autoAlpha`: `autoAlpha` sets `visibility: hidden`, which takes the content out of the accessibility tree and the Tab order until it reveals.
- **`data-sweep`, a gradient across a key word, scrubbed with scroll.** The heading carries a `--sweep` variable, so it survives SplitText re-splitting. End the sweep past 0% so the word comes to rest in plain ink.
  ```css
  .sweep {
    background-image: linear-gradient(100deg, currentColor 0%, currentColor 30%, var(--a1) 40%, var(--a2) 50%, var(--a3) 60%, currentColor 70%, currentColor 100%);
    background-size: 300% 100%;
    background-position: var(--sweep, 100%) 0;
    -webkit-background-clip: text; background-clip: text; color: transparent;
  }
  ```
  ```js
  gsap.fromTo(host, { '--sweep': '100%' }, { '--sweep': '-10%', ease: 'none',
    scrollTrigger: { trigger: host, start: 'top 90%', end: 'top 35%', scrub: true } });
  ```
- **Word-by-word fill (the manifesto).** Words start at 0.5 opacity, not lower, and fill to 1 as you scroll. At 0.5 the faded words can still pass contrast (3.25:1 in one real test). Lower values failed the accessibility audit.

## 3. Intro loader

An intro that works well:
1. The hero waits for its fonts, capped at about 2.5s.
2. The hero card draws out from the centre as a thin line.
3. The line thickens into a bar, then rounds into a pill, with one scrambled line of text in it.
4. The pill opens into the full card while the page fades up and the mascot rises in.

It takes about 2s, with no counter or percentage. How it's built:
- Animate one `clip-path: inset(... round r)` on the card from a single state object `{ w, h, r, y }`, rather than resizing elements.
- Hide intro-only elements with `html.is-loading [data-intro] { visibility: hidden; }` so they don't flash before the timeline starts.
- Unlock scroll as soon as the card is open, not when every detail has finished.
- Skip the intro on reduced motion, on deep links (`/#services`), and when the first page loaded isn't home.
- Fonts load without blocking, and `document.fonts.ready` can resolve before they arrive. Wait on the specific faces the hero uses, with a timeout, so the page never hangs blank.

Whether the intro plays on every visit, at the same speed, is a per-project call; ask.

## 4. Sticky scenes instead of pins

For a scroll-into-the-screen scene or a held story section, prefer a CSS `position: sticky` stage inside a tall section, driven by ScrollTrigger progress, over `pin: true`. On one zoom-into-the-screen scene this took scroll CLS from 2.0 to 0.01.

Held scenes follow the same rules:
- Use native sticky intervals only. No wheel interception, no manual scroll locks, no nested scroll areas.
- Hold a scene only if all its states fit the viewport. On small screens, fall back to normal flow.
- A direct control (tab, button, arrow keys) keeps the user's choice until they leave the scene, and focus inside a stage stops automatic changes.
- Preview clones are `inert` and `aria-hidden`, with no duplicate IDs. Only the selected original is exposed.
- Don't stack two motion systems on one element, such as word dimming plus a slide. Remove one when they fight each other.

## 5. Page transitions

A good pair of named transitions, registered with the router:
- **Curtain (the default):** an ink panel carrying the brand mark covers the screen, the route swaps underneath, and the panel lifts.
- **Expand (card to case page):** the clicked card's visual grows to fill the screen, the route swaps, and it settles into the new page's frame (`[data-case-frame]`). The new page skips that frame's own fade-in, so the hand-off is seamless. Keyboard navigation uses the curtain instead.

After any navigation:
- move focus to the new page's h1;
- update the title, description and canonical;
- refresh ScrollTrigger;
- apply the pending scroll (top, a hash, or the restored position on Back).

Modifier clicks (cmd or ctrl) open a new tab normally.

## 6. Cursor and hover

- **Hover only where hover exists.** In Tailwind set `future: { hoverOnlyWhenSupported: true }`, and in custom CSS wrap hover styles in `@media (hover: hover)`. Otherwise a tap leaves a phone stuck in the hover state. Give `:focus-visible` the same look as hover.
- **Cursor label pill** (a small "EXPLORE →" label that follows the pointer). Over `[data-cursor]` elements a small pill with a label replaces the pointer. Use it on fine pointers only. It must resync without a `pointermove`:
  - on `scroll`, re-check `document.elementFromPoint`, because content scrolls out from under a still mouse;
  - on `data-cursor` attribute changes, use a `MutationObserver`.

  Without that, the pill and the hidden cursor got stuck after wheel-scrolling off a card.
- **Pill button hover.** The button warms to the accent colour, its icon chip inverts, and the arrow loops with a slight magnetic lean. Use a single label span, with no duplicated text for a roll effect.
- **Interactive mascot.** Only the painted shape takes clicks or hover, and a scroll must not trigger its hover label (`data-cursor-on-move`).

## 7. WebGL and canvas

- Start WebGL only when the canvas comes within about half a screen of the viewport.
- Don't call `loseContext()` in cleanup. React StrictMode's double mount then leaves the canvas blank.
- Chrome can drop `border-radius` clipping on a GPU-promoted canvas. Round it with `clip-path: inset(0 round var(--card-r))` and animate `--card-r`, not `border-radius`.
- For canvas trails (photo trails behind the cursor):
  - cap the DPR at 1.5;
  - cap the number of stamps (30) and expire them (3.5s);
  - clear the canvas when it's offscreen, the tab is hidden, the page is printing, or motion is reduced;
  - keep pointer listeners passive, so they never block scrolling.
- Reduced motion gets one still frame of the shader or static art.

## 8. Rules that prevent the usual bugs

- **Keep GSAP transforms and CSS animations on different elements.** A mascot built as a stack of wrappers shows the idea: `.orb` (GSAP intro) → `.set` (CSS transition) → `.hop` (keyed boop) → `.body` (float) → the face. Two systems writing `transform` on one element fight.
- **If GSAP sets `opacity` inline, fade other things with `filter: opacity()`** or on a wrapper.
- **Mask overshoot.** For a line rising from behind a mask, start at `yPercent: 130`, not 110: glyphs overflow tight line boxes and peek over the mask.
- **Headers and bars that hide on scroll.** They return shortly after scrolling stops (about 600ms). Focus inside them shows them, and reduced motion makes it instant.
- **Watch for accidental CSS deletions in big diffs.** A commit once silently removed the logo's sway animation.
- **Never call `ScrollTrigger.refresh()` from a plain resize listener.** On a phone or iPad the browser bar shows and hides while you scroll, which changes only the window height. ScrollTrigger already ignores those height-only resizes on touch screens; a refresh of your own undoes that, so every scroll effect re-measures mid-scroll and SplitText re-splits words hidden. On one real site, titles vanished when the client scrolled back up on an iPad. Prefer ScrollTrigger's own refresh handling. If you need your own (to re-fit text, say), skip height-only changes on touch screens:
  ```js
  const coarse = matchMedia('(pointer: coarse)').matches || (navigator.maxTouchPoints > 1 && /Macintosh/.test(navigator.userAgent)); // iPads with a keyboard too
  let lastW = innerWidth, rt = 0;
  addEventListener('resize', () => {
    if (coarse && innerWidth === lastW) return; // only the browser bar moved
    lastW = innerWidth;
    clearTimeout(rt); rt = setTimeout(() => { fitText(); ScrollTrigger.refresh(); }, 120);
  });
  ```
  The same goes for a `ResizeObserver` on anything sized in `vh`: it fires on the bar too.
- **Replay-on-enter effects check where they really are.** A word that hides and plays again from `onEnter`/`onLeave` alone can stay hidden on screen after a refresh or a fast scroll. Work out its state from its position in `onUpdate`, `onToggle` and `onRefresh`: hide it only when it is fully off screen, play it when it is back in view, and show it at once if it is on screen when (re)split.
- **Check on touch.** `scripts/touch-check.mjs` scrolls down and back up with a changing window height and fails on anything that vanished.

## 9. Small interface motion

Sections 1 to 8 cover scroll and story motion. This one covers the small moves on buttons, menus, popovers, lists and forms. The values come from a public list of small-animation tips and were then tested. Treat them as starting values and tune by eye. A project's `DECISIONS.md` wins, and so does the list of approved motion at the top of this file.

**Easing and timing**

| Case | Value |
|---|---|
| Something appears (entrance) | ease-out |
| Something moves from one place to another | ease-in-out, never linear. The demo used 300ms |
| Dropdown or menu opens | 150 to 250 ms |
| Exit | about 20% shorter than the matching entrance |
| List rows | each row starts 30ms after the one before |
| Details inside a card or panel | settle just after the main element, also staggered |

**Scale and origin**

- Buttons scale to 0.97 while pressed: `:active { transform: scale(.97); }`.
- Popovers and menus start at `scale(0.95)` with opacity 0. Starting from `scale(0)` looks like a pop.
- Enter from the trigger and exit to the trigger. Set `transform-origin` to the corner or edge nearest the control that opened it, so a menu under a button grows down from that button and shrinks back into it.
- No bounce on everyday UI. Buttons, panels, menus and settings use a curve with no overshoot. Keep springy motion for a signature moment the project has chosen.

**State changes**

- Pulse to confirm success. Changing the label alone ("Save" to "Saved") is easy to miss, so add one short pulse on the button. One pulse, not a loop.
- Overlap the old and new states. Fade the old one out while the new one comes in. Don't remove one and then add the other.
- Crossfade icons with a little blur. When an icon swaps (menu to close, copy to tick), both fade across with a slight blur and scale.
- Use masks for reveals and colour changes. Wipe the new colour or content in behind `clip-path` or a mask, so the edge travels across the element.
- Keep it the same object. A card that opens into a detail view should be that card growing. In Motion (Framer Motion) that is a shared `layoutId`. Without it, use the View Transitions API with a shared `view-transition-name`, or measure and animate the difference by hand.
- Move on arcs. An object that travels across the screen follows a slight curve, not a straight diagonal.

**Dragging and sliders**

Only where the site has these controls.

- Don't tween while held. While the pointer is down, the handle sits exactly under it. Ease only after release.
- Stretch a moving knob about 12% along its direction of travel, and return it to round when it stops.
- Rubber band past the bounds. Past the limit, the element keeps following the pointer with less and less travel, then springs back on release.

**A tested recipe**

This CSS ran on a test page and held up. Change the class names and keep the values. `--ease` is the project's own ease-out curve.

```css
/* Press. Restate the button's other transitions, or this line removes them. */
.btn { transition: background-color .35s var(--ease), color .35s var(--ease), transform .12s ease-out; }
.btn:active { transform: scale(.97); }

/* Exits 20% shorter. The closed state holds the exit time, the open state holds the entrance time. */
.row__body { transition-duration: .48s; }
.row.is-open .row__body { transition-duration: .6s; }

/* Picture or panel swap. Old and new overlap, and the new one settles in from 0.98. */
.art { opacity: 0; transform: scale(.98); transition: opacity .28s var(--ease), transform .28s var(--ease); }
.art.is-on { opacity: 1; transform: none; transition-duration: .35s; }

/* Success. One pulse on the button, and the message eases in. */
.btn.is-confirmed { animation: confirm-pulse .36s ease-out 1; }
@keyframes confirm-pulse { 0% { transform: scale(1); } 40% { transform: scale(1.035); } 100% { transform: scale(1); } }
.note { animation: note-in .25s ease-out both; }
@keyframes note-in { from { opacity: 0; transform: translateY(6px); } to { opacity: 1; transform: none; } }

/* Menu. Opens in 220ms from 0.95, closes in 180ms, links 30ms apart. */
.menu__links { opacity: 0; visibility: hidden; transform: scale(.95);
  transform-origin: calc(100% - 134px) 0; /* the centre of the menu button, measured */
  transition: opacity .18s var(--ease), transform .18s var(--ease), visibility 0s .18s; }
.menu.is-open .menu__links { opacity: 1; visibility: visible; transform: none;
  transition: opacity .22s var(--ease), transform .22s var(--ease), visibility 0s 0s; }
.menu__links a { opacity: 0; transform: translateY(4px); transition: opacity .2s ease-out, transform .2s ease-out; }
.menu.is-open .menu__links a { opacity: 1; transform: none; }
.menu.is-open .menu__links a:nth-child(1) { transition-delay: .03s; }
.menu.is-open .menu__links a:nth-child(2) { transition-delay: .06s; } /* and so on, 30ms each */
```

```js
// Replay the pulse on every success, not only the first one.
btn.classList.remove('is-confirmed'); void btn.offsetWidth; btn.classList.add('is-confirmed');
```

What the test taught:

- The origin is the centre of the control that opened the menu, not the corner of the panel. Measure the control's position and set `transform-origin` to it. The panel's own corner looked wrong.
- Put the delay only on the open state. Then the links stagger in, and all leave together when the menu closes.
- A pulse of about 3.5% is enough. Larger reads as a bounce.
- Leave the blur off SVG parts. A CSS `filter` on an SVG `<g>` is unreliable in Safari, so a swap of drawn pictures uses opacity and scale only.
- Check it with numbers, then by eye. Read `getComputedStyle` for the pressed scale, the open and closed durations, the origin and each link's delay. Then look at it in a real browser, because numbers can't judge feel.
- Check reduced motion as well. The message must still appear and the menu must still open, with no movement.

All of this is switched off by the reduced-motion rule in section 10. States still change, just without the movement.

## 10. Reduced motion, no JavaScript and print

```css
@media (prefers-reduced-motion: reduce) {
  *, *::before, *::after {
    animation-duration: 0.001ms !important;
    animation-iteration-count: 1 !important;
    transition-duration: 0.001ms !important;
  }
}
```

Under reduced motion:
- skip the intro;
- don't start Lenis;
- render one still frame of any shader;
- open any accordion-style sections, such as a method-steps list.

With JavaScript off, all content is still readable. Use `<noscript>` text where the app renders client-side. On print-heavy pages, print expands every section and choice, then restores the user's selection afterwards.
