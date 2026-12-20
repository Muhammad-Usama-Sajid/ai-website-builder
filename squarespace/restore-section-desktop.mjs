// RESTORE ONE SECTION'S DESKTOP LAYOUT from a page-document backup (26 Nov 2026: a desktop fit pushed a section of a
// finished page 3 rows down; its state from before, which passed the check, is in the copy's desktop-data-backups/).
// Only the DESKTOP place of each block of that section (layout.desktop start/end/verticalAlignment/zIndex, by block id)
// and the section's desktop row count are put back; phone places, contents, styles and every other section stay as they
// are now. Safe path: page-data-blocks.mjs saveDocument (GET, backup, PUT, GET, compare, put back on any difference).
// DRY by default (prints what it would change); --write saves.
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/restore-section-desktop.mjs <copy name> <backup.json> <section number> [--write]
import path from 'node:path';
import fs from 'node:fs';
import { DATA } from '../server/util.js';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';
import { readJson, canon, gridSections, saveDocument, openSite } from './page-data-blocks.mjs';

const [name, backupFile, secArg] = process.argv.slice(2);
const write = process.argv.includes('--write');
const log = (...m) => console.log(new Date().toTimeString().slice(0, 8), ...m);
if (!name || !backupFile || !secArg) { console.log('Usage: node squarespace/restore-section-desktop.mjs <copy name> <backup.json> <section number> [--write]'); process.exit(1); }
if (!process.env.SQSP_SHARED_CDP) throw new Error('SQSP_SHARED_CDP is not set');
const dir = path.join(DATA, 'copies', name);
const state = readJson(path.join(dir, 'state.json'));
const backup = JSON.parse(fs.readFileSync(backupFile, 'utf8'));
const si = Number(secArg) - 1;
const P = (d) => (d?.start && d?.end ? `c${d.start.x + 1}-${d.end.x + 2} r${d.start.y + 1}-${d.end.y + 2}${d.verticalAlignment ? ' ' + d.verticalAlignment : ''} z${d.zIndex ?? '-'}` : 'no place');
const { hidden, ctx } = await practiceBrowser();
let tab = null;
try {
  const o = await openSite(ctx, PRACTICE, state.urlId); tab = o.tab;
  const edits = [];
  const res = await saveDocument(tab, o.cid, {
    dry: !write, log, withSaveLock, backupDir: path.join(dir, 'restore-backups'),
    change: (doc) => {
      const now = gridSections(doc)[si]; const was = gridSections(backup)[si];
      if (!now || !was || now.id !== was.id) throw new Error(`section ${si + 1}: the page's section is not the backup's (ids ${now?.id} / ${was?.id}); nothing is changed`);
      const byId = new Map(was.fluidEngineContext.gridContents.map((g) => [g.content?.value?.id, g]));
      for (const g of now.fluidEngineContext.gridContents) {
        const b = byId.get(g.content?.value?.id); if (!b) { log(`  block ${g.content?.value?.id}: not in the backup (kept)`); continue; }
        const a = g.layout.desktop; const w = b.layout.desktop;
        if (JSON.stringify(canon({ s: a.start, e: a.end, v: a.verticalAlignment, z: a.zIndex })) === JSON.stringify(canon({ s: w.start, e: w.end, v: w.verticalAlignment, z: w.zIndex }))) continue;
        log(`  section ${si + 1}: block ...${String(g.content.value.id).slice(-6)} ${P(a)} -> ${P(w)}`);
        a.start = { ...a.start, ...w.start }; a.end = { ...a.end, ...w.end }; a.verticalAlignment = w.verticalAlignment; a.zIndex = w.zIndex;
        edits.push(g.content.value.id);
      }
      const ra = now.fluidEngineContext.gridSettings.breakpointSettings.desktop; const rw = was.fluidEngineContext.gridSettings.breakpointSettings.desktop;
      if (ra.rows !== rw.rows) { log(`  section ${si + 1}: desktop rows ${ra.rows} -> ${rw.rows}`); ra.rows = rw.rows; edits.push('rows'); }
      return { changed: edits.length };
    },
    check: (before, after) => {
      const a = gridSections(after); const b0 = gridSections(before);
      if (a.length !== b0.length) return `the page has ${a.length} sections after the save, ${b0.length} before`;
      for (const [k, s] of b0.entries()) {
        if (k === si) continue;
        if (JSON.stringify(canon(a[k])) !== JSON.stringify(canon(s))) return `section ${k + 1} changed though only section ${si + 1} was restored`;
      }
      const wasS = gridSections(backup)[si]; const byId = new Map(wasS.fluidEngineContext.gridContents.map((g) => [g.content?.value?.id, g]));
      for (const g of a[si].fluidEngineContext.gridContents) { const w = byId.get(g.content?.value?.id); if (w && JSON.stringify(canon({ s: g.layout.desktop.start, e: g.layout.desktop.end })) !== JSON.stringify(canon({ s: w.layout.desktop.start, e: w.layout.desktop.end }))) return `block ${g.content.value.id} did not read back at its restored place`; }
      return null;
    },
  });
  log(`${write ? (res.saved ? 'RESTORED and read back' : 'nothing to restore') : 'DRY RUN (nothing saved)'}: ${edits.length} change(s) in section ${si + 1} from ${path.basename(backupFile)}`);
} finally { await tab?.close().catch(() => {}); await hidden.close().catch(() => {}); }
