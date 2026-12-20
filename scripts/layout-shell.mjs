// THE SITE'S OWN FRAME FOR THE DESIGN (work order 3 W4 C, owner 3 Dec 2026), READ ONLY. The design of a block list is
// drawn INSIDE the site's real page: its CSS files (site.css with the 8 text styles, fonts, colour themes, the
// site-wide button, the Custom CSS), its header and footer, and Squarespace's own markup for every block kind, taken
// from live pages of THIS site. So the design shows the real grid, the real text sizes at every width, the real
// buttons: what the owner approves is what Squarespace draws.
//   node scripts/layout-shell.mjs <clientId>     -> data/clients/<id>/design/layout/shell/{shell.html, samples.json, shell.json}
// site.json "shell": { "page": "<a live page with the site's header and footer>", "samples": ["<pages to take one
// block of each kind from>"] }. Nothing is saved on the site. Run it again after the site's styles change.
import { pacedEval } from '../squarespace/site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { readSite, layoutDir } from '../squarespace/layout-list.mjs';
import { hiddenPaddingNote } from '../squarespace/code-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
/** The shell is written only when at least one sample was read, or when there is no shell yet (pure; 4 Dec 2026). */
export const shellKept = (got, hadShell) => (!got && hadShell ? 'no sample page loaded: the shell there is was KEPT (nothing written); check the shared browser and run again' : null);

export const shellDir = (client) => path.join(layoutDir(client), 'shell');
/** THE IMAGE SAMPLE IS ALWAYS A FILL PICTURE AT ITS BLOCK'S SIZE, WITH NO OVERLAY (pure; 17 Dec 2026, orla: after the owner published,
 *  the shell page "home" was the NEW Home, whose first picture is a Fit one; its markup carried
 *  "--image-component-container-width: 144.5px", so every picture of every design and look round was drawn 145px wide:
 *  a 486x608 photo as 145x621). design-from-layout.mjs imageFitHtml turns a FILL sample into Fit where the list says so;
 *  a Fit sample is turned back into Fill here, its fixed container size into the block's 100%. */
