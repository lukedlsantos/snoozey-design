#!/usr/bin/env node
// checks-gate.mjs: stop a "ready" or "done" message while a required step has no proof.
//
//   node checks-gate.mjs init [project folder]   write review/CHECKS.md with one blank line per step
//   node checks-gate.mjs [project folder]        check it: exit 0 only when every line is proven or OK'd
//
// Each step is one line in review/CHECKS.md:
//   - brief: done | BRIEF.md
//   - side-by-side: done | review/motion/desktop/scroll-sheet-1.png; review/side-by-side.md
//   - extra-moment: skipped | Owner OK'd 2026-01-15 14:30 | what is lost by skipping it
// "done" needs at least one file or folder that exists and isn't empty (split several with ;). Paths are read
// from the project folder. "skipped" needs the owner's OK with its date and time. Blank, missing, doubled or
// unknown lines fail. The gate checks that proof is there, not that it is good: the lead still looks at it.
// It needs only Node, so no broken tool is a reason to skip it.

import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';

const STEPS = [
  ['brief', 'BRIEF.md read, every fact has a source'],
  ['reference-map', 'one line per section, written before any code'],
  ['extra-moment', 'at least one moment from motion.md or another library reference'],
  ['part-references', 'header, footer, forms, FAQ, stats or results, CTA band: 1 to 3 parts picked from the library'],
  ['side-by-side', "the build's motion capture compared with the reference's sheets"],
  ['reviewer', "a separate reviewer's report, with its findings resolved or listed"],
  ['finish-check', 'finish-check.mjs numbers in a ticked table'],
  ['design-finish', "qa.md Design finish, filled in by the lead's own eye, not copied from a builder"],
  ['rule-checks', 'qa.md "Checklist before saying done", with the touch-check.mjs result'],
];
const OWNER = process.env.CHECKS_OWNER || 'Owner'; // the word a skip must start with: "Owner OK'd <date time>"

const args = process.argv.slice(2);
if (args.includes('--help') || args.includes('-h')) {
  console.log('usage: node checks-gate.mjs [init] [project folder]');
  process.exit(0);
}
const init = args[0] === 'init';
const root = path.resolve((init ? args[1] : args[0]) || '.');
const file = path.join(root, 'review', 'CHECKS.md');

if (init) {
  if (!fs.existsSync(root)) { console.error(`No such folder: ${root}`); process.exit(1); }
  if (fs.existsSync(file)) { console.error(`${file} is already there. Edit it, or delete it to start a new round.`); process.exit(1); }
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, [
    '# Checks', '',
    'One line per required step. Fill it in as each step is finished, not at the end.', '',
    '    - <step>: done | <proof path>; <another path>',
    `    - <step>: skipped | ${OWNER} OK'd <YYYY-MM-DD HH:MM> | <what is lost>`, '',
    ...STEPS.flatMap(([k, what]) => [`<!-- ${what} -->`, `- ${k}:`]), '',
  ].join('\n'));
  console.log(`Wrote ${file}. ${STEPS.length} steps to prove.`);
  process.exit(0);
}

if (!fs.existsSync(file)) {
  console.log(`GATE CLOSED: no ${file}. Run "node checks-gate.mjs init" in the project and fill it in.`);
  process.exit(1);
}

const lines = new Map();
const problems = [];
for (const raw of fs.readFileSync(file, 'utf8').replace(/<!--[\s\S]*?-->/g, '').split(/\r?\n/)) {
  const m = raw.match(/^[-*]\s+(?:\[.\]\s*)?`?([a-z][a-z-]*)`?\s*:\s*(.*)$/i); // example lines are indented, so they don't match
  if (!m) continue;
  const key = m[1].toLowerCase();
  if (!STEPS.some(([k]) => k === key)) problems.push(`${key}: not a step this gate knows (typo?)`);
  else if (lines.has(key)) problems.push(`${key}: listed twice`);
  else lines.set(key, m[2].trim());
}

