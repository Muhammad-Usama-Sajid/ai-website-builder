// FOOTER EDIT THROUGH THE SITE'S HEADER/FOOTER DATA (27 Nov 2026). The Fluid Engine footer is stored as page sections in
// GET /api/site-header-footer (footer.sections); this lists its blocks like layout-edit.mjs and applies the SAME change
// format (layout-changes.mjs: places, html, alignment, rows, value, add, remove) through setFooterSections (backup,
// save, read back). The footer shows on EVERY page of the site, the live pages included.
//   SQSP_SHARED_CDP=... SQSP_SITE_URL=<site> node squarespace/footer-edit.mjs <site> dump
//   SQSP_SHARED_CDP=... SQSP_SITE_URL=<site> node squarespace/footer-edit.mjs <site> apply <changes.json> [--write]
import fs from 'node:fs';
import { applyLayoutChanges, toLines } from './layout-changes.mjs';
import { setFooterSections, readHeaderFooter } from './header-footer-data.mjs';
import { plain } from './page-data-blocks.mjs';

const [site, cmd, file] = process.argv.slice(2);
const write = process.argv.includes('--write');
if (!site || !cmd) { console.log('usage: footer-edit.mjs <site> dump | apply <changes.json> [--write]'); process.exit(2); }
const kind = (g) => String(g.content?.value?.definitionName ?? '').replace('website.components.', '');
function words(g) {
  const v = g.content?.value?.value ?? {};
  if (v.html != null) return plain(v.html).slice(0, 50);
  if (v.buttonText != null) return `[${v.buttonText}]`;
  if (v.imageId) return 'img';
  return '';
}
function describe(sections) {
  const out = [];
  sections.forEach((s, i) => {
    const fe = s.fluidEngineContext; if (!fe) { out.push(`=== footer section ${i + 1} (not Fluid Engine)`); return; }
    const bp = fe.gridSettings.breakpointSettings;
    out.push(`=== footer section ${i + 1} id ${s.id} desktop rows ${bp.desktop.rows} | phone rows ${bp.mobile.rows} theme ${s.styles?.sectionTheme}`);
    const rows = fe.gridContents.map((g) => ({ id: String(g.content.value.id).split('_').pop(), k: kind(g), d: toLines(g.layout.desktop), m: toLines(g.layout.mobile), va: g.layout.mobile?.verticalAlignment, dva: g.layout.desktop?.verticalAlignment, w: words(g), html: g.content.value.value.html }));
    rows.sort((a, b) => (a.d?.[2] ?? 0) - (b.d?.[2] ?? 0) || (a.d?.[0] ?? 0) - (b.d?.[0] ?? 0));
    for (const r of rows) out.push(`  ${r.id.padEnd(8)} ${r.k.padEnd(14)} d ${JSON.stringify(r.d).padEnd(15)} ${String(r.dva ?? '').padEnd(6)} | m ${JSON.stringify(r.m).padEnd(14)} ${String(r.va ?? '').padEnd(6)} ${r.w}`);
  });
  return out.join('\n');
}

if (cmd === 'dump') {
  const hf = await readHeaderFooter(site, { log: () => {} });
  const doc = hf.obj ?? hf;
  const secs = doc.footer?.sections ?? [];
  console.log(describe(secs));
  if (process.argv.includes('--html')) for (const s of secs) for (const g of s.fluidEngineContext?.gridContents ?? []) { const v = g.content.value.value; if (v.html != null) console.log(String(g.content.value.id).split('_').pop(), v.html.slice(0, 300)); }
} else if (cmd === 'apply') {
  const spec = JSON.parse(fs.readFileSync(file, 'utf8'));
  let summary = null;
  await setFooterSections(site, (old) => {
    const wrap = { regions: [{ sections: old }] };
    const r = applyLayoutChanges(wrap, spec, { log: console.log });
    summary = r;
    if (!write) console.log(describe(old));
    return old;
  }, { dry: !write });
  console.log(`${write ? 'SAVED' : 'DRY RUN'}: ${summary?.changed ?? 0} footer section(s) changed`);
}
