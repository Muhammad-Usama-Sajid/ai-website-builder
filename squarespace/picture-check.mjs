// PICTURE CHECK: ARE ALL LIBRARY PICTURES OF THE PAGES STILL THERE? (2 Dec 2026, Umbrella revision 2; read-only)
// Squarespace can DELETE a library picture item when a save stops using it on one page, even when OTHER pages still
// show it: on 2 Dec a Services block was pointed at the Gallery's IMG_0519 item and then at another photo; the item
// was gone and the Gallery + Commercial photos showed EMPTY (the same happened on 28 Nov: "library pictures deleted
// (404)"). quick.mjs's faults do not see an empty picture block. Run this after every save that changes, removes or
// swaps a picture, on ALL pages of the site.
//   node squarespace/picture-check.mjs <siteUrl> <urlId|home> [<urlId> ...] [--client <clientId>]
// For every image block and section background of each page: GET /api/content-items/<imageId>. Missing ones are
// listed with where they are used and, with --client, a LIVING copy of the same file from
// data/clients/<id>/library-index.json (fix: a quick.mjs job { "id": "<block>", "value": { "imageId": "<copy>" } }).
// Exit code 1 when a picture is missing.
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');

/** Every picture a page document uses: [{ where, block, item }] (image blocks and section backgrounds). */
export function picturesOf(doc) {
  const out = [];
  (doc?.regions ?? []).flatMap((r) => r.sections ?? []).forEach((s, i) => {
    if (s.backgroundImageId) out.push({ where: `s${i + 1} background`, block: null, item: s.backgroundImageId });
    for (const g of s.fluidEngineContext?.gridContents ?? []) {
      const b = g.content?.value ?? {}; const item = b.value?.imageId;
      if (item) out.push({ where: `s${i + 1} block ${String(b.id).split('_').pop()}`, block: b.id, item });
    }
  });
  return out;
}

/** A living copy of a missing item: another id of the same file in the library index ({ key: { id, ids } }). */
export function livingCopy(index, missing, alive) {
  for (const e of Object.values(index ?? {})) {
    const ids = e.ids ?? [e.id];
    if (ids.includes(missing)) return ids.find((x) => x !== missing && alive.has(x)) ?? null;
  }
  return null;
}

async function main() {
  const args = process.argv.slice(2); const flag = (n) => { const i = args.indexOf(n); return i >= 0 ? args.splice(i, 2)[1] : null; };
  const client = flag('--client');
  const [site, ...pages] = args;
  if (!site || !pages.length) { console.log('usage: node squarespace/picture-check.mjs <siteUrl> <urlId|home> [...] [--client <id>]'); process.exit(2); }
  const { openSiteTab } = await import('./upload-image-data.mjs');
  const { pageDoc } = await import('./page-data-blocks.mjs');
  const uses = new Map(); const status = new Map();
  const { tab, close } = await openSiteTab(site);
  try {
    for (const p of pages) {
      const url = p === 'home' ? '/' : `/${p}`;
      const j = await tab.evaluate(async (u) => { const r = await fetch(`${u}?format=json`, { credentials: 'include', cache: 'no-store' }); return r.ok ? r.json() : null; }, url);
      const cid = j?.collection?.id; if (!cid) { console.log(`${p}: page not found`); continue; }
      const d = await pacedEval(tab, pageDoc, { id: cid });
      if (d.status !== 200) { console.log(`${p}: page document HTTP ${d.status}`); continue; }
      const pics = picturesOf(JSON.parse(d.text));
      for (const x of pics) { if (!uses.has(x.item)) uses.set(x.item, []); uses.get(x.item).push({ page: p, ...x }); }
      console.log(`${p}: ${pics.length} pictures`);
    }
    for (const id of uses.keys()) {
      status.set(id, await tab.evaluate(async (id) => { try { const r = await fetch(`/api/content-items/${id}`, { credentials: 'include', cache: 'no-store' }); return r.status; } catch { return 0; } }, id));
    }
  } finally { await close(); }
  const alive = new Set([...status].filter(([, s]) => s === 200).map(([id]) => id));
  const index = client ? (() => { try { return JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'clients', client, 'library-index.json'), 'utf8')); } catch { return null; } })() : null;
  const missing = [...status].filter(([, s]) => s !== 200);
  console.log(`${uses.size} library pictures checked: ${alive.size} there, ${missing.length} MISSING`);
  for (const [id, s] of missing) {
    const copy = index ? livingCopy(index, id, alive) : null;
    console.log(`  MISSING ${id} (HTTP ${s}) used on: ${uses.get(id).map((u) => `${u.page} ${u.where}`).join(' | ')}${copy ? ` -> living copy of the same file: ${copy}` : ''}`);
  }
  process.exit(missing.length ? 1 : 0);
}
if (import.meta.url === pathToFileURL(process.argv[1] ?? '').href) main().catch((e) => { console.error(e.message); process.exit(2); });