const hasFile = (p) => {
  const st = fs.statSync(p);
  if (st.isFile()) return st.size > 0;
  return st.isDirectory() && fs.readdirSync(p, { withFileTypes: true }).some((e) => !e.name.startsWith('.') && hasFile(path.join(p, e.name)));
};
// Proof must live in the project, or in the shared references/ folder (the nearest folder above the
// project that has one; CHECKS_REFERENCES overrides it). Nothing else counts, and no ../ or link escapes.
const real = (p) => { try { return fs.realpathSync(p); } catch { return path.resolve(p); } };
const realRoot = real(root);
function findRefs() {
  if (process.env.CHECKS_REFERENCES) return real(process.env.CHECKS_REFERENCES);
  for (let d = path.dirname(realRoot); d !== path.dirname(d); d = path.dirname(d)) {
    if (fs.existsSync(path.join(d, 'references')) && fs.statSync(path.join(d, 'references')).isDirectory()) return real(path.join(d, 'references'));
  }
  return null;
}
const refs = findRefs();
const inside = (p, dir) => { const rel = path.relative(dir, p); return rel === '' || (!rel.startsWith('..') && !path.isAbsolute(rel)); };
function proofProblem(text) {
  const p = text.replace(/^`|`$/g, '').trim();
  if (/^https?:/i.test(p)) return `"${p}" is a link; save the evidence as a file`;
  const abs = path.resolve(root, p.startsWith('~/') ? path.join(os.homedir(), p.slice(2)) : p);
  if (abs === file) return 'CHECKS.md is not proof of itself';
  if (abs === root || abs === path.dirname(file)) return `"${p}" is too broad; name the file or its own folder`;
  if (!fs.existsSync(abs)) return `proof not found: ${p}`;
  const where = real(abs);
  if (!inside(where, realRoot) && !(refs && inside(where, refs))) return `"${p}" is outside the project${refs ? ' and the shared references folder' : ''}; proof must be this project's own evidence`;
  return hasFile(abs) ? null : `proof is empty: ${p}`;
}

const okd = new RegExp(`^${OWNER.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')} OK['\u2019]?d\\s+(\\d{4})-(\\d{2})-(\\d{2})[ T](\\d{2}):(\\d{2})\\b`, 'i');
const skipped = [];
for (const [key, what] of STEPS) {
  const value = lines.get(key);
  if (value === undefined) { problems.push(`${key}: line is missing (${what})`); continue; }
  if (!value) { problems.push(`${key}: blank (${what})`); continue; }
  const [status, ...rest] = value.split('|').map((s) => s.trim());
  if (/^done$/i.test(status)) {
    const proofs = (rest[0] || '').split(';').map((s) => s.trim()).filter(Boolean);
    if (!proofs.length) problems.push(`${key}: done, but no proof path`);
    for (const p of proofs) { const bad = proofProblem(p); if (bad) problems.push(`${key}: ${bad}`); }
  } else if (/^skipped$/i.test(status)) {
    const m = (rest[0] || '').match(okd);
    const [y, mo, d, hh, mm] = m ? m.slice(1).map(Number) : [];
    const when = m && new Date(y, mo - 1, d, hh, mm);
    const real = when && when.getMonth() === mo - 1 && when.getDate() === d && hh < 24 && mm < 60;
    if (!real) problems.push(`${key}: skipped without "${OWNER} OK'd <YYYY-MM-DD HH:MM>". Ask ${OWNER} first`);
    else if (when > new Date()) problems.push(`${key}: ${OWNER}'s OK is dated in the future`);
    else skipped.push(`${key} (${rest.join(', ')})`);
  } else problems.push(`${key}: starts with "${status}"; use "done | <proof>" or "skipped | ${OWNER} OK'd <date time>"`);
}

for (const s of skipped) console.log(`  skipped: ${s}`);
for (const p of problems) console.log(`  FAIL ${p}`);
console.log(problems.length
  ? `GATE CLOSED: ${problems.length} problem(s) in ${file}. Don't tell ${OWNER} it's ready.`
  : `GATE OPEN: ${STEPS.length - skipped.length} steps proven, ${skipped.length} skipped with ${OWNER}'s OK.${skipped.length ? ' Name the skipped ones in your message.' : ''}`);
process.exit(problems.length ? 1 : 0);
