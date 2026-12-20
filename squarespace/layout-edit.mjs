// LAYOUT EDIT THROUGH THE PAGE DATA (27 Nov 2026): look at a page's native grid and change block places by hand-made,
// reviewed change lists. Native Squarespace data only (desktop and phone grid places, vertical alignment, phone
// visibility, section rows, text html); never CSS. Uses page-data-blocks.mjs saveDocument: GET -> backup -> change ->
// PUT (save queue) -> GET and compare with what was meant; on any difference the backup is put back.
//
//   SQSP_SHARED_CDP=http://127.0.0.1:9555 SQSP_SITE_URL=<site> node squarespace/layout-edit.mjs dump <urlId> [section]
//   SQSP_SHARED_CDP=... SQSP_SITE_URL=<site> node squarespace/layout-edit.mjs apply <urlId> <changes.json> [--write]
//
// Grid lines as the editor shows them: [c1, c2, r1, r2] (desktop columns 1-27 with 2-26 the content width; phone
// columns 1-11 with 2-10 the content width). Stored as start {x: c1-1, y: r1-1}, end {x: c2-2, y: r2-2}.
// changes.json: { "sections": [ { "n": <1-based grid section>, "id": "<section id start, optional>",
//   "mobileRows": N, "desktopRows": N, "blocks": [ { "id": "<end of block id>", "m": [c1,c2,r1,r2], "d": [...],
//   "va": "top|center|bottom" (phone), "dva": "..." (desktop), "mvis": true|false, "mz": N, "dz": N,
//   "html": "<new html>" } ] } ] }
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { gridSections, openSite, saveDocument, plain } from './page-data-blocks.mjs';
import { applyLayoutChanges, readBackCheck } from './layout-changes.mjs';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';
import { clientOfSite } from './code-rules.mjs';
import { readBuilt, recordReasons } from './approvals.mjs';

const [cmd, urlId, arg] = process.argv.slice(2);
const write = process.argv.includes('--write');
if (!cmd || !urlId) { console.log('usage: layout-edit.mjs dump|apply <urlId> [section|changes.json] [--write]'); process.exit(2); }
const host = new URL(PRACTICE).hostname.split('.')[0];
const OUT = path.join(DATA, 'layout-edit', host, urlId);
fs.mkdirSync(OUT, { recursive: true });

const lines = (l) => (l?.start && l?.end ? [l.start.x + 1, l.end.x + 2, l.start.y + 1, l.end.y + 2] : null);
const kind = (g) => String(g.content?.value?.definitionName ?? '').replace('website.components.', '');
function words(g) {
  const v = g.content?.value?.value ?? {};
  if (v.html != null) return plain(v.html).slice(0, 48);
  if (v.buttonText != null) return `[${v.buttonText}]`;
  if (v.imageId) return `img ${String(v.filename ?? v.imageId).slice(0, 30)}`;
  if (v.shape) { const st = v.containerStyles?.stroke; return `shape ${v.backgroundColor?.colorName ?? v.backgroundColor?.type ?? ''}${st && st.style !== 'none' ? ` stroke ${st.thickness?.value ?? ''}` : ''}`; }
  return '';
}

function describe(doc, only) {
  const out = [];
  gridSections(doc).forEach((s, i) => {
    if (only && only !== i + 1) return;
    const gs = s.fluidEngineContext.gridSettings; const bp = gs.breakpointSettings;
    out.push(`=== section ${i + 1} id ${s.id} desktop rows ${bp.desktop.rows} (${bp.desktop.rowSize ?? ''}) | phone rows ${bp.mobile.rows} (${bp.mobile.rowSize ?? ''}) gaps r${gs.rowGap} c${gs.columnGap} theme ${s.styles?.sectionTheme}`);
    const rows = s.fluidEngineContext.gridContents.map((g) => ({ id: String(g.content.value.id).split('_').pop(), k: kind(g), d: lines(g.layout.desktop), m: lines(g.layout.mobile), dz: g.layout.desktop?.zIndex, mz: g.layout.mobile?.zIndex, va: g.layout.mobile?.verticalAlignment, vis: g.layout.mobile?.visible === false ? 'HIDDEN' : '', w: words(g) }));
    rows.sort((a, b) => (a.m?.[2] ?? 999) - (b.m?.[2] ?? 999) || (a.m?.[0] ?? 0) - (b.m?.[0] ?? 0));
    for (const r of rows) out.push(`  ${r.id.padEnd(8)} ${r.k.padEnd(14)} m ${JSON.stringify(r.m).padEnd(14)} ${String(r.va ?? '').padEnd(6)} mz${String(r.mz ?? '').padEnd(3)} | d ${JSON.stringify(r.d).padEnd(15)} dz${String(r.dz ?? '').padEnd(3)} ${r.vis} ${r.w}`);
  });
  return out.join('\n');
}

const { hidden, ctx } = await practiceBrowser();
let tab;
try {
  const site = await openSite(ctx, PRACTICE, urlId);
  tab = site.tab;
  if (cmd === 'dump') {
    const r = await tab.evaluate(async (id) => { const x = await fetch(`/api/pages/by-collection-id/${id}`, { credentials: 'include', cache: 'no-store' }); return { status: x.status, text: await x.text() }; }, site.cid);
    if (r.status !== 200) throw new Error(`read failed HTTP ${r.status}`);
    const stamp = new Date().toISOString().replace(/[:.]/g, '-');
    fs.writeFileSync(path.join(OUT, `doc-${stamp}.json`), r.text);
    console.log(describe(JSON.parse(r.text), arg ? Number(arg) : null));
  } else if (cmd === 'apply') {
    const spec = JSON.parse(fs.readFileSync(arg, 'utf8'));
    // 14 Dec 2026 (owner video rule 11, Scale): a "scale" in the change list DECLARES that block's Scale, as a build's
    // block list does; the save and the page's built record (read by the finish gate) both get it
    const clientId = clientOfSite(PRACTICE);
    const known = clientId ? readBuilt(clientId, urlId).reasons : { offsets: {}, phoneCopies: {}, designs: [] };
    const reasons = { ...known, designs: [...known.designs] }; let declared = [];
    const res = await saveDocument(tab, site.cid, {
      dry: !write, withSaveLock, backupDir: path.join(OUT, 'backups'), log: console.log, reasons, clientId,
      change: (doc) => {
        // the change logic is shared with quick.mjs (layout-changes.mjs, 27 Nov)
        const { changed, expected, touched, declared: dec = [] } = applyLayoutChanges(doc, spec, { log: console.log });
        declared = dec; for (const s of dec) if (!reasons.designs.includes(s)) reasons.designs.push(s);
        if (dec.length) console.log(`  declared Scale: ${dec.join(' ; ')}`);
        if (!write) console.log(describe(doc, spec.sections?.length === 1 ? spec.sections[0].n : null));
        return { changed, expected, named: touched.map((t) => t.id) }; // change-only: the other blocks must not change
      },
      check: readBackCheck,
    });
    console.log(`${write ? (res.saved ? 'SAVED and read back' : 'nothing to save') : 'DRY RUN'}: ${res.changed} section(s) changed`);
    if (write && res.saved && declared.length) { if (clientId) console.log(`  built record: ${recordReasons(clientId, urlId, { designs: reasons.designs })}`); else console.log('  (no client for this site: the declared Scale is not in a built record; the gate will list it)'); }
  }
} finally {
  await tab?.close().catch(() => {});
  await hidden.close();
}
