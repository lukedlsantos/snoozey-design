#!/usr/bin/env node
// shots.mjs: screenshot a page at a few widths and flag overflow and errors, cheaply.
// Built on the bundled QA harness (../lib/qa/harness.mjs), which already handles
// intros that lock scrolling, smooth-scroll libraries and mailto: links that would open Mail.app.
//
//   node shots.mjs <url> [--out <dir>] [--vp phone,desktop] [--top | --at <selector>[,<selector>...]]
//                        [--reduced] [--wait <selector>] [--max-stops 40] [--no-sheet]
//
// What to capture (cheapest first):
//   --top            the first screen only (hero checks)
//   --at a,b         only the sections matching these CSS selectors (what you just changed)
//   (neither)        a full sweep, one viewport per stop
// A sweep is also composed into contact sheets (sheet__<vp>.png): one image shows the whole page, so an
// agent can look at one picture per width instead of dozens, and open single shots only where needed.
//
// --vp takes harness viewport names (phone-xs 320, phone 390, phone-short 390x667, phone-l 430, phone-land, tablet 768, ipad 820x1180, ipad-land 1180x820,
// laptop 1366, desktop 1440, desktop-l 1920, wide 2560), WIDTHxHEIGHT (e.g. 2048x1100), or "all"
// (phone, phone-xs, tablet, desktop). Default: phone,desktop.
// Output: sheets, single shots (<vp>__<nn>.png) and report.json, in --out (default review/<date time> shots
// inside a project folder, otherwise ./shots/<host>/<date time> shots).

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const HELP = `usage: node shots.mjs <url> [--out <dir>] [--vp phone,desktop|all] [--top | --at <sel,...>] [--reduced] [--wait <selector>] [--max-stops N] [--no-sheet]`;
const VALUE_OPTS = ['--out', '--vp', '--wait', '--max-stops', '--at'];

const args = process.argv.slice(2);
if (!args.length || args.includes('--help') || args.includes('-h')) {
  console.log(HELP);
  process.exit(args.length ? 0 : 1);
}
const opt = (name, fallback = null) => {
  const i = args.indexOf(name);
  return i >= 0 && args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : fallback;
};
const flag = (name) => args.includes(name);
const url = args.find((a, i) => !a.startsWith('--') && !VALUE_OPTS.includes(args[i - 1]));
if (!url || !/^https?:\/\//.test(url)) {
  console.error(`Give a full URL (http:// or https://).\n${HELP}`);
  process.exit(1);
}
if (flag('--top') && opt('--at')) {
  console.error('Use --top or --at, not both.');
  process.exit(1);
}

const h = await (await import('../lib/qa/load.mjs')).loadHarness();

