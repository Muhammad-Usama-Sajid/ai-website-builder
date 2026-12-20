// BEFORE A SWITCH (28 Nov 2026): the redesigned copies link to each other by their copy addresses ("/new-contact"). After
// the switch those addresses stop existing, so every link "/<copy address>" becomes "/<original address>" (button links,
// text links, code blocks). Uses copies.json ({ origUrlId, copyUrlId }). Each page: backup, save, read back.
//   SQSP_SHARED_CDP=... SQSP_SITE_URL=<site> node squarespace/fix-copy-links.mjs <clientId> [--write]
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { canon, gridSections, openSite, saveDocument } from './page-data-blocks.mjs';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';

const [clientId] = process.argv.slice(2);
const write = process.argv.includes('--write');
const copies = JSON.parse(fs.readFileSync(path.join(DATA, 'clients', clientId, 'copies.json'), 'utf8'));
const swaps = copies.map((c) => [c.copyUrlId, c.origUrlId]);
const fixText = (s) => {
  let out = String(s); let n = 0;
  for (const [from, to] of swaps) {
    const re = new RegExp(`(["'(=]\\s*)/${from}(?=[/"'#?)\\s]|$)`, 'g');
    out = out.replace(re, (m, a) => { n++; return `${a}/${to}`; });
  }
  return { out, n };
};
const { hidden, ctx } = await practiceBrowser();
try {
  for (const c of copies) {
    const site = await openSite(ctx, PRACTICE, c.copyUrlId);
    let total = 0;
    const res = await saveDocument(site.tab, site.cid, {
      dry: !write, withSaveLock, log: console.log, backupDir: path.join(DATA, 'layout-edit', new URL(PRACTICE).hostname.split('.')[0], c.copyUrlId, 'backups'),
      change: (doc) => {
        let changed = 0;
        for (const s of gridSections(doc)) for (const g of s.fluidEngineContext.gridContents) {
          const v = g.content.value.value;
          if (typeof v.buttonLink === 'string') { const r = fixText(`"${v.buttonLink}"`); if (r.n) { v.buttonLink = r.out.slice(1, -1); total += r.n; changed++; } }
          for (const k of ['html', 'source']) if (typeof v[k] === 'string') { const r = fixText(v[k]); if (r.n) { v[k] = r.out; total += r.n; changed++; } }
          if (v.wysiwyg?.source) { const r = fixText(v.wysiwyg.source); if (r.n) { v.wysiwyg.source = r.out; total += r.n; } }
        }
        return { changed: changed ? 1 : 0, expected: JSON.stringify(canon(gridSections(doc))) };
      },
      check: (_b, after, plan) => (JSON.stringify(canon(gridSections(after))) === plan.expected ? null : 'did not read back as sent'),
    });
    console.log(`/${c.copyUrlId}: ${total} link(s) ${write ? (res.saved ? 'changed, saved and read back' : 'nothing to save') : 'would change (dry run)'}`);
    await site.tab.close().catch(() => {});
  }
} finally { await hidden.close(); }
