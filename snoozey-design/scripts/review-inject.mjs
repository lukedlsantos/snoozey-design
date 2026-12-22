#!/usr/bin/env node
// review-inject.mjs: turn a built preview folder into a client review build. Platform-neutral: it works on any
// folder of prerendered HTML (Vite, a custom build.mjs, hand-written pages, a static export).
//
//   node review-inject.mjs <dist> [--config review.config.json] [--base /round-2/] [--dry]
//   node review-inject.mjs <dist> --strip     launch build: remove data-confirm marks (and nothing else)
//
// What it does to <dist> (run it on a PREVIEW build only, never on the launch build):
//   - every page gets <meta name="robots" content="noindex, nofollow"> and the review tags before </body>;
//   - /_review/ gets review.js, review.css and config.js (window.SITE_REVIEW, with each page's code,
//     title, path, extras and item count);
//   - robots.txt blocks everything; vercel.json (merged if present) and _headers (Netlify, Cloudflare Pages)
//     send X-Robots-Tag: noindex, nofollow.
// It prints each page's code and item count. review-check.mjs compares those counts with the live DOM.
// --base: the folder is served under a subfolder (/round-2/), not at the site root. Page paths, links and the
// review tags then start with it; config keys may use paths inside the folder ("/") or full paths ("/round-2/").
// robots.txt, vercel.json and _headers are still written into <dist>: copy robots.txt and the headers to the site root.
// Test it with review-check.mjs <url>/round-2/ --config /round-2/_review/config.js.
// Safe to re-run on the same folder. Config format: ../assets/review/review.config.example.json.

