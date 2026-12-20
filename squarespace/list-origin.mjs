// PROOF OF ORIGIN OF A BLOCK LIST (work order 6, owner 8 Dec 2026). A page list is made ONLY by the converter from the
// grid page: grid-design.mjs start -> the grid page design/grid-<page>.html (drawn by hand, look rounds) -> grid-design
// done / html-to-layout.mjs --write. The converter STAMPS the list it writes:
//   "origin": { "tool": "html-to-layout", "grid": "design/grid-<page>.html", "gridFingerprint", "listFingerprint",
//               "commit", "at" }
// The builder and the list check refuse a list without the stamp, a list changed after converting (its fingerprint
// differs) and a list whose grid page changed after converting (convert again). A client's design folder holds no
// scripts: a page made by a one-off script (make-<page>.mjs, gen-<page>.mjs; seen 6-7 Dec 2026 on two sites) is
// refused. Why: the same shortcuts came back on every site (per-page scripts instead of the normal path).
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { execFileSync } from 'node:child_process';
import { designChoice, LIST_MARK } from '../scripts/design-vs-built.mjs';

export const ORIGIN_TOOLS = ['html-to-layout'];
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const sha = (s) => crypto.createHash('sha256').update(s).digest('hex').slice(0, 16);
/** The list without its stamp (what the fingerprint covers). */
export const listBody = (list) => { const { origin, ...rest } = list ?? {}; return rest; };
/** The fingerprint of a list (key order and spacing do not count). */
export const listFingerprint = (list) => sha(JSON.stringify(canon(listBody(list))));
/** The fingerprint of a grid page's text (line ends do not count). */
export const gridFingerprint = (text) => sha(String(text ?? '').replace(/\r\n/g, '\n'));

/** The tool's commit, "+changes" when the working copy has uncommitted tool changes. */
export function toolCommit(root = process.cwd()) {
  try {
    const head = execFileSync('git', ['rev-parse', '--short', 'HEAD'], { cwd: root, encoding: 'utf8' }).trim();
    const dirty = execFileSync('git', ['status', '--porcelain', '--', 'scripts', 'squarespace', 'server'], { cwd: root, encoding: 'utf8' }).trim();
    return dirty ? `${head}+changes` : head;
  } catch { return 'unknown'; }
}

/** The list with its stamp (pure but for the time). gridRel = the grid page path from the client folder. */
// helper = a helper chat that converted it (SQSP_HELPER; helper chats only with the owner's OK, knowledge/BAD-HABITS.md)
export function stampList(list, { tool = 'html-to-layout', gridRel, gridText, commit = 'unknown', at = new Date().toISOString(), helper = process.env.SQSP_HELPER || null, test = null }) {
  const body = listBody(list);
  return { ...body, origin: { tool, grid: String(gridRel).replace(/\\/g, '/'), gridFingerprint: gridFingerprint(gridText), listFingerprint: listFingerprint(body), commit, at, ...(helper ? { helper } : {}), ...(test ? { test } : {}), ...(measuredMeta(gridText) ? { measured: measuredMeta(gridText).text } : {}) } };
}

/** A TEST list (owner 8 Dec 2026, grid-design.mjs done --test: built on a hidden page for a test at 0 basic faults, never
 * published): its test record { at, record }, else null. pageTestBuild reads the page list of a client folder. */
export const testBuildOf = (list) => list?.origin?.test ?? null;
export function pageTestBuild(clientDir, page) {
  try { return testBuildOf(JSON.parse(fs.readFileSync(path.join(clientDir, 'design', 'layout', `${page}.json`), 'utf8'))); } catch { return null; }
}

/** The origin faults of a list (pure). gridText = the grid page as it is now (null = not found). */
export function originFaults(list, { gridText } = {}) {
  const o = list?.origin;
  if (!o) return ['NO ORIGIN: this list was not made by the converter (grid page -> node scripts/grid-design.mjs done / html-to-layout.mjs --write). Lists written by hand or by a page script are refused (work order 6)'];
  const out = [];
  if (!ORIGIN_TOOLS.includes(o.tool)) out.push(`ORIGIN: made by "${o.tool}", not by the converter`);
  if (o.listFingerprint !== listFingerprint(list)) out.push('ORIGIN: the list was changed after converting (a fix goes into the grid page, then convert again)');
  if (gridText == null) out.push(`ORIGIN: the grid page ${o.grid ?? '?'} is missing (the list must come from a stored grid page)`);
  else if (o.gridFingerprint !== gridFingerprint(gridText)) out.push(`ORIGIN: the grid page ${o.grid} changed after converting: convert again (node scripts/grid-design.mjs done)`);
  return out;
}

