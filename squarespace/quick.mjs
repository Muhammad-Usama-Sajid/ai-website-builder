// QUICK EDIT (27 Nov 2026, owner: "a small task took 25 minutes"). One browser tab for the whole job, works on
// private (trial) sites too, and follows the fast way of working (knowledge/archive/owner-rules/feedback-quick-edits.md):
//   measure once -> TRY every change in the open page (nothing saved) -> save ONCE (CSS + page) only when the try
//   shows no new fault -> check once -> desktop + phone pictures in one run.
//
//   node squarespace/quick.mjs <siteUrl> run <job.json> [--write] [--force]   try a job; --write saves it after the try
//   node squarespace/quick.mjs <siteUrl> check <page> [--widths 1440,390] [--shots]   faults at every width, one load
//   node squarespace/quick.mjs <siteUrl> inspect <page> <blockId ...> [--widths 1440,390]   what Squarespace does
//   node squarespace/quick.mjs <siteUrl> css [filter]                  list the live Custom CSS parts (backup saved)
//
// job.json (paths relative to the job file):
//   { "page": "best-tools",   (css also takes "removeGroups": [{"name": "blocks of home", "keep": ["section background"]}])
//     "css": { "remove": ["Best Tools >"], "add": "my-part.css" },    // parts by heading; add = a file or CSS text
//       ("replace": [headings] = removed when there, no error when not; every added part passes the CSS GUARD:
//        buttons / gradients / photo treatments / native component parts, else "commentId": "<the owner's board comment \"OK CSS <part>\">" (W2 F);
//        phase 3: a part whose heading is already there is REPLACED; the SAVE still refuses hidden styling - page
//        rules beyond gradient / shade / shadow / hover pass only by design/allowed-code.json, job "client": "<id>")
//     "changes": { "sections": [ ... ] } | "changesFile": "changes.json",  // layout-changes.mjs format
//     "pageCss": { "add": "<file or CSS>", "replace": [words] },   // LIVE-SITE PAGE-ONLY: the page's own CSS in its page
//       header code injection (one <style data-site-builder="page-kit">, squarespace/live-page-only.mjs); saved after the page
//     "widths": [1440, 1280, 1024, 390, 375, 360], "shots": [1440, 390] }
// Faults measured at every width: page wider than the screen, block content spilling past its block, the visible
// content of two blocks overlapping, and (28 Nov, owner: "these look errors were not caught") LOOK faults: a word
// broken over two lines (broken-word), text over 72px on a phone (big-text), content 1-12px from the page edge or
// text under 16px (page-edge), content on a box under 20px (phone 16px) from its edge or across it (box-edge), text
// under 24px from its section's top or bottom (section-edge), two stacked text/button blocks under 14px apart
// (block-gap), a face in a photo sliced by its crop (face-cut, faces.py / YuNet; fix: the "faces" command below).
//   node squarespace/quick.mjs <siteUrl> faces <page ...> [--write]   photos' focal points on the faces (native)
// "New" = in the try (or after the save) but not before. Heading/text line
// counts of the changed blocks are reported. Writes need SQSP_SITE_URL = the site (no site is written by accident).
// Output: data/quick/<host>/<page>/<time>/ (report.md, faults.json, pictures).
import { pacedEval } from './site-pace.mjs';
import { breakOnlyAt1000 } from './v11-rules.mjs';
import { cropCutFaults, siteGapFaults } from './v13-rules.mjs';
import { v14Faults, v14AtWidth } from './v14-rules.mjs';
import { layoutFactsInPage } from './layout-facts.mjs';
import { checkTips } from '../scripts/phase-page.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { createHash } from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { withSaveLock } from './runtime.js';
import { ensureSignedIn } from './site-signin.mjs';
import { stopAndTell } from './stop-tell.mjs';
import { getCustomCss, saveCustomCss, saveBackup, writeGuard, hostOf, lessProblems, compiledCssProblems } from './site-styles-data.mjs';
import { saveDocument, pageDoc } from './page-data-blocks.mjs';
import { applyLayoutChanges, readBackCheck, removedIds, trialExtras, trialCards, trialDrawn, trialAlignCss, trialFillCss, withoutHeldButtonEdges } from './layout-changes.mjs';
import { cssParts, removeParts, removePartsNaming, removeGroup, compileLess, rebaseCssEdit, trialBaseCss } from './css-parts.mjs';
import { cssAddCheck } from './recipes/native-component-css.mjs';
import { partHeadingRx, allowedScriptsOf, clientOfSite } from './code-rules.mjs';
import { assertNotOwnerManaged } from './hard-rules.mjs';
import { useSwitch, switchUsed } from './rule-switches.mjs';
import { cssPartsApproval, recordReasons, readBuilt } from './approvals.mjs';
import { compareFaults, noCompareMessage } from './quick-compare.mjs';
import { readExceptions, applyExceptions, acceptedLine } from './exceptions.mjs';
import { measureCall, embedsCall, EMBED_RX, setThinShapes, setV12, setV13 } from './quick-measure.mjs';
export { measureCall };
import { pythonPath } from '../scripts/local-tools.mjs';
import { mainFaces } from './face-rules.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');
if (!process.env.SQSP_SHARED_CDP) process.env.SQSP_SHARED_CDP = 'http://127.0.0.1:9555';
const CDP = process.env.SQSP_SHARED_CDP;
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const T0 = Date.now();
const secs = () => `${((Date.now() - T0) / 1000).toFixed(0)}s`;
const log = (...a) => console.log(`[${secs()}]`, ...a);
const argv = process.argv.slice(2);
const flag = (n) => argv.includes(n);
const opt = (n, d) => { const i = argv.indexOf(n); return i > 0 ? argv[i + 1] : d; };
const positional = argv.filter((a, i) => !a.startsWith('--') && !(i > 0 && ['--widths'].includes(argv[i - 1])));
const [siteArg, cmd, ...rest] = positional;
if (!siteArg || !cmd) { console.log(fs.readFileSync(fileURLToPath(import.meta.url), 'utf8').split('\n').slice(4, 9).join('\n')); process.exit(2); }
const SITE = siteArg.replace(/\/$/, ''); const ORIGIN = new URL(SITE).origin; const HOST = hostOf(SITE);
// owner 15 Dec 2026 (F2): "1440 = desktop, 390 = mobile. These are the real checks. 1000 is only a safety check. It finds
// texts or buttons that break onto a second line" (was [1440, 1280, 1024, 390, 375, 360]; the faces job keeps its own list)
const DEFAULT_WIDTHS = [1440, 1000, 390];

// ------------------------------------------------------------------ session: one tab for data, one for the view
let browser; let ctx; let tab; let view;
async function open() {
  for (let i = 0; i < 3 && !browser; i++) browser = await chromium.connectOverCDP(CDP, { timeout: 120000 }).catch((e) => { if (i === 2) throw e; return null; });
  ctx = browser.contexts()[0];
  tab = await ctx.newPage();
  // a failure here closes the tab at once (1 Dec 2026: 34 robots.txt tabs left open); after it, close() in the run's
  // finally closes both tabs
  try {
    await tab.goto(`${ORIGIN}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 });
    const s = await ensureSignedIn(ctx, tab, ORIGIN, { log });
    if (!s.ok) throw new Error(`not signed in to ${HOST} (HTTP ${s.status}); sign in with the Site Builder browser first`);
    log(`signed in to ${HOST}${s.refreshed ? ' (sign-in refreshed)' : ''}`);
  } catch (e) { await close(); throw e; }
}
async function close() { await view?.close().catch(() => {}); await tab?.close().catch(() => {}); await browser?.close().catch(() => {}); }
const api0 = (u, { method = 'GET', json = undefined, form = undefined } = {}) => tab.evaluate(async ([u, method, json, form]) => {
  const crumb = decodeURIComponent((document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) || [])[1] || '');
  const headers = {}; let body;
  if (method !== 'GET') headers['X-CSRF-Token'] = crumb;
  if (json !== undefined) { headers['Content-Type'] = 'application/json'; body = json; }
  if (form !== undefined) { headers['Content-Type'] = 'application/x-www-form-urlencoded; charset=UTF-8'; body = new URLSearchParams(form).toString(); }
  const r = await fetch(u, { method, credentials: 'include', cache: 'no-store', headers, body });
  return { status: r.status, text: await r.text() };
}, [u, method, json, form]);
// W3b G4: a 401 / 403 gets the ONE sign-in handshake (ensureSignedIn stops by itself when that is not enough); still
// refused after it = STOP and tell the board (stop-tell.mjs), never a retry loop
async function api(u, o) {
  let r = await api0(u, o);
  if (r.status !== 401 && r.status !== 403) return r;
  await ensureSignedIn(ctx, tab, ORIGIN, { log });
  r = await api0(u, o);
  if (r.status === 401 || r.status === 403) throw stopAndTell('sign-in lost', `${u} answered HTTP ${r.status} after the sign-in handshake`, { site: SITE, log });
  return r;
}
async function collectionId(page) {
  const r = await api(`/${page === 'home' ? '' : page}?format=json`);
  try { const id = JSON.parse(r.text).collection?.id; if (id) { (await import('./save-stamp.mjs')).notePage(SITE, page, id); return id; } } catch { /* below */ }
  throw new Error(`the page /${page} gave no collection id (HTTP ${r.status})`);
}

// ------------------------------------------------------------------ the view: the page in a same-origin iframe
// (a signed-in top-level visit is sent to the editor, and a trial site is private: the iframe shows the real page)
let frame = null; let curW = 0;
async function loadView(page, width) {
  if (!view) view = await ctx.newPage();
  const h = width < 600 ? 844 : 900;
  await view.setViewportSize({ width, height: h });
  if (!view.url().startsWith(ORIGIN)) await view.goto(`${ORIGIN}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 60000 });
  const p = page === 'home' || page === '' ? '/' : `/${page.replace(/^\//, '')}`;
  await view.evaluate(({ src, w, h }) => {
    document.documentElement.innerHTML = '<head><style>html,body{margin:0;padding:0;overflow:hidden}</style></head><body></body>';
    const f = document.createElement('iframe'); f.id = 'v'; f.src = src; f.style.cssText = `border:0;display:block;width:${w}px;height:${h}px`;
    document.body.appendChild(f);
  }, { src: `${ORIGIN}${p}?nocache=${Date.now()}`, w: width, h });
  frame = null;
  for (let i = 0; i < 120 && !frame; i++) { await sleep(500); frame = view.frames().find((f) => f !== view.mainFrame() && f.url().startsWith(ORIGIN + p)); }
  if (!frame) throw new Error(`the page ${p} did not load in the view`);
  await frame.waitForLoadState('load', { timeout: 90000 }).catch(() => {});
  await sleep(1500);
  const secCount = await frame.evaluate(() => document.querySelectorAll('section[data-section-id]').length);
  if (!secCount) throw new Error(`the page ${p} shows no sections (wrong address, or not signed in)`);
  await scrollAll(); curW = width;
  await waitEmbeds();
}
// MAPS AND WIDGETS (owner 8 Dec 2026, WRK HRD map): the measure waits until every code block that runs a script has drawn
// something (its tiles, its iframe, its text), at most 20 s; one that drew nothing by then counts as its whole block
// (a map is not empty space) and the log says so.
async function waitEmbeds(ms = 20000) {
  const t0 = Date.now(); let n = 0;
  while ((n = await frame.evaluate(embedsCall(false))) && Date.now() - t0 < ms) await sleep(500);
  if (n) { await frame.evaluate(embedsCall(true)); log(`${n} code block(s) with a script drew nothing in ${ms / 1000} s: each counts as its whole block`); }
  else if (Date.now() - t0 > 400) log(`waited ${((Date.now() - t0) / 1000).toFixed(1)} s for a map / widget to draw`);
}
async function scrollAll() { // load lazy pictures and run scroll animations once
  const H = await frame.evaluate(() => document.documentElement.scrollHeight);
  for (let y = 0; y < H; y += 700) { await frame.evaluate((yy) => scrollTo({ top: yy, behavior: 'instant' }), y); await sleep(80); }
  await frame.evaluate(() => scrollTo({ top: 0, behavior: 'instant' })); await sleep(600);
}
async function setWidth(w) {
  if (w === curW) return;
  const h = w < 600 ? 844 : 900;
  await view.setViewportSize({ width: w, height: h });
  await view.evaluate(({ w, h }) => { const f = document.getElementById('v'); f.style.width = `${w}px`; f.style.height = `${h}px`; }, { w, h });
  await sleep(900); curW = w;
}

