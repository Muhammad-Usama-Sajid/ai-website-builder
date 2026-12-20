// PROBE (phase B only; NOT run in phase A): records the editor's own calls while a page is created in the pages panel,
// on the PRACTICE site only, so pages-data.mjs can make pages through the page data (one system part 1, 29 Nov 2026).
// It refuses to run while any build holds a site lock on this PC (data/builder/lock-*.json of a live process).
//   node squarespace/probe-page-calls.mjs [--click create] [--minutes 3] [--save-recipe]
//   --click create   the probe itself presses Not Linked "+" > Blank > Blank page (the same buttons as
//                    practice.js createBlankPage); without it, it only listens while a person does it in its tab.
//   --save-recipe    writes the create call it found to knowledge/page-data-study/page-calls.json (createBlankPage,
//                    proven: false). pages-data.mjs then tries it on the practice site and marks it proven.
// Output: knowledge/page-data-study/calls-page-create-<time>.json (every non-GET call of the tab with its answer, the
// new page(s)). It never deletes anything: the new "New Page" stays in Not Linked of the practice site.
import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { pagesOf, newPages, recipeFromCall, RECIPE_FILE, parse } from './pages-data.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const OUT = path.join(HERE, '..', 'knowledge', 'page-data-study');
/** Calls that are only tracking and analytics, never the editor's work. */
export const NOISE = /sentry\.io|northfield-events|events\.squarespace|tracing\.squarespace|google|doubleclick|featureassets|statsig|openai|syuh\.net|cloudflare-dns|\/api\/v1\/(events|records|guidance)|ai-catalogs|site-preview\/v1\/screenshots|census|analytics/i;

/** A live build on this PC (a site lock held by a running process): the probe must not run then. */
export function buildRunning({ dir = path.join(DATA, 'builder'), alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } }, now = Date.now() } = {}) {
  let names = []; try { names = fs.readdirSync(dir).filter((n) => /^lock-.*\.json$/.test(n)); } catch { /* none */ }
  for (const n of names) {
    const h = readJson(path.join(dir, n), null);
    if (h?.pid && now - Date.parse(h.at) < 3 * 3600e3 && alive(h.pid)) return { file: n, ...h };
  }
  return null;
}

/**
 * The create call among the recorded ones: a write to the site whose answer names a new page's id; else the only
 * write to /api/ of the site that is not noise. null when none fits (then nothing is saved as a recipe).
 */
export function pickCreateCall(calls, newIds, site) {
  const host = new URL(site).hostname;
  const writes = calls.filter((c) => c.method !== 'GET' && !NOISE.test(c.url) && (() => { try { return new URL(c.url).hostname === host; } catch { return false; } })() && /\/api\//.test(c.url));
  const named = writes.filter((c) => newIds.some((id) => String(c.answer ?? '').includes(id)));
  if (named.length) return named[0];
  return writes.length === 1 ? writes[0] : null;
}

async function main() {
  const args = process.argv.slice(2);
  const minutes = Number(args.includes('--minutes') ? args[args.indexOf('--minutes') + 1] : 3) || 3;
  const config = readJson(path.join(DATA, '..', 'config.json'), {});
  const site = String(config?.squarespace?.practiceSite?.url ?? '').replace(/\/+$/, '');
  if (!site) throw new Error('no practice site in config.json');
  const busy = buildRunning();
  if (busy) throw new Error(`a build is running (${busy.file}, pid ${busy.pid}): the probe runs only when no build runs`);
  const { chromium } = require('playwright-core');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555', { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  const calls = []; const pending = [];
  tab.on('request', (q) => {
    if (q.method() === 'GET' || NOISE.test(q.url())) return;
    const c = { at: new Date().toISOString(), method: q.method(), url: q.url(), contentType: q.headers()['content-type'] ?? null, body: q.postData() ?? null, status: null, answer: null };
    calls.push(c);
    pending.push(q.response().then(async (r) => { if (!r) return; c.status = r.status(); c.answer = (await r.text().catch(() => '')).slice(0, 4000); }).catch(() => {}));
  });
  try {
    await tab.goto(`${site}/config/pages`, { waitUntil: 'domcontentloaded', timeout: 120000 });
    await tab.waitForSelector('[data-test="pages-panel"]', { timeout: 120000 });
    await sleep(4000);
    const listNow = async () => {
      const t = await tab.evaluate(async () => (await fetch('/api/context/website', { credentials: 'include', cache: 'no-store' })).text());
      const ctx = parse(t) ?? {};
      return { pages: pagesOf(ctx), websiteId: ctx.website?.id ?? null };
    };
    const before = await listNow();
    calls.length = 0;
    if (args.includes('--click') && args[args.indexOf('--click') + 1] === 'create') {
      console.log('PROBE: pressing Not Linked + > Blank > Blank page (practice site)');
      await tab.getByRole('button', { name: 'Add a new page to the "Not Linked" navigation group' }).click({ timeout: 15000 });
      await tab.waitForSelector('[data-test="catalog-dialog"]', { timeout: 20000 });
      await tab.locator('[data-test="add-blank-options-button"]').click({ timeout: 15000 });
      await tab.locator('[data-test="blank-page-option"]').click({ timeout: 15000 });
      await sleep(10000);
    } else {
      console.log(`PROBE: listening for ${minutes} minute(s); make ONE blank page in Not Linked in the probe's tab now`);
      const end = Date.now() + minutes * 60000;
      while (Date.now() < end) { await sleep(5000); if ((newPages(before.pages, (await listNow()).pages)).length) { await sleep(5000); break; } }
    }
    await Promise.all(pending);
    const after = await listNow();
    const made = newPages(before.pages, after.pages);
    const file = path.join(OUT, `calls-page-create-${new Date().toISOString().replace(/[:.]/g, '-')}.json`);
    fs.writeFileSync(file, JSON.stringify({ site, websiteId: before.websiteId, newPages: made, calls }, null, 1));
    console.log(`PROBE: ${calls.length} write call(s) recorded, ${made.length} new page(s): ${made.map((p) => `"${p.title}" /${p.url} (${p.id}) in ${p.group}`).join('; ') || 'none'}`);
    console.log(`PROBE: saved ${file}`);
    const pick = pickCreateCall(calls, made.map((p) => p.id), site);
    console.log(pick ? `PROBE: the create call is ${pick.method} ${pick.url} -> ${pick.status}` : 'PROBE: no single create call found (look at the saved calls)');
    if (pick && args.includes('--save-recipe')) {
      const all = readJson(RECIPE_FILE, {}) ?? {};
      all.createBlankPage = recipeFromCall(pick, { websiteId: before.websiteId, title: made[0]?.title ?? null, site });
      fs.writeFileSync(RECIPE_FILE, JSON.stringify(all, null, 1));
      console.log(`PROBE: recipe saved in ${RECIPE_FILE} (proven: false; pages-data.mjs create on the practice site proves it)`);
    }
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  main().catch((e) => { console.log(`PROBE FAILED: ${String(e?.message ?? e).split(String.fromCharCode(10))[0]}`); process.exitCode = 1; });
}
