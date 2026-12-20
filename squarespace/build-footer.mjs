// THE PLANNED FOOTER, BUILT ONCE AT THE SITE END (owner, 5 Dec 2026, EVERY site; like the header plan). site.json
// "footer" (knowledge/LAYOUT-LIST.md "footer"; checked by scripts/layout-check.mjs checkFooter) is drawn in every
// design and approved with Home. At the site end (owner's OK; a backup first) THIS script makes the site's footer
// from the SAME plan: as many footer grid sections as the plan (a missing one = a copy of the last, emptied; an extra
// one taken off), every old footer block taken off, the plan's blocks added with the page build's own conversion
// (build-from-layout.mjs partOf: native text, button, line, shape, image), section rows / gap / colour theme set. A
// footer picture is uploaded to the site's library once, as the page build does (build/images.json). Saved
// through the editor's own header-footer call (header-footer-data.mjs setFooterSections: save lock, backup in
// data/copies/site-backups/<host>/, read back, put back on a difference nobody asked for). The footer shows on EVERY
// page of the site, live pages included: so it runs only at the site end, with the owner's OK.
//   node squarespace/build-footer.mjs <clientId>            dry run: what would change (reads the site, saves nothing)
//   SQSP_SITE_URL=<site> node squarespace/build-footer.mjs <clientId> --write
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { fileURLToPath } from 'node:url';
import { ROOT } from '../server/util.js';
import { readSite, designDir } from './layout-list.mjs';
import { partOf } from './build-from-layout.mjs';
import { applyLayoutChanges } from './layout-changes.mjs';

const isGrid = (s) => !!s?.fluidEngineContext?.gridContents;

/** The footer sections to save (pure): exactly n grid sections. A missing one = a copy of the last grid section with a
 *  new id and no blocks; an extra one is taken off. A footer section that is not a grid section stops the build. */
export function footerSectionsFor(old, n) {
  const secs = structuredClone(old ?? []);
  const bad = secs.findIndex((s) => !isGrid(s));
  if (bad >= 0) throw new Error(`footer section ${bad + 1} is not a Fluid Engine grid section: the footer build does not change it (look at the footer in the editor first)`);
  if (!secs.length) throw new Error('the site has no footer section to copy from (add one footer section in the editor first)');
  while (secs.length < n) {
    const c = structuredClone(secs[secs.length - 1]);
    c.id = crypto.randomBytes(12).toString('hex');
    c.fluidEngineContext.gridContents = [];
    secs.push(c);
  }
  return secs.slice(0, n);
}

/** A FOOTER WITH NO SECTION (Stacy publish, 9 Dec 2026, owner: "if the site has no footer section to start from, make
 *  one, then build it"): the server makes a blank Fluid Engine section with the editor's own "Add Section > Blank"
 *  calls (add-section-data.mjs: GET /api/catalog-preview/blankFluidEngineSection, POST /api/content/add/...). It is
 *  only kept when the footer save that follows reads back right (else the footer backup is put back).
 *  api = the site connection of header-footer-data.mjs setFooterSections. -> the section */
export async function blankFooterSection(api) {
  const pre = await api('/api/catalog-preview/blankFluidEngineSection');
  let tpl = null; try { tpl = JSON.parse(pre.text)?.sectionId; } catch { /* below */ }
  if (pre.status !== 200 || !tpl) throw new Error(`no blank section template (HTTP ${pre.status}: ${String(pre.text).slice(0, 160)})`);
  const add = await api(`/api/content/add/fluidEngineSection?sectionId=${encodeURIComponent(tpl)}&sectionDefinitionName=fluidEngineSection`, { method: 'POST', json: null });
  let sec = null; try { sec = JSON.parse(add.text); } catch { /* below */ }
  if (add.status !== 200 || !sec?.id || !isGrid(sec)) throw new Error(`the server made no blank grid section (HTTP ${add.status}: ${String(add.text).slice(0, 200)}); the footer is unchanged`);
  delete sec.regionId; return sec;
}
/** The dry run's stand-in for that blank section (pure; nothing is saved in a dry run). */
export const standInFooterSection = () => ({ sectionName: 'FLUID_ENGINE', id: 'dry-run-blank-section', styles: { sectionHeight: 'section-height--custom', customSectionHeight: 0 },
  fluidEngineContext: { id: 'dry-run-grid', gridSettings: { rowGap: { unit: 'px', value: 11 }, columnGap: { unit: 'px', value: 11 }, rowStretch: false, breakpointSettings: { mobile: { rows: 8, columns: 8, rowSize: { unit: 'vw', value: 6 } }, desktop: { rows: 8, columns: 24, rowSize: { unit: 'vw', value: 2 } } } }, gridContents: [] } });

