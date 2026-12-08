// motion-capture.mjs: record how a reference site MOVES, once, so every project can reuse it.
// Stills show layout and colour; this records scroll, hover and menu motion plus measured timings.
//
//   node <design skill>/scripts/motion-capture.mjs <url> <outDir> [--vp desktop|phone] [--menu "<selector>"]
//        [--hover "<sel1>|<sel2>"] [--max 70] [--scroll-x 20]
//
// Writes to <outDir>/<vp>/:
//   scroll.mp4          the whole page scrolled at reading speed (real timing)
//   scroll-sheet-N.png  frames picked every ~half screen of scroll, labelled with time and scroll position
//   hover-sheet.png     each hovered element: before, during, after
//   menu-sheet.png      menu opening and closing
//   motion.json         libraries found, measured transitions (duration, easing, delay) per hovered
//                       element, CSS/WAAPI animations seen while scrolling, menu animation timings
// Needs ffmpeg (on PATH, or set FFMPEG), Python 3 with Pillow, and the bundled QA harness (run `npm install` in
// ../lib/qa once). Sends a normal browser user agent, so sites that answer headless Chrome with 403 still load.

import fs from 'node:fs';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
// Usage guard first, so --help works before the harness is installed.
{
  const a = process.argv.slice(2);
  if (a.includes('--help') || a.includes('-h') || !a[0] || !a[1] || a[0].startsWith('--')) {
    console.log('usage: node motion-capture.mjs <url> <outDir> [--vp desktop|phone] [--menu "<selector>"] [--hover "<sel1>|<sel2>"] [--max 70] [--scroll-x 20]');
    process.exit(a.includes('--help') || a.includes('-h') ? 0 : 1);
  }
}
const h = await (await import('../lib/qa/load.mjs')).loadHarness();
const FFMPEG = process.env.FFMPEG || 'ffmpeg';

const argv = process.argv.slice(2);
const url = argv[0];
const root = path.resolve(argv[1]);
const opt = (k, d) => {
  const i = argv.indexOf(`--${k}`);
  return i > -1 ? argv[i + 1] : d;
};
const vp = opt('vp', 'desktop');
const MAX = +opt('max', 70) * 1000;
const TIMED = +opt('timed', 0) * 1000; // slider pages that don't scroll: keep wheeling for this long
const VIRTUAL_BUDGET = +opt('virtual', 30) * 1000; // when the scroll position never moves, wheel this long before giving up
const out = path.join(root, vp);
fs.mkdirSync(out, { recursive: true });
const tmp = fs.mkdtempSync(path.join(out, '.frames-'));

// Probe: hook GSAP if the site exposes it, so tween durations and eases are recorded.
const PROBE = `(() => {
  window.__mc = { tweens: [], anims: {} };
  const wrap = (g) => {
    if (!g || g.__mcWrapped) return g;
    g.__mcWrapped = true;
    const desc = (t) => { try { const el = typeof t === 'string' ? document.querySelector(t) : (t && (t[0] || t)); if (!el || !el.tagName) return String(t).slice(0,60); return el.tagName.toLowerCase() + (el.id ? '#' + el.id : '') + (el.classList?.length ? '.' + [...el.classList].slice(0,2).join('.') : ''); } catch { return '?'; } };
    for (const m of ['to','from','fromTo']) {
      const orig = g[m].bind(g);
      g[m] = (t, a, b) => { const v = m === 'fromTo' ? b : a; try { if (window.__mc.tweens.length < 400) window.__mc.tweens.push({ m, target: desc(t), duration: v?.duration, ease: v?.ease, stagger: typeof v?.stagger === 'object' ? JSON.stringify(v.stagger) : v?.stagger, delay: v?.delay, scrub: v?.scrollTrigger?.scrub, pin: !!v?.scrollTrigger?.pin, props: Object.keys(v||{}).filter(k=>!['duration','ease','stagger','delay','scrollTrigger','onComplete','onUpdate','onStart'].includes(k)).slice(0,8).join(',') }); } catch {} return orig(t, a, b); };
    }
    return g;
  };
  let _g; try { Object.defineProperty(window, 'gsap', { configurable: true, get: () => _g, set: (v) => { _g = wrap(v); } }); } catch {}
})();`;

