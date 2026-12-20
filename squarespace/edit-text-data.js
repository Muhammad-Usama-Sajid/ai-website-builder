// TEXTS AND BUTTON LABELS THROUGH THE PAGE DATA (26 Nov 2026, the owner's "fastest method first"): a text block whose
// words, paragraph styles or accent words (<em>) differ from the plan gets the plan's html (in the form Squarespace stores
// it), and a button gets the plan's label, link and STYLE kind (buttonSize: small = tertiary, medium = primary, large =
// secondary), in one save instead of the editor's refill.
// Safety: page-data-blocks.mjs saveDocument (GET, backup, PUT in the save queue, GET, compare everything else, restore).
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/edit-text-data.js <copy name> [--only 2,3] [--real-page] [--dry]
// Prints "NOTHING LEFT" when every differing text/label was set; "LEFT FOR THE EDITOR: ..." otherwise.
import path from 'node:path';
import { DATA } from '../server/util.js';
import { practiceBrowser, PRACTICE } from './practice.js';
import { withSaveLock } from './runtime.js';
import { loadPlan, pairSection, docBlock } from './desktop-layout-data.js';
import { readJson, canon, gridSections, toStored, textSig, saveDocument, openSite, linkFor, plain, SIZE_OF, shapeStyle, shapeLook } from './page-data-blocks.mjs';

