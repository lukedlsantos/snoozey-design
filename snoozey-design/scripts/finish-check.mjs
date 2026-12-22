// finish-check.mjs: measure the "Design finish" items that can be measured, so the checklist table
// carries real numbers. Builders run it before reporting; the lead runs it again to verify.
//
//   node <design skill>/scripts/finish-check.mjs http://127.0.0.1:<port>/concepts/<slug>/ [--menu "<toggle selector>"] [--contrast "<sel1>|<sel2>"]
//
// Prints a JSON summary. It measures; it doesn't judge taste. Look at the page too.
// Clicks made while measuring (the press test, the menu) never follow a link: navigation is blocked, and if the
// page leaves anyway it is opened again and the rest is still measured. A part that couldn't be measured is named
// in "notMeasured" and on stderr, and the exit code is 2. Never tick an item whose number is missing.

// Usage guard first, so --help works before the harness is installed.
{
  const a = process.argv.slice(2);
  if (a.includes('--help') || a.includes('-h') || !a[0] || a[0].startsWith('--')) {
    console.log('usage: node finish-check.mjs <url> [--menu "<toggle selector>"] [--contrast "<sel1>|<sel2>"]');
    process.exit(a.includes('--help') || a.includes('-h') ? 0 : 1);
  }
}

const h = await (await import('../lib/qa/load.mjs')).loadHarness();

const argv = process.argv.slice(2);
const url = argv[0];
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i > -1 ? argv[i + 1] : d;
};

const PROBE = `(() => {
  window.__fc = { tweens: [] };
  const wrap = (g) => {
    if (!g || g.__fcWrapped) return g; g.__fcWrapped = true;
    const desc = (t) => { try { const el = typeof t === 'string' ? document.querySelector(t) : (t && (t[0] || t)); if (!el || !el.tagName) return String(t).slice(0,50); return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList?.length ? '.' + [...el.classList].slice(0,2).join('.') : ''); } catch { return '?'; } };
    const log = (m, t, v) => { try { if (window.__fc.tweens.length < 600) window.__fc.tweens.push({ m, target: desc(t), duration: v?.duration, ease: typeof v?.ease === 'string' ? v.ease : (v?.ease ? 'fn' : undefined), stagger: typeof v?.stagger === 'object' ? JSON.stringify(v.stagger) : v?.stagger, scrub: v?.scrollTrigger?.scrub, pin: !!v?.scrollTrigger?.pin, scale: v?.scale }); } catch {} };
    for (const m of ['to','from','fromTo']) { const o = g[m].bind(g); g[m] = (t, a, b) => { log(m, t, m === 'fromTo' ? b : a); return o(t, a, b); }; }
    const tl = g.timeline.bind(g);
    g.timeline = (v) => { const T = tl(v); for (const m of ['to','from','fromTo']) { const o = T[m].bind(T); T[m] = (t, a, b, p) => { log('tl.' + m, t, m === 'fromTo' ? b : a); return o(t, a, b, p); }; } return T; };
    return g;
  };
  let _g; try { Object.defineProperty(window, 'gsap', { configurable: true, get: () => _g, set: (v) => { _g = wrap(v); } }); } catch {}
})();`;

// Stop a click from leaving the page: links and forms keep their own click handlers but not the navigation.
const HOLD = `(() => {
  if (window.__fcHold) return; window.__fcHold = true;
  const stop = (e) => { const a = e.target.closest && e.target.closest('a[href], area[href], button[type="submit"], input[type="submit"], form button:not([type])');
    if (a && !(a.getAttribute('href') || '').startsWith('#')) e.preventDefault(); };
  addEventListener('click', stop, true); addEventListener('auxclick', stop, true);
  addEventListener('submit', (e) => e.preventDefault(), true);
})();`;

