// ZZ- PROOF PAGES ARE REMOVED AFTER EACH PROOF (owner W6, 5 Dec 2026). PRACTICE SITE ONLY.
// A proof (a new part tried on a zz- page of the practice site) ends with `remove`: its zz- pages are deleted (only pages
// the tool made, own-pages.json; deleteToolPage refuses any other). The quick full test fails while a zz- page is left
// that is neither KEPT (the full test's own page, the shell's sample page) nor in the list of the pages left before this
// rule (data/full-test/proof-pages-old.json: the owner decides about those once; nothing old is deleted by itself).
//   node scripts/proof-pages.mjs list               the zz- pages left on the practice site (exit 1 when one is new)
//   node scripts/proof-pages.mjs remove <zz-page>... delete those proof pages (practice site, tool-made, zz- only)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const OLD_FILE = path.join(ROOT, 'data', 'full-test', 'proof-pages-old.json');
/** Pages that stay: the quick full test's page and the shell's sample page (layout-shell.mjs seedPage). */
export const KEEP = ['zz-full-test', 'zz-layout-samples'];

/** The zz- proof pages left (pure): pages = [{ url }]; keep = kept pages; old = pages left before the rule. */
export function leftoverProofPages(pages, { keep = KEEP, old = [] } = {}) {
  const zz = (pages ?? []).map((p) => String(p.url ?? '').replace(/^\/|\/$/g, '')).filter((u) => /^zz-/.test(u) && !keep.includes(u));
  return { fresh: zz.filter((u) => !old.includes(u)), old: zz.filter((u) => old.includes(u)) };
}
/** null, or why a page may not be removed by this script (pure). */
export function removeRefusal(urlId, own = []) {
  if (!/^zz-/.test(String(urlId))) return `refused: /${urlId} is no zz- proof page`;
  if (KEEP.includes(urlId) || keptPages().includes(urlId)) return `refused: /${urlId} is kept (a current check uses it: the full test / shell sample / map trials)`;
  if (!own.includes(urlId)) return `refused: /${urlId} is not on the list of pages the tool made`;
  return null;
}
/** The pages a current check still uses (owner, 6 Dec 2026: "KEEP zz-layout-samples and any zz- page a current check
 *  still uses"): KEEP + the practice site's shell sample pages (site.json shell.page / samples / seed: the design's
 *  frame and block samples) + the map trials' page. */
export function keptPages({ root = ROOT } = {}) {
  const out = new Set([...KEEP, 'zz-map-test']);
  try {
    const list = JSON.parse(fs.readFileSync(path.join(root, 'scripts', 'full-test', 'zz-full-test.json'), 'utf8'));
    const site = JSON.parse(fs.readFileSync(path.join(root, 'data', 'clients', list.client, 'design', 'layout', 'site.json'), 'utf8'));
    // + the site's EMPTY SHELL page (site.json copyFrom; squarespace/empty-shell.mjs, 8 Dec 2026): kept, never a proof
    for (const p of [site.shell?.page, site.shell?.seed, ...(site.shell?.samples ?? []), site.copyFrom]) if (p) out.add(p);
  } catch { /* no practice list: KEEP only */ }
  return [...out];
}
export const oldList = () => { try { return JSON.parse(fs.readFileSync(OLD_FILE, 'utf8')).pages ?? []; } catch { return []; } };

/** The practice site's pages (read only). */
export async function practicePages() {
  const { practiceBrowser, pageList } = await import('../squarespace/practice.js');
  const { hidden, ctx } = await practiceBrowser({ readOnly: true });
  const tab = await ctx.newPage();
  try { return await pageList(tab); } finally { await tab.close().catch(() => {}); await hidden?.close?.().catch(() => {}); /* shared browser: only its own tabs, then a disconnect (else the process never ends) */ }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  if (cmd === 'list') {
    const r = leftoverProofPages(await practicePages(), { keep: keptPages(), old: oldList() });
    for (const u of r.old) console.log(`  old (before the rule; the owner decides): /${u}`);
    for (const u of r.fresh) console.log(`  LEFT AFTER A PROOF: /${u} (node scripts/proof-pages.mjs remove ${u})`);
    console.log(r.fresh.length ? `${r.fresh.length} proof page(s) left: remove them` : `no proof page left (${r.old.length} old one(s) wait for the owner)`);
    process.exitCode = r.fresh.length ? 1 : 0;
  } else if (cmd === 'remove' && rest.length) {
    const { practiceBrowser, ownPages, deleteToolPage } = await import('../squarespace/practice.js');
    const own = ownPages().map((p) => (typeof p === 'string' ? p : p.urlId));
    for (const u of rest) { const why = removeRefusal(u, own); if (why) { console.log(why); process.exit(1); } }
    const { hidden, ctx } = await practiceBrowser();
    try { for (const u of rest) console.log(`/${u}: ${JSON.stringify(await deleteToolPage(ctx, u, own))}`); } finally { await hidden?.close?.().catch(() => {}); /* shared browser: only its own tabs, then a disconnect (else the process never ends) */ }
  } else { console.log('usage: node scripts/proof-pages.mjs list | remove <zz-page>...'); process.exit(2); }
}
