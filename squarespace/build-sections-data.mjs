// BUILD THE SECTIONS THROUGH THE PAGE DATA (26 Nov 2026, owner: "every fast method; the editor is only the fallback").
// For a design page being built: every section not built yet is added with the editor's own calls (add-section-data.mjs:
// a blank Fluid Engine section, server-made id) at its place, then given its settings in one verified page-data save
// (colour theme, height custom 0, desktop and phone rows, gaps). The blocks follow through add-blocks-data.js (the build
// calls it when every section is built). Any issue: the sections not built yet are left to the editor build.
import path from 'node:path';
import fs from 'node:fs';
import { DATA } from '../server/util.js';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';
import { readJson, canon, gridSections, saveDocument, openSite } from './page-data-blocks.mjs';

export async function buildSectionsByData(name, { log = console.log, save = null, state: st = null } = {}) {
  const dir = path.join(DATA, 'copies', name);
  const src = readJson(path.join(dir, 'source.json'));
  const state = st ?? readJson(path.join(dir, 'state.json'));
  if (!src?.design || !state?.urlId) throw new Error('not a design page with a page address');
  const real = !/(test|copy)/i.test(state.urlId);
  const { addSection } = await import('./add-section-data.mjs');
  state.sections ??= [];
  const { hidden, ctx } = await practiceBrowser();
  let tab = null; let made = 0;
  try {
    const o = await openSite(ctx, PRACTICE, state.urlId); tab = o.tab;
    for (const sec of src.sections) {
      if (state.sections[sec.index]?.done) continue;
      // the page must hold exactly the sections built before this one, in order (else the editor build repairs it)
      const doc = JSON.parse((await tab.evaluate(async (id) => (await fetch(`/api/pages/by-collection-id/${id}`, { credentials: 'include', cache: 'no-store' })).text(), o.cid)));
      const secs = gridSections(doc);
      if (secs.length !== sec.index) throw new Error(`the page has ${secs.length} section(s) where ${sec.index} were built before section ${sec.index + 1}: the editor build carries on`);
      const after = secs.length ? secs[secs.length - 1].id : null;
      const T = Date.now();
      const { sectionId } = await addSection(PRACTICE, o.cid, { afterSectionId: after, tab, log, page: state.urlId, realPage: real });
      if (!sectionId) throw new Error(`section ${sec.index + 1} was not added`);
      // its settings, in one verified save
      const want = { theme: sec.theme ?? null, rows: sec.editor?.rowCount ?? sec.grid?.rows ?? null, mrows: sec.phone?.grid?.rows ?? null, col: sec.editor?.columnGap ?? sec.grid?.colGap ?? null, row: sec.editor?.rowGap ?? sec.grid?.rowGap ?? null };
      await saveDocument(tab, o.cid, {
        log, withSaveLock, backupDir: path.join(dir, 'build-sections-backups'),
        change: (d) => {
          const s = gridSections(d).find((q) => q.id === sectionId); if (!s) throw new Error(`the new section ${sectionId} is not in the page`);
          s.styles ??= {}; if (want.theme) s.styles.sectionTheme = want.theme; s.styles.sectionHeight = 'section-height--custom'; s.styles.customSectionHeight = 0;
          const gs = s.fluidEngineContext.gridSettings; const bp = gs.breakpointSettings;
          if (want.rows && bp?.desktop) bp.desktop.rows = want.rows; if (want.mrows && bp?.mobile) bp.mobile.rows = want.mrows;
          if (want.col != null && gs.columnGap) gs.columnGap.value = Number(want.col); if (want.row != null && gs.rowGap) gs.rowGap.value = Number(want.row);
          return { changed: 1 };
        },
        check: (before, after2) => {
          const b0 = gridSections(before); const a = gridSections(after2);
          if (a.length !== b0.length) return 'the number of sections changed';
          for (const [i, s] of b0.entries()) { if (s.id === sectionId) { const n = a[i]; if (want.theme && n.styles?.sectionTheme !== want.theme) return 'the theme did not read back'; if (n.styles?.sectionHeight !== 'section-height--custom') return 'the height did not read back'; continue; } if (JSON.stringify(canon(a[i])) !== JSON.stringify(canon(s))) return `section ${i + 1} changed`; }
          return null;
        },
      });
      state.sections[sec.index] = { done: true, ids: {}, at: new Date().toISOString(), byData: true, place: 'pending' };
      if (save) save(); else fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify(state, null, 1));
      made++;
      log(`SECTION BY PAGE DATA: section ${sec.index + 1} (${sec.purpose ?? ''}) added with its settings in ${Math.round((Date.now() - T) / 1000)}s (id ${sectionId})`);
    }
    return { made };
  } finally { await tab?.close().catch(() => {}); await hidden.close().catch(() => {}); }
}
