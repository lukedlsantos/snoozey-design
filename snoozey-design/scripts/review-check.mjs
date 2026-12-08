#!/usr/bin/env node
// review-check.mjs: test a client review link headless before the client sees it, or check that a launch build
// carries no review mode. Text summary only; screenshots only with --shots.
//
//   node review-check.mjs <preview url>            every page in /_review/config.js, desktop 1440 + phone 390
//   node review-check.mjs <preview url> --shots <dir>  also 2 screenshots (first page, review on, each width)
//   node review-check.mjs <live url> --launch      launch build: no review files, no noindex, robots open
//
// Preview checks, per width: no JS errors; no sideways scroll; review mode doesn't change the page height;
// item cards in the DOM equal the build's count on every page; the page has noindex (meta, plus the
// X-Robots-Tag header and robots.txt). Once per width: the panel scrolls with the wheel and the page doesn't
// (the Lenis trap), answers carry to the next page, and on phones every panel control is 44px+ and inputs 16px+.
// Exit code 1 on any failure.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { pathToFileURL } from 'node:url';

const args = process.argv.slice(2);
const opt = (n, f = null) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : f; };
const url = args.find((a, i) => /^https?:\/\//.test(a) && args[i - 1] !== '--shots');
if (!url) { console.log('usage: node review-check.mjs <url> [--launch] [--shots <dir>] [--vp desktop,phone]'); process.exit(args.includes('--help') ? 0 : 1); }
const base = new URL(url).origin;
const fails = [], warns = [], notes = [];
const fail = (m) => fails.push(m), warn = (m) => warns.push(m);
const local = /^(localhost|127\.|0\.0\.0\.0|\[::1\])/.test(new URL(url).hostname);

async function get(u) { const r = await fetch(u, { redirect: 'follow' }); return { status: r.status, headers: r.headers, text: await r.text() }; }

// ---------- launch build ----------
if (args.includes('--launch')) {
  let urls = [url];
  try {
    const sm = await get(base + '/sitemap.xml');
    if (sm.status === 200) urls = [...new Set([url, ...[...sm.text.matchAll(/<loc>([^<]+)<\/loc>/g)].map((m) => m[1].trim())])].slice(0, 60);
  } catch {}
  for (const u of urls) {
    let r; try { r = await get(u); } catch (e) { fail(`${u}: ${e.message}`); continue; }
    if (r.status >= 400) { fail(`${u}: HTTP ${r.status}`); continue; }
    if (/\/_review\/|SITE_REVIEW|class="rv-/.test(r.text)) fail(`${u}: review mode is in the launch build`);
    if (/<meta[^>]+name=["']robots["'][^>]+noindex/i.test(r.text)) warn(`${u}: noindex meta (fine only if this page is meant to stay out of Google)`);
    if (/noindex/i.test(r.headers.get('x-robots-tag') || '')) fail(`${u}: X-Robots-Tag noindex header`);
    if (/\sdata-confirm=/.test(r.text)) warn(`${u}: data-confirm notes left in the HTML (strip them in the launch build)`);
  }
  try { const rb = await get(base + '/robots.txt'); if (/^Disallow:\s*\/\s*$/m.test(rb.text)) fail('robots.txt still blocks everything'); } catch {}
  try { const rv = await get(base + '/_review/review.js'); if (rv.status === 200) fail('/_review/review.js is still served'); } catch {}
  report(`Launch check on ${urls.length} page(s)`);
}

// ---------- preview build ----------
let R;
try {
  const c = await get(base + '/_review/config.js');
  if (c.status !== 200) throw new Error(`HTTP ${c.status}`);
  R = JSON.parse(c.text.replace(/^\s*window\.SITE_REVIEW\s*=\s*/, '').replace(/;\s*$/, ''));
} catch (e) { console.log(`No review config at ${base}/_review/config.js (${e.message}). Run review-inject.mjs on the preview build first.`); process.exit(args.includes('--help') ? 0 : 1); }

const rb = await get(base + '/robots.txt').catch(() => null);
if (!rb || !/^Disallow:\s*\/\s*$/m.test(rb.text)) fail('robots.txt does not block everything');

const h = await (await import('../lib/qa/load.mjs')).loadHarness();
const browser = await h.launch();
const vps = (opt('--vp', 'desktop,phone')).split(',');
const shots = opt('--shots');
const big = R.pages.reduce((a, p) => (p.count > a.count ? p : a), R.pages[0]);

for (const vp of vps) {
  const v = h.VIEWPORTS[vp];
  const ctx = await browser.createBrowserContext();
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e).slice(0, 200)));
  await page.setViewport({ width: v.width, height: v.height, deviceScaleFactor: 1, isMobile: !!v.mobile, hasTouch: !!v.mobile });
  let checked = 0;
  for (const p of R.pages) {
    errors.length = 0;
    const res = await page.goto(base + p.href + (p.href.includes('?') ? '&' : '?') + 'review=1', { waitUntil: 'load', timeout: 60000 }).catch((e) => { fail(`${vp} ${p.path}: ${e.message}`); return null; });
    if (!res) continue;
    if (res.status() >= 400) { fail(`${vp} ${p.path}: HTTP ${res.status()}`); continue; }
    await settle(page);
    if (p === R.pages[0] && vp === vps[0] && !/noindex/i.test(res.headers()['x-robots-tag'] || '')) (local ? warn : fail)(`no X-Robots-Tag noindex header${local ? ' (expected on a local server; check it on the deployed link)' : ''}`);
    const m = await page.evaluate(() => {
      const d = document.documentElement, rv = window.__siteReview;
      const cards = [...document.querySelectorAll('.rv-panel .rv-card')].map((c) => c.dataset.id);
      return { has: !!rv, count: rv?.count, cards: cards.filter((id) => !id.startsWith('SITE-')).length,
        over: d.scrollWidth - d.clientWidth, height: d.scrollHeight,
        meta: !!document.querySelector('meta[name="robots"][content*="noindex"]') };
    });
    if (!m.has) { fail(`${vp} ${p.path}: review mode didn't start`); continue; }
    if (m.cards !== p.count) fail(`${vp} ${p.path}: ${m.cards} cards on the page, build says ${p.count}`);
    if (m.over > 1) fail(`${vp} ${p.path}: sideways scroll (${m.over}px)`);
    if (!m.meta) fail(`${vp} ${p.path}: no noindex meta`);
    for (const e of errors) fail(`${vp} ${p.path}: JS error ${e}`);
    // review mode must not change the page's own layout
    const off = await page.evaluate(async () => { document.querySelector('.rv-x')?.click(); await new Promise((r) => setTimeout(r, 150)); const hgt = document.documentElement.scrollHeight; document.querySelector('.rv-toggle')?.click(); return hgt; });
    if (Math.abs(off - m.height) > 2) fail(`${vp} ${p.path}: page height changes with review on (${off} vs ${m.height}px)`);
    checked++;
  }
  notes.push(`${vp} ${v.width}px: ${checked}/${R.pages.length} pages loaded and counted`);

  // once per width, on the page with the most items
  await page.goto(base + big.href + '?review=1', { waitUntil: 'load' });
  await settle(page);
  await page.evaluate(() => document.documentElement.classList.add('rv-sheet-open'));
  await new Promise((r) => setTimeout(r, 450));
  const box = await page.evaluate(() => {
    const b = document.querySelector('.rv-body'); if (!b) return null;
    const r = b.getBoundingClientRect();
    return { x: r.left + r.width / 2, y: r.top + r.height / 2, can: b.scrollHeight > b.clientHeight + 4, y0: window.scrollY };
  });
  if (!box) fail(`${vp}: no review panel on ${big.path}`);
  else if (!box.can) warn(`${vp}: panel on ${big.path} too short to test wheel scrolling`);
  else {
    await page.mouse.move(box.x, box.y);
    await page.mouse.wheel({ deltaY: 500 });
    await new Promise((r) => setTimeout(r, 600));
    const after = await page.evaluate(() => ({ top: document.querySelector('.rv-body').scrollTop, y: window.scrollY }));
    if (after.top < 50) fail(`${vp}: the panel doesn't scroll with the wheel (smooth-scroll library taking it? needs data-lenis-prevent)`);
    if (Math.abs(after.y - box.y0) > 4) fail(`${vp}: the page scrolled under the panel`);
  }
  if (v.mobile) {
    const small = await page.evaluate(() => {
      const out = [];
      for (const el of document.querySelectorAll('.rv-panel button, .rv-panel a, .rv-toggle')) {
        const r = el.getBoundingClientRect();
        if (r.width && r.height < 43.5) out.push(`${el.className || el.tagName} "${el.textContent.trim().slice(0, 20)}" ${Math.round(r.height)}px`);
      }
      for (const t of document.querySelectorAll('.rv-panel textarea')) if (parseFloat(getComputedStyle(t).fontSize) < 16) out.push(`textarea ${getComputedStyle(t).fontSize}`);
      const pr = document.querySelector('.rv-panel').getBoundingClientRect();
      if (pr.top < 0 || pr.bottom > innerHeight + 1) out.push('sheet runs off the screen');
      return out;
    });
    for (const s of small) fail(`${vp}: ${s} (needs 44px tap targets, 16px inputs)`);
  }
  if (shots) {
    fs.mkdirSync(shots, { recursive: true });
    await page.goto(base + R.pages[0].href + '?review=1', { waitUntil: 'load' });
    await settle(page);
    const f = path.join(shots, `review-${vp}.png`);
    await page.screenshot({ path: f });
    notes.push(`screenshot ${f}`);
  }
  // answers carry to the next page and reach the Send text
  if (R.pages.length > 1) {
    const a = R.pages[0], b = R.pages[1];
    await page.goto(base + a.href + '?review=1', { waitUntil: 'load' });
    await page.evaluate(() => document.querySelector('.rv-card [data-set="ok"]')?.click());
    await page.goto(base + b.href, { waitUntil: 'load' });
    await new Promise((r) => setTimeout(r, 300));
    const text = await page.evaluate(() => { document.querySelector('[data-tab="send"]')?.click(); return document.querySelector('.rv-out')?.value || ''; });
    if (!text.includes(`${a.code}-0 `)) fail(`${vp}: an answer on ${a.path} didn't reach the Send text on ${b.path}`);
  }
  await ctx.close();
}
await browser.close();
report(`Review check: ${R.site}, version ${R.version}, ${R.pages.length} pages`);

// wait for review mode to start and the layout to stop moving (fonts, images, reveals), without the full harness wait
async function settle(page) {
  await page.waitForFunction(() => window.__siteReview, { timeout: 8000 }).catch(() => {});
  await page.evaluate(() => document.fonts?.ready).catch(() => {});
  let last = -1;
  for (let i = 0; i < 10; i++) {
    const hgt = await page.evaluate(() => document.documentElement.scrollHeight);
    if (hgt === last) break;
    last = hgt; await new Promise((r) => setTimeout(r, 200));
  }
}

function report(title) {
  console.log(title);
  for (const n of notes) console.log('  ' + n);
  for (const w of warns) console.log('  ! ' + w);
  for (const f of fails) console.log('  FAIL ' + f);
  console.log(fails.length ? `${fails.length} failure(s).` : 'All checks passed.');
  process.exit(fails.length ? 1 : 0);
}
