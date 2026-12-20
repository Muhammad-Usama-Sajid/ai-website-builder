// Builds a card's design on the RIGHT site, by the owner's rule (2026-11-21):
//   - the card gives a website address (description, comments or the site address field) -> that site
//   - the card asks for a new website ("create a new website")                            -> a new site, made once per card
//   - neither                                                                              -> the practice site (tests only)
// Then runs build-design.js for that site. The site is recorded in data/builder/own-sites.json; the
// builder refuses to write to any site not on that list (or the practice site).
//
//   node squarespace/build-card.js <clientId> [build-design options]
import fs from 'node:fs';
import path from 'node:path';
import { spawn } from 'node:child_process';
import { fileURLToPath } from 'node:url';
import { DATA, readJson } from '../server/util.js';
import { siteFor } from './site-for.js';
import { createSite, ownSites } from './new-site.js';
import { startSite } from './check-version.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const clientId = process.argv[2];
const job = readJson(path.join(DATA, 'clients', clientId ?? '-', 'job.json'));
if (!job) { console.log('Usage: node squarespace/build-card.js <clientId> [options]'); process.exit(1); }

export { siteFor };

const statusFile = path.join(DATA, 'clients', clientId, 'build.json');
const log = (m) => {
  console.log(m);
  const s = readJson(statusFile, { pages: {} });
  s.log = [...(s.log ?? []), `${new Date().toISOString().slice(11, 19)} ${m}`].slice(-80);
  fs.writeFileSync(statusFile, JSON.stringify(s, null, 1));
};

// THE CHECK VERSION LOCK (TOOL-FIX-PLAN phase 2, owner 3 Dec 2026): the site keeps the check version of its build start;
// the finish gate refuses to judge it with other checks (squarespace/check-version.mjs). An existing record is kept.
{ const v = startSite(clientId, { note: 'stored by build-card.js at the start of the build' }); log(`CHECK VERSION: ${clientId} is judged by checks v${v.version}${v.kept ? ' (kept from its build start)' : ' (stored now)'}`); }

/**
 * THE SHARED BROWSER MUST ANSWER (owner, 28 Nov 2026 night: "completely remove the old slow method"). The fast
 * page-data methods only run there; without it the build used to fall back to the slow editor method in silence.
 * Now it stops with a clear error. The switches OLD_METHOD_ALLOWED and SQSP_OWN_BROWSER are removed (W3b G1).
 */
export async function requireSharedBrowser(env = process.env, logFn = log) {
  const cdp = env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555';
  const up = await fetch(`${cdp}/json/version`, { signal: AbortSignal.timeout(5000) }).then((r) => r.ok).catch(() => false);
  if (up) { env.SQSP_SHARED_CDP = cdp; return cdp; }
  throw new Error(`the shared browser (${cdp}) is not running, so the build does not start (it never uses the slow editor method). Start it: node squarespace/shared-browser.js 9555`);
}

async function main() {
  const env = { ...process.env };
  // NEW CLIENT INPUT FIRST (owner, 30 Nov 2026): a build never starts over client comments, files or a changed request
  // that came after the design was approved. Claude reads them; if the design still stands, set design.inputReadAt.
  const fresh = (await import('../server/latest-method.js')).newClientInput(job);
  if (fresh.length) { // (the CLIENT_INPUT_READ=1 switch is removed, W3b G1: design.inputReadAt on the card is the one way)
    log(`STOPPED: NEW CLIENT INPUT after the design approval (${fresh.length}): ${fresh.map((c) => c.text.split('\n')[0]).join(' | ').slice(0, 400)}. Claude reads it first; if the design still stands, set design.inputReadAt on the card.`);
    process.exit(3);
  }
  // ONE HEAVY JOB ON THE PC AT A TIME (owner, 28 Nov night, 3 restarts under load): wait while another build runs
  await (await import('./one-heavy-job.mjs')).waitForOtherHeavyJobs({ log });
  await requireSharedBrowser(env);
  const where = siteFor(job);
  // EDITOR PAUSE (30 Nov 2026): page-data saves get their turn between pages (squarespace/editor-pause.mjs).
  if (where.url) await (await import('./editor-pause.mjs')).waitIfPaused(where.url, { log });
  if (where.kind === 'card-url') {
    const list = ownSites();
    if (!list.some((s) => s.url === where.url)) fs.writeFileSync(path.join(DATA, 'builder', 'own-sites.json'), JSON.stringify([...list, { url: where.url, title: job.brief.businessName, clientId, kind: 'card-url', addedAt: new Date().toISOString() }], null, 1));
    env.SQSP_SITE_URL = where.url; env.SQSP_SITE_KIND = 'card-url';
    log(`The card gives a site address: building on ${where.url} (new pages only; the site's own pages and styles are left alone)`);
  } else if (where.kind === 'new') {
    const existing = readJson(statusFile, {}).site;
    if (!existing?.url) log('The card asks for a new website: creating it from the Blank template');
    const site = existing?.url ? existing : await createSite(clientId, job.brief.businessName);
    env.SQSP_SITE_URL = site.url; env.SQSP_SITE_KIND = 'created';
    log(`Building on the card's own new site ${site.url}`);
  } else {
    log('The card names no site: building on the practice site (test)');
  }
  // THE PROVEN SETTINGS ARE THE DEFAULT, whoever starts the build (owner, 28 Nov 2026: "the board starts the old
  // method"). The board button and a plain `node build-card.js` used to run without the shared browser, so every
  // fast page-data method was silently off (WRK HRD: 3 hours, no page built), and with 4 pages on one site at once.
  const args = process.argv.slice(3);
  env.EXACT_PLAN ??= '1';
  env.MSYS_NO_PATHCONV ??= '1';
  // the card the builders post "EDITOR FOR ONE TASK" lines to (squarespace/fast-methods.mjs editorForOneTask)
  env.SQSP_CLIENT_ID ??= clientId;
  // ONE WRITER PER SITE: pages of one site are built one at a time (two editors on one site stop each other).
  const at = args.indexOf('--parallel');
  if (at >= 0 && Number(args[at + 1]) > 1) { // (ALLOW_PARALLEL_ON_SITE removed, W3b G1)
    log(`--parallel ${args[at + 1]} asked: one page at a time instead (one writer per site)`);
    args[at + 1] = '1';
  }
  log(`Method: fast page-data methods in the shared browser (no editor fallback for a whole stage), ${at >= 0 ? args[at + 1] : 'default'} page(s) at a time`);
  const child = spawn(process.execPath, [path.join(HERE, 'build-design.js'), clientId, ...args], { env, stdio: 'inherit', windowsHide: true });
  child.on('exit', (code) => { process.exitCode = code ?? 1; });
}

if (process.argv[1] && path.basename(process.argv[1]) === 'build-card.js') {
  main().catch((e) => { log(`Build stopped: ${e.message.split('\n')[0]}`); const s = readJson(statusFile, {}); s.status = 'attention'; fs.writeFileSync(statusFile, JSON.stringify(s, null, 1)); process.exitCode = 1; });
}