const browser = await h.launch();
const bp = await browser.newPage();
await bp.close();
const { page, logs, status } = await (async () => {
  // open() with the probe injected first
  const v = h.VIEWPORTS[vp];
  const page = await browser.newPage();
  const logs = { errors: [] };
  page.on('pageerror', (e) => logs.errors.push(String(e).slice(0, 200)));
  await page.evaluateOnNewDocument(h.KIT);
  await page.evaluateOnNewDocument(PROBE);
  await page.setUserAgent(
    v.mobile
      ? 'Mozilla/5.0 (iPhone; CPU iPhone OS 18_0 like Mac OS X) AppleWebKit/605.1.15 (KHTML, like Gecko) Version/18.0 Mobile/15E148 Safari/604.1'
      : 'Mozilla/5.0 (Macintosh; Intel Mac OS X 10_15_7) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
  );
  await page.setViewport({ width: v.width, height: v.height, deviceScaleFactor: 1, isMobile: !!v.mobile, hasTouch: !!v.mobile });
  const res = await page.goto(url, { waitUntil: 'load', timeout: 90000 });
  await h.waitReady(page, { maxWait: 15000 }).catch(() => {});
  return { page, logs, status: res?.status() };
})();
let consent = await h.dismissConsent(page).catch(() => ({}));
if (!consent?.clicked)
  consent = await page.evaluate(() => {
    // Custom banners without cookie/consent class names: any visible "Accept all" style button.
    const b = [...document.querySelectorAll('button,a,[role="button"]')].find((e) => {
      const t = (e.innerText || '').trim();
      const r = e.getBoundingClientRect();
      return /^(accept( all)?( cookies)?|allow all|agree|got it|ok)$/i.test(t) && r.width > 0 && r.height > 0;
    });
    if (b) b.click();
    return { clicked: b ? b.innerText.trim() : null, fallback: true };
  });
await h.sleep(800);
const W = page.viewport().width;
const H = page.viewport().height;

// Screencast helper: frames to disk with real timestamps.
async function recordTo(dir, action, { tail = 600, maxWidth = Math.min(W, 1200) } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  const client = await page.createCDPSession();
  const frames = [];
  client.on('Page.screencastFrame', ({ data, metadata, sessionId }) => {
    frames.push({ data, ts: metadata.timestamp });
    client.send('Page.screencastFrameAck', { sessionId }).catch(() => {});
  });
  await client.send('Page.startScreencast', { format: 'jpeg', quality: 70, maxWidth, maxHeight: Math.round((maxWidth * H) / W), everyNthFrame: 1 });
  const marks = await action();
  await h.sleep(tail);
  await client.send('Page.stopScreencast');
  await client.detach();
  const base = frames[0]?.ts ?? 0;
  const list = frames.map((f, i) => {
    const file = path.join(dir, `${String(i + 1).padStart(5, '0')}.jpg`);
    fs.writeFileSync(file, Buffer.from(f.data, 'base64'));
    return { file, t: f.ts - base, abs: f.ts };
  });
  return { list, marks };
}

function toVideo(list, file) {
  if (list.length < 2) return null;
  const txt = list
    .map((f, i) => `file '${f.file}'\nduration ${Math.max(0.001, (list[i + 1]?.t ?? f.t + 0.04) - f.t).toFixed(3)}`)
    .join('\n');
  const cat = file + '.txt';
  fs.writeFileSync(cat, txt + `\nfile '${list.at(-1).file}'\n`);
  execFileSync(FFMPEG, ['-y', '-loglevel', 'error', '-f', 'concat', '-safe', '0', '-i', cat, '-vsync', 'vfr', '-pix_fmt', 'yuv420p', '-vf', 'scale=trunc(iw/2)*2:trunc(ih/2)*2', '-c:v', 'libx264', '-crf', '30', '-preset', 'veryfast', file]);
  fs.unlinkSync(cat);
  return file;
}