async function load(browser, vp, reduced = false) {
  const v = h.VIEWPORTS[vp];
  const page = await browser.newPage();
  const logs = { errors: [], console: [], failed: [] };
  page.on('pageerror', (e) => logs.errors.push(String(e).slice(0, 200)));
  page.on('console', (m) => m.type() === 'error' && logs.console.push(m.text().slice(0, 200)));
  page.on('requestfailed', (r) => logs.failed.push(r.url().slice(-80)));
  page.on('response', (r) => r.status() >= 400 && logs.failed.push(`${r.status()} ${r.url().slice(-80)}`));
  await page.evaluateOnNewDocument(h.KIT);
  await page.evaluateOnNewDocument(PROBE);
  await page.evaluateOnNewDocument(HOLD);
  await page.setViewport({ width: v.width, height: v.height, deviceScaleFactor: 1, isMobile: !!v.mobile, hasTouch: !!v.mobile });
  if (reduced) await page.emulateMediaFeatures([{ name: 'prefers-reduced-motion', value: 'reduce' }]);
  await page.goto(url, { waitUntil: 'load', timeout: 60000 });
  await h.waitReady(page, { maxWait: 8000 }).catch(() => {});
  return { page, logs };
}

// Run one measurement. If it throws, or the page navigated away in spite of HOLD, note it, open the page again
// and carry on, so one broken part never hides the others.
const notMeasured = [];
async function part(name, ctx, fn) {
  await ctx.page.evaluate(() => (window.__fcDoc = 1)).catch(() => {});
  let value;
  try {
    value = await fn(ctx.page);
  } catch (e) {
    notMeasured.push(`${name}: ${String(e.message || e).split('\n')[0].slice(0, 160)}`);
    value = { error: String(e.message || e).split('\n')[0].slice(0, 160) };
  }
  await h.sleep(250);
  const same = !ctx.page.isClosed() && (await ctx.page.evaluate(() => window.__fcDoc === 1).catch(() => false));
  if (!same) {
    if (!value?.error) value = { ...(value || {}), leftThePage: ctx.page.isClosed() ? 'page closed' : ctx.page.url() };
    if (!notMeasured.some((x) => x.startsWith(name + ':'))) notMeasured.push(`${name}: the page navigated to ${ctx.page.isClosed() ? '(closed)' : ctx.page.url()}, so this part may be wrong`);
    await ctx.page.close().catch(() => {});
    Object.assign(ctx, await load(browser, ctx.vp, ctx.reduced));
  }
  return value;
}