/** The change list (layout-changes.mjs format) that turns these footer sections into the plan (pure).
 *  fx = the footer expansion (layout-check.mjs checkFooter().x); ctx = the page build's ctx (textCS, nativeHtml, nativeColor). */
export function footerJob(fx, sections, ctx) {
  return {
    sections: fx.sections.map((s, i) => {
      const sec = sections[i];
      if (!sec) throw new Error(`footer section ${i + 1} is missing`);
      return {
        n: i + 1, id: String(sec.id).slice(0, 12),
        remove: sec.fluidEngineContext.gridContents.map((g) => String(g.content.value.id)),
        add: s.blocks.map((b) => partOf(b, ctx)),
        desktopRows: s.rows.d, mobileRows: s.rows.m, rowGap: s.gap ?? 11,
        // the plan's rows ARE the footer's height (as a page section: build-from-layout custom 0); the server's blank
        // section starts at "medium" = a min height that centred the plan with 130-170px room (Northwind 2, 19 Dec 2026)
        styles: { sectionHeight: 'section-height--custom', customSectionHeight: 0, ...(s.theme ? { sectionTheme: s.theme } : {}) },
      };
    }),
  };
}

/** The ctx of the page build (the native text container, html, colours); the footer has no pictures. */
export async function footerCtx(img = {}) {
  const P = await import('./recipes/section-parts.mjs');
  const samples = JSON.parse(fs.readFileSync(path.join(ROOT, 'knowledge', 'page-data-study', 'samples', 'block-templates.json'), 'utf8'));
  const html = (Array.isArray(samples) ? samples : Object.values(samples)).find((g) => g.content?.value?.definitionName === 'website.components.html')?.content.value.value;
  const textCS = structuredClone(html.containerStyles); textCS.backgroundEnabled = false;
  const z = { unit: '%', value: 0 }; textCS.padding = { top: z, bottom: z, left: z, right: z };
  return { img, textCS, nativeHtml: P.nativeHtml, nativeColor: P.nativeColor, codeOf: () => { throw new Error('no code parts in a footer'); } };
}