// Contact sheet with PIL (labels: time and note).
function sheet(items, file, { cols = 4, width = 360, title = '' } = {}) {
  if (!items.length) return null;
  const spec = path.join(path.dirname(file), '.sheet.json');
  fs.writeFileSync(spec, JSON.stringify({ items, cols, width, title, out: file }));
  execFileSync('python3', [
    '-c',
    `
import json,sys
from PIL import Image,ImageDraw,ImageFont
s=json.load(open(sys.argv[1]))
try: f=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial.ttf',13); fb=ImageFont.truetype('/System/Library/Fonts/Supplemental/Arial Bold.ttf',15)
except Exception: f=fb=ImageFont.load_default()
ims=[Image.open(i['file']).convert('RGB') for i in s['items']]
w=s['width']; hh=int(ims[0].height*w/ims[0].width); cols=s['cols']; rows=(len(ims)+cols-1)//cols; lab=20; top=28 if s['title'] else 0
sh=Image.new('RGB',(cols*(w+6)+6, top+rows*(hh+lab+6)+6),(240,238,234)); d=ImageDraw.Draw(sh)
if s['title']: d.text((8,6),s['title'],fill=(20,20,20),font=fb)
for k,(im,it) in enumerate(zip(ims,s['items'])):
  x=6+(k%cols)*(w+6); y=top+6+(k//cols)*(hh+lab+6)
  sh.paste(im.resize((w,hh)),(x,y)); d.text((x+2,y+hh+3),it['label'][:60],fill=(20,20,20),font=f)
sh.save(s['out'],optimize=True)
`,
    spec,
  ]);
  fs.unlinkSync(spec);
  return file;
}

// Where are we? window scroll plus the biggest inner scroller (sites like lamalama scroll a div).
const pos = () =>
  page.evaluate(() => {
    let y = window.scrollY;
    let max = document.documentElement.scrollHeight - innerHeight;
    for (const el of document.querySelectorAll('body *')) {
      if (el.scrollHeight > el.clientHeight + 200 && el.clientHeight > innerHeight * 0.6) {
        const o = getComputedStyle(el).overflowY;
        if (o === 'auto' || o === 'scroll') {
          if (el.scrollHeight - el.clientHeight > max) {
            y = el.scrollTop;
            max = el.scrollHeight - el.clientHeight;
          }
        }
      }
    }
    const st = window.ScrollTrigger?.getAll?.() || [];
    return { y: Math.round(y), max: Math.round(max), stCount: st.length };
  });

// Sample running CSS/WAAPI animations (GSAP inline tweens don't show here; the probe catches those).
const sampleAnims = () =>
  page.evaluate(() => {
    for (const a of document.getAnimations()) {
      const t = a.effect?.target;
      const timing = a.effect?.getTiming?.() || {};
      const key =
        (t?.tagName?.toLowerCase() || '?') +
        (t?.classList?.length ? '.' + [...t.classList].slice(0, 2).join('.') : '') +
        ' ' +
        (a.transitionProperty || a.animationName || a.constructor.name);
      window.__mc.anims[key] = { type: a.constructor.name, prop: a.transitionProperty || a.animationName || '', duration: timing.duration, easing: timing.easing, delay: timing.delay, iterations: timing.iterations };
    }
  });