export async function editTextsByData(name, { only = null, dry = false, real = false, log = console.log } = {}) {
  if (!process.env.SQSP_SHARED_CDP) throw new Error('SQSP_SHARED_CDP is not set: this tool works only in a tab of the shared browser');
  const dir = path.join(DATA, 'copies', name);
  const src = readJson(path.join(dir, 'source.json')); const state = readJson(path.join(dir, 'state.json'));
  if (!src?.design || !state?.urlId) throw new Error(`${name}: not a built design page (source.json / state.json)`);
  if (!real && !/(test|copy)/i.test(state.urlId)) throw new Error(`refused: /${state.urlId} is not a test copy (pass --real-page for a real page)`);
  const plan = loadPlan(src);
  const rawPage = readJson(path.join(DATA, 'clients', src.client, 'design.json'))?.plan?.pages?.find((p) => p.slug === (src.page === 'home' ? '/' : `/${src.page}`));
  const remembered = readJson(path.join(dir, 'desktop-pairs.json'), {});
  log(`EDIT TEXTS (page data): ${name} -> /${state.urlId}${dry ? ' (dry run: nothing is saved)' : ''}${only ? ` (section(s) ${[...only].join(', ')})` : ''}`);
  const { hidden, ctx } = await practiceBrowser();
  let tab = null;
  try {
    const o = await openSite(ctx, PRACTICE, state.urlId); tab = o.tab;
    const edits = []; const left = [];
    const res = await saveDocument(tab, o.cid, {
      dry, log, withSaveLock, backupDir: path.join(dir, 'edit-text-backups'),
      change: (doc) => {
        const secs = gridSections(doc);
        if (secs.length !== plan.length) throw new Error(`the page has ${secs.length} grid sections, the plan ${plan.length}; nothing is saved`);
        for (const sec of plan) {
          if (only && !only.has(sec.si + 1)) continue;
          const gc = secs[sec.si].fluidEngineContext.gridContents;
          const { pairs } = pairSection(sec, gc.map((c) => ({ c, x: docBlock(c) })), remembered, () => {});
          for (const { b, c, id } of pairs) {
            const raw = rawPage.sections[sec.si].blocks[b.k]; const v = c.content.value.value;
            if (raw.type === 'text' && raw.html) {
              const want = toStored(raw.html);
              if (textSig(v.html) !== textSig(want)) { edits.push({ si: sec.si, id, kind: 'text', want }); log(`  section ${sec.si + 1}: text "${plain(v.html).slice(0, 26)}" -> plan "${plain(raw.html).slice(0, 26)}" (${plain(v.html) !== plain(raw.html) ? 'words' : 'styles / accent words'})`); v.html = want; v.source = want; }
            }
            // A FRAME / outline SHAPE (owner's method, 26 Nov): transparent fill + the design's stroke + radius, natively
            if (raw.type === 'shape' && (raw.frame || raw.stroke || raw.fillAlpha != null)) {
              const want = shapeStyle(structuredClone(v), raw);
              if (shapeLook(want) !== shapeLook(v)) { edits.push({ si: sec.si, id, kind: 'shape', look: shapeLook(want) }); log(`  section ${sec.si + 1}: shape ...${String(id).slice(-6)}: fill ${raw.fillAlpha != null ? `${raw.colour} at ${raw.fillAlpha}` : 'kept'}, stroke ${raw.stroke ? `${raw.stroke.w}px ${raw.stroke.colour ?? raw.stroke.rgb} at ${raw.stroke.alpha}` : 'kept'}${raw.frame ? `, radius ${raw.radius ?? 0}px` : ''}`); v.backgroundColor = want.backgroundColor; v.containerStyles = want.containerStyles; if (want.borderRadii) v.borderRadii = want.borderRadii; }
            }
            if (raw.type === 'button') {
              const label = String(raw.text ?? ''); const link = linkFor(src.client, raw.link ?? raw.href ?? '');
              if (label && plain(v.buttonText) !== plain(label)) { edits.push({ si: sec.si, id, kind: 'label', label }); log(`  section ${sec.si + 1}: button "${v.buttonText}" -> "${label}"`); v.buttonText = label; }
              if (link && link !== '#' && v.buttonLink !== link) { edits.push({ si: sec.si, id, kind: 'link', link }); log(`  section ${sec.si + 1}: button link ${v.buttonLink} -> ${link}`); v.buttonLink = link; }
              // the STYLE kind is buttonSize (small = tertiary, medium = primary, large = secondary; page-data study)
              const size = SIZE_OF[raw.style];
              if (size && v.buttonSize !== size) { edits.push({ si: sec.si, id, kind: 'size', size }); log(`  section ${sec.si + 1}: button "${label || v.buttonText}" style ${Object.keys(SIZE_OF).find((k) => SIZE_OF[k] === v.buttonSize) ?? v.buttonSize} -> ${raw.style}`); v.buttonSize = size; }
            }
          }
        }
        return { changed: edits.length };
      },
      check: (before, after) => {
        const a = gridSections(after); const b0 = gridSections(before);
        if (a.length !== b0.length) return `the page has ${a.length} sections after the save, ${b0.length} before`;
        const touched = new Set(edits.map((e) => e.id));
        for (const [si, s] of b0.entries()) for (const g of s.fluidEngineContext.gridContents) {
          const n = a[si].fluidEngineContext.gridContents.find((q) => q.content?.value?.id === g.content?.value?.id);
          if (!n) return `block ${g.content?.value?.id} went missing`;
          if (!touched.has(g.content.value.id) && JSON.stringify(canon(n)) !== JSON.stringify(canon(g))) return `block ${g.content.value.id} changed though it was not edited`;
        }
        for (const e of edits) {
          const n = a[e.si].fluidEngineContext.gridContents.find((q) => q.content?.value?.id === e.id)?.content?.value?.value;
          if (e.kind === 'text' && textSig(n?.html) !== textSig(e.want)) return `the text of ${e.id} did not read back as sent`;
          if (e.kind === 'label' && plain(n?.buttonText) !== plain(e.label)) return `the label of ${e.id} did not read back as sent`;
          if (e.kind === 'size' && n?.buttonSize !== e.size) return `the style of ${e.id} did not read back as sent`;
          if (e.kind === 'link' && n?.buttonLink !== e.link) return `the link of ${e.id} did not read back as sent`;
          if (e.kind === 'shape' && shapeLook(n) !== e.look) return `the shape look (fill, stroke, radius) of ${e.id} did not read back as sent`;
        }
        return null;
      },
    });
    log(`${dry ? 'DRY RUN: ' : ''}${edits.length} change(s) ${dry ? 'would be saved' : res.saved ? 'saved and read back' : '(already as the plan)'}${left.length ? `; LEFT FOR THE EDITOR: ${left.join('; ')}` : '; NOTHING LEFT'}`);
    return { changed: edits.length, left };
  } finally { await tab?.close().catch(() => {}); await hidden.close().catch(() => {}); }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'edit-text-data.js') {
  const a = process.argv.slice(2);
  const flag = (n) => (a.includes(n) ? a[a.indexOf(n) + 1] : null);
  const log0 = console.log; const log = (...m) => log0(new Date().toTimeString().slice(0, 8), ...m);
  editTextsByData(a[0], { only: flag('--only') ? new Set(flag('--only').split(',').map(Number)) : null, dry: a.includes('--dry'), real: a.includes('--real-page'), log })
    .then((r) => { if (r.left.length) process.exitCode = 2; })
    .catch((e) => { log(`EDIT TEXTS FAILED: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; });
}