import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const ASSETS = path.join(HERE, '../assets/review');
const args = process.argv.slice(2);
const opt = (n, f = null) => { const i = args.indexOf(n); return i >= 0 && args[i + 1] ? args[i + 1] : f; };
const dist = args.find((a, i) => !a.startsWith('--') && !['--config', '--base'].includes(args[i - 1]));
if (!dist || args.includes('--help')) {
  console.log('usage: node review-inject.mjs <dist> [--config review.config.json] [--base /sub/] [--dry] | <dist> --strip');
  process.exit(dist || args.includes('--help') ? 0 : 1);
}
const DIST = path.resolve(dist);
if (!fs.existsSync(DIST)) { console.error(`no such folder: ${DIST}`); process.exit(1); }
// --strip: for the LAUNCH build. Removes every data-confirm attribute and any review files, and changes nothing else.
if (args.includes('--strip')) {
  let n = 0, pagesTouched = 0, leftovers = 0;
  for (const f of walk(DIST)) {
    const html = fs.readFileSync(f, 'utf8');
    const out = html.replace(/\s+data-confirm\s*=\s*("[^"]*"|'[^']*')/g, () => { n++; return ''; });
    if (out !== html) { fs.writeFileSync(f, out); pagesTouched++; }
    if (/\/_review\/|SITE_REVIEW/.test(out)) { leftovers++; console.log(`  ! review tags still in ${path.relative(DIST, f)}: this folder was built with review mode, rebuild it without the injector`); }
  }
  fs.rmSync(path.join(DIST, '_review'), { recursive: true, force: true });
  console.log(`Stripped ${n} data-confirm marks from ${pagesTouched} pages${leftovers ? `; ${leftovers} pages still carry review tags` : ''}.`);
  process.exit(leftovers ? 1 : 0);
}
const cfgPath = opt('--config', fs.existsSync('review.config.json') ? 'review.config.json' : null);
const cfg = cfgPath ? JSON.parse(fs.readFileSync(cfgPath, 'utf8')) : {};
const dry = args.includes('--dry');
const BASE = ('/' + (opt('--base', '/') || '/').replace(/^\/+|\/+$/g, '') + '/').replace(/^\/\/$/, '/');
const PRE = BASE.slice(0, -1);
if (!/^\/([A-Za-z0-9._~-]+\/)*$/.test(BASE)) { console.error(`--base must be a path like /round-2/, not ${opt('--base')}`); process.exit(1); }

const decode = (s) => s.replace(/&#39;|&#x27;|&apos;/g, "'").replace(/&quot;/g, '"').replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&amp;/g, '&');
const norm = (p) => { p = p.replace(/index\.html?$/, '').replace(/\.html?$/, ''); return p.endsWith('/') ? p : p + '/'; };
const labelsIn = (html) => [...html.replace(/<script[\s\S]*?<\/script>/gi, '').matchAll(/\sdata-confirm\s*=\s*("([^"]*)"|'([^']*)')/g)].map((m) => decode(m[2] ?? m[3]));
const titleIn = (html) => decode((html.match(/<h1[^>]*>([\s\S]*?)<\/h1>/i)?.[1] || html.match(/<title>([\s\S]*?)<\/title>/i)?.[1] || '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim()).split(/ [|–—-] /)[0];

function walk(dir) {
  const out = [];
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) { if (!['_review', 'node_modules', '.git'].includes(e.name)) out.push(...walk(f)); }
    else if (/\.html?$/i.test(e.name)) out.push(f);
  }
  return out;
}

const skip = (cfg.skip || ['/404/', '/500/']).map(norm);
const siteWide = (cfg.siteWide || []).map((s) => (typeof s === 'string' ? { label: s } : s));
const siteLabels = new Set(siteWide.map((s) => s.label));
const pageCfg = Object.fromEntries(Object.entries(cfg.pages || {}).map(([k, v]) => [norm(k), v]));

const files = walk(DIST).map((f) => ({ f, path: norm('/' + path.relative(DIST, f).split(path.sep).join('/')) }))
  .filter((x) => !skip.includes(x.path) && !skip.includes(norm(PRE + x.path)))
  .sort((a, b) => (a.path === '/' ? -1 : b.path === '/' ? 1 : a.path.localeCompare(b.path)));
if (!files.length) { console.error('no HTML pages found'); process.exit(1); }

const used = new Set(['SITE']);
const warnings = [];
const pages = files.map(({ f, path: p }) => {
  const html = fs.readFileSync(f, 'utf8');
  const c = pageCfg[p] || pageCfg[norm(PRE + p)] || {};
  let code = (c.code || (p === '/' ? 'HOME' : p.split('/').filter(Boolean).pop().replace(/[^a-z0-9]+/gi, '-').replace(/^-|-$/g, '').toUpperCase()) || 'PAGE').toUpperCase();
  if (!/^[A-Z0-9]+(-[A-Z0-9]+)*$/.test(code)) { warnings.push(`${p}: code "${code}" has odd characters`); }
  if (used.has(code)) { let i = 2; while (used.has(code + i)) i++; warnings.push(`${p}: code ${code} taken, using ${code + i} (set pages["${p}"].code)`); code += i; }
  used.add(code);
  const labels = labelsIn(html);
  const extras = c.extras || [];
  const own = labels.filter((l) => !siteLabels.has(l)).length;
  if (!labels.length && !extras.length) warnings.push(`${p}: no data-confirm items (client-rendered page, or nothing marked yet?)`);
  const unnamed = [...new Set(labels)].filter((l) => !siteLabels.has(l) && cfg.names && !cfg.names[l]);
  if (unnamed.length) warnings.push(`${p}: no friendly name for ${unnamed.map((l) => JSON.stringify(l)).join(', ')}`);
  return { code, title: c.title || titleIn(html) || code, path: norm(PRE + p), href: c.href || norm(PRE + p), count: 1 + extras.length + own, extras, file: f, html, labels };
});

// groups: config groups (by path or code), then any page not listed goes under "Other pages"
const byKey = (k) => pages.find((p) => p.code === String(k).toUpperCase() || p.path === norm(String(k)) || p.path === norm(PRE + norm(String(k))));
const groups = (cfg.groups || []).map((g) => ({ name: g.name, hint: g.hint || '', codes: (g.pages || g.codes || []).map((k) => { const p = byKey(k); if (!p) warnings.push(`group "${g.name}": no page ${k}`); return p?.code; }).filter(Boolean) }));
const listed = new Set(groups.flatMap((g) => g.codes));
const rest = pages.filter((p) => !listed.has(p.code)).map((p) => p.code);
if (rest.length) groups.push({ name: groups.length ? 'Other pages' : 'Pages', hint: '', codes: rest });

if (cfg.accent) warnings.push('accent is ignored: review mode always uses the snoozey look');

const site = cfg.site || 'Site';
const REVIEW = {
  site, key: (cfg.key || site).toLowerCase().replace(/[^a-z0-9]+/g, '-'), version: cfg.version || new Date().toISOString().slice(0, 10),
  send: cfg.send || { to: 'snoozey', via: 'WhatsApp', whatsapp: true }, guide: cfg.guide || '',
  names: cfg.names || {}, siteWide: siteWide.map((s) => ({ label: s.label, name: s.name || cfg.names?.[s.label] || s.label, hint: s.hint || 'Shown on every page' })),
  hide: cfg.hideWhileReviewing || [], avoid: cfg.avoid || [], toggleOffset: cfg.toggleOffset || '', layerZ: cfg.layerZ || '',
  groups, pages: pages.map(({ code, title, path: p, href, count, extras }) => ({ code, title, path: p, href, count, extras })),
};

const TAGS = `<link rel="stylesheet" href="${BASE}_review/review.css">\n<script src="${BASE}_review/config.js"></script>\n<script src="${BASE}_review/review.js" defer></script>\n`;
const META = '<meta name="robots" content="noindex, nofollow">';
if (!dry) {
  for (const p of pages) {
    let html = p.html;
    if (/<meta[^>]+name=["']robots["'][^>]*>/i.test(html)) html = html.replace(/<meta[^>]+name=["']robots["'][^>]*>/gi, META);
    else html = html.replace(/<\/head>/i, `${META}\n</head>`);
    if (!html.includes('_review/review.js')) html = /<\/body>/i.test(html) ? html.replace(/<\/body>(?![\s\S]*<\/body>)/i, TAGS + '</body>') : html + '\n' + TAGS;
    fs.writeFileSync(p.file, html);
  }
  fs.mkdirSync(path.join(DIST, '_review'), { recursive: true });
  for (const f of ['review.js', 'review.css']) fs.copyFileSync(path.join(ASSETS, f), path.join(DIST, '_review', f));
  fs.cpSync(path.join(ASSETS, 'fonts'), path.join(DIST, '_review/fonts'), { recursive: true });
  fs.writeFileSync(path.join(DIST, '_review/config.js'), `window.SITE_REVIEW = ${JSON.stringify(REVIEW, null, 1)};\n`);
  fs.writeFileSync(path.join(DIST, 'robots.txt'), 'User-agent: *\nDisallow: /\n');
  const vj = path.join(DIST, 'vercel.json');
  const vercel = fs.existsSync(vj) ? JSON.parse(fs.readFileSync(vj, 'utf8')) : {};
  vercel.headers = (vercel.headers || []).filter((h) => !(h.headers || []).some((x) => x.key === 'X-Robots-Tag'));
  vercel.headers.push({ source: '/(.*)', headers: [{ key: 'X-Robots-Tag', value: 'noindex, nofollow' }] });
  fs.writeFileSync(vj, JSON.stringify(vercel, null, 2) + '\n');
  const hf = path.join(DIST, '_headers');
  const prev = fs.existsSync(hf) ? fs.readFileSync(hf, 'utf8') : '';
  if (!/X-Robots-Tag/i.test(prev)) fs.writeFileSync(hf, (prev ? prev.trimEnd() + '\n' : '') + '/*\n  X-Robots-Tag: noindex, nofollow\n');
}

console.log(`Review mode ${dry ? 'planned for' : 'added to'} ${pages.length} pages in ${path.relative(process.cwd(), DIST) || '.'} (${siteWide.length} site-wide items, version ${REVIEW.version}):`);
for (const p of pages) console.log(`  ${p.code.padEnd(12)} ${String(p.count).padStart(3)} items  ${p.path}`);
for (const w of warnings) console.log(`  ! ${w}`);
console.log('Next: deploy as a noindex preview, then node review-check.mjs <preview url>.');