// ------------------------------------------------------------------ measuring: squarespace/quick-measure.mjs (W5, 4 Dec 2026)
// ------------------------------------------------------------------ faces in photos (owner 28 Nov: "some photos crop
// the faces; put the focal point on the face"). Each photo is fetched once (the public CDN copy, 1000px), its faces are
// found offline (faces.py, YuNet) and kept in data/faces/cache.json. A MAIN face (score >= 0.75, at least half the
// size of the biggest face, drawn at least 20px tall) needs its face box plus head room (a quarter of the face's
// height above it, for hair and caps) inside the visible crop; else the picture gets a face-cut fault.
const FACE_DIR = path.join(DATA, 'faces'); const FACE_CACHE = path.join(FACE_DIR, 'cache.json');
let faceCache = null;
// CARDS (owner W5H, 4 Dec 2026: "inside a card, title, text and link may sit in adjacent rows"): the blocks of each card
// (a unit copy); the 14px empty-row rule is not used between two blocks of ONE card. From the page's build record, and in
// the try also from the job's card keys.
let CARDS = [];
const recordCards = (client, page) => { try { return client ? readBuilt(client, page).units.flatMap((u) => u.copies ?? []) : []; } catch { return []; } };
// CHECK VERSION 10 (owner 14 Dec 2026): thin line shapes count as content in phone-space on a site judged with v10
// (quick-measure.mjs setThinShapes: every measureCall of this run sends it)
const versionOf = async (client) => { try { const { judgeVersion } = await import('./check-version.mjs'); return Number(client ? judgeVersion(client) : 0) || 0; } catch { return 0; } };
const thinFor = async (client) => (await versionOf(client)) >= 10;
// CHECK VERSION 12 (owner 17 Dec 2026): the v12 look rules for a v12 site (quick-measure.mjs setV12; at 1000 the overlaps too)
let V12_ON = false;
const v12For = async (client, page) => { const v = await versionOf(client); V12_ON = v >= 12; setV12(V12_ON); V13_ON = v >= 13; setV13(V13_ON); V14_ON = v >= 14; USUAL = { client, page }; };
// CHECK VERSION 14 (owner 19 Dec 2026, his Northwind 2 + Brightleaf look: "next time these issues must not come again"): the
// page's layout facts at every width (layout-facts.mjs) judged by v14-rules.mjs: phone gaps, unequal rows, the hero
// place, centring, button pairs, phone cuts
let V14_ON = false;
// CHECK VERSION 13 (owner 18 Dec 2026): the v13 look rules for a v13 site (quick-measure.mjs setV13) plus two that need more
// than one measure: the phone crop vs the computer (cropCutFaults) and the site's usual button-stack gap over the OTHER
// pages (siteGapFaults; data/clients/<id>/look-usual.json, written by every check of a page)
let V13_ON = false; let USUAL = null; // USUAL = { client, page } of this run
const usualFile = (client) => path.join(DATA, 'clients', client, 'look-usual.json');
const readUsual = (client) => { try { return JSON.parse(fs.readFileSync(usualFile(client), 'utf8')); } catch { return {}; } };
const pageKey = (p) => String(p ?? '').replace(/^\//, '').replace(/^new-/, '') || 'home'; // the hidden new-<slug> copy is the same page
const stackGaps = (m) => (m?.pairs ?? []).filter((p) => p.kind === 'stack').map((p) => p.px);
function addV13Faults(res) {
  for (const f of cropCutFaults(res)) res[f.w].faults.push({ type: f.type, ids: f.ids, px: f.px, text: f.text });
  if (!USUAL?.client) return;
  const all = readUsual(USUAL.client);
  for (const w of Object.keys(res)) {
    const others = Object.entries(all).filter(([pg]) => pg !== pageKey(USUAL.page)).flatMap(([, v]) => v?.[w] ?? []);
    const mine = (res[w].pairs ?? []).filter((p) => p.kind === 'stack');
    for (const r of siteGapFaults(mine, others)) res[w].faults.push({ type: 'site-gap', ids: `${r.a} / ${r.c}`.slice(0, 60), px: r.px, text: `"${r.a}" over "${r.c}": ${r.px}px, the site's usual ${r.usual}px (other pages)` });
  }
}
/** After a CHECK of the real page: its stacked button gaps per width go into the site's usual (look-usual.json). */
function storeUsual(res) {
  if (!V13_ON || !USUAL?.client) return;
  const all = readUsual(USUAL.client); all[pageKey(USUAL.page)] = Object.fromEntries(Object.keys(res).map((w) => [w, stackGaps(res[w])]));
  fs.mkdirSync(path.dirname(usualFile(USUAL.client)), { recursive: true }); fs.writeFileSync(usualFile(USUAL.client), `${JSON.stringify(all, null, 1)}\n`);
}
const measure = (args) => frame.evaluate(measureCall({ cards: CARDS, ...args }));
const imgFile = (src) => path.join(FACE_DIR, 'img', `${createHash('sha1').update(src).digest('hex').slice(0, 16)}.jpg`);
async function facesFor(srcs) {
  faceCache ??= fs.existsSync(FACE_CACHE) ? JSON.parse(fs.readFileSync(FACE_CACHE, 'utf8')) : {};
  const missing = [...new Set(srcs)].filter((s) => !(s in faceCache));
  if (missing.length) {
    fs.mkdirSync(path.join(FACE_DIR, 'img'), { recursive: true });
    const list = [];
    for (const s of missing) {
      const file = imgFile(s);
      if (!fs.existsSync(file)) {
        const r = await fetch(`${s}?format=1000w`).catch(() => null);
        if (!r?.ok) { faceCache[s] = null; continue; }
        fs.writeFileSync(file, Buffer.from(await r.arrayBuffer()));
      }
      list.push({ key: s, file });
    }
    if (list.length) {
      const { execFileSync } = await import('node:child_process');
      const lf = path.join(FACE_DIR, `list-${process.pid}.json`); fs.writeFileSync(lf, JSON.stringify(list));
      const py = pythonPath();
      try { Object.assign(faceCache, JSON.parse(execFileSync(py, ['-I', path.join(HERE, 'faces.py'), lf], { encoding: 'utf8', timeout: 300000 }))); } finally { fs.rmSync(lf, { force: true }); }
      log(`faces: ${list.length} new picture(s) searched`);
    }
    fs.writeFileSync(FACE_CACHE, JSON.stringify(faceCache));
  }
  return faceCache;
}
/** The visible part of a drawn picture as fractions of the picture (u0..u1 across, v0..v1 down), for a crop position. */
function visiblePart(p, nw, nh, px = p.px, py = p.py) {
  const s = Math.max(p.W / nw, p.H / nh); const dw = nw * s; const dh = nh * s;
  const ox = (p.W - dw) * px; const oy = (p.H - dh) * py;
  return { u0: (p.cL - p.L - ox) / dw, u1: (p.cR - p.L - ox) / dw, v0: (p.cT - p.T - oy) / dh, v1: (p.cB - p.T - oy) / dh, dw, dh };
}
// (the main faces: face-rules.mjs mainFaces; 14 Dec 2026: a lone small unsure face is none, e.g. a coin on a letter photo)
/** A face is CUT when the crop's edge slices it (part of its face box with head room shows, part does not); a face
 * wholly outside the crop is not a fault (a wide group photo in a tall phone frame shows fewer people), unless NO
 * main face shows at all. out = the cost the focal-point search makes smallest (sliced faces weigh most). */
function faceCut(p, f, px, py) {
  const v = visiblePart(p, f.w, f.h, px, py); let out = 0; let cut = 0; let worstPx = 0; let shown = 0;
  const faces = mainFaces(f, v.dh);
  for (const [x, y, w, h] of faces) {
    const n0 = Math.max(0, x - 0.05 * w); const n1 = Math.min(1, x + 1.05 * w); const m0 = Math.max(0, y - 0.25 * h); const m1 = Math.min(1, y + 1.02 * h);
    const ix = Math.max(0, Math.min(n1, v.u1) - Math.max(n0, v.u0)); const iy = Math.max(0, Math.min(m1, v.v1) - Math.max(m0, v.v0));
    const frac = (ix * iy) / ((n1 - n0) * (m1 - m0));
    if (frac <= 0.001) { out += 1; continue; }
    shown++;
    if (frac < 0.96) { cut++; out += 3 + 2 * (1 - frac); worstPx = Math.max(worstPx, Math.max((m1 - m0) - iy, ((n1 - n0) - ix) * f.w / f.h) * v.dh); }
  }
  if (faces.length && !shown) { out += 5; cut = faces.length; worstPx = Math.max(worstPx, 999); }
  return { out, cut, n: faces.length, worstPx };
}
async function addFaceFaults(m) {
  const pics = m.pics ?? []; if (!pics.length) return;
  const fc = await facesFor(pics.map((p) => p.src));
  for (const p of pics) {
    const f = fc[p.src]; if (!f?.faces?.length) continue;
    const r = faceCut(p, f, p.px, p.py);
    if (r.cut) m.faults.push({ type: 'face-cut', ids: p.id, px: Math.round(r.worstPx), text: `${r.cut} of ${r.n} face(s) cut by the crop (focal ${p.px},${p.py})` });
  }
}

async function measureAll(widths, watch, label) {
  const res = {};
  // held buttons of the try (data-quick-hold): their box-edge room is judged on the live page (withoutHeldButtonEdges)
  const held = new Set(await frame.evaluate(() => [...document.querySelectorAll('[data-quick-hold="button"], [data-quick-hold="text"]')].map((e) => [...e.classList].find((c) => c.startsWith('fe-block-'))?.slice(9)).filter(Boolean)));
  const fitHeld = new Set(await frame.evaluate(() => [...document.querySelectorAll('[data-quick-fit="1"]')].map((e) => [...e.classList].find((c) => c.startsWith('fe-block-'))?.slice(9)).filter(Boolean)));
  const v14 = {}; // v14 faults per width, added after the 1000 filter (at 1000 only the words past an edge: v14-rules.mjs V14_AT_1000)
  for (const w of widths) {
    await setWidth(w); res[w] = await measure({ watch }); if (held.size) res[w].faults = withoutHeldButtonEdges(res[w].faults, held, fitHeld); await addFaceFaults(res[w]);
    if (V14_ON) v14[w] = v14Faults(await frame.evaluate(`(${layoutFactsInPage.toString()})()`));
  }
  // at 1000 only LINE BREAKS count, in the check, its count AND every save's before / after compare (owner 15 Dec 2026, F2;
  // the trial of 15 Dec: "16 fault(s) in all" counted 5 dropped ones at 1000 and the worker had to explain them)
  breakOnlyAt1000(res, V12_ON ? { v12: true } : {});
  for (const [w, list] of Object.entries(v14)) res[w].faults.push(...v14AtWidth(list, Number(w)));
  if (V13_ON) addV13Faults(res); // v13: the phone crop vs the computer, the site's usual gap (after the 1000 filter: phone / computer only)
  const n = Object.values(res).reduce((a, r) => a + r.faults.length, 0);
  log(`${label}: measured ${widths.join(', ')} (${n} fault(s) in all)`);
  return res;
}
// 1 Dec 2026: the compare lives in quick-compare.mjs (tested); a card text moved further from its edge is no new fault
// OWNER-APPROVED EXCEPTIONS (owner 8 Dec 2026, item 20; exceptions.mjs): a new fault his listed exception of this page
// names is accepted (and logged); every other new fault still stops the save
let EXC = { list: [], page: null };
const compare = (b, a) => {
  const r = compareFaults(b, a);
  if (!EXC.list.length) return r;
  const ap = applyExceptions(r.fresh, EXC.list, { page: EXC.page, text: fmt });
  for (const x of ap.accepted) log(acceptedLine(x, fmt));
  return { ...r, fresh: ap.kept, accepted: ap.accepted };
};
const fmt = (f) => `${f.w}px ${f.type} ${f.ids} ${f.px}px ${f.text ?? ''}`;

// ------------------------------------------------------------------ trying changes in the open page (nothing saved)
async function applyTrial({ css, touched, removed = [], extras = null }) {
  // new html that runs a script (a map): the try cannot run it, so the block is marked and counts as its whole block
  touched = touched.map((t) => (t.html != null && EMBED_RX.test(t.html) ? { ...t, embed: true } : t));
  touched = touched.map((t) => ({ ...t, alignCss: trialAlignCss(t) + trialFillCss(t) })); // 14 Dec 2026: vertical alignment and a button's Fill shown in the try
  if (extras?.copies) extras = { ...extras, copies: extras.copies.map((c) => (c.html != null && EMBED_RX.test(c.html) ? { ...c, embed: true } : c)) };
  return frame.evaluate(({ css, touched, removed, extras }) => {
    const noScripts = (h) => h.replace(/<script\b[\s\S]*?<\/script>/gi, '');
    const notes = [];
    if (css != null) {
      const links = [...document.querySelectorAll('link[href*="custom.css"], style#custom-css')];
      if (!links.length) notes.push('NO custom.css link found: the CSS trial may not match');
      for (const l of links) { if (l.tagName === 'LINK') l.disabled = true; else l.textContent = ''; }
      let s = document.getElementById('quick-trial-css');
      if (!s) { s = document.createElement('style'); s.id = 'quick-trial-css'; document.head.appendChild(s); }
      s.textContent = css;
    }
    let places = '';
    for (const t of touched) {
      const fe = document.querySelector(`.fe-block-${CSS.escape(t.id)}`);
      if (!fe) { notes.push(`block ${t.id} is not on the page`); continue; }
      if (t.html != null) {
        const target = t.kind === 'html' ? fe.querySelector('.sqs-html-content') : fe.querySelector('.sqs-block-content');
        if (target) target.innerHTML = t.embed ? noScripts(t.html) : t.html; else notes.push(`block ${t.id}: no content element for the html trial`);
        if (t.embed) fe.setAttribute('data-quick-embed', '1'); else fe.removeAttribute('data-quick-embed');
      }
      // grid-area: row-start / column-start / row-end / column-end (lines as the editor shows them)
      if (t.d) places += `@media screen and (min-width: 768px) { .fe-block-${CSS.escape(t.id)} { grid-area: ${t.d[2]} / ${t.d[0]} / ${t.d[3]} / ${t.d[1]} !important; } }\n`;
      if (t.m) places += `@media screen and (max-width: 767px) { .fe-block-${CSS.escape(t.id)} { grid-area: ${t.m[2]} / ${t.m[0]} / ${t.m[3]} / ${t.m[1]} !important; } }\n`;
      if (t.alignCss) places += t.alignCss;
    }
    // the SECTION STYLE CLASSES the save writes (height, alignment, width; layout-changes.mjs sectionStyleClasses):
    // the old class of the same kind off, the new one on (14 Dec 2026: blank "medium" sections gave 59px phone padding)
    for (const sx of extras?.sections ?? []) {
      const sec = document.querySelector(`section[data-section-id="${CSS.escape(sx.id)}"]`);
      if (!sec) { notes.push(`section ${sx.id}: not on the page, its new style classes are not shown in the try`); continue; }
      for (const c of sx.classes) { const pre = c.slice(0, c.indexOf('--') + 2); for (const o of [...sec.classList]) if (o.startsWith(pre) && o !== c) sec.classList.remove(o); sec.classList.add(c); }
    }
    // the section BACKGROUND PHOTO the save writes (layout-changes.mjs trialExtras bgPhotos, 19 Dec 2026): a section that
    // gets one holds an unseen stand-in picture in the try (the measure then treats it as a photo section, as after the
    // save); a section whose photo goes has it taken out of the try
    for (const bp of extras?.bgPhotos ?? []) {
      const sec = document.querySelector(`section[data-section-id="${CSS.escape(bp.id)}"]`);
      if (!sec) { notes.push(`section ${bp.id}: not on the page, its background photo is not shown in the try`); continue; }
      const has = sec.querySelector('.section-background img');
      if (bp.on && !has) {
        let bg = sec.querySelector('.section-background');
        if (!bg) { bg = document.createElement('div'); bg.className = 'section-background'; bg.style.cssText = 'position:absolute;inset:0;pointer-events:none'; sec.prepend(bg); }
        const im = document.createElement('img'); im.setAttribute('data-quick-trial-bg', '1'); im.alt = '';
        im.style.cssText = 'position:absolute;inset:0;width:100%;height:100%;opacity:0;pointer-events:none'; bg.appendChild(im);
      } else if (!bp.on && has) for (const bg of sec.querySelectorAll('.section-background')) { bg.classList.remove('section-background'); bg.classList.add('quick-trial-bg-off'); bg.style.display = 'none'; }
    }
    // blocks the job removes: hidden in the try, as they will be after the save
    for (const id of removed) places += `.fe-block-${CSS.escape(id)} { display: none !important; }\n`;
    // an added block the try cannot draw (a native Embed / Video player, a new text): it HOLDS its grid cells (marked
    // data-quick-embed = counted as its whole block); its real look is checked live after the save (14 Dec 2026)
    (extras?.holds ?? []).forEach((h, i) => {
      const grid = document.querySelector(`.fe-${CSS.escape(h.fe)}`);
      if (!grid) { notes.push(`added ${h.type} block: section grid .fe-${h.fe} not found, not held in the try`); return; }
      const id = `quick-trial-hold-${i + 1}`; const el = document.createElement('div');
      el.className = `fe-block fe-block-${id}`;
      // a held SHAPE or LINE keeps its kind (14 Dec 2026, The Book: a card shape laid over a photo was held as "(media)"
      // and gave a false 94px phone overlap): the measure takes it as a shape / a line, as on the saved page
      // its svg lies ABSOLUTE in the cells (16 Dec 2026, Miss Coincidence Contact + About: an in-flow svg with height
      // 100% in an auto-height grid cell falls back to its default 150px and GREW the row: false 156-191px phone-space
      // faults and big gaps under every thin label-line shape; the saved shape never grows its row)
      if (h.type === 'shape') { el.style.position = 'relative'; el.innerHTML = '<svg class="sqs-shape" width="100%" height="100%" style="display:block;position:absolute;inset:0;width:100%;height:100%"></svg>'; }
      else if (h.type === 'line') el.innerHTML = '<div class="sqs-block-horizontalrule" style="height:100%;display:flex;align-items:center"><hr style="width:100%;margin:0"></div>';
      else el.setAttribute('data-quick-embed', '1');
      // a held BUTTON (15 Dec 2026, Miss Coincidence Home: a left-aligned card button held over its whole cells "touched"
      // its card's edge, the real ~200px button does not): marked, the measure skips its box-edge room check only
      if (h.type === 'button') el.setAttribute('data-quick-hold', 'button');
      // a held FIT button (layout-changes.mjs heldFitButton, 19 Dec 2026, samleedesign Book): its "across a box's edge"
      // items are dropped from the try too (the real button is narrower than its cells)
      if (h.type === 'button' && h.fit) el.setAttribute('data-quick-fit', '1');
      // a held TEXT too (15 Dec 2026, Northwind Home: the centred numbers "01"-"03" and two card lists held over their whole
      // cells were "0px from the card's edge"; the real page measures a text by its WORDS, far from the edge)
      if (h.type === 'text') el.setAttribute('data-quick-hold', 'text');
      // its words (layout-changes.mjs heldLabel): the measure names it by them in a fault, as the saved page will
      if (h.label) el.setAttribute('data-quick-label', h.label);
      grid.appendChild(el);
      // its declared offset (layout-changes.mjs heldOffsets; Northwind Home number circles 15 Dec 2026): where the saved page draws it
      const shift = (o) => (o && (o[0] || o[1]) ? ` transform: translate(${o[0]}px, ${o[1]}px) !important;` : '');
      // its declared SCALE (layout-changes.mjs heldScales; Miss Coincidence About 16 Dec 2026: thin label-line shapes,
      // Scale y 3%, were held as whole-cell boxes across the label texts): drawn as the saved page draws it
      const grow = (s) => (s && (s[0] !== 100 || s[1] !== 100) ? ` scale: ${s[0] / 100} ${s[1] / 100} !important;` : '');
      places += `@media screen and (min-width: 768px) { .fe-block-${id} { grid-area: ${h.d[2]} / ${h.d[0]} / ${h.d[3]} / ${h.d[1]} !important;${shift(h.off?.d)}${grow(h.sc?.d)}${h.dvis ? '' : ' display: none !important;'} } }\n`;
      places += `@media screen and (max-width: 767px) { .fe-block-${id} { grid-area: ${h.m[2]} / ${h.m[0]} / ${h.m[3]} / ${h.m[1]} !important;${shift(h.off?.m)}${grow(h.sc?.m)}${h.mvis ? '' : ' display: none !important;'} } }\n`;
    });
    // 3 Dec 2026 (Wellness native text): the try shows what the save will show - the section ROW counts (Squarespace's
    // own grid rule of the section with the new count), a block's phone HIDE / SHOW, and an added COPY of a block (the
    // block's own element cloned, its new html and places). Before, these were "not shown in the try": a good job was
    // refused for false faults (texts past a section's end) and phone twins needed two saves.
    const DESK = '(min-width: 768px)'; const PHONE = '(max-width: 767px)';
    for (const r of extras?.rows ?? []) {
      const walk = (list, media) => {
        for (const ru of list) {
          if (ru.cssRules && ru.media) { walk(ru.cssRules, ru.media.mediaText); continue; }
          if (ru.selectorText !== `.fe-${r.fe}`) continue;
          const m = /grid-template-rows:\s*repeat\((\d+),\s*([^;]+);/.exec(ru.cssText); if (!m) continue;
          const desk = /min-width:\s*768px/.test(media ?? ''); const n = desk ? r.d : r.m; if (!n) continue;
          places += `@media ${desk ? media : PHONE} { .fe-${r.fe} { grid-template-rows: repeat(${n}, ${m[2].trim()} !important; } }\n`;
        }
      };
      let found = false; const was = places;
      for (const ss of document.styleSheets) { let rr; try { rr = ss.cssRules; } catch { continue; } walk(rr, null); }
      found = places !== was;
      if (!found) notes.push(`section grid .fe-${r.fe}: no row rule found, its row count is not shown in the try`);
    }
    // a text block's own padding (block value containerStyles, background on): as Squarespace draws it
    for (const p of extras?.pads ?? []) places += `#block-${CSS.escape(p.id)} .sqs-html-content { padding: ${p.pad} !important; }
`;
    const shown = 'block'; // a fluid-engine block's own display
    for (const h of extras?.hide ?? []) {
      if (h.m != null) places += `@media ${PHONE} { .fe-block-${CSS.escape(h.id)} { display: ${h.m ? 'none' : shown} !important; } }\n`;
      if (h.d != null) places += `@media ${DESK} { .fe-block-${CSS.escape(h.id)} { display: ${h.d ? 'none' : shown} !important; } }\n`;
    }
    // a COPY keeps the block's own class (its look, alignment, layer) and gets its own class FIRST (the measure names a
    // block by its first fe-block- class); its places / show-hide are written for both classes (they win over the block's)
    (extras?.copies ?? []).forEach((c, i) => {
      const tpl = document.querySelector(`.fe-block-${CSS.escape(c.template)}`);
      if (!tpl) { notes.push(`copy of ${c.template}: not on this page, not shown in the try`); return; }
      const id = `quick-trial-copy-${i + 1}`; const cl = tpl.cloneNode(true);
      cl.className = cl.className.replace(`fe-block-${c.template}`, `fe-block-${id} fe-block-${c.template}`);
      for (const el of [cl, ...cl.querySelectorAll('[id]')]) if (el.id) el.removeAttribute('id');
      if (c.html != null) {
        // a code block copy has no .sqs-html-content: its html goes into the block's content (8 Dec 2026)
        const hc = cl.querySelector('.sqs-html-content') ?? cl.querySelector('.sqs-block-content');
        if (hc) hc.innerHTML = c.embed ? noScripts(c.html) : c.html; else notes.push(`copy of ${c.template}: no html element for its new html`);
        if (c.embed) cl.setAttribute('data-quick-embed', '1'); else cl.removeAttribute('data-quick-embed');
      }
      if (c.pad) { const hc = cl.querySelector('.sqs-html-content'); if (hc) hc.style.setProperty('padding', c.pad, 'important'); }
      // an added ACCORDION: the template's items made as many as the new ones, each with its new title (closed)
      if (c.items) {
        const its = [...cl.querySelectorAll('.accordion-item')];
        if (!its.length) notes.push(`accordion copy of ${c.template}: no items found, drawn with the template's items`);
        else {
          for (const x of its.slice(c.items.length)) x.remove();
          for (let k = its.length; k < c.items.length; k++) its[0].parentElement.appendChild(its[its.length - 1].cloneNode(true));
          [...cl.querySelectorAll('.accordion-item')].forEach((x, k) => { const t = x.querySelector('.accordion-item__title'); if (t) t.textContent = c.items[k]; });
        }
      }
      tpl.parentElement.appendChild(cl);
      const sel = `.fe-block-${id}.fe-block-${CSS.escape(c.template)}`;
      places += `@media ${DESK} { ${sel} { grid-area: ${c.d[2]} / ${c.d[0]} / ${c.d[3]} / ${c.d[1]} !important; display: ${c.dvis ? shown : 'none'} !important; } }\n`;
      places += `@media ${PHONE} { ${sel} { grid-area: ${c.m[2]} / ${c.m[0]} / ${c.m[3]} / ${c.m[1]} !important; display: ${c.mvis ? shown : 'none'} !important; } }\n`;
    });
    if (places) { const s = document.createElement('style'); s.id = 'quick-trial-places'; s.textContent = places; document.head.appendChild(s); }
    return notes;
  }, { css, touched, removed, extras });
}
/** Grid places as the page shows them, vs the page data (proves the place trial uses the same numbers). */
async function gridMismatches(doc, phone) {
  const want = [];
  for (const s of (doc.regions ?? []).flatMap((r) => r.sections ?? [])) for (const g of s.fluidEngineContext?.gridContents ?? []) {
    const L = g.layout?.[phone ? 'mobile' : 'desktop']; if (!L?.start || L.visible === false) continue;
    want.push({ id: String(g.content.value.id), a: [L.start.y + 1, L.start.x + 1, L.end.y + 2, L.end.x + 2] });
  }
  return frame.evaluate((want) => want.filter((x) => { const fe = document.querySelector(`.fe-block-${CSS.escape(x.id)}`); if (!fe) return false;
    const cs = getComputedStyle(fe); return [cs.gridRowStart, cs.gridColumnStart, cs.gridRowEnd, cs.gridColumnEnd].map(Number).join() !== x.a.join(); }).map((x) => x.id), want);
}

// ------------------------------------------------------------------ pictures: full page + changed sections, one run
async function shoot(w, file, { from = 0, to = null } = {}) {
  await setWidth(w);
  const vp = view.viewportSize();
  const H = await frame.evaluate(() => document.documentElement.scrollHeight);
  const end = Math.min(H, to ?? H);
  const shots = []; let y = from;
  for (let i = 0; i < 80; i++) {
    await frame.evaluate((yy) => scrollTo({ top: yy, behavior: 'instant' }), y); await sleep(350);
    const top = await frame.evaluate(() => scrollY);
    if (shots.length === 1) await frame.evaluate(() => { const h = document.querySelector('header#header, header.header'); if (h) h.style.visibility = 'hidden'; });
    shots.push({ top, buf: await view.screenshot({ type: 'jpeg', quality: Number(process.env.QUICK_SHOT_Q ?? 72), clip: { x: 0, y: 0, width: vp.width, height: vp.height } }) });
    if (top + vp.height >= end || (shots.length > 1 && top === shots[shots.length - 2].top)) break;
    y = top + vp.height;
  }
  await frame.evaluate(() => { const h = document.querySelector('header#header, header.header'); if (h) h.style.visibility = ''; scrollTo({ top: 0, behavior: 'instant' }); });
  const total = Math.round(Math.min(end, shots[shots.length - 1].top + vp.height) - from);
  const CHUNK = 15000; const files = [];
  const canvas = await ctx.newPage();
  try {
    for (let c0 = 0, k = 1; c0 < total; c0 += CHUNK, k++) {
      const hgt = Math.min(CHUNK, total - c0);
      const imgs = shots.filter((s) => s.top - from + vp.height > c0 && s.top - from < c0 + hgt)
        .map((s) => `<img src="data:image/jpeg;base64,${s.buf.toString('base64')}" style="position:absolute;left:0;top:${Math.round(s.top - from - c0)}px;width:${vp.width}px">`).join('');
      await canvas.setViewportSize({ width: vp.width, height: 800 });
      // body overflow passes to the window, so a wrapper clips the last screen at the cut
      await canvas.setContent(`<body style="margin:0"><div style="position:relative;width:${vp.width}px;height:${hgt}px;overflow:hidden">${imgs}</div></body>`, { waitUntil: 'load' });
      const f = total > CHUNK ? file.replace(/\.jpg$/, `-part${k}.jpg`) : file;
      await canvas.screenshot({ path: f, type: 'jpeg', quality: Number(process.env.QUICK_SHOT_Q ?? 66), fullPage: true }); files.push(f);
    }
  } finally { await canvas.close().catch(() => {}); }
  return files;
}
async function sectionRange(sectionId) {
  return frame.evaluate((id) => { const s = document.querySelector(`section[data-section-id="${id}"]`); if (!s) return null; const r = s.getBoundingClientRect(); return { from: Math.max(0, Math.round(r.top + scrollY)), to: Math.round(r.bottom + scrollY) }; }, sectionId);
}
async function pictures(page, widths, sections, dir, tag) {
  const files = [];
  for (const w of widths) {
    files.push(...await shoot(w, path.join(dir, `${tag}-${page}-${w}.jpg`)));
    for (const [i, sid] of sections.entries()) { await setWidth(w); const r = await sectionRange(sid); if (r) files.push(...await shoot(w, path.join(dir, `${tag}-${page}-${w}-changed-section-${i + 1}.jpg`), r)); }
  }
  log(`pictures: ${files.length} file(s)`);
  return files;
}

// ------------------------------------------------------------------ commands
const outDir = (page) => { const d = path.join(DATA, 'quick', HOST, page.replace(/\//g, '_') || 'home', new Date().toISOString().replace(/[:.]/g, '-')); fs.mkdirSync(d, { recursive: true }); return d; };
const widthsOf = (job) => (opt('--widths') ? opt('--widths').split(',').map(Number) : job?.widths ?? DEFAULT_WIDTHS);

async function cmdCss(filter) {
  const { css } = await getCustomCss(api);
  const backup = saveBackup(SITE, 'custom-css', JSON.stringify({ css }));
  for (const p of cssParts(css)) {
    if (filter && !p.heading.toLowerCase().includes(filter.toLowerCase())) continue;
    console.log(`${String(p.n).padStart(3)}  lines ${p.from}-${p.to}  ${p.blocks.length ? `${p.blocks.length} block(s)  ` : ''}${p.heading.slice(0, 110)}`);
  }
  const live = await compiledCssProblems(api);
  log(`${css.split('\n').length} lines; backup ${backup}; on Squarespace: ${live ?? 'compiles, it shows on the site'}`);
}

async function cmdCheck(page) {
  assertNotOwnerManaged(opt('--client') ?? clientOfSite(SITE), page); // (owner-managed pages: never measured by the tool)
  const widths = widthsOf(); const dir = outDir(page);
  CARDS = recordCards(opt('--client') ?? clientOfSite(SITE), page); // --client <id>: the gate and the build pass it
  setThinShapes(await thinFor(opt('--client') ?? clientOfSite(SITE))); await v12For(opt('--client') ?? clientOfSite(SITE), page);
  await loadView(page, widths[0]);
  const m = await measureAll(widths, [], 'check'); // (measureAll keeps only line breaks at 1000)
  const lines = [];
  for (const w of widths) for (const f of m[w].faults) lines.push(fmt({ w, ...f }));
  console.log(lines.length ? lines.join('\n') : 'no faults');
  // each fault's PROBLEM and the book's tips for it (plan step 6, 15 Dec 2026: scripts/phase-page.mjs)
  const tipText = checkTips(widths.flatMap((w) => m[w].faults.map((f) => f.type))); if (tipText) console.log(tipText);
  storeUsual(m); // v13: this page's stacked button gaps go into the site's usual (look-usual.json)
  const files = flag('--shots') ? await pictures(page, [1440, 1024, 1000, 390].filter((w) => widths.includes(w)), [], dir, 'check') : [];
  fs.writeFileSync(path.join(dir, 'faults.json'), JSON.stringify(m, null, 1));
  log(`done: ${dir}${files.length ? ` (${files.length} pictures)` : ''}`);
}

// FACES (owner 28 Nov): every photo of the listed pages ("all" = every page in the site's navigation data is not
// known here: list them) measured at every width; a photo with a cut face gets the focal point that keeps every
// main face (with head room) inside the crop at EVERY width and on every listed page that shows it (the focal point
// is the picture's own, shared by all pages). --write saves it (backup first, inside the save queue, read back) and
// checks again. Review pictures (faces + crops) go to the output folder.
async function cmdFaces(pages) {
  // 1 Dec 2026 (Bloom: hero photos cut a face at 1920px only; the finish gate checks 1920, faces stopped at 1440)
  const widths = opt('--widths') ? widthsOf() : [1920, 1440, 1280, 1024, 390, 375, 360]; const write = flag('--write'); const dir = outDir(`faces-${pages.join('+')}`.slice(0, 80));
  if (write) await writeGuard(SITE);
  // uses are grouped by the picture's LIBRARY ITEM (each block / section background has its own item and focal point,
  // even when several items are copies of one file), found from the page data: block id -> imageId, section ->
  // backgroundImageId
  const seen = new Map(); // item id -> [{ page, w, p }]
  for (const page of pages) {
    const cid = await collectionId(page); const g = await pacedEval(tab, pageDoc, { id: cid });
    const doc = JSON.parse(g.text); const itemOf = new Map();
    for (const s of (doc.regions ?? []).flatMap((r) => r.sections ?? [])) {
      if (s.backgroundImageId) itemOf.set(`background of ${s.id}`, s.backgroundImageId);
      for (const b of s.fluidEngineContext?.gridContents ?? []) { const v = b.content?.value?.value; if (v?.imageId) itemOf.set(String(b.content.value.id), v.imageId); }
    }
    await loadView(page, widths[0]);
    for (const w of widths) {
      await setWidth(w); const m = await measure({ watch: [] });
      for (const p of m.pics) { const k = itemOf.get(p.id) ?? `file ${p.src}`; if (!seen.has(k)) seen.set(k, []); seen.get(k).push({ page, w, p }); }
    }
  }
  const fc = await facesFor([...seen.values()].map((u) => u[0].p.src));
  const plan = []; const report = [`# Faces: ${HOST} ${pages.join(', ')} (${new Date().toISOString()})`, ''];
  const draws = [];
  for (const [key, uses] of seen) {
    const src = uses[0].p.src;
    const f = fc[src]; if (!f?.faces?.length) continue;
    const cost = (px, py) => uses.reduce((a, u) => a + faceCut(u.p, f, px, py).out, 0);
    const cutNow = uses.map((u) => ({ ...u, r: faceCut(u.p, f, u.p.px, u.p.py) })).filter((u) => u.r.cut);
    const now = { x: uses[0].p.px, y: uses[0].p.py };
    const name = decodeURIComponent(src.split('/').pop()).slice(0, 60);
    if (!cutNow.length) { report.push(`- ${name}: faces inside the crop at every width (focal ${now.x},${now.y})`); continue; }
    let best = { x: now.x, y: now.y, c: cost(now.x, now.y) };
    for (let i = 0; i <= 50; i++) for (let j = 0; j <= 50; j++) {
      const x = i / 50; const y = j / 50;
      const c = cost(x, y) + 0.002 * Math.hypot(x - now.x, y - now.y); // the smallest move among equally good points
      if (c < best.c - 1e-9) best = { x, y, c };
    }
    const after = uses.map((u) => ({ ...u, r: faceCut(u.p, f, best.x, best.y) })).filter((u) => u.r.cut);
    const where = (l) => [...new Set(l.map((u) => `${u.page} ${u.w}px (${u.r.cut} of ${u.r.n})`))].join(', ');
    const item = key.startsWith('file ') ? null : key;
    report.push(`- ${name} (${uses[0].p.id}): cut now at ${where(cutNow)}; focal ${now.x},${now.y} -> ${best.x},${best.y}; cut after: ${after.length ? where(after) : 'none'}${item ? '' : ' (NO library item found: not set)'}`);
    if (item && (best.x !== now.x || best.y !== now.y)) plan.push({ src, name, items: [{ id: item }], x: best.x, y: best.y });
    // review picture: faces + the visible crop now (orange) and after (blue) at the narrowest and widest width
    const file = imgFile(src);
    const big = Math.max(...f.faces.map((x) => x[3]));
    const rects = [];
    for (const u of uses.filter((u, k, a) => a.findIndex((z) => z.page === u.page && z.w === u.w) === k && [1440, 1024, 390].includes(u.w))) {
      const a = visiblePart(u.p, f.w, f.h); const b = visiblePart(u.p, f.w, f.h, best.x, best.y);
      rects.push([a.u0, a.v0, a.u1, a.v1, `now ${u.w}`], [b.u0, b.v0, b.u1, b.v1, `new ${u.w}`]);
    }
    draws.push({ file, out: path.join(dir, `faces-${draws.length + 1}-${name.replace(/[^\w.-]+/g, '_')}`.replace(/(\.jpe?g)?$/i, '.jpg')), faces: f.faces.map((x) => [...x.slice(0, 4), x[4] >= 0.75 && x[3] >= 0.5 * big]), rects });
  }
  if (draws.length) {
    const { execFileSync } = await import('node:child_process'); const lf = path.join(dir, 'draw.json'); fs.writeFileSync(lf, JSON.stringify(draws));
    execFileSync(pythonPath(), ['-I', path.join(HERE, 'faces.py'), '--draw', lf], { timeout: 300000 });
  }
  console.log(report.slice(2).join('\n'));
  if (write && plan.length) {
    const bdir = path.join(DATA, 'faces', 'backups', HOST); fs.mkdirSync(bdir, { recursive: true });
    for (const c of plan) for (const it0 of c.items) {
      const r = await api(`/api/content-items/${it0.id}`); const it = JSON.parse(r.text);
      fs.writeFileSync(path.join(bdir, `${it.id}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`), r.text);
      it.mediaFocalPoint = { ...(it.mediaFocalPoint ?? {}), x: c.x, y: c.y };
      for (const k of ['pushedServices', 'pendingPushedServices', 'internalContentNode']) delete it[k]; // read-only fields the server refuses
      const put = await withSaveLock(() => api(`/api/content-items/${it.id}`, { method: 'PUT', json: JSON.stringify(it) }));
      const back = JSON.parse((await api(`/api/content-items/${it.id}`)).text).mediaFocalPoint ?? {};
      const ok = put.status < 300 && Math.abs((back.x ?? 0.5) - c.x) < 0.01 && Math.abs((back.y ?? 0.5) - c.y) < 0.01;
      // remembered, so focal-points.mjs (the design's crop) never moves a face focal point back
      if (ok) { const sf = path.join(FACE_DIR, `set-by-faces-${HOST}.json`); const set = fs.existsSync(sf) ? JSON.parse(fs.readFileSync(sf, 'utf8')) : {}; set[it.id] = { x: c.x, y: c.y, at: new Date().toISOString() }; fs.writeFileSync(sf, JSON.stringify(set, null, 1)); }
      const line = `${ok ? 'SAVED' : 'NOT SAVED'} ${c.name} (item ${it.id}): focal ${c.x},${c.y}${ok ? '' : ` (HTTP ${put.status} ${put.text.slice(0, 120)})`}`;
      log(line); report.push(`- ${line}`);
    }
    // check again on fresh loads
    for (const page of pages) {
      await loadView(page, widths[0]); const left = [];
      for (const w of widths) { await setWidth(w); const m = await measure({ watch: [] }); await addFaceFaults(m); left.push(...m.faults.filter((x) => x.type === 'face-cut').map((x) => fmt({ w, ...x }))); }
      const line = `after the save, ${page}: ${left.length ? left.join(' | ') : 'no face cut'}`; log(line); report.push(`- ${line}`);
    }
  } else if (plan.length) log(`${plan.length} picture(s) would get a new focal point: run again with --write to save`);
  fs.writeFileSync(path.join(dir, 'report.md'), report.join('\n'));
  log(`done: ${dir}`);
}

async function cmdInspect(page, ids) {
  assertNotOwnerManaged(clientOfSite(SITE), page);
  const widths = opt('--widths') ? opt('--widths').split(',').map(Number) : [1440, 390];
  await loadView(page, widths[0]);
  for (const w of widths) {
    await setWidth(w);
    const rows = await frame.evaluate((ids) => {
      const out = [];
      const pick = ['display', 'position', 'width', 'height', 'white-space', 'overflow-x', 'text-align', 'justify-content', 'align-items', 'font-size', 'line-height', 'font-weight', 'letter-spacing', 'color', 'background-color', 'opacity', 'padding', 'margin'];
      for (const id of ids) {
        // "css:<selector>" inspects the first 4 elements that match (e.g. buttons deep inside a coded block)
        if (id.startsWith('css:')) {
          for (const x of [...document.querySelectorAll(id.slice(4))].slice(0, 4)) {
            const cs = getComputedStyle(x); const r = x.getBoundingClientRect();
            out.push(`${id} ${x.tagName.toLowerCase()} [${Math.round(r.left)},${Math.round(r.top + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}] ` + [...pick, 'font-family', 'text-transform', 'text-decoration-line', 'border-bottom', 'cursor'].map((k) => `${k}:${cs.getPropertyValue(k)}`).join('; '));
          }
          continue;
        }
        const el = document.querySelector(`.fe-block-${CSS.escape(id)}`) ?? [...document.querySelectorAll('.fe-block')].find((x) => [...x.classList].some((c) => c.endsWith(id)))
          ?? document.querySelector(`section[data-section-id="${id}"]`);
        if (!el) { out.push(`${id}: not on the page`); continue; }
        const list = [el, ...el.querySelectorAll('*')].filter((x) => x.getBoundingClientRect().width > 0).slice(0, 14);
        for (const x of list) {
          const cs = getComputedStyle(x); const r = x.getBoundingClientRect();
          const cls = String(x.className?.baseVal ?? x.className ?? '').split(/\s+/).filter(Boolean).slice(0, 2).join('.');
          out.push(`${id} ${x === el ? '' : '  '}${x.tagName.toLowerCase()}${cls ? `.${cls}` : ''} [${Math.round(r.left)},${Math.round(r.top + scrollY)} ${Math.round(r.width)}x${Math.round(r.height)}] ` + pick.map((k) => `${k}:${cs.getPropertyValue(k)}`).filter((s) => !/:(normal|none|auto|static|0px|visible|start|1|rgba\(0, 0, 0, 0\))$/.test(s)).join('; '));
        }
        if (el.matches('section')) { const o = el.querySelector('.section-background-overlay'); if (o) out.push(`${id}   section overlay opacity ${getComputedStyle(o).opacity}, colour ${getComputedStyle(o).backgroundColor}`); }
      }
      return out;
    }, ids);
    console.log(`--- ${w}px\n${rows.join('\n')}`);
  }
}

async function cmdRun(jobFile) {
  const job = JSON.parse(fs.readFileSync(jobFile, 'utf8')); const base = path.dirname(path.resolve(jobFile));
  const page = job.page; if (!page) throw new Error('job.page is missing');
  assertNotOwnerManaged(job.client ?? clientOfSite(SITE), page); // (owner-managed pages: never changed by the tool)
  CARDS = recordCards(job.client ?? clientOfSite(SITE), page);
  setThinShapes(await thinFor(job.client ?? clientOfSite(SITE))); await v12For(job.client ?? clientOfSite(SITE), page);
  EXC = { list: (job.client ?? clientOfSite(SITE)) ? readExceptions(job.client ?? clientOfSite(SITE)) : [], page };
  // --force (QUICK_FORCE=1 in quick-queue.sh) turns the "no new fault" rule off: only with the owner's board comment
  // "OK SWITCH QUICK_FORCE" on the site's card, at most 24 h old (W3b G1, squarespace/rule-switches.mjs); else STOP.
  const widths = widthsOf(job); const write = flag('--write'); const force = useSwitch('QUICK_FORCE', { asked: flag('--force'), clientId: job.client ?? clientOfSite(SITE), log, consume: false });
  const dir = outDir(page); const report = [`# Quick edit: ${HOST} /${page} (${new Date().toISOString()})`, '', `Mode: ${write ? 'TRY, then SAVE' : 'TRY only (nothing saved)'}`];
  if (write) await writeGuard(SITE);
  // (ONE CHAT PER PAGE: a save claims the page; another chat's save of it is refused for 15 min: squarespace/page-claim.mjs)
  if (write) { const { claimPage } = await import('./page-claim.mjs'); claimPage(SITE, page, { what: `quick.mjs ${path.basename(jobFile)}` }); }
  // (a try of a change job without "compare" says at once that its --write will be refused: tool faults inbox, 10 Dec 2026)
  if (!write && noCompareMessage(job)) { log(noCompareMessage(job)); report.push('', noCompareMessage(job)); }

  // 1. read everything once
  let cssNow = null; let cssNew = null; let removed = []; let cssAdd = null; let liveCss = null; const autoReplace = [];
  if (job.css) {
    cssNow = (await getCustomCss(api)).css;
    saveBackup(SITE, 'custom-css', JSON.stringify({ css: cssNow }));
    cssNew = cssNow;
    if (job.css.remove) { const r = removeParts(cssNew, job.css.remove); cssNew = r.css; removed = r.removed; }
    // dropLines (28 Nov): single CSS lines that match this pattern go (e.g. old section-background object-position
    // lines that override the picture's native focal point); the rest of their part stays
    if (job.css.dropLines) {
      const rx = new RegExp(job.css.dropLines); const all = cssNew.split('\n'); const gone = all.filter((l) => rx.test(l));
      cssNew = all.filter((l) => !rx.test(l)).join('\n');
      report.push('', `CSS lines dropped (${gone.length}):`, ...gone.map((l) => `- ${l.slice(0, 160)}`));
      log(`CSS: ${gone.length} line(s) dropped`);
      if (!gone.length) throw new Error(`no CSS line matches ${job.css.dropLines}: nothing to drop`);
    }
    // whole groups "<name> (start)".."<name> (end)", keeping the parts whose heading matches keep (28 Nov)
    for (const g of [].concat(job.css.removeGroups ?? [])) {
      const r = removeGroup(cssNew, g.name ?? g, g.keep ?? []); cssNew = r.css; removed.push(...r.removed);
      log(`CSS group "${g.name ?? g}": ${r.removed.length} part(s) removed, ${r.kept.length} kept (${r.kept.map((p) => p.heading.slice(0, 40)).join('; ')})`);
    }
    // keepOnly: the owner's test "delete the custom CSS and look" (28 Nov): ONLY the parts whose heading matches one of
    // these words stay (e.g. buttons, gradient, cut corners); everything else goes. For a TRY of a page without the
    // rest of the CSS; saving it affects every page of the site, so --write refuses keepOnly unless --site-wide.
    if (job.css.keepOnly) {
      const parts = cssParts(cssNew);
      const keepRx = [].concat(job.css.keepOnly).map((k) => k.toLowerCase());
      const dropRx = [].concat(job.css.dropAlways ?? []).map((k) => k.toLowerCase());
      const keepP = (p) => p.heading !== '(no heading)' && keepRx.some((k) => p.heading.toLowerCase().includes(k)) && !dropRx.some((k) => p.heading.toLowerCase().includes(k));
      removed.push(...parts.filter((p) => !keepP(p)));
      cssNew = parts.filter(keepP).map((p) => p.text).join('\n');
      log(`CSS keepOnly: ${parts.filter(keepP).length} part(s) kept, ${parts.length - parts.filter(keepP).length} removed`);
      if (flag('--write') && !flag('--site-wide')) throw new Error('keepOnly changes the CSS of EVERY page: it is for a try; save it only with --site-wide after every page is native');
    }
    // replace (2 Dec 2026, native component parts): the parts of these headings go WHEN THEY ARE THERE (no error the
    // first time), then "add" puts the new text in; several builders: the same removal is redone on the fresh CSS
    if (job.css.replace) { const r = removeParts(cssNew, job.css.replace); cssNew = r.css; removed.push(...r.removed); }
    // a REBUILD IN PLACE (Wellness Root & Rise build 6, 11 Dec 2026): every older part that names only this page's
    // sections goes (the old page's gradients / list variant kept hitting the new sections); a part shared with other
    // sections stays and is named; the removal is redone on a fresh CSS like every replace (autoReplace)
    if (job.css.replaceSections?.length) {
      const r = removePartsNaming(cssNew, job.css.replaceSections); cssNew = r.css; removed.push(...r.removed);
      for (const p of r.removed) { autoReplace.push(partHeadingRx(p.heading)); log(`CSS: "${p.heading.slice(0, 70)}" names this page's sections: removed (rebuild in place)`); }
      for (const p of r.shared) log(`CSS: "${p.heading.slice(0, 70)}" names this page's sections AND others: LEFT (tell the owner)`);
    }
    if (job.css.add) {
      const f = path.resolve(base, job.css.add); const add = fs.existsSync(f) ? fs.readFileSync(f, 'utf8') : job.css.add;
      // THE CSS GUARD (owner rules feedback-css-only-buttons-gradients + feedback-native-sections-css, 2 Dec 2026):
      // an added part must be buttons / gradients / photo treatments (by its heading) or a site-wide native component
      // part (recipes/native-component-css.mjs); anything else needs the approved-design snapshot or his board comment (css.commentId, W2 F)
      // PHASE 3 (3 Dec 2026, "a CSS part is REPLACED, never added again"): a part of the added text whose heading is
      // already in the CSS takes the old one's place (the old copies are removed first, logged); the CSS GUARD below and
      // the save (site-styles-data.mjs saveCustomCss -> code-rules.mjs assertCssSave) still refuse any copy
      for (const h of cssParts(add).filter((p) => p.heading !== '(no heading)').map((p) => p.heading)) {
        const rx = partHeadingRx(h);
        const r = removeParts(cssNew, rx);
        if (r.removed.length) { cssNew = r.css; removed.push(...r.removed); autoReplace.push(rx); log(`CSS: "${h.slice(0, 70)}" was already there (${r.removed.length}x): REPLACED, not added again`); }
      }
      const guard = cssAddCheck(add, { cssParts, existing: cssNew }); // existing: no copy of a part already there (3 Dec 2026)
      // REAL APPROVALS (work order 3 W2 F): a refused part passes only when it is in the approved design (snapshot) or the
      // job names css.commentId, the owner's board comment "OK CSS <part>"; a free text css.ownerOk approves nothing
      const refused = guard.parts.filter((p) => !p.ok).map((p) => ({ heading: p.heading, text: cssParts(add).find((x) => x.heading === p.heading)?.text ?? '' }));
      const appr = guard.ok ? { ok: true, lines: [] } : cssPartsApproval(refused, { client: job.client ?? null, commentId: job.css.commentId ?? null });
      if (!guard.ok && !appr.ok) throw new Error(`CSS GUARD: not saved, not tried: ${guard.parts.filter((p) => !p.ok).map((p) => `"${p.heading.slice(0, 70)}": ${p.why}`).join('; ') || 'no part'}. Approval: ${appr.lines.join('; ')}. Custom CSS is only for buttons, gradients, photo treatments and native component parts; anything else needs the owner's OK ("css": { "ownerOk": "<his words, date>" })`);
      if (!guard.ok) log(`CSS GUARD: approved: ${appr.lines.join('; ')}`);
      cssAdd = add; cssNew =`${cssNew.replace(/\s+$/, '')}\n\n${add.trim()}\n`;
    }
    report.push('', `CSS parts removed: ${removed.length ? removed.map((p) => `"${p.heading.slice(0, 80)}" (lines ${p.from}-${p.to})`).join('; ') : 'none'}`, `CSS added: ${job.css.add ? 'yes' : 'no'}`);
    log(`CSS: ${removed.length} part(s) removed${job.css.add ? ', 1 added' : ''}`);
    if (job.css.remove && !removed.length) throw new Error(`no CSS part matches ${JSON.stringify(job.css.remove)}: nothing to remove (run "css" to list the parts)`);
    // Squarespace compiles Custom CSS with its own (stricter) LESS: ONE bad rule and the site gets an error page
    // instead of its CSS, so NONE of it shows. Never save such CSS; and say so when the live CSS is already broken.
    const liveBroken = await compiledCssProblems(api);
    liveCss = liveBroken;
    const badNew = lessProblems(cssNew);
    if (liveBroken && /LESS ERRORS/.test(liveBroken)) {
      report.push('', `WARNING: the site's live Custom CSS does not compile on Squarespace, so none of it shows on the site now: ${liveBroken}`);
      log(`WARNING: the live Custom CSS does not compile on Squarespace (none of it shows): ${liveBroken}`);
      if (badNew.length) throw new Error(`the site's live Custom CSS is broken on Squarespace (${badNew[0]}): fix that first (ask the owner); nothing tried, nothing saved`);
      log('  (the new CSS fixes that)');
    } else if (badNew.length) throw new Error(`the new CSS would break ALL custom CSS on the site (Squarespace's LESS refuses: ${badNew[0]}); write colour functions with var() as ~"hsla(var(--x), 1)". Nothing tried, nothing saved`);
    else if (liveBroken) log(`(live CSS compile check: ${liveBroken})`);
  }
  const changes = job.changes ?? (job.changesFile ? JSON.parse(fs.readFileSync(path.resolve(base, job.changesFile), 'utf8')) : null);
  // 30 Nov 2026 (owner: "you are still not implementing my method of finalizing one section"): the section workflow
  // (archive/owner-rules/feedback-section-workflow-97.md, point 5) says EVERY section job carries "compare" so the saved
  // section is measured against the design. Jobs without it were saved for a whole night. Now a save is refused
  // without it; "compare": { "none": "<reason>" } is allowed only for a change no design section shows
  // (a site-wide row count, a removal of left-over shapes is NOT such a reason when the section has a design twin).
  if (changes && flag('--write') && noCompareMessage(job, true)) throw new Error(noCompareMessage(job, true));
  let cid = null; let docNow = null; let touched = []; let removedBlocks = []; let extras = null;
  if (changes) {
    cid = await collectionId(page);
    const g = await pacedEval(tab, pageDoc, { id: cid }); if (g.status !== 200) throw new Error(`reading the page failed (HTTP ${g.status})`);
    docNow = JSON.parse(g.text);
    const copy = JSON.parse(g.text);
    const r = applyLayoutChanges(copy, changes, { log });
    touched = r.touched;
    // 1 Dec 2026: the blocks the job removes are hidden in the try (before, they stood there and made false overlaps)
    removedBlocks = removedIds(docNow, changes);
    // 3 Dec 2026: section row counts, phone hide / show and added COPIES of a block are shown in the try too
    extras = trialExtras(docNow, changes);
    CARDS = [...recordCards(job.client ?? clientOfSite(SITE), page), ...trialCards(extras.copies)];
    report.push(`Page changes: ${touched.length} block(s) in ${r.changed} section(s)`);
    // the try shows html, grid places, row counts, phone hide/show and block copies; these other changes are saved but
    // not shown in the try
    const unseen = new Set();
    for (const sc of changes.sections ?? []) {
      if ((sc.add ?? []).some((a) => !trialDrawn(a))) unseen.add('added blocks');
      for (const b of sc.blocks ?? []) for (const k of Object.keys(b)) if (!['id', 'html', 'd', 'm', 'mvis', 'va', 'dva'].includes(k) && k !== 'talign' && !(k === 'fill' && b.fill === true) && !(k === 'value' && Object.keys(b.value ?? {}).every((x) => x === 'containerStyles'))) unseen.add({ va: 'phone vertical alignment', dva: 'desktop vertical alignment', mz: 'layer order', dz: 'layer order', value: 'block settings' }[k] ?? k);
    }
    if (unseen.size) { report.push(`Not shown in the try (checked only after the save): ${[...unseen].join(', ')}`); log(`note: not shown in the try: ${[...unseen].join(', ')}`); }
    log(`page: ${touched.length} block change(s) in ${r.changed} section(s)`);
  }
  const watch = touched.map((t) => t.id);

  // 2. measure before (one page load for every width)
  await loadView(page, widths[0]);
  const before = await measureAll(widths, watch, 'before');
  // 3. prove the trial is faithful: same CSS compiled here, same grid numbers as the page data
  let cssTrial = null;
  if (cssNew != null) {
    // the CSS the live page really shows (none when Squarespace cannot compile it: css-parts.mjs trialBaseCss)
    const same = await compileLess(trialBaseCss(cssNow, liveCss)); const next = await compileLess(cssNew);
    if (same.error || next.error) throw new Error(`the CSS does not compile here (${same.error ?? next.error}): no trial, nothing saved`);
    await applyTrial({ css: same.css, touched: [] });
    const ident = await measureAll(widths, watch, 'trial check (current CSS, compiled here)');
    const d = compare(before, ident);
    const exact = !d.fresh.length && !d.fixed.length;
    report.push(`CSS trial check: ${exact ? 'the page measures the same with the CSS compiled here (trial is exact)' : `NOT exact: ${d.fresh.length + d.fixed.length} difference(s)`}`);
    if (!exact) { log('CSS trial is not exact:', [...d.fresh, ...d.fixed].map(fmt).slice(0, 5).join(' | ')); if (write && !force) throw new Error('the CSS trial does not match the live page: not saved (use --force only after looking)'); }
    cssTrial = next.css;
  }
  if (touched.some((t) => t.d || t.m)) {
    await setWidth(1440); const dm = await gridMismatches(docNow, false); await setWidth(390); const mm = await gridMismatches(docNow, true);
    report.push(`Grid check (page vs page data): desktop ${dm.length} / phone ${mm.length} block(s) differ`);
    if (dm.length || mm.length) log(`grid check: ${dm.length + mm.length} block(s) differ from the page data (a section may be hidden at that width)`);
  }
  // 4. try the changes in the open page
  const notes = await applyTrial({ css: cssTrial, touched, removed: removedBlocks, extras });
  for (const n of notes) log(`trial note: ${n}`);
  const trial = await measureAll(widths, watch, 'try');
  const t = compare(before, trial);
  report.push('', '## Try (nothing saved)', `New faults: ${t.fresh.length}`, ...t.fresh.map((f) => `- NEW ${fmt(f)}`), `Fixed faults: ${t.fixed.length}`, ...t.fixed.map((f) => `- fixed ${fmt(f)}`), `Faults that were there before and still are: ${t.still}`);
  const lineRows = []; for (const id of watch) lineRows.push(`- ${id}: ${widths.map((w) => `${w}px ${before[w].lines[id] ?? '-'} -> ${trial[w].lines[id] ?? '-'} lines`).join(', ')}`);
  if (lineRows.length) report.push('', 'Text lines of the changed blocks (before -> try):', ...lineRows);
  const gapRows = []; const g = (m, w, id, k) => m[w].gaps?.[id]?.[k] ?? '-';
  for (const id of watch) gapRows.push(`- ${id.split('_').pop()}: ${widths.map((w) => `${w}px above ${g(before, w, id, 'above')} -> ${g(trial, w, id, 'above')}, below ${g(before, w, id, 'below')} -> ${g(trial, w, id, 'below')}`).join(' | ')}`);
  if (gapRows.length) report.push('', 'Space (px) from each changed block to the content above / below it (before -> try):', ...gapRows);
  log(`try: ${t.fresh.length} new fault(s), ${t.fixed.length} fixed`);
  for (const f of t.fresh) log(`  NEW ${fmt(f)}`);
  const sections = [...new Set(touched.map((x) => x.section).filter(Boolean))];
  let files = [];
  if (!write || (t.fresh.length && !force)) {
    files = await pictures(page, job.shots ?? [1440, 390], sections, dir, 'try');
    if (write) report.push('', `NOT SAVED: the try shows ${t.fresh.length} new fault(s). Fix the job, or save with --force after looking at the pictures.`);
  } else {
    // 5. save once: CSS, then the page (each inside the save queue, backup first, read back)
    // several builders at once (1 Dec 2026): the job's own parts go onto the CSS read FRESH inside the save lock
    const rebase = (fresh) => rebaseCssEdit(fresh, { read: cssNow, edited: cssNew, remove: (job.css?.remove || job.css?.replace || autoReplace.length) ? [...[].concat(job.css?.remove ?? []), ...[].concat(job.css?.replace ?? []), ...autoReplace] : null, add: cssAdd, other: !!(job.css?.dropLines || job.css?.removeGroups || job.css?.keepOnly) });
    if (cssNew != null && cssNew !== cssNow) { const r = await saveCustomCss(api, SITE, cssNew, { log, rebase, ...(job.client ? { allowed: allowedScriptsOf(job.client) } : {}) }); report.push('', `CSS saved and read back (backup ${r.backup})`); log('CSS saved and read back'); }
    if (changes) {
      // 14 Dec 2026 (alexmorgan report: "quick.mjs --write refuses a declared Scale; save it with layout-edit.mjs"): a block
      // "scale" in the job's changes is DECLARED here too, as in layout-edit.mjs (one method, both save paths)
      const sc = job.client ?? clientOfSite(SITE); const known = sc ? readBuilt(sc, page).reasons : { designs: [] };
      const saveReasons = { ...(job.reasons ?? {}), designs: [...new Set([...(known.designs ?? []), ...(job.reasons?.designs ?? [])])] }; let declared = [];
      const r = await saveDocument(tab, cid, { change: (doc) => { const x = applyLayoutChanges(doc, changes); declared = x.declared ?? []; for (const s of declared) if (!saveReasons.designs.includes(s)) saveReasons.designs.push(s); return { changed: x.changed, expected: x.expected, named: x.touched.map((t) => t.id) }; }, check: readBackCheck, backupDir: path.join(DATA, 'layout-edit', HOST.split('.')[0], page, 'backups'), log, dry: false, withSaveLock, reasons: saveReasons, clientId: job.client ?? null });
      if (declared.length && sc) { const f = recordReasons(sc, page, { designs: saveReasons.designs }); if (f) report.push(`Declared Scale recorded: ${path.relative(DATA, f)}`); } // job.reasons = { offsets: { <blockId>: why }, phoneCopies: { <blockId>: why } } (W2 B / C)
      report.push(`Page saved and read back (backup ${r.backup})`); log('page saved and read back');
      // THE LIVE RECORD (owner, Phase 4, 11 Dec 2026; live-seen.mjs): what the tool left on the page, and from which list
      // (job.fromList, a build) or none (a quick change): a later change-only from an older list stops
      const lc = job.client ?? clientOfSite(SITE);
      if (lc) {
        try {
          const g = await pacedEval(tab, pageDoc, { id: cid }); if (g.status !== 200) throw new Error(`HTTP ${g.status}`);
          const LS = await import('./live-seen.mjs');
          const f = LS.writeLiveRecord(lc, page, LS.savedRecord(JSON.parse(g.text), { by: `quick.mjs ${path.basename(jobFile)}`, list: job.fromList ?? null }));
          log(`live record: ${path.relative(path.join(HERE, '..'), f)}`);
        } catch (e) { log(`LIVE RECORD NOT WRITTEN (${e.message}): a later change-only of ${page} will stop until the list is converted again`); }
      }
      // W2: the reasons of this job's Offsets / phone copies go to the page's record, so the finish gate lists the same "why"
      if (job.reasons && job.client) { const f = recordReasons(job.client, page, job.reasons); if (f) report.push(`Reasons recorded: ${path.relative(DATA, f)}`); }
    }
    // LIVE-SITE PAGE-ONLY (15 Dec 2026, squarespace/live-page-only.mjs): the page's OWN CSS (the design's buttons, labels,
    // hover, gradients) in its Page Header Code Injection, one labelled element, parts replaced by heading; backup, read back
    if (job.pageCss) {
      const { savePageKit, scopeCss, unLess, asPageKitPart } = await import('./live-page-only.mjs');
      const pf = job.pageCss.add ? path.resolve(base, job.pageCss.add) : null;
      const add0 = pf && fs.existsSync(pf) ? fs.readFileSync(pf, 'utf8') : (job.pageCss.add ?? '');
      const pcid = cid ?? await collectionId(page);
      // scope: true = a CSS-only job written before the page's id is known (page-bullets.mjs job): scoped to it here
      const add = job.pageCss.scope ? scopeCss(unLess(asPageKitPart(add0)), pcid) : add0;
      const r = await savePageKit(tab, SITE, pcid, add, { replace: job.pageCss.replace ?? [], log });
      report.push(`Page CSS (page header code injection): ${r.saved ? 'saved and read back' : 'no change'} (backup ${r.backup})`);
    }
    // ONE USE (owner 8 Dec 2026): the force switch is used up by this ONE save (a run that stopped before saving keeps it)
    if (force && switchUsed('QUICK_FORCE', { note: `quick.mjs ${page}` })) { report.push('Rule switch QUICK_FORCE: used up by this save (one use)'); log('rule switch QUICK_FORCE used up by this save'); }
    // 6. check the saved page once (a fresh load; the compiled CSS can take a few seconds to update)
    let after = null; let a = null;
    for (let k = 1; k <= 3; k++) {
      await loadView(page, widths[0]);
      after = await measureAll(widths, watch, `after save (load ${k})`);
      a = compare(trial, after);
      if (!a.fresh.length && !a.fixed.length) break;
      if (k < 3) { log('the saved page does not yet match the try: loading again in 10 s'); await sleep(10000); }
    }
    const vsBefore = compare(before, after);
    report.push('', '## After the save', `Matches the try: ${!a.fresh.length && !a.fixed.length ? 'yes' : `NO (${a.fresh.length + a.fixed.length} difference(s))`}`, `New faults vs before: ${vsBefore.fresh.length}`, ...vsBefore.fresh.map((f) => `- NEW ${fmt(f)}`), `Fixed vs before: ${vsBefore.fixed.length}`);
    // (14 Dec 2026, a first build on an empty page: how many of the new faults the GRID's blocking rule blocks; the
    // build counts only those when the page was empty before: build-from-layout / live-check.mjs liveNewFaults)
    let gridBlk = '';
    if (vsBefore.fresh.length) {
      try {
        const { blockingFault } = await import('../scripts/grid-design.mjs'); const { judgeVersion } = await import('./check-version.mjs'); const { gridBlockingFaults } = await import('./live-check.mjs');
        const vc = job.client ?? clientOfSite(SITE); const blk = gridBlockingFaults(vsBefore.fresh, blockingFault, vc ? judgeVersion(vc) : null);
        gridBlk = ` (${blk.length} blocking by the grid rule)`; for (const f of blk) report.push(`- BLOCKING BY THE GRID RULE ${fmt(f)}`);
      } catch (e) { log(`grid rule for the new faults: ${e.message}`); }
    }
    log(`after save: ${vsBefore.fresh.length} new fault(s) vs before${gridBlk}, matches the try: ${!a.fresh.length && !a.fixed.length}`);
    for (const f of vsBefore.fresh) log(`  NEW AFTER SAVE ${fmt(f)}`); // build-from-layout applies the page's exceptions to each (live-check.mjs liveNewFaults)
    files = await pictures(page, job.shots ?? [1440, 390], sections, dir, 'after');
    // DESIGN SPACING CHECK (owner 27 Nov: "why these spacing errors overlooked?"): faults alone do not see uneven
    // spacing. job.compare = { design: "<free-design-page.html>", sections: [[designSec, builtSec], ...], widths: [1440, 390] }:
    // every listed section is measured against the design after the save (section-compare.mjs); lines more than 8px off
    // are listed in the report and counted in the log. Required for every section job (feedback-section-workflow-97).
    if (job.compare?.design) {
      const { execFileSync } = await import('node:child_process');
      const designFile = path.resolve(base, job.compare.design);
      report.push('', '## Spacing against the design (after the save; << = more than 8px off)');
      let marked = 0;
      // 14 Dec 2026 (owner: "light and fast without compromising quality"): ONE run per WIDTH for all section pairs
      // (section-compare.mjs --pairs): the design and the built page load once per width. Before: one process per
      // section and width, 15-32 min after every save. The report is the same, pair by pair.
      const pairs = job.compare.sections ?? [];
      const { splitPairs, compareFailure } = await import('./section-compare.mjs');
      const byWidth = new Map();
      for (const w of job.compare.widths ?? [1440, 390]) {
        let out = '';
        // (the error itself, or TIMEOUT: section-compare.mjs compareFailure; before, only the FIRST stderr line was kept)
        const limit = 240000 + 60000 * pairs.length;
        try { out = execFileSync(process.execPath, [path.join(HERE, 'section-compare.mjs'), SITE, page, designFile, '--pairs', pairs.map(([d, b]) => `${d}:${b}`).join(','), String(w)], { encoding: 'utf8', timeout: limit }); } catch (e) { out = `${compareFailure(e, { timeoutMs: limit })}${String.fromCharCode(10)}${e.stdout ?? ''}`; } // the pairs measured before the failure keep their lines
        byWidth.set(w, splitPairs(out, pairs));
      }
      for (const [ds, bs] of pairs) for (const w of job.compare.widths ?? [1440, 390]) {
        const lines = byWidth.get(w)?.get(`${ds}:${bs}`) ?? ['compare failed: no output'];
        const bad = lines.filter((l) => l.includes('<<'));
        marked += bad.length;
        report.push('', `### design section ${ds} / built section ${bs} at ${w}px: ${bad.length} marked`, '```', ...lines, '```');
      }
      log(`design spacing check: ${marked} marked line(s) (see the report)`);
    }
  }
  report.push('', '## Pictures', ...files.map((f) => `- ${f}`), '', `Time: ${secs()}`);
  fs.writeFileSync(path.join(dir, 'report.md'), report.join('\n'));
  fs.writeFileSync(path.join(dir, 'faults.json'), JSON.stringify({ before, trial }, null, 1));
  log(`report: ${path.join(dir, 'report.md')}`);
}

try {
  await open();
  if (cmd === 'css') await cmdCss(rest[0]);
  else if (cmd === 'check') await cmdCheck(rest[0] ?? 'home');
  else if (cmd === 'inspect') await cmdInspect(rest[0], rest.slice(1));
  else if (cmd === 'faces') await cmdFaces(rest.length ? rest : ['home']);
  else if (cmd === 'run') await cmdRun(rest[0]);
  else throw new Error(`unknown command ${cmd}`);
} catch (e) { console.log(`STOPPED: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; } finally { await close(); }