export const isFitImageSample = (h) => /data-stretch="false"|\bcontent-fit\b|--image-component-object-fit:\s*contain/.test(String(h));
export function fillImageSample(h) {
  return String(h).replace(/(--image-component-container-(?:width|height):\s*)[^;"]+/g, '$1100%')
    .replace(/data-stretch="false"/g, 'data-stretch="true"').replace(/\bcontent-fit\b/g, 'content-fill')
    .replace(/(--image-component-object-fit:\s*)contain/g, '$1cover').replace(/object-fit:\s*contain/g, 'object-fit: cover')
    // its own overlay OFF (19 Dec 2026, samleedesign: the template hero's 51% black multiply overlay darkened every drawn
    // picture); a list overlay is drawn by design-from-layout.mjs, and the build switches the native one off (IMAGE_OVERLAY_OFF)
    .replace(/(--image-component-overlay-opacity:\s*)[0-9.]+/g, '$10');
}
/** Addresses that start with "//" work on the site but not from a file on the PC: they get https. */
export const absUrls = (html) => String(html).replace(/(["'\s,(=])\/\/(?=[a-z0-9-]+(\.[a-z0-9-]+)+\/)/gi, '$1https://');
/** The section template is the shell's FIRST section: its background carries the header offset ("top: 115px",
 *  Squarespace sets it on the first section only, under the header). 19 Dec 2026 (samleedesign Home round 6): every
 *  drawn section got it, so a section photo started 115px low and a dark band showed above it. Only the page's first
 *  section keeps the offset (pure). */
export const sectionBgOffset = (html, first) => (first ? html
  : String(html).replace(/(<div class="section-background")\s+style="\s*top:\s*[\d.]+px;?\s*"/, '$1'));
/** Squarespace block kind (data-definition-name) -> the list's block type. */
export const KINDS = {
  'website.components.html': 'text', 'website.components.imageFluid': 'image', 'website.components.button': 'button',
  'website.components.horizontalrule': 'line', 'website.components.shape': 'shape', 'website.components.code': 'code',
  'website.components.accordion': 'accordion', 'website.components.form': 'form', 'website.components.map': 'map',
};

/** In the page: the frame (scripts out, sections out) and the section template. Runs in the browser. */
function frameInPage() {
  const sections = [...document.querySelectorAll('#sections > section[data-section-id], main section[data-section-id]')].filter((e) => !e.closest('header, footer, #footer-sections'));
  const first = sections[0];
  if (!first) return { error: 'no page section on the shell page' };
  const tpl = first.cloneNode(true);
  const theme = tpl.getAttribute('data-section-theme');
  tpl.setAttribute('data-section-theme', '%%THEME%%');
  if (theme) tpl.classList.remove(theme);
  tpl.classList.add('%%THEMECLS%%');
  tpl.setAttribute('data-section-id', '%%SID%%');
  tpl.removeAttribute('style');
  tpl.setAttribute('id', '%%ANCHOR%%');
  const bg = tpl.querySelector('.section-background'); if (bg) bg.innerHTML = '%%BG%%';
  const fe = tpl.querySelector('[data-fluid-engine]');
  const feStyle = fe?.querySelector('style')?.textContent ?? '';
  const feId = fe?.querySelector('.fluid-engine')?.className.match(/fe-([0-9a-f]+)/)?.[1] ?? '';
  if (fe) fe.innerHTML = '%%FE%%';
  // the grid's own rules (the part of the style before the first block rule)
  const gridCss = feStyle.slice(0, feStyle.search(/\n\s*\.fe-block-/) > 0 ? feStyle.search(/\n\s*\.fe-block-/) : feStyle.length).replaceAll(feId, '%%FEID%%');
  const doc = document.documentElement.cloneNode(true);
  doc.querySelectorAll('script, noscript, link[rel="preload"][as="script"], link[rel="modulepreload"]').forEach((e) => e.remove());
  const host = doc.querySelector('#sections') ?? doc.querySelector('main');
  host.innerHTML = '%%SECTIONS%%';
  return { html: `<!doctype html>\n${doc.outerHTML}`, section: tpl.outerHTML, gridCss, bodyClass: document.body.className };
}

/** In the page: one sample per block kind, with markers where the list's content goes. Runs in the browser. */
function samplesInPage(KINDS) {
  const out = {};
  for (const fb of document.querySelectorAll('.fe-block')) {
    const blk = fb.querySelector('[data-definition-name]');
    const kind = KINDS[blk?.getAttribute('data-definition-name')];
    const id = blk?.getAttribute('data-website-component-id') || (blk?.id || '').replace(/^block-/, '');
    if (!kind || !id) continue;
    // every FORM is kept (by its block id: the form id comes from the page data), one sample of each other kind
    if (kind === 'form') {
      const c = fb.cloneNode(true); c.querySelectorAll('script').forEach((e) => e.remove());
      // the choice fields show their chosen option as on the live page (a static copy shows the first one)
      c.querySelectorAll('select').forEach((sel, i) => { const live = fb.querySelectorAll('select')[i]; [...sel.options].forEach((o, k) => { if (k === live.selectedIndex) o.setAttribute('selected', ''); else o.removeAttribute('selected'); }); });
      out[`form#${id}`] = { html: c.outerHTML.split(id).join('%%ID%%'), from: location.pathname, blockId: id };
      continue;
    }
    if (out[kind]) continue;
    const c = fb.cloneNode(true);
    c.querySelectorAll('script').forEach((e) => e.remove());
    // EVERY copy inside the block: a block may hold one per content mode (desktop / phone; 4 Dec 2026, Wellness: the
    // phone copy kept the sample's old picture, link and button text)
    if (kind === 'text') { const hs = c.querySelectorAll('.sqs-html-content'); if (!hs.length) continue; hs.forEach((h) => { h.innerHTML = '%%HTML%%'; }); }
    if (kind === 'image') {
      const imgs = c.querySelectorAll('img'); if (!imgs.length) continue;
      for (const img of imgs) {
        for (const a of ['src', 'data-src', 'data-image']) if (img.hasAttribute(a)) img.setAttribute(a, '%%SRC%%');
        img.removeAttribute('srcset'); img.removeAttribute('sizes');
        img.setAttribute('data-image-dimensions', '%%DIMS%%'); img.setAttribute('alt', '%%ALT%%');
      }
      c.querySelectorAll('a.sqs-block-image-link, a[data-sqsp-image-block-link]').forEach((a) => a.setAttribute('href', '%%IMGHREF%%'));
    }
    if (kind === 'button') {
      const as = c.querySelectorAll('a'); if (!as.length) continue;
      for (const a of as) {
        a.setAttribute('href', '%%HREF%%');
        a.className = a.className.replace(/sqs-button-element--(primary|secondary|tertiary)/, 'sqs-button-element--%%BTNSTYLE%%');
        const t = [...a.querySelectorAll('*')].reverse().find((e) => !e.children.length && e.textContent.trim()) ?? a;
        t.textContent = '%%TEXT%%';
      }
    }
    if (kind === 'code') { const h = c.querySelector('.sqs-block-content'); if (!h) continue; h.innerHTML = '%%CODE%%'; }
    // W5 (4 Dec 2026): a MAP is drawn live by Google through Squarespace's script; the design has no scripts: its box only
    if (kind === 'map') { const h = c.querySelector('.sqs-block-content'); if (!h) continue; h.innerHTML = '%%MAP%%'; }
    // W5a: an ACCORDION's rows: the first row (with the top divider) and a next row, each with markers; the list of
    // rows becomes %%ITEMS%%; "more than one open" is %%MULTI%%
    let rows = null;
    if (kind === 'accordion') {
      const ul = c.querySelector('ul.accordion-items-container'); const lis = ul ? [...ul.children].filter((e) => e.tagName === 'LI') : [];
      if (!lis.length) continue;
      const mark = (li) => { const x = li.cloneNode(true); const t = x.querySelector('.accordion-item__title'); const d = x.querySelector('.accordion-item__description'); if (!t || !d) return null; t.textContent = '%%TITLE%%'; d.innerHTML = '%%BODY%%'; return x.outerHTML.replace(/(button|dropdown)-([^"\s]*?)-\d+"/g, '$1-$2-%%N%%"'); };
      rows = { first: mark(lis[0]), next: mark(lis[1] ?? lis[0])?.replace(/<div[^>]*accordion-divider--top[^>]*><\/div>/, '') };
      if (!rows.first || !rows.next) continue;
      ul.innerHTML = '%%ITEMS%%';
      ul.setAttribute('data-should-allow-multiple-open-items', '%%MULTI%%');
    }
    let html = c.outerHTML.split(id).join('%%ID%%');
    if (kind === 'image') {
      html = html.replace(/--image-component-focal-point:[^;]*;/g, '--image-component-focal-point: %%FOCAL%%;')
        .replace(/border-top-left-radius:[^;]*;\s*border-top-right-radius:[^;]*;\s*border-bottom-left-radius:[^;]*;\s*border-bottom-right-radius:[^;]*;/g, '%%RADIUS%%');
    }
    out[kind] = { html, from: location.pathname, blockId: id, ...(rows ? { rows: Object.fromEntries(Object.entries(rows).map(([k, v]) => [k, v.split(id).join('%%ID%%')])) } : {}) };
  }
  return out;
}

/** In the page (W5a): each NATIVE LIST SECTION layout once, with markers: the section (%%SID%%, %%THEME%%, %%ITEMS%%)
 *  and one item (%%TITLE%%, %%TEXT%%, %%SRC%%, %%ALT%%, %%HREF%%, %%BTN%%). Runs in the browser. */
function listSamplesInPage() {
  const out = {};
  for (const s of document.querySelectorAll('section.user-items-list-section[data-section-id]')) {
    const ul = s.querySelector('ul.user-items-list-item-container'); if (!ul) continue;
    const layout = ul.classList.contains('user-items-list-simple') ? 'simple' : ul.classList.contains('user-items-list-carousel') ? 'carousel' : 'banner';
    if (out[layout]) continue;
    const c = s.cloneNode(true);
    c.querySelectorAll('script').forEach((e) => e.remove());
    c.querySelectorAll('[data-current-context]').forEach((e) => e.removeAttribute('data-current-context'));
    const cul = c.querySelector('ul.user-items-list-item-container');
    const li = cul.querySelector('li.list-item'); if (!li) continue;
    const it = li.cloneNode(true);
    const set = (sel, f) => { const e = it.querySelector(sel); if (e) f(e); return !!e; };
    set('.list-item-content__title', (e) => { e.textContent = '%%TITLE%%'; });
    set('.list-item-content__description', (e) => { e.innerHTML = '%%TEXT%%'; });
    set('.list-item-media img', (e) => { for (const a of ['src', 'data-src', 'data-image']) e.setAttribute(a, '%%SRC%%'); e.removeAttribute('srcset'); e.removeAttribute('sizes'); e.setAttribute('alt', '%%ALT%%'); e.removeAttribute('data-image-dimensions'); });
    set('a.list-item-content__button', (e) => { e.setAttribute('href', '%%HREF%%'); e.textContent = '%%BTN%%'; });
    cul.innerHTML = '%%ITEMS%%';
    const sid = s.getAttribute('data-section-id'); const theme = s.getAttribute('data-section-theme') ?? '';
    let html = c.outerHTML.split(sid).join('%%SID%%').replace(`data-section-theme="${theme}"`, 'data-section-theme="%%THEME%%"');
    if (theme) html = html.replace(new RegExp(`(class="[^"]*?)\\b${theme}\\b([^"]*")`), '$1%%THEME%%$2');
    out[layout] = { html, item: it.outerHTML, from: location.pathname, sectionId: sid };
  }
  return out;
}

/** The first section's top padding (the header over it) at a width. Runs in the browser. */
const padInPage = () => { const s = [...document.querySelectorAll('#sections > section[data-section-id], main section[data-section-id]')][0]; return s ? parseFloat(getComputedStyle(s).paddingTop) || 0 : 0; };

export async function captureShell(client, { log = console.log, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  const site = readSite(client);
  const SITE = String(site.site ?? '').replace(/\/$/, '');
  if (!SITE || !site.shell?.page) throw new Error('site.json needs "site" and "shell": { "page", "samples" }');
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  const load = async (page, w) => {
    await tab.setViewportSize({ width: w, height: w < 768 ? 844 : 900 });
    await tab.goto(`${SITE}/${page}?noredirect&nocache=${Date.now()}`, { waitUntil: 'load', timeout: 120000 });
    await tab.evaluate(async () => { await document.fonts.ready; for (let y = 0; y < document.documentElement.scrollHeight; y += 600) { scrollTo(0, y); await new Promise((r) => setTimeout(r, 80)); } scrollTo(0, 0); });
    await tab.waitForTimeout(800);
  };
  try {
    await load(site.shell.page, 1440);
    const sheetsNow = () => tab.evaluate(() => [...document.styleSheets].map((s) => s.href).filter((h) => h && /^https:/.test(h)));
    const frameSheets = new Set(await sheetsNow());
    const frame = await tab.evaluate(frameInPage);
    if (frame.error) throw new Error(`${site.shell.page}: ${frame.error}`);
    frame.section = fullBleedSection(frame.section);
    const pad = {};
    pad[1440] = await tab.evaluate(padInPage);
    for (const w of [1024, 390, 360]) { await load(site.shell.page, w); pad[w] = await tab.evaluate(padInPage); }
    const samples = {}; const lists = {}; const templates = { blocks: {}, forms: {}, lists: {} };
    const { openSite, pageDoc } = await import('../squarespace/page-data-blocks.mjs');
    const docOf = async (p) => { const { tab: t2, cid } = await openSite(browser.contexts()[0], SITE, p); try { const g = await pacedEval(t2, pageDoc, { id: cid }); if (g.status !== 200) throw new Error(`reading /${p} gave HTTP ${g.status}`); return JSON.parse(g.text); } finally { await t2.close().catch(() => {}); } };
    const pages = [...new Set([site.shell.page, ...(site.shell.samples ?? []), seedPage(site)])];
    for (const p of pages) {
      try { await load(p, 1440); } catch (e) { log(`  sample page /${p} did not load: skipped (${String(e?.message ?? e).split(/\r?\n/)[0].slice(0, 160)})`); continue; }
      const got = await tab.evaluate(samplesInPage, KINDS);
      const gotLists = await tab.evaluate(listSamplesInPage);
      // the style sheets this page loads beyond the frame page (Squarespace's script loads some only where a block
      // needs them: 3 Dec 2026, the form's hidden spam field and choice field were drawn unstyled without them)
      const css = (await sheetsNow()).filter((h) => !frameSheets.has(h));
      for (const v of [...Object.values(got), ...Object.values(gotLists)]) v.css = css;
      if (!Object.keys(got).length && !Object.keys(gotLists).length) continue;
      // the PAGE DATA of the same blocks / sections: the build's templates (W5a: design and page from ONE block)
      const doc = await docOf(p).catch((e) => { log(`  /${p}: page data not read (${String(e.message).split('\n')[0]})`); return null; });
      const gcs = (doc?.regions ?? []).flatMap((r) => r.sections ?? []).flatMap((sec) => sec.fluidEngineContext?.gridContents ?? []);
      const byId = (id) => gcs.find((g) => String(g.content?.value?.id) === id);
      for (const [k, v] of Object.entries(got)) {
        if (k.startsWith('form#')) {
          const g = byId(v.blockId); const formId = g?.content?.value?.value?.formId;
          if (!formId || samples[`form:${formId}`]) continue;
          if (paddingFault(g)) { log(`  /${p}: form ${formId} sample skipped: ${paddingFault(g)} (the gate's HIDDEN PADDING; the design and the page would copy it)`); continue; }
          samples[`form:${formId}`] = { html: v.html, from: v.from, css: v.css }; templates.forms[formId] = g;
          continue;
        }
        // (an image: a FILL picture from a later page wins over a Fit one taken first; fillImageSample at the end)
        if (samples[k] && !(k === 'image' && isFitImageSample(samples[k].html) && !isFitImageSample(v.html))) continue;
        if (k === 'accordion' || k === 'map') {
          let g = byId(v.blockId); if (!g) continue;
          if (paddingFault(g)) {
            // 6 Dec 2026 (Wellness: both live accordions had 0.29% / 0.11% padding, an editor leftover): a padding under 1%
            // is cleaned like a form sample (box off, padding 0: cleanFormValue); a real padding is still skipped
            const cs = g.content?.value?.value?.containerStyles; const pads = Object.values(cs?.padding ?? {}).map((x) => Number(x?.value) || 0);
            if (!(pads.length && pads.every((x) => x < 1))) { log(`  /${p}: ${k} sample skipped: ${paddingFault(g)}`); continue; }
            g = structuredClone(g); Object.assign(g.content.value.value, cleanFormValue(g.content.value.value));
            log(`  /${p}: ${k} sample: its editor leftover padding (under 1%) cleaned to 0`);
          }
          templates.blocks[k] = g;
        }
        samples[k] = v;
      }
      for (const [layout, v] of Object.entries(gotLists)) {
        if (lists[layout]) continue;
        const sec = (doc?.regions ?? []).flatMap((r) => r.sections ?? []).find((x) => x.id === v.sectionId);
        if (!sec) continue;
        lists[layout] = { html: absUrls(v.html), item: absUrls(v.item), from: v.from, css: v.css }; templates.lists[layout] = sec.jsonData;
      }
    }
    const dir = shellDir(client);
    // 4 Dec 2026: no sample page loaded = keep the shell there is (before, an empty shell was written over it and every
    // design lost its block samples, list sections and build templates)
    const kept = shellKept(Object.keys(samples).length + Object.keys(lists).length, fs.existsSync(path.join(dir, 'samples.json')));
    if (kept) throw new Error(kept);
    fs.mkdirSync(dir, { recursive: true });
    for (const s of Object.values(samples)) s.html = absUrls(s.html);
    if (samples.image) samples.image.html = fillImageSample(samples.image.html);
    fs.writeFileSync(path.join(dir, 'shell.html'), absUrls(frame.html));
    const shown = (o) => { for (const k of Object.keys(o ?? {})) { if (typeof o[k] === 'string') o[k] = shownState(o[k]); else if (o[k] && typeof o[k] === 'object') shown(o[k]); } };
    shown(samples); shown(lists);
    if (samples.button && typeof samples.button.html === 'string') samples.button.html = buttonSampleFit(samples.button.html);
    fs.writeFileSync(path.join(dir, 'samples.json'), JSON.stringify({ section: absUrls(frame.section), gridCss: frame.gridCss, blocks: samples, lists }, null, 1));
    fs.writeFileSync(path.join(dir, 'templates.json'), JSON.stringify(templates, null, 1));
    const info = { at: new Date().toISOString(), site: SITE, page: site.shell.page, headerPad: pad, kinds: Object.keys(samples), lists: Object.keys(lists) };
    fs.writeFileSync(path.join(dir, 'shell.json'), JSON.stringify(info, null, 1));
    log(`shell of ${SITE}/${site.shell.page}: header over the first section ${pad[1440]} / ${pad[1024]} / ${pad[390]} / ${pad[360]} px; block samples: ${Object.keys(samples).join(', ')}; list sections: ${Object.keys(lists).join(', ') || 'none'}`);
    const missing = Object.values(KINDS).filter((k) => k !== 'form' && !samples[k]);
    if (missing.length) log(`  no live sample yet of: ${missing.join(', ')} (put one on a page named in site.json shell.samples to use that kind)`);
    return info;
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
}

/** The hidden page where seeded samples live (site.json shell.seed, default zz-layout-samples). */
/** A sample block whose box is see-through with padding (code-rules.mjs hiddenPaddingNote, desktop or phone): its
 *  note, else null. Such a block is never a sample (the gate refuses it on every page made from it). Pure. */
export function paddingFault(g) {
  const v = g?.content?.value?.value ?? {};
  const mob = v.breakpointOverrides?.system_mobile?.containerStyles;
  return hiddenPaddingNote(v.containerStyles, 'desktop') ?? (mob ? hiddenPaddingNote({ ...(v.containerStyles ?? {}), ...mob }, 'phone') : null);
}

export const seedPage = (site) => site.shell?.seed ?? 'zz-layout-samples';
/**
 * A FORM'S HOME (19 Dec 2026, Brightleaf Contact): the seed took the TEMPLATE's form from the template /contact page;
 * the build then replaced /contact, Squarespace deleted the form (the block a form was made in), and the built page
 * showed an empty card. A form found only on a page the build replaces (a design page) is refused (pure):
 * the form is made on the samples page instead (editor-add-block.mjs <seed> <n> form). '' = fine.
 */
export function formHomeProblem({ foundOn, seed, designPages = [], formId = '' }) {
  if (!foundOn || foundOn === seed) return '';
  if (!designPages.includes(foundOn)) return '';
  return `form ${formId} lives on /${foundOn}, a page the build replaces: Squarespace deletes the form with it. Make the form on /${seed}: add-section-data.mjs <site> /${seed} --real-page, editor-add-block.mjs ${seed} <section> form, form-fields.mjs ... --form <new id>, site.json forms.<name> = the new id`;
}
/** The pages the design builds (design/free-design-<page>.html), pure on a file list. */
export const designPagesOf = (files) => files.map((f) => /^free-design-(.+)\.html$/.exec(f)?.[1]).filter(Boolean);
/** The drawing's section frame gets the section width every BUILT section gets (build-from-layout SECTION_LAYOUT:
 *  background-width--full-bleed), whatever the shell page's first section has (pure). 12 Dec 2026, FutureWave
 *  (alexmorgan): the template's demo Home has INSET sections, so every drawing showed boxed sections with a light
 *  frame and the look rounds counted section colour / width faults the built page never has. */
/** A sample block is kept in its SHOWN state: Squarespace's site animations (Site Styles > Animations) give blocks a
 *  start class (preFade, preSlide, preScale, preClip, preFlex) that hides them until the site's script runs; the
 *  drawing has no script, so a sample taken with it drew every button invisible (pure). 12 Dec 2026, FutureWave
 *  (animations "fade"): no button showed in any look round. */
export const shownState = (html) => String(html).replace(/\s+pre(?:Fade|Slide|Scale|Clip|Flex)\b/g, '');
/** The button sample keeps no Fill of its own: a button's Fill comes ONLY from the list (design-from-layout
 *  buttonFillCss, the build's stretchedToFill). 12 Dec 2026, FutureWave: the template's sample button was a stretched
 *  one, so every drawn button filled its block and the look rounds counted BUTTON WIDTH faults the build never has (pure). */
export const buttonSampleFit = (html) => String(html).replace(/(class="[^"]*\bsqs-block-button-container\b[^"]*?)\s+sqs-stretched\b/g, '$1');
export const fullBleedSection = (html) => String(html).replace(/\bbackground-width--[a-z-]+/g, 'background-width--full-bleed');

/**
 * SEED (W5a): a site that has no LIST SECTION of a layout yet gets ONE on its hidden samples page, made from
 * Squarespace's base list data (3 items with the site's own library pictures), so the design can copy its real markup
 * and the build its real data. Writes the site (SQSP_SITE_URL must be the site); nothing else on the site changes.
 */
export async function seedListSample(client, layout = 'simple', { log = console.log, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  const site = readSite(client);
  const SITE = String(site.site ?? '').replace(/\/$/, '');
  if (String(process.env.SQSP_SITE_URL ?? '').replace(/\/$/, '') !== SITE) throw new Error(`the seed writes the site: SQSP_SITE_URL=${SITE} is needed`);
  const page = seedPage(site);
  const { execFileSync } = await import('node:child_process');
  const env = { ...process.env, SQSP_SITE_URL: SITE, SQSP_SHARED_CDP: cdp, MSYS_NO_PATHCONV: '1' };
  const node = (args) => execFileSync(process.execPath, args, { cwd: ROOT, env, encoding: 'utf8', timeout: 600000, windowsHide: true, maxBuffer: 64 * 1024 * 1024 });
  if (!new RegExp(`\\t/${page}\\t`).test(node(['squarespace/pages-data.mjs', 'list', SITE]))) {
    log(`samples page /${page} is missing: made from /${site.copyFrom}`);
    node(['squarespace/pages-data.mjs', 'create', SITE, 'ZZ Layout Samples', page, '--copy-from', site.copyFrom]);
  }
  const img = JSON.parse(fs.readFileSync(path.join(ROOT, 'data', 'clients', client, 'build', 'images.json'), 'utf8'));
  const pics = Object.keys(site.images ?? {}).filter((n) => img[n]).slice(0, 3);
  if (!pics.length) throw new Error('the seed needs pictures in the site library (build a page with pictures first)');
  const L = await import('../squarespace/list-section-data.mjs');
  const { openSite, saveDocument } = await import('../squarespace/page-data-blocks.mjs');
  const { withSaveLock } = await import('../squarespace/runtime.js');
  const list = { layout, items: [0, 1, 2].map((i) => ({ title: `Sample title ${i + 1}`, text: `Sample text of item ${i + 1}, two short lines long so the item shows its real text style.`, img: pics[i % pics.length], button: { text: 'Sample button', href: '#top' } })) };
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  try {
    const { tab, cid } = await openSite(browser.contexts()[0], SITE, page);
    try {
      const r = await saveDocument(tab, cid, {
        withSaveLock, log, backupDir: path.join(ROOT, 'data', 'clients', client, 'build', 'backups', page),
        change: (doc) => {
          const region = L.mainRegion(doc);
          if ((region.sections ?? []).some((s) => L.isListSection(s) && s.jsonData?.userItemsListOptions?.layout === layout)) return { changed: 0 };
          region.sections.push(L.newListSection(region.id, L.listJson(L.baseListJson(), list, { theme: 'white', img })));
          return { changed: 1 };
        },
        check: (_b, after) => ((L.mainRegion(after).sections ?? []).some((s) => L.isListSection(s) && s.jsonData?.userItemsListOptions?.layout === layout) ? '' : 'the sample list section is not in the saved page'),
      });
      log(r.saved ? `seeded: a ${layout} list section on /${page}` : `/${page} already has a ${layout} list section`);
    } finally { await tab.close().catch(() => {}); }
  } finally { await browser.close().catch(() => {}); }
  return page;
}

/** A form block's look without hidden padding (pure): the box off, padding 0 on both screens; everything else kept. */
export function cleanFormValue(v) {
  const z = (cs) => ({ ...(cs ?? {}), backgroundEnabled: false, padding: Object.fromEntries(['top', 'right', 'bottom', 'left'].map((k) => [k, { unit: cs?.padding?.[k]?.unit ?? 'px', value: 0 }])) });
  const bo = structuredClone(v?.breakpointOverrides ?? {});
  if (bo.system_mobile?.containerStyles) bo.system_mobile.containerStyles = z({ ...(v.containerStyles ?? {}), ...bo.system_mobile.containerStyles });
  return { containerStyles: z(v?.containerStyles), breakpointOverrides: bo };
}

/**
 * SEED (W5a, 3 Dec 2026): every live form block of the practice site's form had a see-through box with padding (the
 * gate's HIDDEN PADDING), so no clean sample existed. The seed puts ONE copy of the site's form block (the SAME form:
 * its storage stays) on the hidden samples page, the box off and padding 0, below what is there. Writes the site.
 */
export async function seedFormSample(client, name, { log = console.log, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  const site = readSite(client);
  const SITE = String(site.site ?? '').replace(/\/$/, '');
  if (String(process.env.SQSP_SITE_URL ?? '').replace(/\/$/, '') !== SITE) throw new Error(`the seed writes the site: SQSP_SITE_URL=${SITE} is needed`);
  const formId = site.forms?.[name]?.id;
  if (!formId) throw new Error(`form "${name}" is not in site.json forms`);
  const page = seedPage(site);
  const { openSite, pageDoc, saveDocument } = await import('../squarespace/page-data-blocks.mjs');
  const { applyLayoutChanges } = await import('../squarespace/layout-changes.mjs');
  const { withSaveLock } = await import('../squarespace/runtime.js');
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  const formsOf = (doc) => (doc?.regions ?? []).flatMap((r) => r.sections ?? []).flatMap((s) => s.fluidEngineContext?.gridContents ?? []).filter((g) => g.content?.value?.value?.formId === formId);
  try {
    let template = null; let foundOn = null;
    // the samples page first: a form made there is safe (formHomeProblem)
    for (const p of [page, ...(site.shell?.samples ?? []).filter((x) => x !== page)]) {
      const { tab, cid } = await openSite(browser.contexts()[0], SITE, p);
      try { const g = await pacedEval(tab, pageDoc, { id: cid }); if (g.status === 200) template = formsOf(JSON.parse(g.text))[0] ?? null; } finally { await tab.close().catch(() => {}); }
      if (template) { foundOn = p; break; }
    }
    if (!template) throw new Error(`no form block of form ${formId} on the sample pages (site.json shell.samples)`);
    let files = []; try { files = fs.readdirSync(path.join(ROOT, 'data', 'clients', client, 'design')); } catch { /* no design folder */ }
    const home = formHomeProblem({ foundOn, seed: page, designPages: designPagesOf(files), formId });
    if (home) throw new Error(home);
    const { tab, cid } = await openSite(browser.contexts()[0], SITE, page);
    try {
      const r = await saveDocument(tab, cid, {
        withSaveLock, log, backupDir: path.join(ROOT, 'data', 'clients', client, 'build', 'backups', page),
        change: (doc) => {
          if (formsOf(doc).some((g) => !paddingFault(g))) return { changed: 0 };
          const sec = (doc.regions ?? []).flatMap((rg) => rg.sections ?? []).find((s) => s.fluidEngineContext?.gridContents);
          if (!sec) throw new Error(`/${page} has no grid section`);
          const bp = sec.fluidEngineContext.gridSettings.breakpointSettings;
          const rd = bp.desktop.rows; const rm = bp.mobile.rows;
          return applyLayoutChanges(doc, { sections: [{ n: 1, desktopRows: rd + 18, mobileRows: rm + 22, add: [{ type: 'copy', template, d: [2, 14, rd + 2, rd + 18], m: [2, 10, rm + 2, rm + 22], value: cleanFormValue(template.content.value.value) }] }] });
        },
        check: (_b, after) => (formsOf(after).some((g) => !paddingFault(g)) ? '' : 'the clean form sample is not in the saved page'),
      });
      log(r.saved ? `seeded: form "${name}" (${formId}) without hidden padding on /${page}` : `/${page} already has a clean sample of form "${name}"`);
    } finally { await tab.close().catch(() => {}); }
  } finally { await browser.close().catch(() => {}); }
  return page;
}

/**
 * The site's ONE list look is its sample list section: --list-options sets Squarespace's own spacing options of that
 * sample (list-section-data.mjs LIST_OPTION_KEYS; owner W5D, 4 Dec 2026), so every list copied from it (design and
 * build) gets them natively. Writes only the samples page (SQSP_SITE_URL must be the site).
 */
export async function setListOptions(client, layout, opts, { log = console.log, cdp = process.env.SQSP_SHARED_CDP || 'http://127.0.0.1:9555' } = {}) {
  const site = readSite(client);
  const SITE = String(site.site ?? '').replace(/\/$/, '');
  if (String(process.env.SQSP_SITE_URL ?? '').replace(/\/$/, '') !== SITE) throw new Error(`the list options write the site: SQSP_SITE_URL=${SITE} is needed`);
  const page = seedPage(site);
  const L = await import('../squarespace/list-section-data.mjs');
  const { openSite, saveDocument } = await import('../squarespace/page-data-blocks.mjs');
  const { withSaveLock } = await import('../squarespace/runtime.js');
  const sampleOf = (doc) => (L.mainRegion(doc).sections ?? []).find((s) => L.isListSection(s) && s.jsonData?.userItemsListOptions?.layout === layout);
  const { chromium } = await import('playwright-core');
  const browser = await chromium.connectOverCDP(cdp, { timeout: 120000 });
  try {
    const { tab, cid } = await openSite(browser.contexts()[0], SITE, page);
    try {
      const r = await saveDocument(tab, cid, {
        withSaveLock, log, backupDir: path.join(ROOT, 'data', 'clients', client, 'build', 'backups', page),
        change: (doc) => {
          const s = sampleOf(doc); if (!s) throw new Error(`/${page} has no ${layout} list sample (--seed-list ${layout} first)`);
          const n = L.withListOptions(s.jsonData, layout, opts); s.jsonData = n.jsonData; return { changed: n.changed };
        },
        check: (_b, after) => { const o = sampleOf(after)?.jsonData?.userItemsListOptions?.[`${layout}Options`] ?? {}; const bad = Object.entries(opts).filter(([k, v]) => o[k]?.value !== v.value).map(([k]) => k); return bad.length ? `not saved: ${bad.join(', ')}` : ''; },
      });
      log(r.saved ? `list options set on the ${layout} sample of /${page}: ${Object.entries(opts).map(([k, v]) => `${k} ${v.value}${v.unit}`).join(', ')}` : `the ${layout} sample already has these options`);
    } finally { await tab.close().catch(() => {}); }
  } finally { await browser.close().catch(() => {}); }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const args = process.argv.slice(2);
  const [client] = args.filter((a) => !a.startsWith('--'));
  if (!client) { console.log('usage: node scripts/layout-shell.mjs <clientId> [--seed-list simple] [--seed-form <site.json forms name>] [--list-options simple \'{"spaceBetweenColumns":{"value":32,"unit":"px"}}\']'); process.exit(2); }
  const si = args.indexOf('--seed-list');
  if (si >= 0) await seedListSample(client, args[si + 1] ?? 'simple');
  const lo = args.indexOf('--list-options');
  if (lo >= 0) await setListOptions(client, args[lo + 1], JSON.parse(args[lo + 2] ?? '{}'));
  const sf = args.indexOf('--seed-form');
  if (sf >= 0) await seedFormSample(client, args[sf + 1]);
  await captureShell(client);
}
