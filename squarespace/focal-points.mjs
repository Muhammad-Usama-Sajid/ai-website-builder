// FOCAL POINTS FROM THE DESIGN (owner, 25 Nov: "the photo cuts off the man's head; set the image focal point").
// Every photo of the page gets the focal point of its design element's object-position (e.g. "50% 25%" -> x 0.5,
// y 0.25), the NATIVE way: the picture's own focal point (mediaFocalPoint of its library item), which Squarespace uses
// for the crop on desktop and phone. Pictures whose design crop is the middle (50% 50%) are left as they are.
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=<cdp> node squarespace/focal-points.mjs <clientId> <page> [--url <urlId>] [--exact] [--dry]
// (section background photos too, and --url for a page built without the base build: 2 Dec 2026)
// Reads design/exact-<page>.json (exact-place.js writes "pos" for every image) and the page's data; writes only the
// focal point of the pictures that differ, inside the shared save queue, and reads each one back.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DATA, readJson } from '../server/util.js';
import { withSaveLock } from './runtime.js';
import { ensureSignedIn } from './site-signin.mjs';
import { stopAndTell } from './stop-tell.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');
const [clientId, pageName] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
const dry = process.argv.includes('--dry');
const SITE = String(process.env.SQSP_SITE_URL ?? '').replace(/\/$/, '');
if (!clientId || !pageName || !SITE) { console.log('Usage: SQSP_SITE_URL=<site> node squarespace/focal-points.mjs <clientId> <page> [--dry]'); process.exit(1); }
const C = path.join(DATA, 'clients', clientId);
const exact = readJson(path.join(C, 'design', `exact-${pageName}.json`)) ?? [];
// --url <urlId> (2 Dec 2026): the page's address for a page built WITHOUT the base build (no build.json on the card)
const urlFlag = process.argv.indexOf('--url');
const urlId = urlFlag > 0 ? process.argv[urlFlag + 1] : readJson(path.join(C, 'build.json'))?.pages?.[pageName]?.urlId;
const key = (v) => decodeURIComponent(String(v ?? '').split(/[\\/]/).pop()).replace(/\+/g, ' ').replace(/^[a-z0-9]{12}-/i, '').toLowerCase();
const pct = (v) => { const m = String(v ?? '').match(/(-?[\d.]+)%\s+(-?[\d.]+)%/); return m ? { x: Math.min(1, Math.max(0, m[1] / 100)), y: Math.min(1, Math.max(0, m[2] / 100)) } : null; };
const want = new Map();
for (const sec of exact) for (const b of sec.blocks) if (b.type === 'image' && b.file && b.fit !== 'fit' && pct(b.pos)) { const k = key(b.file); if (!want.has(k)) want.set(k, pct(b.pos)); }
if (!want.size || !urlId) { console.log(`focal points: nothing to set (${want.size} photo(s) with a design crop)`); process.exit(0); }