// ---------- 1. scroll the whole page at reading speed
const sx = +opt('scroll-x', 20);
await page.mouse.move(sx, Math.round(H / 2));
const scroll = await recordTo(path.join(tmp, 'scroll'), async () => {
  const marks = [];
  const t0 = Date.now();
  let last = -1;
  let stillSince = Date.now();
  let sinceView = 0;
  while (Date.now() - t0 < MAX) {
    if (vp === 'phone') await page.mouse.wheel({ deltaY: 60 });
    else await page.mouse.wheel({ deltaY: 80 });
    sinceView += vp === 'phone' ? 60 : 80;
    await h.sleep(45);
    if (sinceView >= H * 0.8) {
      sinceView = 0;
      await h.sleep(1300); // let reveals and scrubbed scenes catch up, like a person reading
    }
    const p = await pos();
    marks.push({ abs: Date.now() / 1000, y: p.y, max: p.max });
    if (marks.length % 6 === 0) await sampleAnims().catch(() => {});
    if (Math.abs(p.y - last) > 1) {
      last = p.y;
      stillSince = Date.now();
    } else if (!TIMED && Date.now() - stillSince > 2600) {
      // Never moved: a loader may hold the page, or the site moves content with transforms
      // (virtual scroll) so no scroll position ever changes. Keep wheeling on a time budget.
      const elapsed = Date.now() - t0;
      if (last <= 0 && elapsed < VIRTUAL_BUDGET) continue;
      break;
    }
    if (TIMED && Date.now() - t0 > TIMED) break;
    if (TIMED && sinceView === 0) await h.sleep(800);
  }
  return marks;
}, { tail: 300 });
const video = toVideo(scroll.list, path.join(out, 'scroll.mp4'));

// Scroll sheets: one frame per ~half screen of travel (using the timing of each scroll mark).
{
  const L = scroll.list;
  const firstAbs = L[0]?.abs ?? 0;
  const wallToFrame = (absWall) => {
    // screencast timestamps are wall-clock seconds; marks are Date.now()/1000
    let best = L[0];
    for (const f of L) if (Math.abs(f.abs - absWall) < Math.abs(best.abs - absWall)) best = f;
    return best;
  };
  const picks = [];
  let nextY = 0;
  for (const m of scroll.marks) {
    if (m.y >= nextY) {
      const f = wallToFrame(m.abs + 0.35);
      picks.push({ file: f.file, label: `${f.t.toFixed(1)}s  y=${m.y}/${m.max}` });
      nextY = m.y + H * 0.5;
    }
  }
  // Virtual-scroll pages, loaders and sliders: the position barely moved, so pick frames by time instead.
  const travel = Math.max(0, ...scroll.marks.map((m) => m.y));
  if (picks.length < 4 && L.length > 1) {
    picks.length = 0;
    const n = Math.min(16, L.length);
    for (let k = 0; k < n; k++) {
      const f = L[Math.min(L.length - 1, Math.floor((k * (L.length - 1)) / Math.max(1, n - 1)))];
      picks.push({ file: f.file, label: `${f.t.toFixed(1)}s  by time (y moved ${travel}px)` });
    }
  }
  if (!picks.length && L.length) picks.push({ file: L[0].file, label: '0s' });
  const per = 16;
  for (let i = 0; i < picks.length; i += per)
    sheet(picks.slice(i, i + per), path.join(out, `scroll-sheet-${i / per + 1}.png`), {
      cols: vp === 'phone' ? 8 : 4,
      width: vp === 'phone' ? 180 : 340,
      title: `${url} · ${vp} · scroll ${i / per + 1}`,
    });
  void firstAbs;
}

