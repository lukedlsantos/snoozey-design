#!/usr/bin/env node
// touch-check.mjs: scroll a page like someone on an iPad or phone and find text that vanishes on the way back up.
//
//   node touch-check.mjs <url> [--vp 820x1180,1180x820,390x844,390x667] [--ignore <selector>] [--bar 70]
//
// Why: the browser bar on a touch screen shows and hides while you scroll, which changes only the window
// height. Scroll effects that re-measure on every resize can hide a heading again while it is on screen.
// Checks at fixed sizes never see it. This script scrolls down in steps, changes the height by --bar px at each
// stop (touch on, an iPad or iPhone user agent), then scrolls back up the same way. On the way up it flags every
// heading, [data-split] and [data-reveal] that is on screen but still hidden after its animation had time to
// play: opacity near 0, visibility hidden, or fully clipped by a mask. Hidden on the way down is expected
// (a first reveal), so it isn't flagged. In both directions it also flags text that was showing and goes
// blank at the moment only the height changes, even if it plays back in afterwards.
// Left out: closed menus, dialogs, accordions and tabs, and anything matching --ignore. Use --ignore only for a
// scroll scene that hides its own text on purpose, and say so in the report.
// Text summary only. Exit code 1 when something vanished, 2 when a size couldn't be checked.


const args = process.argv.slice(2);
const opt = (n, f) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : f; };
const url = args.find((a) => /^https?:\/\//.test(a));
const sizes = opt('--vp', '820x1180,1180x820,390x844,390x667').split(',').map((s) => s.trim().match(/^(\d+)x(\d+)$/));
const bar = Number(opt('--bar', 70));
const ignore = opt('--ignore', '');
if (!url || sizes.includes(null) || !(bar > 0)) {
  console.log('usage: node touch-check.mjs <url> [--vp 820x1180,1180x820,390x844,390x667] [--ignore <selector>] [--bar 70]');
  process.exit(args.includes('--help') ? 0 : 2);
}
const h = await (await import('../lib/qa/load.mjs')).loadHarness();

const SAFARI = 'like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.5 Mobile/15E148 Safari/604.1';
const IPAD = `Mozilla/5.0 (iPad; CPU OS 18_5 ${SAFARI}`;
const IPHONE = `Mozilla/5.0 (iPhone; CPU iPhone OS 18_5 ${SAFARI}`;

// Runs in the page: every target that is on screen but can't be seen, with the reason.
const PROBE = (ignoreSel) => {
  const vw = innerWidth, vh = innerHeight;
  const closed = (el) => {
    if (el.closest('dialog:not([open]), [role="dialog"], [inert], [hidden], details:not([open]) > :not(summary), nav, .rv-panel, .rv-layer')) return true;
    if (el.parentElement?.closest('[aria-hidden="true"]')) return true;
    for (let a = el; a && a !== document.body; a = a.parentElement) {
      if (a.id && document.querySelector(`[aria-expanded="false"][aria-controls~="${CSS.escape(a.id)}"], [role="tab"][aria-selected="false"][aria-controls~="${CSS.escape(a.id)}"]`)) return true;
    }
    return false;
  };
  // what the CSS value inset(...) cuts from a box; other clip shapes are left alone
  const inset = (a, r) => {
    const m = getComputedStyle(a).clipPath.match(/^inset\(([^)]*?)(?:\s+round[^)]*)?\)/);
    if (!m) return null;
    const v = m[1].trim().split(/\s+/);
    const [t, ri = t, b = t, l = ri] = v;
    const px = (x, size) => (x.endsWith('%') ? (parseFloat(x) / 100) * size : parseFloat(x) || 0);
    return { top: r.top + px(t, r.height), right: r.right - px(ri, r.width), bottom: r.bottom - px(b, r.height), left: r.left + px(l, r.width) };
  };
  // one piece of text or one picture: null = doesn't count, '' = visible, otherwise why it's hidden
  const state = (rect, from) => {
    let box = { top: rect.top, right: rect.right, bottom: rect.bottom, left: rect.left }, o = 1;
    if (getComputedStyle(from).visibility !== 'visible') return 'visibility hidden';
    for (let a = from; a && a !== document.documentElement; a = a.parentElement) {
      const cs = getComputedStyle(a);
      o *= +cs.opacity;
      const f = cs.filter.match(/opacity\(([\d.]+)\)/);
      if (f) o *= +f[1];
      const r = a.getBoundingClientRect(), cuts = [];
      if (a !== document.body && /hidden|clip|auto|scroll/.test(cs.overflowX + cs.overflowY)) {
        // scrolled sideways out of a carousel or marquee: not a reveal
        if ((rect.left >= r.right || rect.right <= r.left) && a.scrollWidth > a.clientWidth * 1.5) return null;
        cuts.push(r);
      }
      const i = inset(a, r);
      if (i) cuts.push(i);
      for (const c of cuts) box = { top: Math.max(box.top, c.top), right: Math.min(box.right, c.right), bottom: Math.min(box.bottom, c.bottom), left: Math.max(box.left, c.left) };
    }
    if (o < 0.1) return 'opacity ' + o.toFixed(2);
    const seen = Math.max(0, box.right - box.left) * Math.max(0, box.bottom - box.top);
    return seen < rect.width * rect.height * 0.1 ? 'clipped by its mask' : '';
  };
  const out = [], shown = [];
  window.__touchIds = window.__touchIds || new Map();
  for (const el of document.querySelectorAll('h1,h2,h3,h4,h5,h6,[data-split],[data-reveal]')) {
    if ((ignoreSel && el.closest(ignoreSel)) || closed(el)) continue;
    const r = el.getBoundingClientRect();
    if (r.width < 8 || r.height < 8) continue; // display none, screen-reader-only text
    const inY = Math.min(r.bottom, vh) - Math.max(r.top, 0), inX = Math.min(r.right, vw) - Math.max(r.left, 0);
    if (inY < Math.min(r.height * 0.6, vh * 0.4) || inX < r.width * 0.4) continue;
    if (r.top > vh * 0.85) continue; // still coming in at the bottom edge
    const parts = [];
    const walk = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
    for (let n = walk.nextNode(); n && parts.length < 80; n = walk.nextNode()) {
      if (!n.data.trim()) continue;
      const range = document.createRange(); range.selectNodeContents(n);
      const b = range.getBoundingClientRect();
      if (b.width > 2 && b.height > 2) parts.push([b, n.parentElement]);
    }
    for (const m of el.querySelectorAll('img,svg,video,canvas,picture')) { const b = m.getBoundingClientRect(); if (b.width > 2 && b.height > 2) parts.push([b, m]); }
    if (!parts.length) parts.push([r, el]);
    let area = 0, gone = 0; const why = {};
    for (const [b, from] of parts) {
      const s = state(b, from); if (s === null) continue;
      const a = b.width * b.height; area += a;
      if (s) { gone += a; why[s] = (why[s] || 0) + a; }
    }
    if (!area) continue;
    if (!window.__touchIds.has(el)) window.__touchIds.set(el, window.__touchIds.size);
    if (gone < area * 0.8) { shown.push(window.__touchIds.get(el)); continue; }
    let held = false; // inside a pinned or sticky scene, where a fade may follow the scroll on purpose
    for (let a = el; a && a !== document.body; a = a.parentElement) if (a.classList.contains('pin-spacer') || getComputedStyle(a).position === 'sticky') held = true;
    const name = el.tagName.toLowerCase() + (el.id ? '#' + el.id : el.classList.length ? '.' + el.classList[0] : '');
    out.push({ id: window.__touchIds.get(el), held, name, text: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 50), why: Object.entries(why).sort((a, b) => b[1] - a[1])[0][0] });
  }
  return { hidden: out, shown };
};