// pictures whose focal point quick.mjs "faces" set on the real faces (28 Nov) are never moved back to the design's crop
const facesFile = path.join(DATA, 'faces', `set-by-faces-${new URL(SITE).host}.json`);
const facesSet = fs.existsSync(facesFile) ? JSON.parse(fs.readFileSync(facesFile, 'utf8')) : {};
const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
let tab = null; let set = 0; let same = 0; const problems = [];
try {
  tab = await browser.contexts()[0].newPage();
  await tab.goto(`${SITE}/robots.txt`, { waitUntil: 'domcontentloaded', timeout: 90000 });
  // A lost sign-in (401 / 403): the ONE read-only handshake (site-signin.mjs), then STOP and tell the board (W3b G4: no
  // retry loop; before, a 401 was waited out 30 s at a time, up to 10 times).
  const api = async (...q) => {
    let r = await api0(...q); if (r.status !== 401 && r.status !== 403) return r;
    await ensureSignedIn(browser.contexts()[0], tab, SITE, { log: console.log });
    r = await api0(...q);
    if (r.status === 401 || r.status === 403) throw stopAndTell('sign-in lost', `${q[0]} answered HTTP ${r.status} after the sign-in handshake`, { site: SITE, log: console.log });
    return r;
  };
  const api0 = (u, method = 'GET', body = null) => tab.evaluate(async ([u, method, body]) => {
    const crumb = (document.cookie.match(/(?:^|;\s*)crumb=([^;]+)/) || [])[1] || '';
    const r = await fetch(u, { method, credentials: 'include', headers: body ? { 'Content-Type': 'application/json', 'X-CSRF-Token': crumb } : {}, body });
    return { status: r.status, text: await r.text() };
  }, [u, method, body]);
  const pj = JSON.parse((await api(`/${urlId}?format=json`)).text);
  const colId = pj.collection?.id;
  if (!colId) throw new Error(`no collection id for /${urlId}`);
  const page = JSON.parse((await api(`/api/pages/by-collection-id/${colId}`)).text);
  const secs = page.regions ? page.regions.flatMap((r) => r.sections) : page.sections;
  const ids = new Set();
  // 2 Dec 2026 (TEST SITE Quillmoor, page built without the base build): a SECTION BACKGROUND photo too (the hero photo
  // is the section's background; the finish gate's FOCAL POINT check measures it, this tool never set it)
  for (const s of secs ?? []) { if (s.backgroundImageId) ids.add(s.backgroundImageId); for (const g of s.fluidEngineContext?.gridContents ?? []) { const v = g.content?.value?.value; if (v?.imageId) ids.add(v.imageId); } }
  for (const id of ids) {
    const g = await api(`/api/content-items/${id}`);
    if (g.status !== 200) { problems.push(`picture ${id}: read ${g.status}`); continue; }
    const item = JSON.parse(g.text);
    const fp = want.get(key(item.filename));
    if (!fp) continue;
    if (facesSet[id]) { same++; continue; } // its focal point was set on the faces (quick.mjs faces): the faces win
    const now = item.mediaFocalPoint ?? { x: 0.5, y: 0.5 };
    // --exact (2 Dec 2026, Quillmoor hero: 0.70 kept for the design's 0.72 = 21px off on the phone, a gate FOCAL POINT item):
    // a picture used on ONE page only is set to the design's point exactly (the 5% band is for shared pictures)
    const band = process.argv.includes('--exact') ? 0.004 : 0.05;
    if (Math.abs(now.x - fp.x) <= band && Math.abs(now.y - fp.y) <= band) { same++; continue; } // within 5%: one picture shared by two pages with near crops is not flipped every run
    console.log(`  ${item.filename}: focal point ${now.x},${now.y} -> ${fp.x},${fp.y}${dry ? ' (dry run)' : ''}`);
    if (dry) continue;
    item.mediaFocalPoint = { ...now, x: fp.x, y: fp.y };
    // The item goes back as it was read, without the read-only service fields the server refuses ("pushedServices: Invalid value").
    for (const k of ['pushedServices', 'pendingPushedServices', 'internalContentNode']) delete item[k];
    const put = await withSaveLock(() => api(`/api/content-items/${id}`, 'PUT', JSON.stringify(item)));
    const back = JSON.parse((await api(`/api/content-items/${id}`)).text).mediaFocalPoint ?? {};
    if (put.status >= 300 || Math.abs((back.x ?? 0.5) - fp.x) > 0.01 || Math.abs((back.y ?? 0.5) - fp.y) > 0.01) problems.push(`${item.filename}: not saved (${put.status} ${put.text.slice(0, 120)})`); else set++;
  }
} finally { await tab?.close().catch(() => {}); await browser.close().catch(() => {}); }
console.log(`focal points: ${set} set, ${same} already right${problems.length ? `; PROBLEMS: ${problems.join('; ')}` : ''}`);
if (problems.length) process.exitCode = 1;