// ---------- 2. hover the elements worth studying (desktop only)
const hovers = [];
if (vp !== 'phone') try {
  await h.jumpTo(page, 0).catch(() => {});
  const sels = opt('hover', '')
    .split('|')
    .filter(Boolean);
  // Auto-pick: things with a real transition that react to pointer: nav links, buttons, cards with images.
  const auto = await page.evaluate((sels) => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      const cs = getComputedStyle(el);
      return r.width > 20 && r.height > 12 && cs.visibility !== 'hidden' && cs.display !== 'none' && +cs.opacity > 0.05;
    };
    const has = (el) => [el, ...el.querySelectorAll('*')].slice(0, 40).some((e) => parseFloat(getComputedStyle(e).transitionDuration) > 0);
    let cands = [];
    for (const s of sels) document.querySelectorAll(s).forEach((e) => cands.push(e));
    if (!cands.length) {
      const pick = (q, n) => [...document.querySelectorAll(q)].filter((e) => vis(e) && has(e)).slice(0, n);
      cands = [...pick('header a, nav a', 2), ...pick('a[class*="btn" i], button:not([aria-label*="menu" i]), a[class*="button" i]', 2), ...pick('a:has(img), [class*="card" i]:has(img)', 4)];
    }
    cands = [...new Set(cands)].slice(0, 8);
    return cands.map((el, i) => {
      el.setAttribute('data-mc-hover', i);
      return i;
    });
  }, sels);
  for (const i of auto) {
    const sel = `[data-mc-hover="${i}"]`;
    const ok = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      if (!el) return false;
      el.scrollIntoView({ block: 'center' });
      return true;
    }, sel);
    if (!ok) continue;
    await h.sleep(900);
    const box = await page.evaluate((sel) => {
      const r = document.querySelector(sel).getBoundingClientRect();
      return { x: r.x + r.width / 2, y: r.y + r.height / 2, w: r.width, h: r.height };
    }, sel);
    if (box.y < 0 || box.y > H) continue;
    const info = await page.evaluate((sel) => {
      const el = document.querySelector(sel);
      const d = (e) => e.tagName.toLowerCase() + (e.classList.length ? '.' + [...e.classList].slice(0, 2).join('.') : '');
      const tr = [el, ...el.querySelectorAll('*')]
        .slice(0, 60)
        .map((e) => {
          const cs = getComputedStyle(e);
          return parseFloat(cs.transitionDuration) > 0 ? { el: d(e), property: cs.transitionProperty, duration: cs.transitionDuration, easing: cs.transitionTimingFunction, delay: cs.transitionDelay } : null;
        })
        .filter(Boolean)
        .slice(0, 8);
      return { el: d(el), text: (el.innerText || el.getAttribute('aria-label') || '').trim().slice(0, 40), transitions: tr };
    }, sel);
    await page.mouse.move(Math.max(2, box.x - box.w), box.y);
    const rec = await recordTo(
      path.join(tmp, `hover-${i}`),
      async () => {
        await h.sleep(150);
        await page.mouse.move(box.x, box.y, { steps: 8 });
        await h.sleep(500);
        await page.evaluate(() => {
          for (const a of document.getAnimations()) {
            const t = a.effect?.getTiming?.() || {};
            ((window.__mc ||= { anims: {} }).hoverAnims ||= []).push({ prop: a.transitionProperty || a.animationName, duration: t.duration, easing: t.easing, delay: t.delay, target: a.effect?.target?.className?.toString?.().slice(0, 40) });
          }
        });
        await page.mouse.move(box.x + 30, box.y + 10, { steps: 6 });
        await h.sleep(500);
        await page.mouse.move(Math.max(2, box.x - box.w), box.y - box.h, { steps: 6 });
        return [];
      },
      { tail: 500 },
    );
    const n = rec.list.length;
    const at = (frac) => rec.list[Math.min(n - 1, Math.floor(n * frac))];
    hovers.push({ ...info, frames: [at(0), at(0.3), at(0.5), at(0.95)].filter(Boolean).map((f, k) => ({ file: f.file, label: `${info.text || info.el} · ${['before', 'entering', 'held', 'left'][k]} ${f.t.toFixed(2)}s` })) });
  }
  if (hovers.length) sheet(hovers.flatMap((x) => x.frames), path.join(out, 'hover-sheet.png'), { cols: 4, width: 340, title: `${url} · hover` });
} catch (e) {
  // The page navigated or broke while hovering: keep what was recorded, reload, carry on.
  hovers.push({ error: String(e).slice(0, 160), frames: [] });
  await page.goto(url, { waitUntil: 'load', timeout: 90000 }).catch(() => {});
  await h.sleep(1500);
}