const scene = (x) => (x.held ? '. It sits in a held scene: if it fades with the scroll on purpose, look at it once and rerun with --ignore' : '');
const browser = await h.launch();
let bad = 0, broken = 0, warns = 0;
console.log(`Touch scroll check: ${url}`);
for (const [, ws, hs] of sizes) {
  const width = +ws, height = +hs, name = `${width}x${height}`;
  const page = await browser.newPage();
  try {
    await page.setUserAgent(Math.min(width, height) >= 700 ? IPAD : IPHONE);
    const view = (dh) => page.setViewport({ width, height: height + dh, deviceScaleFactor: 1, isMobile: true, hasTouch: true });
    await page.evaluateOnNewDocument(h.KIT);
    await view(0);
    const res = await page.goto(url, { waitUntil: 'load', timeout: 60000 });
    if (res && res.status() >= 400) throw new Error(`HTTP ${res.status()}`);
    await h.waitReady(page, { maxWait: 8000 });
    await page.evaluate(() => { window.__touchRefresh = 0; window.ScrollTrigger?.addEventListener?.('refresh', () => window.__touchRefresh++); });

    let tall = false, refreshes = 0, seen = 0;
    const found = new Map(), blinked = new Map();
    const count = () => page.evaluate(() => window.__touchRefresh);
    // What scrolls: the window, or the site's own main scroll container (body fixed, an inner #wrap scrolls).
    const how = await page.evaluate(() => {
      const y0 = scrollY; window.scrollTo(0, y0 + 40);
      const moved = scrollY !== y0; window.scrollTo(0, y0);
      if (moved) return 'window';
      let best = null, area = 0;
      for (const el of document.querySelectorAll('body *')) {
        const cs = getComputedStyle(el);
        if (!/auto|scroll|overlay/.test(cs.overflowY) || el.scrollHeight - el.clientHeight < 3 || el.clientHeight < innerHeight * 0.5) continue;
        const a = el.clientWidth * el.clientHeight;
        if (a > area) { area = a; best = el; }
      }
      if (best) { best.setAttribute('data-touch-scroller', ''); return 'container ' + (best.id ? '#' + best.id : best.tagName.toLowerCase() + (best.classList[0] ? '.' + best.classList[0] : '')); }
      const past = [...document.body.querySelectorAll('*')].some((e) => { const r = e.getBoundingClientRect(); return r.height > 0 && r.bottom > innerHeight + 2; });
      return !past && document.documentElement.scrollHeight <= innerHeight + 2 ? 'fits' : 'stuck';
    });
    if (how === 'stuck') throw new Error("the page is taller than the screen but neither the window nor any container scrolls, so nothing was checked");
    if (how.startsWith('container')) console.log(`  ${name}: the page scrolls inside ${how.slice(10)}, so that is what this check scrolls`);
    if (how === 'fits') console.log(`  ${name}: the page fits on one screen; checked once, no scrolling`);
    const sc = () => document.querySelector('[data-touch-scroller]');
    const scrollY = () => page.evaluate((f) => { const s = eval(f)(); return s ? s.scrollTop : window.scrollY; }, sc.toString());
    const maxScroll = () => page.evaluate((f) => { const s = eval(f)(); return s ? s.scrollHeight - s.clientHeight : document.documentElement.scrollHeight - innerHeight; }, sc.toString());
    const scrollTo = (y) => page.evaluate((f, y) => { const s = eval(f)(); if (s) s.scrollTop = y; else window.scrollTo({ top: y, behavior: 'instant' }); }, sc.toString(), y);
    // scroll in small moves, as a thumb does, with the browser bar changing half way
    const go = async (to) => {
      const from = await scrollY();
      for (let i = 1; i <= 6; i++) {
        await scrollTo(from + ((to - from) * i) / 6);
        await h.sleep(30);
        if (i !== 3) continue;
        const n = await count(), before = new Set((await page.evaluate(PROBE, ignore)).shown);
        tall = !tall; await view(tall ? bar : 0);
        for (let k = 0; k < 3; k++) {
          await h.sleep(90);
          for (const x of (await page.evaluate(PROBE, ignore)).hidden) if (before.has(x.id) && !blinked.has(x.id)) blinked.set(x.id, { ...x, at: await scrollY() });
        }
        refreshes += (await count()) - n;
      }
      await h.sleep(350);
    };
    const step = Math.round(height * 0.45);
    let y = 0, stops = 0;
    for (; stops < 120; stops++) {
      const max = how === 'fits' ? 0 : await maxScroll();
      if (y >= max) break;
      y = Math.min(max, y + step);
      await go(y);
    }
    if (y === 0 && how !== 'fits') throw new Error("the page didn't scroll, so nothing was checked");
    if (stops === 120) throw new Error('page too long: stopped after 120 steps');
    for (;;) {
      let { hidden } = await page.evaluate(PROBE, ignore);
      // give a replaying entrance time to finish before calling it a bug
      for (let i = 0; hidden.length && i < 4; i++) { await h.sleep(500); const ids = new Set(hidden.map((x) => x.id)); hidden = (await page.evaluate(PROBE, ignore)).hidden.filter((x) => ids.has(x.id)); }
      for (const x of hidden) if (!found.has(x.id)) found.set(x.id, { ...x, at: await scrollY() });
      seen++;
      if (y <= 0) break;
      y = Math.max(0, y - step);
      await go(y);
    }
    for (const x of found.values()) console.log(`  FAIL ${name}: ${x.name} "${x.text}" is on screen but gone on the way up (${x.why}, at ${x.at}px)${scene(x)}`);
    for (const x of blinked.values()) if (!found.has(x.id)) console.log(`  FAIL ${name}: ${x.name} "${x.text}" goes blank when the browser bar moves (${x.why}, at ${x.at}px)${scene(x)}`);
    if (refreshes) warns++;
    if (refreshes) console.log(`  ! ${name}: ScrollTrigger refreshed ${refreshes} time(s) when only the height changed. Skip height-only resizes on touch screens (motion.md, section 8)`);
    const total = new Set([...found.keys(), ...blinked.keys()]).size;
    if (!total) console.log(`  ${name}: nothing vanished on the way up (${seen} stops)`);
    bad += total;
  } catch (e) {
    broken++;
    console.log(`  NOT CHECKED ${name}: ${String(e.message || e).slice(0, 200)}`);
  }
  await page.close().catch(() => {});
}
await browser.close();
console.log(broken ? `${broken} size(s) not checked, ${bad} failure(s). Don't report this check as passed.` : bad ? `${bad} failure(s).` : warns ? 'Nothing vanished, but read the ScrollTrigger warning(s) above: that is the usual cause, and fast scrolling on a real iPad can still show it.' : 'All touch checks passed.');
process.exit(broken ? 2 : bad ? 1 : 0);