// Menu: open and close timings, origin, link stagger.
async function measureMenu(page) {
    const msel = opt('menu', '');
    const found = await page.evaluate((msel) => {
      const vis = (e) => {
        const r = e.getBoundingClientRect();
        return r.width > 8 && r.height > 8 && getComputedStyle(e).visibility !== 'hidden';
      };
      const inView = (e) => { const r = e.getBoundingClientRect(); return r.top >= 0 && r.bottom <= innerHeight; };
      const all = [...document.querySelectorAll('[aria-expanded],[aria-controls]')].filter((e) => vis(e) && inView(e));
      const b = (msel && document.querySelector(msel)) || all.find((e) => /menu|nav/i.test((e.getAttribute('aria-label') || '') + ' ' + e.innerText + ' ' + e.className + ' ' + (e.getAttribute('aria-controls') || ''))) || all[0];
      if (!b) return null;
      b.setAttribute('data-fc-menu', '');
      const r = b.getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, label: b.getAttribute('aria-label') || b.innerText.trim().slice(0, 20), controls: b.getAttribute('aria-controls') };
    }, msel);
    if (!found) return { found: false };
    await page.evaluate(() => (window.__fc.mark = window.__fc.tweens.length));
    await page.mouse.click(found.x, found.y);
    await h.sleep(60);
    const open = await page.evaluate((id) => {
      const p = id && document.getElementById(id);
      const anims = document.getAnimations().filter((a) => a.transitionProperty).map((a) => {
        const t = a.effect?.getTiming?.() || {};
        return `${(a.effect?.target?.className?.toString?.() || a.effect?.target?.tagName || '').slice(0, 30)} ${a.transitionProperty} ${t.duration}ms ${t.easing} delay ${t.delay}`;
      });
      const cs = p && getComputedStyle(p);
      const links = p ? [...p.querySelectorAll('a')].slice(0, 6).map((a) => getComputedStyle(a).transitionDelay) : [];
      return { expanded: document.querySelector('[data-fc-menu]').getAttribute('aria-expanded'), panelTransition: cs && `${cs.transitionProperty} | ${cs.transitionDuration} | ${cs.transitionTimingFunction}`, transformOrigin: cs?.transformOrigin, linkDelays: links, anims: [...new Set(anims)].slice(0, 12), tweens: window.__fc.tweens.slice(window.__fc.mark, window.__fc.mark + 12) };
    }, found.controls);
    await h.sleep(900);
    const trigger = await page.evaluate(() => {
      const r = document.querySelector('[data-fc-menu]').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.evaluate(() => (window.__fc.mark = window.__fc.tweens.length));
    await page.keyboard.press('Escape');
    await h.sleep(60);
    const close = await page.evaluate((id) => {
      const p = id && document.getElementById(id);
      const cs = p && getComputedStyle(p);
      const anims = document.getAnimations().map((a) => {
        const t = a.effect?.getTiming?.() || {};
        return `${(a.effect?.target?.className?.toString?.() || '').slice(0, 30)} ${a.transitionProperty || a.animationName} ${t.duration}ms ${t.easing}`;
      });
      return { expandedAfterEsc: document.querySelector('[data-fc-menu]').getAttribute('aria-expanded'), panelTransition: cs && `${cs.transitionProperty} | ${cs.transitionDuration} | ${cs.transitionTimingFunction}`, anims: [...new Set(anims)].slice(0, 12), tweens: window.__fc.tweens.slice(window.__fc.mark, window.__fc.mark + 12) };
    }, found.controls);
    return { found: true, label: found.label, trigger, open, close };
}

const browser = await h.launch();
const out = { url };

// ---------- desktop: structure, CSS motion inventory, press, menu, contrast
{
  const ctx = { vp: 'desktop', ...(await load(browser, 'desktop')) };
  const logs = ctx.logs;
  out.structure = await part('structure', ctx, (page) => page.evaluate(() => {
    const text = document.body.innerText;
    return {
      h1: document.querySelectorAll('h1').length,
      imgNoAlt: [...document.querySelectorAll('img')].filter((i) => !i.hasAttribute('alt')).length,
      emDash: (text.match(/—/g) || []).length,
      overflowX: document.documentElement.scrollWidth > innerWidth + 1,
      pageHeight: document.documentElement.scrollHeight,
      sections: document.querySelectorAll('section').length,
      externalLoads: [...document.querySelectorAll('script[src],link[rel=stylesheet],img[src]')].map((e) => e.src || e.href).filter((u) => u && !u.startsWith(location.origin) && !u.startsWith('data:')).slice(0, 5),
    };
  }));
  out.css = await part('css', ctx, (page) => page.evaluate(() => {
    const rules = [];
    const walk = (list) => {
      for (const r of list) {
        if (r.cssRules && !r.selectorText) walk(r.cssRules);
        if (r.selectorText) rules.push(r);
      }
    };
    for (const s of document.styleSheets) {
      try {
        walk(s.cssRules);
      } catch {}
    }
    const trans = {};
    const linear = [];
    const bounce = [];
    const active = [];
    const tabular = [];
    for (const r of rules) {
      const st = r.style;
      const t = st.transition || [st.transitionDuration, st.transitionTimingFunction].filter(Boolean).join(' ');
      if (t) trans[t] = (trans[t] || 0) + 1;
      const all = `${st.transition} ${st.transitionTimingFunction} ${st.animation} ${st.animationTimingFunction}`;
      if (/\blinear\b/.test(all) && !/infinite/.test(all)) linear.push(r.selectorText.slice(0, 60) + ' { ' + all.trim().slice(0, 80) + ' }');
      if (/cubic-bezier\([^)]*(1\.[1-9]|-0\.[1-9])/.test(all)) bounce.push(r.selectorText.slice(0, 60) + ': ' + all.trim().slice(0, 80));
      if (/:active/.test(r.selectorText)) active.push({ sel: r.selectorText.slice(0, 80), transform: st.transform || st.scale || st.getPropertyValue('--press') || null });
      if (/tabular-nums/.test(st.fontVariantNumeric || '')) tabular.push(r.selectorText.slice(0, 60));
    }
    return { transitions: Object.entries(trans).sort((a, b) => b[1] - a[1]).slice(0, 25).map(([k, n]) => `${n}× ${k}`), linearNonLoop: linear.slice(0, 12), overshootBezier: bounce.slice(0, 12), activeRules: active.slice(0, 15), tabularNums: tabular.slice(0, 10) };
  }));

  // Press: computed transform on a real button while the mouse is held.
  out.press = await part('press', ctx, async (page) => {
    const sel = await page.evaluate(() => {
      const b = [...document.querySelectorAll('a[class*="btn" i],button:not([aria-expanded]),a[class*="button" i],.cta,a[class*="cta" i]')].find((e) => {
        const r = e.getBoundingClientRect();
        return r.width > 40 && r.height > 20 && r.top > 0 && r.bottom < innerHeight;
      });
      if (!b) return null;
      b.setAttribute('data-fc-press', '');
      return (b.innerText || '').trim().slice(0, 30);
    });
    if (!sel) return { found: false };
    const box = await page.evaluate(() => {
      const r = document.querySelector('[data-fc-press]').getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
    });
    await page.mouse.move(box.x, box.y);
    await h.sleep(350);
    await page.mouse.down();
    await h.sleep(250);
    const held = await page.evaluate(() => {
      const e = document.querySelector('[data-fc-press]');
      const cs = getComputedStyle(e);
      return { transform: cs.transform, scale: cs.scale, transition: `${cs.transitionProperty} | ${cs.transitionDuration} | ${cs.transitionTimingFunction}` };
    });
    await page.mouse.up();
    await h.sleep(150);
    await page.keyboard.press('Escape').catch(() => {});
    return { found: true, button: sel, ...held };
  });

  out.menu = await part('menu', ctx, (page) => measureMenu(page));

  // Contrast of key text on the first screen (real pixels).
  out.contrast = await part('contrast', ctx, async (page) => {
    const res = {};
    await h.jumpTo(page, 0).catch(() => {});
    for (const s of (opt('contrast', 'h1|header a|main p') || '').split('|').filter(Boolean)) {
      try {
        const r = await h.contrast(page, s);
        res[s] = r && { p5: r.p5, median: r.median };
      } catch (e) {
        res[s] = String(e).slice(0, 80);
      }
    }
    return res;
  });

  // Scroll the page once to collect every GSAP tween the page creates.
  out.gsap = await part('gsap', ctx, async (page) => {
  const max = await h.maxScroll(page);
  for (let y = 0; y <= max; y += 500) await h.jumpTo(page, y, { settle: 120, maxWait: 1500 }).catch(() => {});
  return page.evaluate(() => {
    const t = window.__fc.tweens;
    const eases = {};
    const durs = {};
    for (const x of t) {
      eases[x.ease ?? '(default power1.out)'] = (eases[x.ease ?? '(default power1.out)'] || 0) + 1;
      if (x.duration != null) durs[x.duration] = (durs[x.duration] || 0) + 1;
    }
    const st = window.ScrollTrigger?.getAll?.() || [];
    return {
      version: window.gsap?.version || null,
      tweens: t.length,
      eases,
      durations: durs,
      linear: t.filter((x) => /linear|none/.test(x.ease || '') && !x.scrub).slice(0, 8),
      bouncy: t.filter((x) => /back|elastic|bounce/.test(x.ease || '')).slice(0, 8),
      staggers: [...new Set(t.map((x) => x.stagger).filter((s) => s != null))].slice(0, 10),
      scrollTriggers: st.map((s) => ({ trigger: (s.trigger?.className?.toString?.() || s.trigger?.id || '').slice(0, 30), start: s.vars?.start, end: s.vars?.end, scrub: s.vars?.scrub, pin: !!s.vars?.pin })).slice(0, 20),
      lenis: !!(window.lenis || document.documentElement.classList.contains('lenis')),
    };
  });
  });
  out.logs = logs;
  await ctx.page.close();
}

// ---------- phone: overflow and menu works
{
  const ctx = { vp: 'phone', ...(await load(browser, 'phone')) };
  out.phone = (await part('phone overflow', ctx, (page) => page.evaluate(() => ({ overflowX: document.documentElement.scrollWidth > innerWidth + 1, scrollWidth: document.documentElement.scrollWidth })))) || {};
  if (!out.menu?.found) out.menu = { measuredOn: 'phone', ...(await part('menu (phone)', ctx, (page) => measureMenu(page))) };
  const page = ctx.page;
  await page.keyboard.press('Escape').catch(() => {});
  await h.sleep(500);
  const t = await page.evaluate(() => {
    const b = [...document.querySelectorAll('[aria-expanded],[aria-controls]')].find((e) => e.getBoundingClientRect().width > 8 && e.getBoundingClientRect().top >= 0 && e.getBoundingClientRect().bottom <= innerHeight);
    if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2 };
  });
  if (t) {
    out.phone.menuExpanded = await part('menu opens (phone)', ctx, async (p) => {
      await p.mouse.click(t.x, t.y);
      await h.sleep(700);
      return p.evaluate(() => [...document.querySelectorAll('[aria-expanded]')].map((e) => e.getAttribute('aria-expanded')).join(','));
    });
  } else out.phone.menu = 'no [aria-expanded] toggle found';
  out.phone.errors = ctx.logs.errors;
  await ctx.page.close();
}