const expand = (p) => (p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
const stamp = () => {
  const d = new Date();
  const p2 = (n) => String(n).padStart(2, '0');
  return `${d.getFullYear()}-${p2(d.getMonth() + 1)}-${p2(d.getDate())} ${p2(d.getHours())}${p2(d.getMinutes())} shots`;
};
const host = new URL(url).host.replace(/[:]/g, '-');
// Default: the project's review/ folder when run from a project folder, else ./shots/<host>/.
const fallbackOut = fs.existsSync('review') ? path.join('review', stamp()) : path.join('shots', host, stamp());
const out = path.resolve(expand(opt('--out', fallbackOut)));
fs.mkdirSync(out, { recursive: true });

// Touch sizes the harness doesn't name: the iPad both ways and a short phone (all with touch on).
const EXTRA = { 'phone-short': { width: 390, height: 667, dpr: 2, mobile: true }, ipad: { width: 820, height: 1180, dpr: 2, mobile: true }, 'ipad-land': { width: 1180, height: 820, dpr: 2, mobile: true } };
for (const [k, v] of Object.entries(EXTRA)) h.VIEWPORTS[k] ??= v;
const vpArg = opt('--vp', 'phone,desktop');
const vps = (vpArg === 'all' ? 'phone,phone-xs,tablet,desktop' : vpArg)
  .split(',')
  .map((s) => s.trim())
  .filter(Boolean)
  .map((name) => {
    const m = name.match(/^(\d+)x(\d+)$/);
    if (m) return { name, v: { width: +m[1], height: +m[2], dpr: 1, mobile: +m[1] < 1024 } };
    if (!h.VIEWPORTS[name]) {
      console.error(`Unknown viewport "${name}". Known: ${Object.keys(h.VIEWPORTS).join(', ')}, WIDTHxHEIGHT, or all.`);
      process.exit(1);
    }
    return { name, v: h.VIEWPORTS[name] };
  });
const maxStops = Number(opt('--max-stops', 40));
const readySelector = opt('--wait');
const sections = opt('--at') ? opt('--at').split(',').map((s) => s.trim()).filter(Boolean) : null;

// Horizontal overflow: the document scrolls sideways. When it does, name the widest offenders.
const overflowProbe = () => {
  const W = document.documentElement.clientWidth;
  const over = document.documentElement.scrollWidth - W;
  if (over <= 1) return { over: 0, offenders: [] };
  const offenders = [];
  for (const el of document.body.querySelectorAll('*')) {
    const r = el.getBoundingClientRect();
    if (r.width && r.right > W + 1) {
      const id = el.id ? `#${el.id}` : '';
      const cls = typeof el.className === 'string' && el.className.trim() ? `.${el.className.trim().split(/\s+/).slice(0, 2).join('.')}` : '';
      offenders.push({ el: `${el.tagName.toLowerCase()}${id}${cls}`, right: Math.round(r.right) });
    }
  }
  offenders.sort((a, b) => b.right - a.right);
  return { over, offenders: offenders.slice(0, 5) };
};

// Contact sheets: thumbnails of every stop on one page, at most ~1500x1500 px, so a model reads one
// image (about the cost of a single screenshot) instead of one image per stop. Long pages get a few.
const esc = (s) => String(s).replace(/[&<>"]/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' })[c]);
async function buildSheets(browser, name, v, tiles) {
  const W = 1500;
  const MAXH = 1500;
  const pad = 16;
  const gap = 10;
  const header = 30;
  const label = 16;
  const tileW = v.width >= 1000 ? 280 : v.width >= 700 ? 210 : 150;
  const tileH = Math.round((tileW * v.height) / v.width);
  const cols = Math.max(1, Math.floor((W - 2 * pad + gap) / (tileW + gap)));
  const rows = Math.max(1, Math.floor((MAXH - header - 2 * pad + gap) / (tileH + label + gap)));
  const per = cols * rows;
  const pages = Math.ceil(tiles.length / per);
  const sheets = [];
  const page = await browser.newPage();
  try {
    for (let k = 0; k < pages; k++) {
      const chunk = tiles.slice(k * per, (k + 1) * per);
      const usedRows = Math.ceil(chunk.length / cols);
      const height = header + 2 * pad + usedRows * (tileH + label + gap) - gap;
      const title = `${name} ${v.width}×${v.height} · ${url} · ${tiles.length} shots${pages > 1 ? ` · sheet ${k + 1}/${pages}` : ''}`;
      const cells = chunk
        .map((t) => `<figure><img src="${encodeURIComponent(t.file)}"><figcaption>${esc(t.label)}</figcaption></figure>`)
        .join('');
      const html = `<!doctype html><meta charset="utf-8"><style>
        *{box-sizing:border-box;margin:0}body{background:#eceef1;font:12px/1.2 -apple-system,Helvetica,sans-serif;color:#222;padding:${pad}px;width:${W}px}
        h1{font-size:13px;font-weight:600;height:${header}px}
        main{display:grid;grid-template-columns:repeat(${cols},${tileW}px);gap:${gap}px}
        figure{width:${tileW}px}img{display:block;width:${tileW}px;height:${tileH}px;object-fit:cover;object-position:top;border:1px solid #b9bec7;background:#fff}
        figcaption{height:${label}px;padding-top:2px;color:#555}
      </style><h1>${esc(title)}</h1><main>${cells}</main>`;
      const htmlFile = path.join(out, `_sheet_${name}.html`);
      fs.writeFileSync(htmlFile, html);
      await page.setViewport({ width: W, height, deviceScaleFactor: 1 });
      await page.goto(pathToFileURL(htmlFile).href, { waitUntil: 'load' });
      await page.evaluate(() => Promise.all([...document.images].map((i) => (i.complete ? 0 : new Promise((r) => (i.onload = i.onerror = r))))));
      const file = path.join(out, `sheet__${name}${pages > 1 ? `-${k + 1}` : ''}.png`);
      await page.screenshot({ path: file, captureBeyondViewport: false });
      fs.unlinkSync(htmlFile);
      sheets.push(path.basename(file));
    }
  } finally {
    await page.close();
  }
  return sheets;
}

const report = { url, out, when: new Date().toISOString(), reducedMotion: flag('--reduced'), mode: flag('--top') ? 'top' : sections ? 'sections' : 'sweep', viewports: [] };
const browser = await h.launch();
try {
  for (const { name, v } of vps) {
    const { page, logs, status, ready } = await h.open(browser, url, v, {
      reducedMotion: flag('--reduced'),
      ready: readySelector ? { readySelector } : undefined,
    });

    // Stops: [{ y, label }] for the chosen mode.
    let stops;
    const missing = [];
    if (flag('--top')) stops = [{ y: 0, label: 'top' }];
    else if (sections) {
      stops = [];
      for (const sel of sections) {
        const y = await h.sectionY(page, sel);
        if (y === null) missing.push(sel);
        else stops.push({ y, label: sel });
      }
    } else stops = (await h.sweepStops(page)).map((y, i) => ({ y, label: `#${String(i + 1).padStart(2, '0')} y=${y}` }));
    const truncated = stops.length > maxStops;
    if (truncated) stops = stops.slice(0, maxStops);

    const tiles = [];
    let overflow = { over: 0, offenders: [] };
    for (const [i, stop] of stops.entries()) {
      if (stop.y > 0 || sections) await h.jumpTo(page, stop.y, { settle: 400, maxWait: 4000 });
      const file = path.join(out, `${name}__${String(i + 1).padStart(2, '0')}.png`);
      await h.shot(page, file);
      tiles.push({ file: path.basename(file), label: stop.label });
      const o = await page.evaluate(overflowProbe);
      if (o.over > overflow.over) overflow = { ...o, atY: stop.y };
    }
    await page.close();

    const sheets = !flag('--no-sheet') && tiles.length > 2 ? await buildSheets(browser, name, v, tiles) : [];
    const entry = {
      viewport: name,
      size: `${v.width}x${v.height}`,
      status,
      unlockedMs: ready?.unlockedMs ?? null,
      stillLocked: ready?.stillLocked ?? null,
      stops: stops.length,
      truncated,
      missingSections: missing,
      overflow,
      errors: logs.errors,
      consoleErrors: logs.console.filter((m) => m.type === 'error').map((m) => m.text),
      failedRequests: logs.failed,
      httpErrors: logs.http,
      sheets,
      files: tiles.map((t) => t.file),
    };
    report.viewports.push(entry);

    const problems = [
      entry.status >= 400 && `HTTP ${entry.status}`,
      overflow.over && `overflows by ${overflow.over}px (${overflow.offenders.map((o) => o.el).join(', ') || 'unknown element'})`,
      missing.length && `no element for ${missing.join(', ')}`,
      entry.errors.length && `${entry.errors.length} page error(s)`,
      entry.consoleErrors.length && `${entry.consoleErrors.length} console error(s)`,
      entry.failedRequests.length && `${entry.failedRequests.length} failed request(s)`,
      entry.httpErrors.length && `${entry.httpErrors.length} response(s) >= 400`,
      entry.stillLocked && 'page still scroll-locked (modal or loader?)',
      truncated && `stopped after ${maxStops} stops`,
    ].filter(Boolean);
    const unlocked = entry.unlockedMs != null ? `ready ${(entry.unlockedMs / 1000).toFixed(1)}s, ` : '';
    const look = sheets.length ? `look at: ${sheets.join(', ')}` : `look at: ${entry.files.join(', ')}`;
    console.log(`${name.padEnd(11)} ${entry.size.padEnd(9)} ${unlocked}${stops.length} shot(s)  ${problems.length ? 'CHECK: ' + problems.join('; ') : 'clean'}  ${look}`);
  }
} finally {
  await browser.close();
}

fs.writeFileSync(path.join(out, 'report.json'), JSON.stringify(report, null, 2));
console.log(`\n${out}\nLook at the sheets (or the few single shots) listed above. Open an individual <vp>__<nn>.png only where a sheet shows a problem; report.json has the details.`);
