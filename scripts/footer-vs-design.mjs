// THE FOOTER vs THE APPROVED FOOTER (owner, Phase 2 item 11, 10 Dec 2026: "footer vs the approved footer"; she wants
// her LOGO PICTURE, as live now). The approved Home design's footer (design/free-design-home.html or the approved
// version, scripts/design-vs-built.mjs designChoice) and the built site's footer (its Home page, read in the shared
// browser, signed in) are measured as ONE section each at 1440 and 390 (measureElements with window.__measurePart =
// 'footer') and compared element by element (design-grid-match.mjs footerItems: text, places, colours, the logo picture).
// Run after the footer build (squarespace/build-footer.mjs --write runs it) and at the site end. Reads only.
//   node scripts/footer-vs-design.mjs <siteUrl> <clientId> [--page home] [--path /]
// Prints "items: N" and one "- " line per item. Exit 1 with items.
import path from 'node:path';
import { createRequire } from 'node:module';
import { pathToFileURL, fileURLToPath } from 'node:url';
import { footerItems, measureElements } from './design-grid-match.mjs';
import { designChoice } from './design-vs-built.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const require = createRequire(path.join(ROOT, 'package.json'));
export const FOOTER_WIDTHS = [1440, 390];
const asFooter = () => { window.__measurePart = 'footer'; };

/** Measures the footer of an open page at one width (in the page: the footer alone). */
export async function measureFooter(p, w) {
  await p.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
  await p.evaluate(() => document.fonts.ready);
  await p.evaluate(asFooter);
  return p.evaluate(measureElements);
}

/** THE PLAN BEFORE THE SAVE (practice rehearsal, 11 Dec 2026: the compare ran only after a real save, which had put a
 *  6-block plan over the 13-block approved footer): the site's footer PLAN, drawn alone in the site's frame
 *  (design-from-layout.mjs footerPlanHtml), against the approved Home design's footer, at 1440 and 390, in a local
 *  hidden browser (nothing on the site is read or written). -> { items, design } (items = footerItems lines). */
export async function planFooterItems(clientId, { page = 'home' } = {}) {
  const fs = await import('node:fs'); const os = await import('node:os');
  const choice = designChoice(path.join(ROOT, 'data', 'clients', clientId, 'design'), page);
  if (!choice.file) return { items: [`SITE FOOTER: no approved design of ${page} to compare the footer plan with (${choice.why})`], design: null };
  const { footerPlanHtml } = await import('./design-from-layout.mjs');
  const tmp = path.join(fs.mkdtempSync(path.join(os.tmpdir(), 'footer-plan-')), 'footer-plan.html');
  fs.writeFileSync(tmp, await footerPlanHtml(clientId));
  const { chromium } = require('playwright-core');
  const local = await chromium.launch({ channel: 'chrome', headless: true });
  const d = {}; const b = {};
  try {
    const p = await local.newPage();
    for (const w of FOOTER_WIDTHS) {
      await p.setViewportSize({ width: w, height: 900 });
      await p.goto(pathToFileURL(choice.file).href, { waitUntil: 'networkidle', timeout: 90000 }); d[w] = await measureFooter(p, w);
      await p.goto(pathToFileURL(tmp).href, { waitUntil: 'networkidle', timeout: 90000 }); b[w] = await measureFooter(p, w);
    }
  } finally { await local.close(); fs.rmSync(path.dirname(tmp), { recursive: true, force: true }); }
  return { items: FOOTER_WIDTHS.flatMap((w) => footerItems(d[w], b[w], w)), design: choice.file };
}

async function main() {
  const args = process.argv.slice(2); const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const page = flag('--page') ?? 'home'; const urlPath = flag('--path') ?? '/';
  const [site, clientId] = args;
  if (!site || !clientId) { console.log('usage: node scripts/footer-vs-design.mjs <siteUrl> <clientId> [--page home] [--path /]'); process.exit(2); }
  const choice = designChoice(path.join(ROOT, 'data', 'clients', clientId, 'design'), page);
  if (!choice.file) { console.log(`items: 1\n- SITE FOOTER: no approved design of ${page} to compare the footer with (${choice.why})`); process.exit(1); }
  console.log(`design: ${path.relative(ROOT, choice.file)} (${choice.why})`);
  const { chromium } = require('playwright-core');
  const local = await chromium.launch({ channel: 'chrome', headless: true });
  const d = {}; const b = {};
  try {
    const p = await local.newPage();
    for (const w of FOOTER_WIDTHS) { await p.setViewportSize({ width: w, height: 900 }); await p.goto(pathToFileURL(choice.file).href, { waitUntil: 'networkidle', timeout: 90000 }); d[w] = await measureFooter(p, w); }
    const { openSiteTab } = await import('../squarespace/upload-image-data.mjs');
    const { tab, close } = await openSiteTab(site);
    try {
      for (const w of FOOTER_WIDTHS) {
        await tab.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
        await tab.goto(`${new URL(site).origin}${urlPath}?noredirect&nocache=${Date.now()}`, { waitUntil: 'networkidle', timeout: 120000 }).catch(() => tab.waitForTimeout(3000));
        await tab.evaluate(() => window.scrollTo(0, document.documentElement.scrollHeight)); await tab.waitForTimeout(800);
        b[w] = await measureFooter(tab, w);
      }
    } finally { await close(); }
  } finally { await local.close(); }
  const items = FOOTER_WIDTHS.flatMap((w) => footerItems(d[w], b[w], w));
  console.log(`items: ${items.length}`); for (const x of items) console.log(`- ${x}`);
  process.exit(items.length ? 1 : 0);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main().catch((e) => { console.error(e.message); process.exit(1); });