// ---------- 3. open and close the menu
let menu = null;
try {
  await h.jumpTo(page, 0).catch(() => {});
  await h.sleep(600);
  const msel = opt('menu', '');
  const xy = opt('menu-xy', '');
  const found = xy ? (await page.evaluate((x, y) => { const e = document.elementFromPoint(x, y); e?.setAttribute('data-mc-menu', '1'); return { x, y, text: 'menu at ' + x + ',' + y }; }, ...xy.split(',').map(Number))) : await page.evaluate((msel) => {
    const vis = (el) => {
      const r = el.getBoundingClientRect();
      return r.width > 8 && r.height > 8 && r.top < innerHeight && getComputedStyle(el).visibility !== 'hidden' && getComputedStyle(el).display !== 'none';
    };
    let el = msel ? document.querySelector(msel) : null;
    if (!el)
      el = [...document.querySelectorAll('button,a,[role="button"],div[class*="menu" i],div[class*="burger" i],div[class*="toggle" i]')].find((e) => {
        // A link that goes to another page is not a menu toggle: clicking it navigates and ends the run.
        if (e.tagName === 'A') {
          const href = (e.getAttribute('href') || '').trim();
          if (href && !href.startsWith('#') && !href.startsWith('javascript:')) return false;
        }
        return vis(e) && /menu|burger|hamburger|nav-toggle|navtoggle|toggle/i.test((e.getAttribute('aria-label') || '') + ' ' + e.className + ' ' + (e.innerText || '').slice(0, 20) + ' ' + (e.id || ''));
      });
    if (!el) return null;
    el.setAttribute('data-mc-menu', '1');
    const r = el.getBoundingClientRect();
    return { x: r.x + r.width / 2, y: r.y + r.height / 2, text: (el.innerText || el.getAttribute('aria-label') || el.className).toString().trim().slice(0, 40) };
  }, msel);
  if (found) {
    await page.evaluate(() => (window.__mc.menuAnims = []));
    const rec = await recordTo(
      path.join(tmp, 'menu'),
      async () => {
        await h.sleep(200);
        await page.mouse.click(found.x, found.y);
        for (let k = 0; k < 8; k++) {
          await h.sleep(120);
          await page.evaluate(() => {
            for (const a of document.getAnimations()) {
              const t = a.effect?.getTiming?.() || {};
              (window.__mc ||= { anims: {} }, window.__mc.menuAnims ||= []).push({ phase: 'open', prop: a.transitionProperty || a.animationName, duration: t.duration, easing: t.easing, delay: t.delay, target: (a.effect?.target?.className?.toString?.() || '').slice(0, 40) });
            }
          });
        }
        await h.sleep(600);
        // close: same control, else Escape
        const still = await page.evaluate(() => !!document.querySelector('[data-mc-menu]'));
        if (still) {
          const b = await page.evaluate(() => {
            const r = document.querySelector('[data-mc-menu]').getBoundingClientRect();
            return { x: r.x + r.width / 2, y: r.y + r.height / 2, ok: r.width > 0 };
          });
          if (b.ok) await page.mouse.click(b.x, b.y);
          else await page.keyboard.press('Escape');
        } else await page.keyboard.press('Escape');
        for (let k = 0; k < 6; k++) {
          await h.sleep(120);
          await page.evaluate(() => {
            for (const a of document.getAnimations()) {
              const t = a.effect?.getTiming?.() || {};
              (window.__mc ||= { anims: {} }, window.__mc.menuAnims ||= []).push({ phase: 'close', prop: a.transitionProperty || a.animationName, duration: t.duration, easing: t.easing, delay: t.delay, target: (a.effect?.target?.className?.toString?.() || '').slice(0, 40) });
            }
          });
        }
        return [];
      },
      { tail: 400 },
    );
    const n = rec.list.length;
    const picks = [0, 0.08, 0.16, 0.25, 0.35, 0.45, 0.6, 0.75, 0.9, 0.99].map((fr) => rec.list[Math.min(n - 1, Math.floor(n * fr))]).filter(Boolean);
    sheet(picks.map((f) => ({ file: f.file, label: `${f.t.toFixed(2)}s` })), path.join(out, 'menu-sheet.png'), { cols: 5, width: vp === 'phone' ? 200 : 300, title: `${url} · ${vp} · menu (${found.text})` });
    toVideo(rec.list, path.join(out, 'menu.mp4'));
    menu = found;
  }
} catch (e) {
  // The click navigated away or the page broke: note it, reload, and still write motion.json.
  menu = { error: String(e).slice(0, 160) };
  await page.goto(url, { waitUntil: 'load', timeout: 90000 }).catch(() => {});
  await h.sleep(1500);
}

