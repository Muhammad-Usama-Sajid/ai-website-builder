// EDITOR FOR ONE TASK: ADD ONE NATIVE BLOCK (form, accordion, newsletter, ...) to one section of one page (2 Dec 2026;
// was a one-off script in a card folder). Why the editor: Squarespace makes these blocks only in the editor (no page
// data call creates a form or an accordion from nothing). Uses the tool's own editor steps: practice.js enterEdit
// (the editor tab at the DESKTOP size, EDITOR_VIEWPORT: under 768px the editor edits the phone layout, which has no
// Add Block) and builder.js addBlock + saveNow. Logs "EDITOR FOR ONE TASK: ..." (fast-methods.mjs editorForOneTask)
// and on the card when SQSP_CLIENT_ID is set. Its place and content come after, by page data (quick.mjs job,
// form-fields.mjs). The site is the practice site, or SQSP_SITE_URL when that is a site chosen for a card.
//   node squarespace/editor-add-block.mjs <page urlId> <section number, 1-based> <type> [--via-block]
//   types: text code button image shape line video newsletter accordion form map scheduling
import { pacedEval } from './site-pace.mjs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { enterEdit, PRACTICE } from './practice.js';
import { addBlock, saveNow } from './builder.js';
import { editorForOneTask } from './fast-methods.mjs';

const HERE = path.dirname(fileURLToPath(import.meta.url));
const require = createRequire(path.join(HERE, '..', 'package.json'));
const { chromium } = require('playwright-core');

/** Why a block may not be added here (pure): null = allowed. practice = the practice site (its zz- proof pages count). */
export function addBlockRefusal(urlId, doc, section, { practice = false } = {}) {
  const samples = /^zz-layout-samples(-\d+)?$/.test(String(urlId)); const proof = practice && /^zz-/.test(String(urlId));
  if (!samples && !proof) return `/${urlId} is not the samples page: samples (accordion, form, map, ...) go ONLY on the site's empty samples page /zz-layout-samples (a form's home block must never be removed: removing it deletes the form)`;
  const secs = (doc?.regions ?? []).flatMap((r) => r.sections ?? []);
  const s = secs[section - 1];
  if (!s) return `/${urlId} has no section ${section} (add an empty section first: node squarespace/add-section-data.mjs <site> /${urlId} --real-page)`;
  const n = Object.keys(s.fluidEngineContext?.gridContents ?? {}).length;
  if (n) return `section ${section} of /${urlId} already holds ${n} block(s): the editor would drop the new block over them; use an EMPTY section (one sample per section)`;
  return null;
}

/** The block the editor adds (pure). A BUTTON needs its words: builder.js addBlock types blk.text into the Text field
 *  (18 Dec 2026, a new blank site: "keyboard.insertText: text: expected string, got undefined", twice). */
export const sampleBlock = (type) => (type === 'button' ? { type, text: 'Sample button' } : { type });

const args = process.argv.slice(2);
if (!(process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url))) { /* imported (tests): no run */ } else await main();
async function main() {
const viaBlock = args.includes('--via-block');
const [urlId, secArg, type] = args.filter((a) => !a.startsWith('--'));
const section = Number(secArg);
if (!urlId || !Number.isInteger(section) || section < 1 || !type) {
  console.log('usage: node squarespace/editor-add-block.mjs <page urlId> <section number, 1-based> <type> [--via-block]');
  process.exit(2);
}
const b = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
let page = null;
try {
  // SAMPLES ONLY ON THE EMPTY SAMPLES PAGE (work order 6, owner 8 Dec 2026): Stacy's accordion and 2 forms were added on
  // top of old page content. The block goes ONLY into an EMPTY section of the samples page (zz-layout-samples) or of a
  // practice zz- proof page; a section that holds a block is refused (the editor drops the new block over it).
  const { openSite, pageDoc } = await import('./page-data-blocks.mjs');
  const { tab, cid } = await openSite(b.contexts()[0], PRACTICE, urlId);
  let doc; try { const g = await pacedEval(tab, pageDoc, { id: cid }); if (g.status !== 200) throw new Error(`reading /${urlId} gave HTTP ${g.status}`); doc = JSON.parse(g.text); } finally { await tab.close().catch(() => {}); }
  const why = addBlockRefusal(urlId, doc, section, { practice: !process.env.SQSP_SITE_URL });
  if (why) { console.log(`REFUSED: ${why}`); process.exitCode = 1; throw Object.assign(new Error(why), { refused: true }); }
  // the card line "EDITOR FOR ONE TASK: <page>, <task>: <why>" (CLAUDE.md section 2); no page-data call exists to try first
  editorForOneTask(urlId, `add one ${type} block in section ${section}`, `no page-data call makes a ${type} block (Squarespace makes it only in the editor)`, { tries: 'no' });
  page = await enterEdit(b.contexts()[0], urlId);
  const id = await addBlock(page, section - 1, sampleBlock(type), { viaBlock });
  console.log(`${type} block added: ${id} (${PRACTICE}/${urlId}, section ${section})`);
  await saveNow(page);
  console.log('SAVED (editor)');
} catch (e) { if (!e.refused) throw e; } finally { await page?.close().catch(() => {}); await b.close().catch(() => {}); }
}