const SCRIPT = /\.(mjs|cjs|js|ts|py|sh|ps1|bat)$/i;
/** Script files inside a client's design folder (one-off page scripts are not allowed there). */
export function scriptFiles(designDir) {
  const out = [];
  const walk = (d) => { let es = []; try { es = fs.readdirSync(d, { withFileTypes: true }); } catch { return; }
    for (const e of es) { const p = path.join(d, e.name); if (e.isDirectory()) { if (e.name !== 'node_modules') walk(p); } else if (SCRIPT.test(e.name)) out.push(p); } };
  walk(designDir);
  return out;
}

/** Every origin fault of one page of a client: the stamp + script files in the design folder. */
export function pageOriginFaults(clientDir, page) {
  const lf = path.join(clientDir, 'design', 'layout', `${page}.json`);
  let list = null; try { list = JSON.parse(fs.readFileSync(lf, 'utf8')); } catch { return [`ORIGIN: the list ${page}.json cannot be read`]; }
  const gridRel = list?.origin?.grid ?? `design/grid-${page}.html`;
  let gridText = null; try { gridText = fs.readFileSync(path.join(clientDir, gridRel), 'utf8'); } catch { /* missing */ }
  const out = originFaults(list, { gridText });
  // item 14 (required): a page with a REAL approved design must be MEASURED from it (the list's proof, and the grid page's)
  if (list?.origin) { let ap = null; try { ap = approvedOf(clientDir, page); } catch { /* none */ } out.push(...measuredFaults(list.origin.measured ?? null, ap)); }
  for (const f of scriptFiles(path.join(clientDir, 'design'))) out.push(`SCRIPT IN THE DESIGN FOLDER: ${path.relative(clientDir, f).replace(/\\/g, '/')} (no per-page scripts: the normal path or ONE shared tool; move it out)`);
  return out;
}

// ---------------------------------------------------------------- MEASURED FROM THE APPROVED DESIGN (item 14, required)
// Owner 8 Dec 2026: "a grid page for a design that has an approved HTML version must come from the measure tool (proof
// of origin says 'measured from approved <file>'). A hand-drawn grid page is refused by the converter/builder."
// grid-design.mjs start --from-design writes into the grid page:
//   <meta name="grid-origin" content="measured from approved design/free-design-home.html sha <16hex>">
// The converter copies it into the list's origin ("measured"); the converter, the list check and the builder refuse a
// page whose approved design is a REAL free design (not a list drawing: sites designed as grid pages are not concerned)
// when the proof is missing, names another file, or the design changed after measuring (measure again).
export const designFingerprint = (text) => sha(String(text ?? '').replace(/\r\n/g, '\n'));
export const measuredMetaTag = (rel, designText) => `<meta name="grid-origin" content="measured from approved ${String(rel).replace(/\\/g, '/')} sha ${designFingerprint(designText)}">`;
/** The proof in a grid page (pure): { rel, sha, text } or null. */
export function measuredMeta(gridText) {
  const m = /<meta name="grid-origin" content="measured from approved ([^"]+?) sha ([0-9a-f]{16})">/.exec(String(gridText ?? ''));
  return m ? { rel: m[1], sha: m[2], text: `measured from approved ${m[1]} sha ${m[2]}` } : null;
}
/** The measure faults (pure). proof = measuredMeta(...) or the list's origin.measured text; approved = { rel, text, real }
 * (designChoice of the page; null = no approved design). */
export function measuredFaults(proof, approved) {
  if (!approved?.real) return [];
  const p = typeof proof === 'string' ? measuredMeta(`<meta name="grid-origin" content="${proof}">`) : proof;
  const fix = 'node scripts/grid-design.mjs start <id> <page> --from-design, then the look rounds, then done';
  if (!p) return [`NOT MEASURED: the page has an approved design (${approved.rel}) but its grid page was not made by the measure tool (a hand-drawn grid page is refused): ${fix}`];
  if (p.rel !== String(approved.rel).replace(/\\/g, '/')) return [`NOT MEASURED: the grid page was measured from ${p.rel}, the approved design is ${approved.rel}: ${fix}`];
  if (p.sha !== designFingerprint(approved.text)) return [`NOT MEASURED: the approved design ${approved.rel} changed after the grid page was measured: ${fix}`];
  return [];
}
/** The approved design of a page as { rel (from the client folder), text, real } or null (reads the design folder). */
export function approvedOf(clientDir, page) {
  const c = designChoice(path.join(clientDir, 'design'), page);
  if (!c.file) return null;
  const text = fs.readFileSync(c.file, 'utf8');
  return { rel: path.relative(clientDir, c.file).replace(/\\/g, '/'), text, real: !LIST_MARK.test(text) };
}