// ---------- 4. libraries and measurements
const lib = await page.evaluate(() => {
  const srcs = [...document.scripts].map((s) => s.src).filter(Boolean);
  const has = (re) => srcs.some((s) => re.test(s)) || [...document.scripts].some((s) => !s.src && re.test(s.textContent.slice(0, 20000)));
  const st = window.ScrollTrigger?.getAll?.() || [];
  const dedupe = (arr, key) => {
    const m = {};
    for (const a of arr || []) m[key(a)] = a;
    return Object.values(m);
  };
  return {
    gsap: window.gsap?.version || (has(/gsap|greensock/i) ? 'bundled' : null),
    scrollTrigger: st.length ? st.slice(0, 30).map((t) => ({ trigger: t.trigger?.className?.toString?.().slice(0, 40), start: t.vars?.start, end: t.vars?.end, scrub: t.vars?.scrub, pin: !!t.vars?.pin })) : null,
    lenis: !!(window.lenis || window.Lenis || document.documentElement.classList.contains('lenis')),
    swiper: !!window.Swiper || has(/swiper/i),
    locomotive: document.documentElement.classList.contains('has-scroll-smooth') || has(/locomotive/i),
    barbaSwup: has(/barba|swup/i),
    three: !!window.THREE || has(/three(\.min)?\.js/i),
    webflow: !!document.documentElement.dataset.wfPage,
    framer: has(/framer/i) || !!document.querySelector('[data-framer-name]'),
    nextjs: !!window.__NEXT_DATA__ || has(/_next\//),
    tweens: dedupe(window.__mc?.tweens, (t) => [t.m, t.target, t.duration, t.ease].join('|')).slice(0, 80),
    scrollAnims: Object.entries(window.__mc?.anims || {}).slice(0, 60).map(([k, v]) => ({ target: k, ...v })),
    hoverAnims: dedupe(window.__mc?.hoverAnims, (a) => [a.prop, a.duration, a.easing, a.target].join('|')).slice(0, 40),
    menuAnims: dedupe(window.__mc?.menuAnims, (a) => [a.phase, a.prop, a.duration, a.easing, a.target].join('|')).slice(0, 40),
    reducedMotionCSS: [...document.styleSheets].some((s) => {
      try {
        return [...s.cssRules].some((r) => r.media?.mediaText?.includes('reduced-motion'));
      } catch {
        return false;
      }
    }),
  };
});
const res = {
  url,
  vp,
  status,
  captured: new Date().toISOString().slice(0, 10),
  consent,
  video: video && path.basename(video),
  scrollFrames: scroll.list.length,
  scrollSeconds: +(scroll.list.at(-1)?.t || 0).toFixed(1),
  pageHeight: scroll.marks.at(-1)?.max,
  lib,
  hovers: hovers.map(({ frames, ...x }) => x),
  menu,
  errors: logs.errors.slice(0, 5),
};
fs.writeFileSync(path.join(out, 'motion.json'), JSON.stringify(res, null, 1));
fs.rmSync(tmp, { recursive: true, force: true });
await browser.close();
console.log(JSON.stringify({ out, frames: res.scrollFrames, seconds: res.scrollSeconds, height: res.pageHeight, hovers: hovers.length, menu: !!menu, gsap: lib.gsap, lenis: lib.lenis, tweens: lib.tweens.length, errors: res.errors.length }));
