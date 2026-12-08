# Motion notes

How each reference site moves, so a builder reads a paragraph instead of watching a video. One entry per site, added after its motion capture is saved in `shots/<host>/<date>-motion/`. This file starts empty and fills up as you use the kit.

Copy this block for each site:

## example.com

- **Captured:** YYYY-MM-DD, `shots/example.com/YYYY-MM-DD-motion/` (desktop and phone)
- **Libraries:** what `motion.json` found (for example GSAP, Lenis, none)
- **Loader / first screen:** what plays on load, how long it takes
- **Scroll:** what moves while scrolling, how it is timed (scrubbed or triggered), and the easing
- **Hover and press:** what changes, duration, easing
- **Menu:** how it opens and closes, on phone and on desktop
- **Steal the mechanism, not the layout:** the one effect worth learning from, in a sentence
- **Avoid:** anything that would feel wrong for most clients