export async function buildFooter(client, { write = false, log = console.log } = {}) {
  const { checkFooter } = await import('../scripts/layout-check.mjs');
  const site = readSite(client);
  const dir = designDir(client);
  const ft = checkFooter(site, { exists: (f) => fs.existsSync(path.join(dir, f)), read: (f) => fs.readFileSync(path.join(dir, f), 'utf8') });
  if (!ft.x) throw new Error(`site.json of ${client} has no footer plan (knowledge/LAYOUT-LIST.md "footer")`);
  if (ft.faults.length) throw new Error(`the footer plan has ${ft.faults.length} fault(s): ${ft.faults.slice(0, 3).join(' | ')}`);
  const SITE = String(site.site ?? '').replace(/\/$/, '');
  if (!SITE) throw new Error('site.json has no "site"');
  if (write) {
    if (String(process.env.SQSP_SITE_URL ?? '').replace(/\/$/, '') !== SITE) throw new Error(`writes need SQSP_SITE_URL=${SITE} (no site is written by accident)`);
    const { assertNoHold } = await import('./stop-tell.mjs');
    assertNoHold();
  }
  // the footer's pictures: the site library ids the page build keeps (build/images.json); a missing one is uploaded
  // (only with --write; a dry run names it)
  const imgFile = path.join(ROOT, 'data', 'clients', client, 'build', 'images.json');
  const img = fs.existsSync(imgFile) ? JSON.parse(fs.readFileSync(imgFile, 'utf8')) : {};
  const names = [...new Set(ft.x.sections.flatMap((s) => s.blocks.filter((b) => b.type === 'image').map((b) => b.img)))];
  for (const n of names.filter((k) => !img[k])) {
    if (!write) { log(`picture ${n}: not in the site's library yet (uploaded on --write); the dry run uses a stand-in id`); img[n] = 'dry-run-picture'; continue; }
    const { execFileSync } = await import('node:child_process');
    const out = execFileSync(process.execPath, ['squarespace/upload-image-data2.mjs', SITE, path.join(dir, site.images[n].file)], { cwd: ROOT, env: { ...process.env, SQSP_SITE_URL: SITE, MSYS_NO_PATHCONV: '1' }, encoding: 'utf8', timeout: 600000, windowsHide: true });
    const id = /imageId["':\s]+([0-9a-f]{24})/.exec(out)?.[1];
    if (!id) throw new Error(`uploading ${n} gave no library id: ${out.split('\n').slice(-3).join(' ')}`);
    img[n] = id; fs.mkdirSync(path.dirname(imgFile), { recursive: true }); fs.writeFileSync(imgFile, JSON.stringify(Object.fromEntries(Object.entries(img).filter(([, v]) => v !== 'dry-run-picture'))));
    log(`picture ${n} uploaded (${id})`);
  }
  const ctx = await footerCtx(img);
  const { setFooterSections } = await import('./header-footer-data.mjs');
  let summary = null;
  const r = await setFooterSections(SITE, async (old0, { api, dry } = {}) => {
    let old = old0;
    if (!old?.length) {
      old = [dry || !api ? standInFooterSection() : await blankFooterSection(api)];
      log(`the site has no footer section: ${dry || !api ? 'a blank one is made by the server on --write (the dry run uses a stand-in)' : `the server made a blank one (${old[0].id})`}`);
    }
    const secs = footerSectionsFor(old, ft.x.sections.length);
    const spec = footerJob(ft.x, secs, ctx);
    summary = applyLayoutChanges({ regions: [{ sections: secs }] }, spec, { log });
    return secs;
  }, { dry: !write, log });
  log(`${write ? 'SAVED' : 'DRY RUN (nothing saved)'}: footer of ${SITE} = the plan (${ft.x.sections.length} section(s), ${ft.x.sections.reduce((n, s) => n + s.blocks.length, 0)} blocks); ${summary?.changed ?? 0} section(s) changed`);
  return { ...r, summary };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [client] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  if (!client) { console.log('usage: node squarespace/build-footer.mjs <clientId> [--write]'); process.exit(2); }
  const write = process.argv.includes('--write');
  // THE PLAN FIRST (practice rehearsal, 11 Dec 2026: a real save put a 6-block plan over the 13-block approved footer and
  // the compare said so only afterwards): the PLAN, drawn alone, against the approved footer BEFORE anything is saved;
  // 14 Dec 2026 (owner in the tool chat: "Remove this rule OK FAULTS footer"): a difference is a NOTE to fix, never a stop
  // and never a question for the owner (before 14 Dec: no save without his board comment "OK FAULTS footer", which stopped
  // the practice rehearsal and so every publish). The save still backs the old footer up first.
  {
    const { planFooterItems } = await import('../scripts/footer-vs-design.mjs');
    const pf = await planFooterItems(client);
    if (pf.items.length) {
      console.log(`THE FOOTER PLAN IS NOT LIKE THE APPROVED FOOTER (${pf.items.length} item(s); ${pf.design ? path.relative(ROOT, pf.design) : 'no approved design'}):`);
      for (const x of pf.items.slice(0, 20)) console.log(`- ${x}`); if (pf.items.length > 20) console.log(`- ... ${pf.items.length - 20} more`);
      console.log('NOTE: fix these in the footer plan (site.json "footer") when you can; the footer step goes on (owner 14 Dec 2026: no OK FAULTS footer)');
    } else console.log('the footer plan matches the approved footer (1440 + 390)');
  }
  await buildFooter(client, { write });
  // THE FOOTER vs THE APPROVED FOOTER (owner, Phase 2 item 11, 10 Dec 2026): after a save the built footer is compared
  // with the approved design's footer (scripts/footer-vs-design.mjs); an item = exit 1 (the site end is not done)
  if (write) {
    const { spawnSync } = await import('node:child_process');
    const r = spawnSync(process.execPath, ['scripts/footer-vs-design.mjs', String(readSite(client).site ?? '').replace(/\/$/, ''), client], { cwd: ROOT, stdio: 'inherit' });
    if (r.status !== 0) { console.log('FOOTER NOT LIKE THE APPROVED FOOTER: fix the plan / the footer, then run this again'); process.exit(1); }
  }
}