// ---------- reduced motion: nothing moves, everything visible
const rctx = { vp: 'desktop', reduced: true, ...(await load(browser, 'desktop', true)) };
out.reduced = await part('reduced motion', rctx, async (page) => {
  const max = await h.maxScroll(page);
  const hidden = new Set();
  let running = 0;
  for (let y = 0; y <= max; y += 600) {
    await h.jumpTo(page, y, { settle: 150, maxWait: 1500 }).catch(() => {});
    const r = await page.evaluate(() => {
      const hid = [];
      for (const e of document.querySelectorAll('h1,h2,h3,p,a,img,button,li')) {
        const b = e.getBoundingClientRect();
        if (b.bottom < 0 || b.top > innerHeight || b.width < 2) continue;
        let o = 1;
        for (let n = e; n && n !== document.body; n = n.parentElement) o *= +getComputedStyle(n).opacity;
        if (o < 0.15 && !e.closest('[aria-hidden="true"],[hidden],dialog:not([open])')) hid.push((e.innerText || e.alt || e.tagName).trim().slice(0, 30));
      }
      const run = document.getAnimations().filter((a) => a.playState === 'running' && (a.effect?.getTiming?.().duration || 0) > 0).length;
      return { hid, run };
    });
    r.hid.forEach((x) => hidden.add(x));
    running = Math.max(running, r.run);
  }
  const res = { invisibleText: [...hidden].slice(0, 12), maxRunningCssAnims: running, gsapTweens: await page.evaluate(() => window.__fc.tweens.filter((t) => !(t.duration === 0)).length) };
  return res;
});
await rctx.page.close();

await browser.close();
if (notMeasured.length) out.notMeasured = notMeasured;
console.log(JSON.stringify(out, null, 1));
if (notMeasured.length) {
  console.error(`NOT MEASURED (${notMeasured.length}): ${notMeasured.join('; ')}. Leave those items unticked, or ask before skipping them.`);
  process.exit(2);
}
