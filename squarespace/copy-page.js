// Copies one page of the practice site onto a NEW page, from scratch, block by block, the way a
// person would: same sections, same colour themes, same block types in the same stacking order,
// same desktop grid places and sizes, same texts, code, buttons, pictures and shapes; then the same
// phone layout in Mobile View. Then it reads both pages and compares them.
//
//   node squarespace/copy-page.js extract [address] [name]   read the source page (read-only); default: home
//   node squarespace/copy-page.js build [name] [--only N]    build the copy (carries on where it stopped)
//   node squarespace/copy-page.js check [name]               compare source and copy, desktop and phone
//
// Data: data/copies/<name>/source.json (what the page is), state.json (the copy page and what is done),
// check.json + pictures. The copy page is one of the tool's own pages ("ZZ ... Copy"); the source
// page is only read, never changed.
import fs from 'node:fs';
import { fastOn, stopInsteadOfEditor, oldMethodAllowed, retryPageData, retryWait, editorForOneTask, wholeThenParts, isStop, PAGE_DATA_TRIES } from './fast-methods.mjs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { step, checkStop, startRun, endRun, learn } from './runtime.js';
import {
  practiceBrowser, PRACTICE, createBlankPage, renamePage, openPracticePage, enterEdit, exitWithoutSaving,
  previewOf, setSectionRows, setPhoneRows, stitchedShot, openSectionSettings, wheelIntoView, sectionRect, renameOwnPage, ownPages, deleteToolPage,
} from './practice.js';
import { readPageDeep } from './page-study.js';
import {
  addBlock, addSection, setTheme, fillText, fillCode, saveNow, spanOf, sectionsNow, moveTo, resizeTo, pointIn, keyPlace, MOVE, fastPlace,
} from './builder.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Removes the page's section k (0-based, header and footer not counted) in the editor: select, Delete, confirm. */
async function removeSectionAt(page, k) {
  const ids = () => previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header')).map((x) => x.getAttribute('data-section-id')));
  const before = await ids();
  const target = before[k];
  if (!target) throw new Error(`there is no section ${k + 1}`);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(300); }
  // The editor scrolls by wheel, not scrollIntoView (2026-11-24: scrollIntoView left the page at the top,
  // and the click landed on a block of section 1).
  await wheelIntoView(page, sectionRect, k);
  const f = previewOf(page);
  const fbox = await (await f.frameElement()).boundingBox();
  // An empty spot of THIS section, or its side margin (outside the grid, always empty).
  const spot = await f.evaluate((i) => {
    const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i];
    const r = sec.getBoundingClientRect();
    const vt = Math.max(r.top, 80); const vb = Math.min(r.bottom, innerHeight - 40);
    for (const fy of [0.5, 0.3, 0.7]) for (const fx of [0.6, 0.75, 0.45, 0.85]) {
      const el = document.elementFromPoint(r.left + r.width * fx, vt + (vb - vt) * fy);
      if (el && sec.contains(el) && !el.closest('.fe-block, button, a')) return { x: r.left + r.width * fx, y: vt + (vb - vt) * fy };
    }
    for (const fy of [0.5, 0.3, 0.7]) for (const x of [r.right - 6, r.left + 6]) {
      const el = document.elementFromPoint(x, vt + (vb - vt) * fy);
      if (el && sec.contains(el) && !el.closest('.fe-block, button, a')) return { x, y: vt + (vb - vt) * fy };
    }
    return { x: r.left + r.width * 0.6, y: (vt + vb) / 2 };
  }, k);
  await page.mouse.click(fbox.x + spot.x, fbox.y + spot.y); await sleep(1500);
  const findDelete = async () => {
    const all = page.locator('[data-test="toolbar-button-delete"]');
    for (let i = 0; i < await all.count(); i++) { const bx = await all.nth(i).boundingBox().catch(() => null); if (bx && bx.y > 0 && bx.y < 1000 && bx.x > 1000 && await all.nth(i).isVisible()) return all.nth(i); }
    return null;
  };
  let del = await findDelete();
  // The click selected a block of the section: Escape selects that block's section.
  if (!del) { await page.keyboard.press('Escape'); await sleep(1200); del = await findDelete(); }
  if (!del) throw new Error('the section delete button did not show');
  await del.click({ timeout: 8000 }); await sleep(1500);
  const confirm = page.getByRole('button', { name: /^(remove|delete|confirm)$/i }).filter({ visible: true }).last();
  if (await confirm.count()) await confirm.click({ timeout: 8000 });
  await sleep(2500);
  const after = await ids();
  // SAFETY: exactly the target section must be gone. Anything else (a finished section removed) throws,
  // and the stage leaves the page WITHOUT saving, so nothing finished is lost.
  if (after.length !== before.length - 1 || after.includes(target)) throw new Error(`section ${k + 1} was not removed (${before.length} -> ${after.length})`);
  const lost = before.filter((x) => !after.includes(x));
  if (lost.length !== 1 || lost[0] !== target) throw new Error(`a different section was removed (${lost.join(', ')}, not ${target}); leaving without saving`);
}
/** A picture of the editor at a step worth checking later (data/copies/_shots). */
const keepEvidenceShot = async (page, name) => { try { const d = path.join(DATA, 'copies', '_shots'); fs.mkdirSync(d, { recursive: true }); await page.screenshot({ path: path.join(d, `${name}.jpg`), type: 'jpeg', quality: 55 }); } catch { /* only a picture */ } };
const ROOT = path.join(DATA, 'copies');
const dirOf = (name) => path.join(ROOT, name);
/**
 * The browser context a stage works in, with every tab it opens remembered, so a stage that shares
 * ONE browser with other pages' stages (tabs side by side, one sign-in session, the way a person
 * works) closes only its own tabs when it ends.
 */
function trackedContext(ctx) {
  const opened = [];
  const proxy = new Proxy(ctx, {
    get(t, k) {
      if (k === 'newPage') return async (...a) => { const p = await t.newPage(...a); opened.push(p); return p; };
      const v = t[k];
      return typeof v === 'function' ? v.bind(t) : v;
    },
  });
  return { proxy, closeAll: () => Promise.all(opened.map((p) => p.close().catch(() => {}))) };
}
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };

/**
 * Text as it was saved: the site adds animation classes (preFade, fadeIn, preSlide, slideIn ...) when
 * the page runs; pasted back they can leave text hidden, so they are removed (formatting classes such
 * as sqsrte-small stay).
 */
export function savedText(html) {
  return String(html ?? '')
    .replace(/class="([^"]*)"/g, (m, cls) => {
      const keep = cls.split(/\s+/).filter((c) => c && !/^(pre(Fade|Slide|Scale|Flex|Clip)|(fade|slide|scale|flex|clip)In)$/.test(c));
      return keep.length ? `class="${keep.join(' ')}"` : '';
    })
    .replace(/\s+>/g, '>');
}

/** The editor's block types (data-definition-name) and the builder's names for them. */
const KIND = { html: 'text', code: 'code', button: 'button', imageFluid: 'image', shape: 'shape', horizontalrule: 'line', video: 'video', newsletter: 'newsletter', accordion: 'accordion', form: 'form' };

// ---------------------------------------------------------------- extract (read-only)

/** Reads a page at desktop and phone width with its full texts and code. */
export async function readPage(ctx, address) {
  const { page } = await openPracticePage(ctx, address);
  try {
    await page.setViewportSize({ width: 1696, height: 1000 });
    await sleep(3000);
    let frame = previewOf(page);
    const desktop = await frame.evaluate(readPageDeep, { full: true });
    const el = await frame.frameElement();
    await el.evaluate((e) => { e.style.setProperty('width', '390px', 'important'); e.style.setProperty('max-width', '390px', 'important'); });
    await sleep(3500);
    frame = previewOf(page);
    const phone = await frame.evaluate(readPageDeep, { full: true });
    for (const [si, sec] of desktop.entries()) {
      const ps = phone[si];
      sec.phone = ps ? { grid: ps.grid, spaceRows: ps.spaceRows, heightPx: ps.heightPx } : null;
      for (const b of sec.blocks) {
        const pb = ps?.blocks.find((x) => x.id === b.id);
        b.phone = pb ? { col: pb.col, row: pb.row, px: pb.px, ratio: pb.ratio ?? null, fit: pb.image?.fit ?? null } : null;
      }
    }
    return desktop;
  } finally {
    await page.close().catch(() => {});
  }
}

async function extract(address, name) {
  const { hidden, ctx } = await practiceBrowser({ readOnly: true });
  try {
    const sections = await readPage(ctx, address);
    // Section settings read in the editor (row count, gaps), when the inspection has them.
    // Several inspection runs may exist; per section, the first one that read its settings wins.
    const host = new URL(PRACTICE).hostname;
    const runs = [path.join(DATA, 'editor-map', 'inspect', `${host}.json`), path.join(DATA, 'editor-map', 'inspect', '_failed-run1', `${host}.sections-only.json`)]
      .map((f) => readJson(f)?.pages?.find((p) => p.path === (address ? `/${address}` : '/'))).filter(Boolean);
    for (const sec of sections) {
      const read = runs.map((ip) => ip.sections?.[sec.index]?.settings?.design?.fields).find((f) => f?.length);
      const fields = Object.fromEntries((read ?? []).map((f) => [f.label, f.value]));
      sec.editor = { rowCount: Number(fields['Row Count']) || sec.grid?.rows, columnGap: fields['Column gap'] ?? null, rowGap: fields['Row gap'] ?? null, fillScreen: fields['Fill Screen'] === true };
    }
    fs.mkdirSync(dirOf(name), { recursive: true });
    fs.writeFileSync(path.join(dirOf(name), 'source.json'), JSON.stringify({ address, name, readAt: new Date().toISOString(), sections }, null, 1));
    const blocks = sections.flatMap((s) => s.blocks);
    console.log(`Read "${address || 'home'}": ${sections.length} sections, ${blocks.length} blocks (${Object.entries(blocks.reduce((m, b) => ({ ...m, [b.type]: (m[b.type] ?? 0) + 1 }), {})).map(([k, n]) => `${n} ${k}`).join(', ')}). Saved data/copies/${name}/source.json`);
  } finally {
    await hidden.close();
  }
}

// ---------------------------------------------------------------- block settings

/** Selects block `id` and opens its Edit panel on tab `tab` (Content / Design). */
async function openBlockPanel(page, id, tab) {
  await page.keyboard.press('Escape'); await sleep(400);
  const pt = await pointIn(page, id);
  await page.mouse.click(pt.x, pt.y); await sleep(900);
  // A text block that was already selected goes straight into typing mode (formatting bar, no Edit
  // button): one Escape leaves typing mode and shows the block toolbar.
  for (let k = 0; k < 2 && !(await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).count()); k++) {
    await page.keyboard.press('Escape'); await sleep(700);
    if (!(await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).count())) { await page.mouse.click(pt.x, pt.y); await sleep(900); }
  }
  await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
  const form = page.locator('[data-test="website_component-block-editor-form"]').filter({ visible: true }).first();
  await form.waitFor({ timeout: 15000 });
  await sleep(800);
  // A panel opened low in the window runs off its bottom (its lower fields cannot be clicked):
  // scroll the page up by the overflow and open it again.
  const fb = await form.boundingBox().catch(() => null);
  const vh = page.viewportSize()?.height ?? 1000;
  if (fb && fb.y + Math.max(fb.height, 520) > vh - 10) {
    await closePanel(page);
    const f = previewOf(page);
    const fr = await (await f.frameElement()).boundingBox();
    await page.mouse.move(fr.x + fr.width / 2, fr.y + fr.height / 2);
    await page.mouse.wheel(0, Math.round(fb.y + Math.max(fb.height, 520) - vh + 120));
    await sleep(800);
    // Click the block where it now is (no re-scrolling, which would undo the move).
    const r2 = await f.evaluate((i) => { const el = document.querySelector(`.fe-block-${i}`); if (!el) return null; const r = el.getBoundingClientRect(); return { x: r.left + r.width / 2, y: Math.max(r.top + 8, Math.min(r.top + r.height / 2, innerHeight - 40)) }; }, id);
    const p2 = r2 ? { x: fr.x + r2.x, y: fr.y + r2.y } : null;
    if (p2) {
      await page.mouse.click(p2.x, p2.y); await sleep(900);
      await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 10000 });
      await form.waitFor({ timeout: 15000 });
      await sleep(800);
    }
  }
  if (tab) {
    const t = page.getByRole('tab', { name: tab, exact: true }).filter({ visible: true }).first();
    if (await t.count()) { await t.click({ timeout: 5000 }); await sleep(1000); }
  }
}

/** Error message boxes from the editor ("Couldn't upload", "file type is not supported"...): closed. */
async function closeErrorBoxes(page) {
  const box = page.getByText(/couldn.?t upload|not supported|upload failed|there was an error/i).filter({ visible: true }).first();
  if (!(await box.count())) return false;
  await page.getByRole('button', { name: /^close$/i }).filter({ visible: true }).last().click({ timeout: 4000 }).catch(() => page.keyboard.press('Escape'));
  await sleep(800);
  return true;
}

async function closePanel(page) {
  await closeErrorBoxes(page);
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Escape'); await sleep(500); }
  // Escape does not always reach it (e.g. right after a picture was added from the stock search):
  // a block panel left open hides "Add Block", so click the empty top bar until it has gone.
  // Any block panel (picture, text, button...) has the tabs Content / Design / Animation.
  const panel = page.getByRole('tab', { name: 'Animation', exact: true }).filter({ visible: true })
    .or(page.locator('[data-test="website_component-block-editor-form"]').filter({ visible: true }));
  for (let i = 0; i < 4 && (await panel.count().catch(() => 0)); i++) {
    await page.mouse.click(450, 27); await sleep(700);
    if (await panel.count().catch(() => 0)) { await page.keyboard.press('Escape'); await sleep(600); }
    // Some panels (a picture just taken from the stock search) ignore both: a click on an empty
    // part of the page closes them. The spot must be free in the frame AND not under the panel.
    if (await panel.count().catch(() => 0)) {
      const frame = previewOf(page);
      const fbox = await (await frame.frameElement()).boundingBox();
      const spots = await frame.evaluate(() => {
        const out = [];
        for (const fy of [0.3, 0.5, 0.7, 0.15, 0.85]) for (const fx of [0.05, 0.12, 0.88, 0.95, 0.3, 0.7]) {
          const x = innerWidth * fx; const y = innerHeight * fy;
          const el = document.elementFromPoint(x, y);
          if (el && el.closest('section[data-section-id]') && !el.closest('.fe-block, button, a, [role="button"], footer, header')) out.push({ x, y });
        }
        return out;
      }).catch(() => []);
      const free = await page.evaluate(({ list, fx, fy }) => list.find((s) => document.elementFromPoint(fx + s.x, fy + s.y)?.tagName === 'IFRAME'), { list: spots, fx: fbox.x, fy: fbox.y });
      if (free) { await page.mouse.click(fbox.x + free.x, fbox.y + free.y); await sleep(900); }
    }
  }
  // Never leave Page Settings open (the page title in the middle of the top bar opens it).
  const settings = page.getByText('Page Settings', { exact: true }).filter({ visible: true });
  if (await settings.count().catch(() => 0)) { await page.getByText('CLOSE', { exact: true }).filter({ visible: true }).first().click({ timeout: 4000 }).catch(() => {}); await sleep(800); }
}

/** Button style: Primary / Secondary / Tertiary (each style carries its own size from Site Styles). */
async function setButtonKind(page, id, kind, { existing = false } = {}) {
  const want = { primary: 'Primary', secondary: 'Secondary', tertiary: 'Tertiary' }[kind];
  if (!want || (want === 'Primary' && !existing)) return; // a NEW button is Primary already (an existing one may not be)
  await openBlockPanel(page, id, 'Design');
  await page.locator('[data-test="block-button-type-select"]').filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(900);
  await page.getByRole('option', { name: new RegExp(want, 'i') }).or(page.getByText(want, { exact: true })).filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(1000);
  await closePanel(page);
}

/**
 * A button's LABEL and LINK, changed IN PLACE on the existing block (25 Nov: a changed label made the block a
 * "new" one: the old button was removed, the add failed, and the page lost its button). Content tab: Text,
 * then the link field behind "Attach link" (only when the link changed).
 */
async function setButtonContent(page, id, text, link = null) {
  await openBlockPanel(page, id, 'Content');
  const field = page.getByRole('textbox', { name: 'Text', exact: true }).or(page.getByLabel('Text', { exact: true })).filter({ visible: true }).first();
  await field.click({ timeout: 8000 });
  await page.keyboard.press('Control+A');
  await page.keyboard.insertText(text);
  await sleep(600);
  if (link) {
    await page.getByRole('button', { name: /attach link|edit link|link/i }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(1500);
    const url = page.locator('input[type="text"], input[type="url"], input:not([type])').filter({ visible: true }).last();
    await url.click({ timeout: 8000 });
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(link);
    await sleep(500);
    const apply = page.getByRole('button', { name: /^(apply|save|done|ok)$/i }).filter({ visible: true });
    if (await apply.count()) await apply.last().click({ timeout: 8000 }); else await page.keyboard.press('Enter');
    await sleep(1000);
  }
  await closePanel(page);
}

/** Shape colour from the site palette (e.g. "darkAccent"), when the source shape had one set. */
/**
 * "rgb(55, 91, 71)", "hsla(40,28.57%,91.76%,1)" or "#375b47" -> "#375B47" (null when not a colour).
 * Until 2026-11-21 a plan colour ("#F0ECE4") came out as garbage, so a card that already had the right
 * colour was "fixed" again and again (and failed).
 */
const hexOf = (v) => {
  const t = String(v ?? '').trim();
  if (/^#[0-9a-f]{6}$/i.test(t)) return t.toUpperCase();
  const hsl = t.match(/^hsla?\(\s*([\d.]+)[ ,]+([\d.]+)%[ ,]+([\d.]+)%/i);
  if (hsl) {
    const [h, sat, l] = [Number(hsl[1]), Number(hsl[2]) / 100, Number(hsl[3]) / 100];
    const k = (n) => (n + h / 30) % 12; const a = sat * Math.min(l, 1 - l);
    const ch = (n) => Math.round(255 * (l - a * Math.max(-1, Math.min(k(n) - 3, 9 - k(n), 1))));
    return `#${[ch(0), ch(8), ch(4)].map((n) => n.toString(16).padStart(2, '0')).join('').toUpperCase()}`;
  }
  const m = t.match(/\d+/g);
  return /^rgba?\(/i.test(t) && m && m.length >= 3 ? `#${m.slice(0, 3).map((n) => Number(n).toString(16).padStart(2, '0')).join('').toUpperCase()}` : null;
};

/**
 * Shape colour from the SITE PALETTE: the Color row opens a picker whose palette colours are choices
 * labelled "Color #RRGGBB" (data-test palette-sample). The source shape's colour is matched by hex.
 */
async function setShapeColour(page, id, fill, palette = null) {
  const hex = hexOf(fill);
  if (!hex && !palette) throw new Error('no colour to set (neither a palette name nor a colour value)');
  await openBlockPanel(page, id, 'Design');
  // The swatch on the Color row's line opens the picker.
  const spot = await page.evaluate(() => {
    const l = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent.trim() === 'Color' && e.getBoundingClientRect().width > 0).pop();
    if (!l) return null;
    const lr = l.getBoundingClientRect(); const cy = lr.y + lr.height / 2;
    const c = [...document.querySelectorAll('button, [role="button"], div')].map((e) => e.getBoundingClientRect()).filter((r) => r.width > 10 && r.width < 50 && r.x > lr.right && Math.abs(r.y + r.height / 2 - cy) < 12).pop();
    return c ? { x: c.x + c.width / 2, y: c.y + c.height / 2 } : null;
  });
  if (!spot) throw new Error('the Color swatch was not found');
  await page.mouse.click(spot.x, spot.y);
  await sleep(1500);
  // The palette swatch: by its palette name (data-color-id), else by its hex label.
  const byName = palette ? page.locator(`input[data-test="palette-sample"][data-color-id="${palette}"]`).first() : null;
  const choice = byName && (await byName.count()) ? byName : page.locator(`input[aria-label="Color ${hex}" i]`).first();
  if (!(await choice.count())) {
    const have = await page.locator('[data-test="palette-sample"]').evaluateAll((els) => els.map((e) => e.getAttribute('aria-label')));
    throw new Error(`${hex} is not a site palette colour (palette: ${have.join(', ')})`);
  }
  // Click the swatch like a person (ticking the hidden input is ignored by the editor), then read the
  // block's colour setting back.
  const colourNow = () => previewOf(page).evaluate((i) => { const b = document.querySelector(`.fe-block-${i} .sqs-block`); return b ? getComputedStyle(b).getPropertyValue('--shape-block-background-color').trim() : ''; }, id);
  const before = await colourNow();
  const box = await choice.evaluate((el) => { const t = el.closest('label') ?? el.parentElement ?? el; const r = t.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.click(box.x, box.y);
  await sleep(1200);
  if ((await colourNow()) === before) { await choice.click({ force: true }).catch(() => {}); await sleep(1200); }
  const after = await colourNow();
  // Close WITHOUT Escape: in the colour picker, Escape cancels the change. Click the panel's own tab
  // row (closes the picker, keeps the colour), then the editor's empty top bar (closes the panel).
  await page.getByRole('tab', { name: 'Design', exact: true }).filter({ visible: true }).first().click({ timeout: 4000 }).catch(() => {});
  await sleep(800);
  await page.mouse.click(450, 27);
  await sleep(1000);
  if (after === before) {
    // The wanted colour can already be the section's default shape colour: then nothing is saved, and that is right.
    const painted = await previewOf(page).evaluate((i) => { const p = document.querySelector(`.fe-block-${i} svg.sqs-shape :is(path, rect, circle, ellipse, polygon)`); return p ? getComputedStyle(p).fill : null; }, id).catch(() => null);
    if (hex && hexOf(painted) === hex) return;
    throw new Error(`the shape colour did not change (still ${after || 'default'})`);
  }
}

/**
 * Shape style (Design > Shape style picker, #shape-picker-button): a new Shape block does not always
 * start as a rectangle (it can come out as a flower or blob), so every card / panel is set to
 * "rectangle" on purpose and read back from the page.
 */
async function setShapeStyle(page, id, name = 'rectangle') {
  const nameNow = () => previewOf(page).evaluate((i) => document.querySelector(`.fe-block-${i} .sqs-shape-block-container`)?.getAttribute('data-shape-name') ?? null, id);
  if ((await nameNow()) === name) return;
  await openBlockPanel(page, id, 'Design');
  await page.locator('#shape-picker-button').filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(1200);
  const opt = page.locator(`[role="listbox"] [data-shape-name="${name}"], [role="option"] [data-shape-name="${name}"]`).filter({ visible: true }).first();
  if (!(await opt.count())) throw new Error(`no "${name}" in the Shape style picker`);
  await opt.click({ timeout: 5000 });
  await sleep(1500);
  await page.getByRole('tab', { name: 'Design', exact: true }).filter({ visible: true }).first().click({ timeout: 4000 }).catch(() => {});
  await sleep(600);
  await closePanel(page);
  const after = await nameNow();
  if (after !== name) throw new Error(`the shape is still "${after}" after choosing ${name}`);
}

/**
 * Accordion block content: Content tab lists the items (buttons named by their titles, each with a
 * "Delete <title>" button, and ADD ITEM). Each item opens a sub-panel with a TITLE field and a
 * DESCRIPTION text area, left with Back. Extra default items are deleted; the titles are read back.
 */
async function setAccordion(page, id, items) {
  await openBlockPanel(page, id, 'Content');
  const form = page.locator('[data-test="website_component-block-editor-form"]').filter({ visible: true }).first();
  const dels = () => form.locator('button[aria-label^="Delete "]');
  for (let k = 0; k < 20 && (await dels().count()) < items.length; k++) { await form.locator('[data-test="add-array-item"]').click({ timeout: 8000 }); await sleep(900); }
  for (let k = 0; k < 20 && (await dels().count()) > items.length; k++) {
    await dels().last().click({ timeout: 8000 }); await sleep(900);
    const ok = page.getByRole('button', { name: /^(delete|confirm|yes)$/i }).filter({ visible: true });
    if (await ok.count()) { await ok.last().click({ timeout: 5000 }); await sleep(900); }
  }
  for (let i = 0; i < items.length; i++) {
    // The item buttons: every button with a label text and no aria-label (delete buttons have one).
    const itemButtons = form.locator('button:not([aria-label]):not([data-test])').filter({ hasText: /\S/ });
    await itemButtons.nth(i).click({ timeout: 8000 });
    await sleep(1200);
    const title = form.locator('input').filter({ visible: true }).first();
    await title.click(); await title.fill(items[i].title); await sleep(300);
    const desc = form.locator('[data-test="rte-input"]').filter({ visible: true }).first();
    await desc.click(); await page.keyboard.press('Control+A'); await page.keyboard.press('Delete');
    await page.keyboard.insertText(items[i].text); await sleep(500);
    await page.getByRole('button', { name: 'Back' }).or(page.getByText('Back', { exact: true })).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(1000);
  }
  await closePanel(page);
  const titles = await previewOf(page).evaluate((i) => [...document.querySelectorAll(`.fe-block-${i} [class*="accordion-item__title"]`)].filter((e) => !e.querySelector('[class*="accordion-item__title"]')).map((e) => e.innerText.trim()), id);
  const want = items.map((x) => x.title.trim());
  if (titles.length && JSON.stringify(titles) !== JSON.stringify(want)) throw new Error(`the accordion shows ${JSON.stringify(titles)}, wanted ${JSON.stringify(want)}`);
}

/**
 * Form block: keeps Squarespace's default fields (name, email, subject, message), names the form and
 * sets its button text. Submissions go to the Squarespace account's email (Email notification) until
 * the owner adds the client's address there.
 */
async function setForm(page, id, form) {
  await openBlockPanel(page, id, 'Content');
  const panel = page.locator('[data-test="website_component-block-editor-form"]').filter({ visible: true }).first();
  const name = panel.getByLabel('Form Name', { exact: true }).first();
  if (await name.count()) { await name.click(); await name.fill(form.name || 'Contact form'); await sleep(300); }
  const btn = panel.getByLabel('Button Text', { exact: true }).first();
  if (await btn.count()) { await btn.click(); await btn.fill(form.button || 'Send'); await sleep(300); }
  await closePanel(page);
}

/**
 * Video from the site's library: the source video carries its library id (systemDataId); the library
 * tile whose preview shows that id is chosen. No guessing by name: if no tile matches, it says so.
 */
async function setVideoFromLibrary(page, id, video) {
  const key = video?.video?.systemDataId;
  if (!key) throw new Error('the source video has no library id (an embedded video?)');
  await openBlockPanel(page, id, 'Content');
  await page.getByText('Add a Video', { exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(1200);
  await page.getByText('Select from library', { exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(5000);
  const dialog = page.locator('[role="dialog"]').filter({ has: page.locator('input[aria-label^="Asset "]') }).filter({ visible: true }).last();
  try {
    const idx = await page.evaluate((k) => {
      const boxes = [...document.querySelectorAll('input[aria-label^="Asset "]')];
      return boxes.findIndex((i) => {
        let t = i; for (let n = 0; n < 5 && t.parentElement; n++) t = t.parentElement;
        return t.outerHTML.includes(k);
      });
    }, key);
    if (idx < 0) throw new Error(`no video in the library matches the source video (id ${key})`);
    await page.locator('input[aria-label^="Asset "]').nth(idx).check({ force: true });
    await sleep(1200);
    // The add button only; never DELETE.
    const add = dialog.locator('[data-test*="add" i]').or(dialog.getByRole('button', { name: /^(add|select|insert)/i })).filter({ visible: true }).last();
    await add.click({ timeout: 8000 });
    await sleep(3000);
  } finally {
    if (await dialog.isVisible().catch(() => false)) { await page.keyboard.press('Escape'); await sleep(800); }
  }
  await closePanel(page);
}

/** Picks the source picture from the site's own library (Content > Add an Image > Select from library). */
/**
 * The picture for an image block: the same file from the site's library; if the library does not
 * list it (pictures that belong to a blog post, for example), the same file is downloaded from the
 * source page and uploaded.
 */
async function setImageFromLibrary(page, id, src, localFile = null) {
  try {
    await pickFromLibrary(page, id, src);
  } catch (e) {
    if (!/is not in the site's library/.test(e.message)) throw e;
    await closePanel(page);
    await uploadSamePicture(page, id, src, localFile);
  }
}

/** Uploads the picture: `localFile` when given (a design's client photo), else the source's, downloaded. */
async function uploadSamePicture(page, id, src, localFile = null) {
  let local = localFile && fs.existsSync(localFile) ? localFile : await downloadPicture(page, src);
  // 30 Nov 2026 (Lumo's): a client photo named .png/.jpg but really WEBP is refused: upload a real PNG/JPG copy.
  local = await (await import('./picture-type.mjs')).uploadableFile(local, { log: console.log });
  await page.keyboard.press('Escape'); await sleep(400);
  const pt = await pointIn(page, id);
  await page.mouse.click(pt.x, pt.y); await sleep(1200);
  let upload = page.getByText('Upload file', { exact: true }).filter({ visible: true }).first();
  if (!(await upload.count())) { await page.mouse.dblclick(pt.x, pt.y); await sleep(1500); upload = page.getByText('Upload file', { exact: true }).filter({ visible: true }).first(); }
  const chooser = page.waitForEvent('filechooser', { timeout: 15000 });
  await upload.click({ timeout: 8000 });
  await (await chooser).setFiles(local);
  await sleep(2000);
  const refused = page.getByText(/file type is not supported|could not be uploaded|upload failed/i).filter({ visible: true }).first();
  if (await refused.count()) {
    await page.getByRole('button', { name: /^close$/i }).filter({ visible: true }).last().click({ timeout: 5000 }).catch(() => page.keyboard.press('Escape'));
    await sleep(800);
    throw new Error(`Squarespace refused the uploaded picture (${path.basename(local)})`);
  }
  // Wait for the upload to finish; an error box can appear several seconds later.
  for (let i = 0; i < 30; i++) {
    if (await closeErrorBoxes(page)) throw new Error(`Squarespace could not upload the picture (${path.basename(local)})`);
    const img = await previewOf(page).evaluate((bid) => { const im = document.querySelector(`.fe-block-${bid} img`); return im ? (im.currentSrc || im.src || im.dataset.src || '') : ''; }, id);
    if (/squarespace-cdn|static1/.test(img) && i >= 4) break; // seen in place and no error for a while
    await sleep(2000);
  }
  await closePanel(page);
}

/**
 * A FREE stock photo from Squarespace's own stock search (Add an Image > Browse stock images, powered
 * by Unsplash). Only the Free tab is used, never Premium (paid). `nth` picks a different result for a
 * second block with the same search.
 */
async function pickStockImage(page, id, query, nth = 0) {
  await page.keyboard.press('Escape'); await sleep(400);
  const pt = await pointIn(page, id);
  await page.mouse.click(pt.x, pt.y); await sleep(1200);
  let stock = page.getByText('Browse stock images', { exact: true }).filter({ visible: true }).first();
  if (!(await stock.count())) { await page.mouse.dblclick(pt.x, pt.y); await sleep(1500); stock = page.getByText('Browse stock images', { exact: true }).filter({ visible: true }).first(); }
  if (!(await stock.count())) {
    await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(1500);
    await page.getByText(/^(Add an Image|REPLACE)$/i).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(1200);
    stock = page.getByText('Browse stock images', { exact: true }).filter({ visible: true }).first();
  }
  await stock.click({ timeout: 8000 });
  await page.getByText('Stock Images', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 });
  await sleep(1500);
  const dialog = page.locator('[role="dialog"]').filter({ hasText: 'Stock Images' }).filter({ visible: true }).last();
  try {
    const free = page.locator('input[type="radio"][aria-label="Free"]').first();
    await free.check({ force: true }).catch(() => {});
    await sleep(800);
    if (!(await free.isChecked().catch(() => false))) throw new Error('could not switch the stock search to Free photos; nothing was chosen');
    const search = page.locator('input[aria-label="asset-search-field"]').filter({ visible: true }).first();
    const words = String(query).split(/\s+/).filter(Boolean);
    let tiles = null;
    // The full phrase first; fewer words if it finds nothing.
    for (const n of [words.length, Math.min(3, words.length), Math.min(2, words.length)]) {
      await search.click({ timeout: 5000 }); await page.keyboard.press('Control+A'); await page.keyboard.insertText(words.slice(0, n).join(' ')); await page.keyboard.press('Enter');
      await sleep(4500);
      tiles = page.locator('button[data-test="asset-item"]').filter({ visible: true });
      if (await tiles.count()) break;
    }
    const count = await tiles.count();
    if (!count) throw new Error(`no free stock photo found for "${query}"`);
    await tiles.nth(Math.min(nth, count - 1)).click({ timeout: 6000 });
    await sleep(2000);
    // Never anything that costs money.
    const text = await dialog.innerText().catch(() => '');
    if (/\$|€|£|purchase|buy|license fee|premium/i.test(text.replace(/Free\s+Premium/i, ''))) throw new Error('the chosen stock photo looks paid; nothing was added');
    await page.getByRole('button', { name: /^add image$/i }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(3000);
  } finally {
    if (await dialog.isVisible().catch(() => false)) {
      await dialog.getByRole('button', { name: /close/i }).first().click({ timeout: 4000 }).catch(() => page.keyboard.press('Escape'));
      await sleep(1000);
    }
  }
  for (let i = 0; i < 20; i++) {
    const img = await previewOf(page).evaluate((bid) => { const im = document.querySelector(`.fe-block-${bid} img`); return im ? (im.currentSrc || im.src || im.dataset.src || '') : ''; }, id);
    if (/squarespace-cdn|static1|unsplash/.test(img)) break;
    await sleep(1500);
  }
  await closePanel(page);
}

/** A design image's picture: a free stock photo when it asks for one (stand-in if none is found), else its file. */
async function setPicture(page, id, image, log = () => {}) {
  if (image.stock) {
    try { return await pickStockImage(page, id, image.stock, image.nth ?? 0); } catch (e) {
      log(`  NOTE: stock photo not chosen (${e.message.split('\n')[0]}); using the labelled stand-in`);
      await closePanel(page);
    }
  }
  return setImageFromLibrary(page, id, image.src, image.file);
}

/** Downloads the source page's picture into data/copies/_assets, with its real file type. */
async function downloadPicture(page, src) {
  const file = decodeURIComponent(String(src).split('?')[0].split('/').pop().replace(/\+/g, ' ')).replace(/[\\/:*?"<>|]/g, '_');
  const dir = path.join(DATA, 'copies', '_assets');
  fs.mkdirSync(dir, { recursive: true });
  // The image server picks a format from the Accept header (it may send WEBP for a .png name), so the
  // original formats are asked for, and the real type is read from the file's first bytes.
  const res = await page.request.get(`${String(src).split('?')[0]}?format=2500w`, { timeout: 60000, headers: { Accept: 'image/png,image/jpeg,image/gif;q=0.9' } });
  if (!res.ok()) throw new Error(`could not download the picture (${res.status()})`);
  const body = await res.body();
  const head = body.subarray(0, 12).toString('latin1');
  const ext = head.startsWith('\x89PNG') ? '.png' : head.startsWith('\xff\xd8') ? '.jpg' : head.startsWith('GIF8') ? '.gif' : (head.startsWith('RIFF') && head.slice(8, 12) === 'WEBP') ? '.webp' : null;
  if (!ext) throw new Error('the downloaded picture is not a JPEG, PNG, GIF or WEBP file');
  const local = path.join(dir, file.replace(/\.[a-z0-9]+$/i, '') + ext);
  fs.writeFileSync(local, body);
  return local;
}

async function pickFromLibrary(page, id, src) {
  // File name as the library shows it under each tile ("+" in the address is a space).
  const file = decodeURIComponent(String(src).split('?')[0].split('/').pop().replace(/\+/g, ' '));
  if (!file || file.length < 3) throw new Error(`no file name in the picture address ${src}`);
  // Clicking an EMPTY image block opens its upload menu straight away ("Select from library" is in it).
  await page.keyboard.press('Escape'); await sleep(400);
  const pt = await pointIn(page, id);
  await page.mouse.click(pt.x, pt.y); await sleep(1200);
  let fromLib = page.getByText('Select from library', { exact: true }).filter({ visible: true }).first();
  if (!(await fromLib.count())) {
    // The first click may only select the block: a double-click opens its upload menu.
    await page.mouse.dblclick(pt.x, pt.y); await sleep(1500);
    fromLib = page.getByText('Select from library', { exact: true }).filter({ visible: true }).first();
  }
  if (!(await fromLib.count())) {
    // A block that already has a picture: go through its Edit panel instead.
    await page.getByRole('button', { name: 'Edit', exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(1500);
    await page.getByText('Add an Image', { exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(1200);
    fromLib = page.getByText('Select from library', { exact: true }).filter({ visible: true }).first();
  }
  await fromLib.click({ timeout: 8000 });
  await page.getByText('My Library', { exact: true }).filter({ visible: true }).first().waitFor({ timeout: 15000 });
  await sleep(2000);
  const dialog = page.locator('[role="dialog"]').filter({ hasText: 'My Library' }).filter({ visible: true }).last();
  try {
    const search = page.locator('input[aria-label="asset-search-field"]').filter({ visible: true }).first();
    if (await search.count()) { await search.click({ timeout: 5000 }); await page.keyboard.insertText(file.replace(/\.[a-z0-9]+$/i, '')); await sleep(3000); }
    // Every picture in the library has a checkbox labelled "Asset <file name>".
    const box = page.locator(`input[aria-label="Asset ${file.replace(/"/g, '\\"')}"]`).first();
    if (!(await box.count())) throw new Error(`picture "${file}" is not in the site's library`);
    await box.check({ force: true });
    await sleep(1200);
    // Then the add button. NEVER the DELETE button next to it: that removes the picture from the library.
    const add = page.locator('[data-test="add-image-button"], [aria-label="add-image-button"]').or(page.getByRole('button', { name: 'add-image-button' })).filter({ visible: true }).first();
    await add.click({ timeout: 8000 });
    await sleep(2500);
  } finally {
    // Never leave the library window open over the page.
    if (await dialog.isVisible().catch(() => false)) {
      await dialog.getByRole('button', { name: /close/i }).first().click({ timeout: 4000 }).catch(() => page.keyboard.press('Escape'));
      await sleep(1000);
    }
  }
  // Wait for the picture to land in the block.
  for (let i = 0; i < 15; i++) {
    const img = await previewOf(page).evaluate((bid) => { const im = document.querySelector(`.fe-block-${bid} img`); return im ? (im.currentSrc || im.src || im.dataset.src || '') : ''; }, id);
    if (/squarespace-cdn|static1/.test(img)) break;
    await sleep(1500);
  }
  await closePanel(page);
}

/** Image Fit (contain) or Fill (cover), in the Design tab. */
async function setImageFit(page, id, fit) {
  const want = fit === 'contain' ? 'Fit' : 'Fill';
  await openBlockPanel(page, id, 'Design');
  await page.getByText(want, { exact: true }).filter({ visible: true }).first().click({ timeout: 6000 });
  await sleep(1000);
  await closePanel(page);
}

/**
 * Design > Transforms: Opacity, Rotate, Scale (x, y), Offset (x, y), Skew (x, y). They are the last
 * eight small fields of every block's Design tab, in that order.
 */
async function setTransforms(page, id, t) {
  await openBlockPanel(page, id, 'Design');
  // Each Transforms row has a label (Opacity, Rotate, Scale, Offset, Skew) and one or two fields on
  // the same line (X then Y). Fields are found by their label's line, not by counting inputs.
  const rows = [['Opacity', ['opacity']], ['Rotate', ['rotation']], ['Scale', ['scaleX', 'scaleY']], ['Offset', ['translateX', 'translateY']], ['Skew', ['skewX', 'skewY']]];
  for (const [label, keys] of rows) {
    if (!keys.some((k) => t[k] != null)) continue;
    const spots = await page.evaluate((lab) => {
      const l = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent.trim() === lab && e.getBoundingClientRect().width > 0).pop();
      if (!l) return null;
      const lr = l.getBoundingClientRect();
      const cy = lr.y + lr.height / 2;
      return [...document.querySelectorAll('input')].map((i) => i.getBoundingClientRect())
        .filter((r) => r.width > 0 && r.x > lr.right && Math.abs(r.y + r.height / 2 - cy) < 16)
        .sort((a, b) => a.x - b.x).map((r) => ({ x: r.x + r.width / 2, y: r.y + r.height / 2 }));
    }, label);
    if (!spots?.length) throw new Error(`the Transforms "${label}" field was not found`);
    for (const [k, key] of keys.entries()) {
      if (t[key] == null || !spots[k]) continue;
      await page.mouse.click(spots[k].x, spots[k].y);
      await page.keyboard.press('Control+A');
      await page.keyboard.insertText(String(parseFloat(t[key])));
      await page.keyboard.press('Enter');
      await sleep(600);
    }
  }
  await closePanel(page);
}

/**
 * Fill Screen on or off (Edit Section > Design). A NEW blank section starts with Fill Screen ON,
 * height M, content centred; the owner's sections have it off.
 */
async function setFillScreen(page, sectionIndex, on) {
  await openSectionSettings(page, sectionIndex);
  const design = page.getByRole('tab', { name: /^design$/i }).filter({ visible: true }).first();
  if (await design.count()) { await design.click({ timeout: 6000 }).catch(() => {}); await sleep(1000); }
  const box = page.getByLabel('Fill Screen', { exact: true }).or(page.getByRole('switch', { name: 'Fill Screen' })).first();
  if (!(await box.count())) throw new Error('no Fill Screen switch in Edit Section > Design');
  const now = await box.isChecked().catch(() => null);
  if (now !== on) {
    await box.click({ force: true, timeout: 6000 });
    await sleep(1200);
    if ((await box.isChecked().catch(() => null)) !== on) throw new Error(`Fill Screen did not switch ${on ? 'on' : 'off'}`);
  }
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Escape'); await sleep(500); }
}

/** A block's alignment as the page draws it now ({ h, v } as CSS flex values). */
const alignOf = (page, id) => previewOf(page).evaluate((i) => {
  // In edit mode the outer .sqs-block keeps its old value until saved; the inner wrapper shows the
  // alignment really in use, so it is read first.
  const fe = document.querySelector(`.fe-block-${i}`);
  const el = fe?.querySelector('.fluid-image-animation-wrapper, .sqs-block-alignment-wrapper') ?? fe?.querySelector('.sqs-block');
  const b = fe?.querySelector('.sqs-block');
  return el ? { h: getComputedStyle(el).justifyContent, v: getComputedStyle(b ?? el).alignItems } : null;
}, id);

/**
 * Block alignment from its toolbar: the first Align button (named after the current choice) opens
 * Align Left / Center / Right; "Align Vertically" opens Align Top / Center / Bottom.
 */
async function setBlockAlign(page, id, want) {
  const H = { 'flex-start': 'Align Left', start: 'Align Left', left: 'Align Left', center: 'Align Center', 'flex-end': 'Align Right', end: 'Align Right', right: 'Align Right' };
  const V = { 'flex-start': 'Align Top', start: 'Align Top', center: 'Align Center', 'flex-end': 'Align Bottom', end: 'Align Bottom' };
  const now = await alignOf(page, id);
  for (const [axis, map, opener] of [['h', H, null], ['v', V, 'Align Vertically']]) {
    const target = map[want?.[axis]];
    if (!target || !now || map[now[axis]] === target) continue;
    // An open settings panel hides the block toolbar: close everything, then select the block.
    await closePanel(page);
    const pt = await pointIn(page, id);
    const anyAlign = () => page.getByRole('button', { name: /^Align (Left|Center|Right|Vertically)$/ }).filter({ visible: true }).count();
    for (let k = 0; k < 3 && !(await anyAlign()); k++) {
      await page.mouse.click(pt.x, pt.y); await sleep(1100);
      if (!(await anyAlign())) { await closePanel(page); }
    }
    if (!(await anyAlign())) { await closePanel(page); return; } // this block type has no alignment control
    const open = opener
      ? page.getByRole('button', { name: opener, exact: true }).filter({ visible: true }).first()
      : page.getByRole('button', { name: /^Align (Left|Center|Right)$/ }).filter({ visible: true }).first();
    await open.click({ timeout: 6000 });
    await sleep(900);
    await page.getByRole('button', { name: target, exact: true }).filter({ visible: true }).last().click({ timeout: 6000 });
    await sleep(900);
  }
  await page.keyboard.press('Escape'); await sleep(400);
  const after = await alignOf(page, id);
  if ((want.h && H[after?.h] !== H[want.h]) || (want.v && V[after?.v] !== V[want.v])) throw new Error(`alignment is ${JSON.stringify(after)}, wanted ${JSON.stringify(want)}`);
}

/**
 * Newsletter block: Content tab (Title, Description, Disclaimer, Button Text, Show Name Field) and
 * Design tab (Layout: Stack / Float). Rich-text fields are typed into after selecting all.
 */
async function setNewsletter(page, id, n) {
  await openBlockPanel(page, id, 'Content');
  const form = page.locator('[data-test="website_component-block-editor-form"]').filter({ visible: true }).first();
  const plainField = async (label, value) => {
    const box = form.getByLabel(label, { exact: true }).or(form.getByRole('textbox', { name: label, exact: true })).first();
    if (!(await box.count())) return;
    await box.click({ timeout: 5000 }); await page.keyboard.press('Control+A');
    if (value) await page.keyboard.insertText(value); else await page.keyboard.press('Delete');
    await page.keyboard.press('Tab'); await sleep(500);
  };
  // Rich text fields sit under their UPPERCASE heading (DESCRIPTION, DISCLAIMER).
  const richField = async (heading, value) => {
    const spot = await page.evaluate((h) => {
      const l = [...document.querySelectorAll('*')].filter((e) => e.childElementCount === 0 && e.textContent.trim().toUpperCase() === h && e.getBoundingClientRect().width > 0).pop();
      if (!l) return null;
      const lr = l.getBoundingClientRect();
      const ed = [...document.querySelectorAll('[contenteditable="true"]')].map((e) => ({ e, r: e.getBoundingClientRect() })).filter(({ r }) => r.width > 0 && r.top > lr.top - 2).sort((a, b) => a.r.top - b.r.top)[0];
      return ed ? { x: ed.r.x + 20, y: ed.r.y + Math.min(20, ed.r.height / 2) } : null;
    }, heading);
    if (!spot) throw new Error(`the ${heading} field was not found`);
    await page.mouse.click(spot.x, spot.y); await sleep(400);
    await page.keyboard.press('Control+A');
    if (value) await page.keyboard.insertText(value); else await page.keyboard.press('Delete');
    await sleep(600);
  };
  await plainField('Title', n.title ?? '');
  await richField('DESCRIPTION', n.description ?? '');
  await richField('DISCLAIMER', n.disclaimer ?? '');
  await plainField('Button Text', n.button ?? '');
  const name = form.getByLabel('Show Name Field', { exact: true }).first();
  if (await name.count() && (await name.isChecked().catch(() => null)) !== !!n.nameField) { await name.click({ force: true }); await sleep(600); }
  if (n.layout) {
    const design = page.getByRole('tab', { name: 'Design', exact: true }).filter({ visible: true }).first();
    if (await design.count()) { await design.click(); await sleep(900); }
    await page.getByText(n.layout, { exact: true }).filter({ visible: true }).first().click({ timeout: 5000 }).catch(() => {});
    await sleep(800);
  }
  await closePanel(page);
}

/** The gap of section `idx` as the page draws it now (column and row gap in px). */
const gapOf = (page, idx) => previewOf(page).evaluate((i) => {
  const sec = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i];
  const g = getComputedStyle(sec.querySelector('.fluid-engine'));
  return { col: parseFloat(g.columnGap), row: parseFloat(g.rowGap) };
}, idx);

/**
 * Section spacing: Edit Section > Design > Gap. A section with its own gap shows "Column gap" and
 * "Row gap" fields (Custom gap); others use the Medium gap.
 */
async function setSectionGap(page, sectionIndex, colGap, rowGap) {
  await openSectionSettings(page, sectionIndex);
  const design = page.getByRole('tab', { name: /^design$/i }).or(page.getByRole('button', { name: /^design$/i })).filter({ visible: true }).first();
  if (await design.count()) { await design.click({ timeout: 6000 }).catch(() => {}); await sleep(1000); }
  // The Gap row has two icon buttons (zero gap, medium gap) and a "..." button for a custom gap.
  // The "..." is the right-most clickable thing on the SAME LINE as the "Gap" label.
  // The icons are not marked as buttons, so the "..." is clicked by place: on the Gap label's line,
  // at the right edge of the panel (the right edge of the Row Count box just above).
  const gapLabel = await page.evaluate(() => {
    const label = [...document.querySelectorAll('*')].find((e) => e.childElementCount === 0 && e.textContent.trim() === 'Gap' && e.getBoundingClientRect().width > 0);
    if (!label) return null;
    const r = label.getBoundingClientRect();
    return { y: r.y + r.height / 2 };
  });
  const rowBox = await page.getByLabel('Row Count', { exact: true }).or(page.getByRole('textbox', { name: 'Row Count' })).filter({ visible: true }).first().boundingBox().catch(() => null);
  if (!gapLabel || !rowBox) throw new Error('the Gap row was not found in Edit Section > Design');
  const more = { x: rowBox.x + rowBox.width - 18, y: gapLabel.y };
  await page.mouse.click(more.x, more.y);
  await sleep(1500);
  await keepEvidenceShot(page, 'section-gap-open');
  for (const [label, value] of [['Column gap', colGap], ['Row gap', rowGap]]) {
    if (value == null) continue;
    const box = page.getByRole('textbox', { name: label, exact: true }).or(page.getByLabel(label, { exact: true })).filter({ visible: true }).first();
    await box.click({ timeout: 6000 });
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(String(value));
    await page.keyboard.press('Enter');
    await sleep(800);
  }
  for (let i = 0; i < 2; i++) { await page.keyboard.press('Escape'); await sleep(500); }
}

// ---------------------------------------------------------------- build

/**
 * Puts block `id` on grid lines col [start, end] and row [start, end]. When its current width would
 * not fit at the target column (the grid's last line is `lastLine`: 27 on desktop, 11 on the phone),
 * it is narrowed first where it stands, then moved, then sized. `tall`: text/code may end lower.
 */
export async function placeBlock(page, id, sectionIndex, col, row, { tall = false, lastLine = 27 } = {}) {
  let s = await spanOf(page, id);
  if (s.c1 === col[0] && s.c2 === col[1] && s.r1 === row[0] && (tall || s.r2 === row[1])) return s; // already in place
  // Keyboard first (Squarespace's own shortcuts: exact grid steps, no click, no drag); drag only if the
  // keys did not get it there. SQSP_NO_KEYS=1 turns the keyboard off.
  if (!process.env.SQSP_NO_KEYS) {
    s = await keyPlace(page, id, col, row, { tall }).catch(() => s);
    if (s.c1 === col[0] && s.c2 === col[1] && s.r1 === row[0] && (tall || s.r2 === row[1])) return s;
  }
  const width = col[1] - col[0];
  // Too wide to stand at the target column, or its right edge (resize handle) is under the section's
  // own toolbar at the right edge: take it to the left side first, set the width there, then move.
  if (col[0] + (s.c2 - s.c1) > lastLine || (s.c2 >= lastLine - 1 && s.c2 - s.c1 !== width)) {
    await moveTo(page, id, sectionIndex, 2, row[0]);
    s = await resizeTo(page, id, sectionIndex, 2 + width, Math.max(row[1], row[0] + 1));
  }
  for (let round = 0; round < 3; round++) {
    // A block that is too tall cannot be moved down near the grid's bottom (the editor stops it short,
    // and the resize then stretches it: the "very big button"). Give it its planned height first.
    const h = row[1] - row[0];
    if (round > 0 && !tall && s.r2 - s.r1 !== h) s = await resizeTo(page, id, sectionIndex, s.c2, s.r1 + h).catch(() => s);
    const was = `${s.c1}-${s.c2} ${s.r1}-${s.r2}`;
    await moveTo(page, id, sectionIndex, col[0], row[0]);
    s = await resizeTo(page, id, sectionIndex, col[1], row[1]);
    if (s.c1 === col[0] && s.r1 === row[0] && s.c2 === col[1] && (tall || s.r2 === row[1])) break;
    // A round that changed NOTHING: the editor keeps the block there (a button narrower than its label);
    // more rounds only cost minutes (24 Nov: 2 x 9 min for one button).
    if (`${s.c1}-${s.c2} ${s.r1}-${s.r2}` === was) break;
  }
  return s;
}

/** Waits until the editor's loading cover has gone and blocks can be clicked. */
async function waitEditable(page) {
  for (let i = 0; i < 90; i++) {
    const ok = await previewOf(page)?.evaluate(() => {
      const b = document.querySelector('section[data-section-id] .fe-block');
      if (!b) return true; // nothing to click yet
      const r = b.getBoundingClientRect();
      return !!document.elementFromPoint(r.left + r.width / 2, Math.min(Math.max(r.top + 5, 100), innerHeight - 50))?.closest('.fe-block, section');
    }).catch(() => false);
    if (ok) return;
    await sleep(2000);
  }
  throw new Error('the editor did not finish loading the page (its loading cover stayed)');
}

const paletteOf = (b) => (b.shape?.overrides?.match(/--shape-block-background-color:\s*hsla\(var\(--([a-zA-Z]+)-hsl\)/) || [])[1] ?? null;

/**
 * A text (or code) block came out taller than planned (ends on row line `realEnd`, plan said b.row[1]).
 *  - the card (shape) under it grows so the text keeps one empty row above the card's bottom, and the
 *    cards beside it (same rows) grow with it, so a row of cards stays even;
 *  - every block that starts at or below the old end moves down by the same amount;
 *  - the section gets that many more rows.
 * Blocks already on the page are moved / resized there; the rest only change in the plan. The plan
 * (source.json) is saved by the caller, so the repair and check stages expect the new places.
 */
async function makeRoom(page, idx, sec, b, realEnd, ids, log) {
  const grow = realEnd - b.row[1];
  // MEASURED plans (exact-place.js, EXACT_PLAN=1): places come from the design, so nothing is pushed down
  // (that cascade drifted whole sections). The text keeps its top; a real overlap is reported for the check.
  if (process.env.EXACT_PLAN === '1') {
    const overlapsCols = (o) => o.col[0] < b.col[1] && o.col[1] > b.col[0];
    const hit = sec.blocks.filter((o) => o !== b && o.type !== 'shape' && overlapsCols(o) && o.row[0] >= b.row[1] && o.row[0] < realEnd);
    b.row = [b.row[0], realEnd];
    log(`  text ends on r${realEnd} (measured r${realEnd - grow}): kept in place${hit.length ? `; PROBLEM: it now reaches ${hit.map((o) => o.type).join(', ')} below it` : ''}`);
    return;
  }
  const inside = (o) => o.type === 'shape' && o.col[0] <= b.col[0] && o.col[1] >= b.col[1] && o.row[0] <= b.row[0] && o.row[1] >= b.row[1];
  const card = sec.blocks.filter(inside).pop();
  const need = card ? Math.max(0, realEnd + 1 - card.row[1]) : 0;
  const shift = card ? need : grow; // a card that grows pushes what is under it; else the text itself does
  const cardsInRow = card && need ? sec.blocks.filter((o) => o.type === 'shape' && o.row[0] === card.row[0] && o.row[1] === card.row[1]) : [];
  const oldEnd = b.row[1];
  const oldCardEnd = card?.row[1] ?? null;
  b.row = [b.row[0], realEnd];
  for (const sh of cardsInRow) {
    sh.row = [sh.row[0], sh.row[1] + need];
    if (ids[sh.id]) { await resizeTo(page, ids[sh.id], idx, sh.col[1], sh.row[1]); log(`  card grown to r${sh.row.join('-')} (text was taller than planned)`); }
  }
  if (!shift) return; // it still fits in its card
  // What sat below: everything under the card row (any column), or, without a card, what starts
  // under the text in the text's own columns.
  const overlapsCols = (o) => o.col[0] < b.col[1] && o.col[1] > b.col[0];
  const below = sec.blocks.filter((o) => o !== b && !cardsInRow.includes(o) && (card ? o.row[0] >= oldCardEnd : o.row[0] >= oldEnd && overlapsCols(o)));
  for (const o of below) {
    o.row = [o.row[0] + shift, o.row[1] + shift];
    if (ids[o.id]) { await moveTo(page, ids[o.id], idx, o.col[0], o.row[0]); log(`  ${o.type} moved down to r${o.row.join('-')}`); }
  }
  if (sec.editor?.rowCount) sec.editor.rowCount += shift;
  if (sec.grid?.rows) sec.grid.rows += shift;
  log(`  text ends on r${realEnd} (plan r${oldEnd}): made ${shift} row(s) of room`);
}

/**
 * Adds ONE source block to section `idx` of the page in the editor: adds it, puts in its picture,
 * places and sizes it, fills its content and settings, and (designed pages) makes room when its text
 * came out taller than planned. Records its id in `ids` and returns it (null when it cannot be made).
 */
async function addSourceBlock(page, idx, sec, b, ids, log) {
  const kind = KIND[b.type];
  const where = `section ${sec.index + 1}, ${b.type} at c${b.col.join('-')} r${b.row.join('-')}`;
  if (!kind) { log(`  SKIPPED ${where}: no way to add a "${b.type}" block yet`); return null; }
  const plan = { type: kind, text: b.button?.text, link: b.button?.href };
  const T0 = Date.now(); const phases = []; const phase = (what) => phases.push(`${what} ${Math.round((Date.now() - T0) / 1000)}s`);
  const id = await step(`add ${kind}`, () => addBlock(page, idx, plan), { page, retries: 0, label: `${where}, adding it` });
  phase('added');
  ids[b.id] = id;
  const notes = [];
  // An empty image block will not grow taller: its picture goes in first, then it is placed and sized.
  if (kind === 'image' && b.image?.src) {
    await step('image from library', () => setPicture(page, id, b.image, log), { page, retries: 1, label: `${where}, choosing its picture` })
      .catch((e) => notes.push(e.message.split('\n')[0]));
    await closePanel(page);
  }
  // BUILD_PLACE_BY_DATA=1 (25 Nov): the block is NOT dragged into place here. It stays where the editor added it
  // (on top of the others, so its content and settings can still be set), and once the page is built every block
  // gets its place through the page data in seconds (placeBuiltPageByData below). The drag path is the fallback.
  const byData = PLACE_LATER.on && sec.purpose !== 'footer';
  // Place, then size; resizing can shift the top edge, so both are checked again together.
  phase('picture');
  let s = byData ? await spanOf(page, id) : await step('place block', () => placeBlock(page, id, idx, b.col, b.row, { tall: kind === 'text' || kind === 'code' || kind === 'accordion' || kind === 'form' }), { page, label: `${where}, placing and sizing it` });
  // Content and settings.
  try {
    if (kind === 'text') await step('fill text', () => fillText(page, id, savedText(b.html)), { page, label: `${where}, writing its text` });
    if (kind === 'code') await step('fill code', () => fillCode(page, id, b.code.html.split(b.id).join(id)), { page, label: `${where}, putting in its code` });
    if (kind === 'button' && b.button?.kind) await step('button style', () => setButtonKind(page, id, b.button.kind), { page, label: `${where}, button style ${b.button.kind}` });
    if (kind === 'shape') await step('shape style', () => setShapeStyle(page, id, b.shape?.name || 'rectangle'), { page, label: `${where}, shape style ${b.shape?.name || 'rectangle'}` });
    if (kind === 'shape' && b.shape?.palette) await step('shape colour', () => setShapeColour(page, id, b.shape.fill, b.shape.palette), { page, label: `${where}, colour ${b.shape.palette}` });
    if (kind === 'accordion' && b.accordion?.length) await step('accordion', () => setAccordion(page, id, b.accordion), { page, retries: 1, label: `${where}, its ${b.accordion.length} questions` });
    if (kind === 'form' && b.form) await step('form', () => setForm(page, id, b.form), { page, label: `${where}, its name and button` });
    if (kind === 'newsletter' && b.newsletter) await step('newsletter', () => setNewsletter(page, id, b.newsletter), { page, label: `${where}, its texts and layout` });
    if (kind === 'video' && b.video) await step('video', () => setVideoFromLibrary(page, id, b.video), { page, retries: 0, label: `${where}, choosing its video` });
    if (b.transform) await step('transforms', () => setTransforms(page, id, b.transform), { page, label: `${where}, transforms ${JSON.stringify(b.transform)}` });
    if (b.align && kind !== 'text' && kind !== 'code') await step('alignment', () => setBlockAlign(page, id, b.align), { page, label: `${where}, alignment ${JSON.stringify(b.align)}` });
    if (kind === 'image' && b.image?.fit === 'contain') await step('image fit', () => setImageFit(page, id, 'contain'), { page, label: `${where}, Fit` });
  } catch (e) { notes.push(e.message.split('\n')[0]); }
  await closePanel(page);
  phase('placed + settings');
  s = await spanOf(page, id);
  // Where a slow add spent its time (25 Nov: buttons took 4.5-9 minutes and nothing said which phase).
  if (Date.now() - T0 > 45000) log(`  SLOW ${b.type} add (${phases.join(', ')}): the slow phase is the last big jump`);
  log(`  ${b.type} ${byData ? `added (left at c${s.c1}-${s.c2} r${s.r1}-${s.r2}; its place c${b.col.join('-')} r${b.row.join('-')} comes from the page data)` : `-> c${s.c1}-${s.c2} r${s.r1}-${s.r2}`}${notes.length ? `  (NOTE: ${notes.join('; ')})` : ''}`);
  if (byData) return id;
  // A DESIGNED page (not a copy of a real page): real text can come out taller than the plan's
  // estimate. Make room instead of letting it run out of its card or under the next block.
  if (sec.purpose != null && ['text', 'code', 'accordion', 'form'].includes(kind) && s.r2 > b.row[1]) {
    await makeRoom(page, idx, sec, b, s.r2, ids, log).catch((e) => log(`  NOTE: could not make room under the taller text (${e.message.split('\n')[0]})`));
  }
  return id;
}

/** Builds one source section as a new section at the end of the copy page. Returns old id -> new id. */
async function copySection(page, sec, log) {
  const idx = await step('add section', () => addSection(page), { page, label: `adding section ${sec.index + 1}` });
  if (sec.theme) await step('section theme', () => setTheme(page, idx, sec.theme), { page, label: `section ${sec.index + 1} colour theme ${sec.theme}` });
  const want = { col: sec.editor?.columnGap ?? sec.grid?.colGap, row: sec.editor?.rowGap ?? sec.grid?.rowGap };
  const has = await gapOf(page, idx).catch(() => null);
  const gapDiffers = has && want.col != null && (Math.abs(has.col - want.col) > 1 || Math.abs(has.row - want.row) > 1);
  if (gapDiffers) await step('section gap', () => setSectionGap(page, idx, want.col, want.row), { page, label: `section ${sec.index + 1} gap ${want.col}/${want.row}` }).catch((e) => log(`  NOTE: gap not set (${e.message.split(String.fromCharCode(10))[0]})`));
  log(`  section added (${sec.theme ?? 'no theme'}${gapDiffers ? `, custom gap ${want.col}/${want.row}` : ''})`);
  // A footer section starts short (a page section starts tall): give it room for its blocks first.
  if (sec.purpose === 'footer' && sec.editor?.rowCount) await step('row count', () => setSectionRows(page, idx, sec.editor.rowCount + 4), { page, label: 'footer rows' }).catch((e) => log(`  NOTE: rows not set (${e.message.split(String.fromCharCode(10))[0]})`));
  // ADD ORDER = PHONE ORDER (2026-11-24): Fluid Engine stacks blocks on phones in the order they were ADDED,
  // not where they sit on desktop. So blocks are added top to bottom, left to right (the phone order when
  // the plan gives one). Each new block also lands on top of the ones before it, so a background (shape
  // or picture) is added before what sits on it: on the same row it goes first.
  const bg = (b) => (['shape', 'image', 'imageFluid'].includes(b.type) ? 0 : 1);
  const top = (b) => b.phone?.row?.[0] ?? b.row?.[0] ?? 0;
  const order = [...sec.blocks].map((b, k) => ({ b, k })).sort((x, y) => top(x.b) - top(y.b) || bg(x.b) - bg(y.b) || (x.b.col?.[0] ?? 0) - (y.b.col?.[0] ?? 0) || x.k - y.k).map((x) => x.b);
  const ids = {};
  for (const b of order) {
    checkStop();
    if (DATA_BLOCKS.on && DATA_KINDS.has(b.design)) { log(`  ${b.design} left for the page data (BLOCKS_DATA=1)`); continue; }
    // ONE block that fails to add does not throw the section away (24 Nov: one click timeout among 25 blocks
    // lost 10 minutes of work, nothing saved): it is logged, and the update's matching pass adds it later.
    await addSourceBlock(page, idx, sec, b, ids, log).catch((e) => { if (/stop|saverefused|rule/i.test(String(e?.constructor?.name))) throw e; log(`  NOTE: ${b.type} not added (${String(e?.message ?? e).split('\n')[0].slice(0, 160)}); added later by the update`); });
  }
  // Fill Screen is set LAST: while building, the default (on) keeps room around blocks at the top of
  // the page, so their toolbars and menus can open; grid places do not change when it is switched.
  await step('fill screen', () => setFillScreen(page, idx, !!sec.editor?.fillScreen), { page, label: `section ${sec.index + 1} Fill Screen ${sec.editor?.fillScreen ? 'on' : 'off'}` }).catch((e) => { if (!DATA_BLOCKS.on) throw e; log(`  NOTE: Fill Screen not set on a section whose blocks come from the page data (${String(e?.message ?? e).split(String.fromCharCode(10))[0].slice(0, 120)}); the settings step sets its height`); }); // (26 Nov: a build stopped right after skipping every block of a section)
  // The same number of grid rows as the source section.
  if (sec.editor?.rowCount) await step('row count', () => setSectionRows(page, idx, sec.editor.rowCount), { page, label: `section ${sec.index + 1} rows ${sec.editor.rowCount}` }).catch((e) => log(`  NOTE: rows not set (${e.message.split('\n')[0]})`));
  return { idx, ids };
}

/** Only the BUILD stage of a design page leaves new blocks unplaced (set in build(), never by the update or footer steps that add blocks too). */
const PLACE_LATER = { on: false };
/** BLOCKS_DATA=1 (26 Nov, owner: "the fastest method first"): the build adds only pictures, forms and other kinds in the
 *  editor; text, button, line, shape and code blocks are added afterwards through the page data (add-blocks-data.js), with
 *  their desktop and phone places, in one save. */
const DATA_BLOCKS = { on: false };
const DATA_KINDS = new Set(['text', 'button', 'line', 'shape', 'code']);
/** Add blocks without dragging them into place (their places come from the page data afterwards). */
export function setPlaceLater(on) { PLACE_LATER.on = !!on; }

/**
 * BUILD_PLACE_BY_DATA=1: the places of a freshly built page, written through the page data (desktop-layout-data.js
 * desktopByData with its measure-and-correct fit) instead of dragging every block after adding it (about a minute
 * per block in a loaded editor). Runs when every section of the page is built and saved and the editor is left.
 * The build knows which page block is which plan block: that is handed to the data stage (desktop-pairs.json),
 * because blocks that still lie where the editor added them cannot be told apart by their place.
 * FALLBACK, always logged: when the data stage fails altogether, every waiting section is placed the old way
 * (placeBlock in the editor); when it leaves OVERLAP / ORDER / MISSING faults, the sections it names are.
 */
async function placeBuiltPageByData(name, src, state, ctx, save, log) {
  const NL = String.fromCharCode(10);
  const first = (e) => String(e?.message ?? e).split(NL)[0];
  const waiting = src.sections.filter((q) => state.sections[q.index]?.place === 'pending');
  if (!waiting.length) return;
  if (!src.sections.every((q) => state.sections[q.index]?.done)) { log(`PLACES: ${waiting.length} section(s) wait for their places; the page is not completely built yet, so they are placed when it is`); return; }
  const t0 = Date.now();
  let dragSections = null; // null = nothing to drag; else the sections the editor must place
  const pairFile = path.join(dirOf(name), 'desktop-pairs.json');
  let pg = null;
  // a source block's plan block index (design.json order), for the build's record "<section>:<index>"
  const planIndex = (q, b) => { const all = pg?.sections?.[q.index]?.blocks ?? []; const used = all.filter((x) => Array.isArray(x.col) && Array.isArray(x.row)); const m = /^d(\d+)b(\d+)$/.exec(String(b.id ?? '')); const pb = m ? used[Number(m[2])] : null; return pb ? all.indexOf(pb) : -1; };
  // The shared browser can lose its sign-in for a few minutes when several sites' tabs are open: then 90 s between tries.
  const signInTrouble = (why) => /crumb|signed in|sign-in|collection id|HTTP (401|403|5\d\d)|timeout|Timeout|net::|Target closed/i.test(String(why ?? ''));
  const wait = (k, why) => (signInTrouble(why) ? 90000 : retryWait(k));
  const namedOf = (st) => [...new Set((st?.fallback ?? []).map((l) => Number((/^section (\d+)/.exec(l) ?? [])[1]) - 1).filter((k) => Number.isInteger(k) && k >= 0))];
  try {
    if (!src.design || !src.client || !src.page) throw new Error('not a design page (no plan to place from)');
    // plan block index (design.json order) -> page block id, from the build's own record
    pg = readJson(path.join(DATA, 'clients', src.client, 'design.json'))?.plan?.pages?.find((p) => p.slug === (src.page === 'home' ? '/' : `/${src.page}`));
    const pairs = readJson(pairFile, {});
    for (const q of waiting) for (const b of q.blocks) { const k = planIndex(q, b); const id = state.sections[q.index]?.ids?.[b.id]; if (k >= 0 && id) pairs[`${q.index}:${k}`] = id; }
    fs.writeFileSync(pairFile, JSON.stringify(pairs, null, 1));
    const { desktopByData } = await import('./desktop-layout-data.js');
    const tlog = (...m) => log(new Date().toTimeString().slice(0, 8), ...m);
    // RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35): the whole page up to 3 tries (each reads the
    // page document again); then every section the page data still leaves faults in (or whose blocks it cannot find)
    // gets its own tries; only a section that still fails is placed by the editor, one section = one task.
    const whole = await retryPageData(`page ${name}, places`, () => desktopByData(name, { fit: true, real: true, log: tlog }), { log, wait });
    if (!whole.ok && oldMethodAllowed()) throw new Error(whole.why);
    const stats = whole.ok ? whole.value : null;
    const named = stats ? namedOf(stats) : [];
    const lost = stats?.notFound ?? 0;
    if (stats) log(`PLACES BY PAGE DATA: ${stats.changed} change(s) in ${Math.round((Date.now() - t0) / 1000)}s; ${stats.blocks} blocks paired, ${lost} not found${stats.faults ? `; ${stats.faults.total - stats.faults.off} of ${stats.faults.total} within 8px, ${stats.faults.hard} overlap/order/missing fault(s)` : ''}`);
    if (oldMethodAllowed()) {
      for (const q of waiting) state.sections[q.index].place = named.includes(q.index) ? 'pending' : 'data';
      save();
      if (named.length) { stopInsteadOfEditor(`page ${name}, places`, `the page data left overlap/order/missing faults in section(s) ${named.map((k) => k + 1).join(', ')}`, log); dragSections = waiting.filter((q) => named.includes(q.index)); log(`PLACES: FALL BACK to the editor (drag) for section(s) ${named.map((k) => k + 1).join(', ')}: the page data left faults there`); }
      else if (lost) { stopInsteadOfEditor(`page ${name}, places`, `${lost} block(s) were not found in the page data`, log); dragSections = waiting; log(`PLACES: FALL BACK to the editor (drag) for the waiting section(s): ${lost} block(s) were not found in the page data`); }
    } else {
      // which sections lost blocks is not known from the whole run: then each waiting section is tried on its own
      const bad = !stats || (!named.length && lost) ? waiting.map((q) => q.index) : named;
      for (const q of waiting) state.sections[q.index].place = bad.includes(q.index) ? 'pending' : 'data';
      save();
      const editorFor = [];
      for (const si of bad) {
        const r = await retryPageData(`page ${name}, places of section ${si + 1}`, () => desktopByData(name, { fit: true, real: true, only: si + 1, log: tlog }), {
          log, wait, tries: stats ? PAGE_DATA_TRIES - 1 : PAGE_DATA_TRIES, // the whole run was this section's first try
          accept: (st) => (namedOf(st).includes(si) ? `overlap/order/missing faults left in section ${si + 1}` : st?.notFound ? `${st.notFound} block(s) of section ${si + 1} not found in the page data` : null),
        });
        if (r.ok) { state.sections[si].place = 'data'; save(); continue; }
        editorForOneTask(`page ${name}`, `places of section ${si + 1}`, r.why, { clientId: src.client, log });
        editorFor.push(si);
      }
      dragSections = waiting.filter((q) => editorFor.includes(q.index));
    }
  } catch (e) {
    if (isStop(e)) throw e;
    stopInsteadOfEditor(`page ${name}, places`, `the page-data placement failed for ${waiting.length} waiting section(s): ${first(e)}`, log);
    dragSections = waiting;
    log(`PLACES: FALL BACK to the editor (drag) for all ${waiting.length} waiting section(s): ${first(e)}`);
  }
  if (!dragSections?.length) return;
  // ---- the editor: every block of these sections placed in the editor, section by section, saved. Blocks the page data
  // added are found by the build's record (desktop-pairs.json), the editor's own by state.json.
  const pairsNow = readJson(pairFile, {});
  const page = await enterEdit(ctx, state.urlId);
  try {
    await waitEditable(page);
    for (const q of dragSections) {
      const ids = state.sections[q.index]?.ids ?? {}; let n = 0;
      for (const b of [...q.blocks].sort((x, y) => (Number(x.z) || 0) - (Number(y.z) || 0))) {
        const id = ids[b.id] ?? pairsNow[`${q.index}:${planIndex(q, b)}`]; if (!id) continue;
        const kind = KIND[b.type];
        await step('place block', () => placeBlock(page, id, q.index, b.col, b.row, { tall: kind === 'text' || kind === 'code' || kind === 'accordion' || kind === 'form' }), { page, label: `section ${q.index + 1}, ${b.type} to c${b.col.join('-')} r${b.row.join('-')} (fallback)` })
          .then(() => { n++; }).catch((e) => log(`  NOTE: section ${q.index + 1}, ${b.type} not placed by the editor either (${first(e)})`));
      }
      await step('save', () => saveNow(page), { page, retries: 1, label: `saving section ${q.index + 1} (fallback placement)` });
      state.sections[q.index].place = 'drag'; save();
      log(`PLACES BY THE EDITOR (fallback): section ${q.index + 1}: ${n} of ${q.blocks.length} block(s) placed, saved`);
    }
  } finally { await exitWithoutSaving(page).catch(() => {}); }
}

export async function build(name, { only = null, shared = null } = {}) {
  const src = readJson(path.join(dirOf(name), 'source.json'));
  if (!src) throw new Error(`run "extract" first (no data/copies/${name}/source.json)`);
  // A DESIGN page is built only with the page-data methods, in the shared browser (owner, 28 Nov 2026).
  if (src.design && !process.env.SQSP_SHARED_CDP) stopInsteadOfEditor(`page ${name}, build`, 'no shared browser (SQSP_SHARED_CDP), so the page-data methods cannot run');
  PLACE_LATER.on = fastOn('place') && !!src.design && !!process.env.SQSP_SHARED_CDP; // the fast methods are always on (squarespace/fast-methods.mjs)
  DATA_BLOCKS.on = fastOn('blocks') && !!src.design && !!process.env.SQSP_SHARED_CDP;
  if (fastOn('blocks')) console.log(DATA_BLOCKS.on ? 'BLOCKS_DATA=1: text, button, line, shape and code blocks are added through the page data when the sections are built; pictures, forms and other kinds by the editor' : 'BLOCKS_DATA=1 ignored: not a design page in the shared browser (the editor adds every block)');
  if (fastOn('place')) console.log(PLACE_LATER.on ? 'BUILD_PLACE_BY_DATA=1: blocks are added without dragging; their places are written through the page data when the page is built' : 'BUILD_PLACE_BY_DATA=1 has no effect here (needs a design page and SQSP_SHARED_CDP): blocks are dragged into place as before');
  const stateFile = path.join(dirOf(name), 'state.json');
  const state = readJson(stateFile, { title: `ZZ ${name[0].toUpperCase()}${name.slice(1)} Copy`, address: `zz-${name}-copy`, sections: [] });
  const save = () => fs.writeFileSync(stateFile, JSON.stringify(state, null, 1));
  const own = shared ? null : await practiceBrowser();
  const tracked = trackedContext((shared ?? own).ctx);
  const ctx = tracked.proxy;
  // A refused start must close (disconnect) the browser, else the process never ends (24 Nov).
  if (!shared) { try { startRun('copy-page', PRACTICE, { name, source: src.address || 'home' }); } catch (e) { await own?.hidden.close().catch(() => {}); throw e; } }
  let result = 'stopped';
  try {
    // The copy page is recorded the moment it exists, so a stopped run carries on with THAT page.
    if (!state.urlId) {
      console.log(`Creating page "${state.title}"`);
      const made = await step('create page', () => createBlankPage(ctx, state.title), { label: `creating ${state.title}` });
      state.urlId = made.added?.[0]?.url ?? made.named?.url ?? made.created?.url;
      await made.page?.close().catch(() => {});
      if (!state.urlId) throw new Error('the new page was not found');
      state.named = !!made.existed;
      save();
    }
    if (!state.named) {
      const r = await step('rename page', () => renamePage(ctx, 'New Page', state.title, state.urlId, state.address), { label: `naming ${state.title}` });
      const before = state.urlId;
      state.urlId = r.renamed?.url ?? state.urlId;
      renameOwnPage(before, state.urlId);
      state.named = true;
      save();
    }
    console.log(`Copy page: /${state.urlId}`);
    let page = null;
    // Each round: the page data adds the sections not built yet; a section it still cannot add after 3 tries is built
    // by the editor ALONE (that one task), then the page data carries on with the next one (owner, 28 Nov 2026 23:35).
    for (let round = 0; round <= src.sections.length; round++) {
    let editorOne = null; // the ONE section the editor builds in this round (null: the editor builds every section left)
    // SECTIONS BY PAGE DATA (fast methods, 26 Nov): every section not built yet is added with the editor's own calls and
    // given its settings in one verified save (build-sections-data.mjs); the editor builds only what that leaves.
    if (DATA_BLOCKS.on && fs.existsSync(path.join(DATA, '..', 'squarespace', 'add-section-data.mjs')) && src.sections.some((q) => !state.sections[q.index]?.done)) {
      const bsd = await import('./build-sections-data.mjs');
      if (oldMethodAllowed()) {
        try { const r = await bsd.buildSectionsByData(name, { log: console.log, save, state }); console.log(`SECTIONS BY PAGE DATA: ${r.made} section(s) added with their settings`); }
        catch (e) {
          if (isStop(e)) throw e;
          stopInsteadOfEditor(`page ${name}, sections`, `adding the sections through the page data failed: ${String(e?.message ?? e).split(String.fromCharCode(10))[0]}`);
          console.log(`SECTIONS BY PAGE DATA: FALL BACK to the editor for the sections left: ${String(e?.message ?? e).split(String.fromCharCode(10))[0]}`);
        }
      } else {
        // (each try reads the page document again and carries on after the sections already recorded as built)
        const r = await retryPageData(`page ${name}, sections`, () => bsd.buildSectionsByData(name, { log: console.log, save, state }), { log: console.log });
        if (r.ok) console.log(`SECTIONS BY PAGE DATA: ${r.value.made} section(s) added with their settings`);
        else {
          const next = src.sections.find((q) => !state.sections[q.index]?.done);
          editorOne = next.index;
          editorForOneTask(`page ${name}`, `section ${next.index + 1} (the section itself; its texts and buttons still go in by page data)`, r.why, { clientId: src.client, log: console.log });
        }
      }
    }
    const allByData = DATA_BLOCKS.on && src.sections.every((q) => state.sections[q.index]?.done);
    if (allByData) break;
    await page?.close().catch(() => {});
    page = await enterEdit(ctx, state.urlId);
    await waitEditable(page);
    const onPage = (await sectionsNow(page)).length;
    const done = state.sections.filter((s) => s?.done).length;
    // SELF-REPAIR (owner, 2026-11-23: "handle errors yourself and carry on"): a stopped run can leave a
    // half-built section saved after the recorded ones. On the tool's OWN page those extra sections are
    // removed (last first) and built again; anything else still stops for a look.
    // SAFETY (2026-11-24: counting from the top deleted a finished hero because the page also held a
    // template section): remove only when every finished section is exactly where its recorded blocks are.
    const pageSecs = onPage > done ? await sectionsNow(page) : [];
    const recordedFirst = (k) => Object.values(state.sections[k]?.ids ?? {})[0];
    const aligned = onPage > done && state.sections.slice(0, done).every((s, k) => !recordedFirst(k) || pageSecs[k]?.blocks.some((b) => b.id === recordedFirst(k)));
    if (onPage > done && !aligned) throw new Error(`the page has ${onPage} sections but the ${done} finished ones are not the first ${done} (another section sits among them); nothing removed, check it by hand`);
    if (onPage > done && ownPages().some((o) => o.urlId === state.urlId)) {
      console.log(`  ${onPage - done} half-built section(s) after section ${done}: removing them to build again`);
      for (let k = onPage - 1; k >= done; k--) await step('remove half-built section', () => removeSectionAt(page, k), { page, label: `removing half-built section ${k + 1}` });
      await saveNow(page);
      const now = (await sectionsNow(page)).length;
      if (now !== done) throw new Error(`after removing half-built sections the page has ${now} sections, expected ${done}`);
      console.log('  removed and saved');
    } else if (onPage !== done) throw new Error(`the copy page has ${onPage} sections but ${done} are recorded as done; check it before carrying on`);
    for (const sec of src.sections) {
      if (state.sections[sec.index]?.done) continue;
      if (only && sec.index + 1 !== only) break;
      if (editorOne != null && sec.index !== editorOne) break; // the editor did its one section: the page data goes on
      console.log(`Section ${sec.index + 1} of ${src.sections.length}: ${sec.blocks.length} blocks${editorOne != null ? ' (EDITOR FOR ONE TASK)' : ''}`);
      try {
        const r = await copySection(page, sec, console.log);
        await step('save', () => saveNow(page), { page, retries: 1, label: `saving section ${sec.index + 1}` });
        // New blocks carry temporary ids (yui_...) until saved; read the real ones back by type and place.
        await sleep(2500);
        const saved = (await sectionsNow(page))[r.idx];
        if (!saved || saved.blocks.length < Object.keys(r.ids).length) throw new Error(`after saving, section ${sec.index + 1} has ${saved?.blocks.length ?? 0} blocks (expected ${Object.keys(r.ids).length})`);
        const ids = {};
        const used = new Set();
        for (const b of sec.blocks) {
          if (!r.ids[b.id]) continue;
          const same = saved.blocks.find((x) => x.id === r.ids[b.id]) // id kept
            ?? saved.blocks.find((x) => !used.has(x.id) && x.type === b.type && x.col[0] === b.col[0] && x.row[0] === b.row[0]);
          ids[b.id] = same?.id ?? r.ids[b.id];
          if (same) used.add(same.id);
        }
        state.sections[sec.index] = { done: true, ids, at: new Date().toISOString(), ...(PLACE_LATER.on && sec.purpose !== 'footer' ? { place: 'pending' } : {}) };
        save();
        // A designed page may have made room for taller text: keep the plan in step with the page.
        if (src.design) fs.writeFileSync(path.join(dirOf(name), 'source.json'), JSON.stringify(src, null, 1));
        console.log('  saved');
      } catch (e) {
        // Leave without saving: the half-built section is dropped and the next run builds it again.
        console.log(`  FAILED: ${e.message.split('\n')[0]} (leaving without saving this section)`);
        await exitWithoutSaving(page).catch(() => {});
        throw e;
      }
    }
    await exitWithoutSaving(page).catch(() => {}); // everything is saved already
    if (editorOne == null || (only && editorOne + 1 === only)) break; // the editor built every section left (or the asked one)
    } // (rounds: page data, else the editor for one section)
    // BLOCKS BY PAGE DATA: every section built (sections, settings, pictures and forms by the editor, all saved, the editor
    // left), the page's text / button / line / shape / code blocks go in through the page data. Anything it refuses, and
    // everything on a failure, is added by the editor (update-design --add-only without BLOCKS_DATA), logged.
    if (DATA_BLOCKS.on && src.sections.every((q) => state.sections[q.index]?.done)) {
      await page?.close().catch(() => {});
      const T = Date.now(); const NL = String.fromCharCode(10); let editorToo = false; let why = ''; let leftBlocks = null;
      let editorSections = null; // sections whose blocks the page data could not add after its tries: the editor adds them
      const ab = await import('./add-blocks-data.js');
      const blog = (...m) => console.log(...m);
      if (oldMethodAllowed()) {
        try {
          const r = await ab.addBlocksByData(name, { real: true, guard: true, log: blog });
          console.log(`BLOCKS BY PAGE DATA: ${r.added} block(s) added in ${Math.round((Date.now() - T) / 1000)}s${r.left.length ? `; the editor adds the rest: ${r.left.join('; ').slice(0, 300)}` : ''}`);
          if (r.left.length) { editorToo = true; why = 'the page data left blocks'; leftBlocks = r.leftBlocks ?? []; }
        } catch (e) {
          if (isStop(e)) throw e;
          stopInsteadOfEditor(`page ${name}, blocks`, `adding the blocks through the page data failed: ${String(e?.message ?? e).split(NL)[0]}`);
          editorToo = true; why = String(e?.message ?? e).split(NL)[0]; console.log(`BLOCKS BY PAGE DATA: FALL BACK to the editor's add: ${why}`);
        }
      } else {
        // RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35): the whole page up to 3 tries; then each
        // section on its own (3 tries); only a section that still fails gets its blocks from the editor. Blocks the
        // page data LEFT (a form, a picture it could not upload) are added by the editor below, as before. The
        // DUPLICATE GUARD (guard: true) stops the page at once, never tried again.
        const res = await wholeThenParts({
          label: `page ${name}, blocks`, page: `page ${name}`, clientId: src.client, log: console.log,
          parts: src.sections.map((q) => q.index + 1), taskOf: (n) => `the blocks of section ${n}`,
          whole: () => ab.addBlocksByData(name, { real: true, guard: true, log: blog }),
          one: (n) => ab.addBlocksByData(name, { real: true, guard: true, only: new Set([n]), log: blog }),
        });
        const parts = res.ok ? [res.value] : res.done.map((d) => d.value);
        const added = parts.reduce((s, r) => s + (r?.added ?? 0), 0); const left = parts.flatMap((r) => r?.left ?? []);
        console.log(`BLOCKS BY PAGE DATA: ${added} block(s) added in ${Math.round((Date.now() - T) / 1000)}s${left.length ? `; the editor adds the rest: ${left.join('; ').slice(0, 300)}` : ''}${res.editorParts.length ? `; EDITOR FOR ONE TASK: the blocks of section(s) ${res.editorParts.map((p) => p.part).join(', ')}` : ''}`);
        leftBlocks = parts.flatMap((r) => r?.leftBlocks ?? []);
        editorSections = new Set(res.editorParts.map((p) => p.part - 1));
        if (leftBlocks.length || editorSections.size) { editorToo = true; why = editorSections.size ? `the page data failed for section(s) ${[...editorSections].map((k) => k + 1).join(', ')} after ${PAGE_DATA_TRIES} tries` : 'the page data left blocks'; }
      }
      // THE EDITOR ADDS WHAT THE PAGE DATA LEFT (a form, a picture it could not upload), in THIS run (26 Nov: a spawned
      // update-design could not run during a build: the page is not in build.json yet, and the form was never added).
      // On a failure of the page-data step every block it did not add is added by the editor the same way.
      if (editorToo) {
        const rawPage = readJson(path.join(DATA, 'clients', src.client ?? '', 'design.json'))?.plan?.pages?.find((p) => p.slug === (src.page === 'home' ? '/' : `/${src.page}`));
        const wantKeys = leftBlocks ?? null; // null: the page-data step failed: every block it would have added
        const ed = await enterEdit(ctx, state.urlId);
        try {
          await waitEditable(ed);
          const pairFile = path.join(dirOf(name), 'desktop-pairs.json'); const pairs = readJson(pairFile, {});
          for (const sec of src.sections) {
            const raws = rawPage?.sections?.[sec.index]?.blocks ?? [];
            // a section the page data failed for: every block of it not recorded yet; else only the blocks the page data left
            const todo = sec.blocks.filter((b) => { const k = raws.findIndex((q) => q.type === b.design && String(q.col) === String(b.col) && String(q.row) === String(b.row)); b._k = k; if (editorSections?.has(sec.index)) return !pairs[`${sec.index}:${k}`]; return wantKeys ? wantKeys.some((w) => w.si === sec.index && w.k === k) : !pairs[`${sec.index}:${k}`]; });
            if (!todo.length) continue;
            const ids = state.sections[sec.index].ids ?? (state.sections[sec.index].ids = {});
            for (const b of todo) {
              await addSourceBlock(ed, sec.index, sec, b, ids, console.log).then((id) => { if (id) { console.log(`BLOCKS BY THE EDITOR (fallback, ${why}): section ${sec.index + 1}: ${b.design} added`); if (b._k >= 0) pairs[`${sec.index}:${b._k}`] = id; } })
                .catch((e) => console.log(`BLOCKS BY THE EDITOR: section ${sec.index + 1}: ${b.design} NOT added (${String(e?.message ?? e).split(NL)[0].slice(0, 160)})`));
            }
            await step('save', () => saveNow(ed), { page: ed, retries: 1, label: `saving section ${sec.index + 1} (editor adds)` });
            save();
          }
          fs.writeFileSync(pairFile, JSON.stringify(pairs, null, 1));
        } finally { await exitWithoutSaving(ed).catch(() => {}); await ed.close().catch(() => {}); }
      }
      // THE FORM'S FIELDS as the design (form-fields.mjs: the form's own save, read back, restored on any difference)
      try {
        const { designForm } = await import('./form-design.mjs');
        if (src.client && src.page && designForm(src.client, src.page)?.fields?.length) {
          const { spawnSync } = await import('node:child_process');
          const r3 = spawnSync(process.execPath, [path.join(DATA, '..', 'squarespace', 'form-fields.mjs'), src.client, src.page, '--url', state.urlId, ...(/(test|copy)/i.test(state.urlId) ? [] : ['--real-page'])], { env: process.env, encoding: 'utf8', timeout: 600000, maxBuffer: 16 * 1024 * 1024 });
          console.log(`FORM FIELDS BY THE FORM'S OWN SAVE: ${(String(r3.stdout ?? '').trim().split(NL).slice(-1)[0] || String(r3.stderr ?? '').trim().split(NL).slice(-1)[0] || 'no output').slice(0, 300)}`);
        }
      } catch (e) { console.log(`FORM FIELDS: not set (${String(e?.message ?? e).split(NL)[0]}); the finish loop reports them`); }
    }
    if (state.sections.some((q) => q?.place === 'pending')) { await page?.close().catch(() => {}); await placeBuiltPageByData(name, src, state, ctx, save, console.log); }
    result = 'done';
  } finally {
    if (!shared) endRun(result);
    await tracked.closeAll();
    if (own) await own.hidden.close();
  }
}

/** Re-applies section settings (gap, row count) to the sections already built, and saves. */
/** The page block for a plan block: its recorded id; else the one block with the same content; else the same place. */
function pickBlock(list, b, ids = {}) {
  const byId = list.find((x) => x.id === ids?.[b.id]);
  if (byId) return byId;
  const same = list.filter((x) => x.type === b.type && signatureOf(x) === signatureOf(b));
  if (same.length === 1) return same[0];
  return list.find((x) => x.type === b.type && x.col[0] === b.col[0] && x.row[0] === b.row[0]) ?? null;
}

export async function settings(name, { only = null, shared = null } = {}) {
  const src = readJson(path.join(dirOf(name), 'source.json'));
  const state = readJson(path.join(dirOf(name), 'state.json'));
  const own = shared ? null : await practiceBrowser();
  const tracked = trackedContext((shared ?? own).ctx);
  const ctx = tracked.proxy;
  // PRIMARY PATH (25 Nov 2026): what this stage does that lives in the page document (desktop places, vertical
  // alignment, desktop rows, gaps, theme, height setting) is written through the page data in one save; the editor
  // below skips those for the sections done there and still does what is not in the document. Any issue: the editor
  // does everything, as before. On with SETTINGS_DATA=1 or data/builder/settings-data-approved.
  let dataDone = new Set();
  {
    const sd = await import('./settings-data.js');
    if (sd.settingsDataOn()) {
      const T = Date.now();
      const slog = (...m) => console.log(...m);
      if (oldMethodAllowed()) {
        try {
          const r = await sd.settingsByData(name, { only, real: true, log: slog });
          dataDone = r.handled;
          console.log(`SETTINGS PATH: page data for section(s) ${[...dataDone].map((i) => i + 1).join(', ') || 'none'} (${r.changed} change(s), ${Math.round((Date.now() - T) / 1000)}s); the editor does the rest${r.fallback.length ? ` (editor for: ${r.fallback.slice(0, 4).map((f) => `section ${f.si + 1} ${f.why}`).join('; ')})` : ''}`);
        } catch (e) {
          stopInsteadOfEditor(`page ${name}, settings`, `the page-data settings failed: ${e.message.split(String.fromCharCode(10))[0]}`);
          dataDone = new Set(); console.log(`SETTINGS PATH FALLBACK: ${e.message.split(String.fromCharCode(10))[0]}; the editor does the whole stage`);
        }
      } else {
        // RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35): the whole page up to 3 tries; then each
        // built section on its own (3 tries); a section that still fails gets its settings from the editor below (the
        // editor loop does every section that is not in dataDone).
        const parts = src.sections.filter((q) => state.sections[q.index]?.done && (!only || q.index + 1 === only)).map((q) => q.index + 1);
        const res = await wholeThenParts({
          label: `page ${name}, settings`, page: `page ${name}`, clientId: src.client, log: console.log, parts, taskOf: (n) => `the settings of section ${n}`,
          whole: () => sd.settingsByData(name, { only, real: true, log: slog }),
          one: (n) => sd.settingsByData(name, { only: n, real: true, log: slog }),
        });
        const got = res.ok ? [res.value] : res.done.map((d) => d.value);
        dataDone = new Set(got.flatMap((r) => [...(r?.handled ?? [])]));
        const changed = got.reduce((s, r) => s + (r?.changed ?? 0), 0); const fb = got.flatMap((r) => r?.fallback ?? []);
        console.log(`SETTINGS PATH: page data for section(s) ${[...dataDone].map((i) => i + 1).join(', ') || 'none'} (${changed} change(s), ${Math.round((Date.now() - T) / 1000)}s); the editor does the rest${fb.length ? ` (editor for: ${fb.slice(0, 4).map((f) => `section ${f.si + 1} ${f.why}`).join('; ')})` : ''}${res.editorParts.length ? `; EDITOR FOR ONE TASK: the settings of section(s) ${res.editorParts.map((p) => p.part).join(', ')}` : ''}`);
      }
    } else console.log('SETTINGS PATH: editor (the page-data path is off: SETTINGS_DATA=1 or data/builder/settings-data-approved turns it on)');
  }
  try {
    const page = await enterEdit(ctx, state.urlId);
    await waitEditable(page);
    for (const sec of src.sections) {
      if (!state.sections[sec.index]?.done || (only && sec.index + 1 !== only)) continue;
      const byData = dataDone.has(sec.index);
      try {
      const want = { col: sec.editor?.columnGap ?? sec.grid?.colGap, row: sec.editor?.rowGap ?? sec.grid?.rowGap };
      const has = await gapOf(page, sec.index).catch(() => null);
      if (!byData && has && want.col != null && (Math.abs(has.col - want.col) > 1 || Math.abs(has.row - want.row) > 1)) { await step('section gap', () => setSectionGap(page, sec.index, want.col, want.row), { page, label: `section ${sec.index + 1} gap` }); console.log(`section ${sec.index + 1}: custom gap ${want.col}/${want.row}`); }
      // Any text or code block that ended up empty gets its content again.
      const now = (await sectionsNow(page))[sec.index]?.blocks ?? [];
      for (const b of sec.blocks) {
        const nid = state.sections[sec.index].ids?.[b.id];
        const nb = now.find((x) => x.id === nid);
        const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
        const textDiffers = b.type === 'html' && nb && !plain(nb.text).startsWith(plain(b.html).slice(0, Math.min(60, plain(b.html).length)).trim().split(' ').slice(0, -1).join(' '));
        // Paragraph styles (small / large) must match too: they change size and line height.
        const styles = (h) => (String(h ?? '').match(/sqsrte-(small|large)/g) || []).join(',');
        const styleDiffers = b.type === 'html' && nb && styles(b.html) !== styles(nb.html);
        if (!nb || ((nb.text || (b.type === 'code' && nb.hasContent)) && !textDiffers && !styleDiffers)) continue;
        if (b.type === 'code') { await step('fill code', () => fillCode(page, nid, b.code.html.split(b.id).join(nid)), { page, label: `section ${sec.index + 1}, refilling a code block` }); console.log(`section ${sec.index + 1}: code block refilled`); }
        if (b.type === 'html') { await step('fill text', () => fillText(page, nid, savedText(b.html)), { page, label: `section ${sec.index + 1}, refilling a text block` }); console.log(`section ${sec.index + 1}: text block refilled`); }
      }
      // Alignment of every non-text block, where it differs.
      for (const b of sec.blocks) {
        if (!b.align || b.type === 'html' || b.type === 'code') continue; // code blocks have no alignment control
        const nb = now.find((x) => x.id === state.sections[sec.index].ids?.[b.id]) ?? now.find((x) => x.type === b.type && x.col[0] === b.col[0] && x.row[0] === b.row[0]);
        if (!nb) continue;
        const cur = await alignOf(page, nb.id).catch(() => null);
        if (cur && (cur.h !== b.align.h || cur.v !== b.align.v)) { await step('alignment', () => setBlockAlign(page, nb.id, b.align), { page, label: `section ${sec.index + 1}, ${b.type} alignment` }).then(() => console.log(`section ${sec.index + 1}: ${b.type} aligned ${b.align.h}/${b.align.v}`)).catch((e) => console.log(`section ${sec.index + 1}: ${b.type} alignment NOT fixed (${e.message.split(String.fromCharCode(10))[0]})`)); }
      }
      // Every other block setting that differs from the source: button style, picture Fit/Fill, transforms.
      let deep = (await previewOf(page).evaluate(readPageDeep, {}))[sec.index]?.blocks ?? [];
      // Blocks off their place can lie under other blocks ("covered everywhere", 2026-11-21): first move
      // every one of them below the content, each on free rows, then place them one by one.
      const offIds = new Set(sec.blocks.map((b) => {
        const nb = pickBlock(deep, b, state.sections[sec.index].ids);
        return nb && (nb.col[0] !== b.col[0] || nb.col[1] !== b.col[1] || nb.row[0] !== b.row[0] || (!['html', 'code', 'accordion', 'form'].includes(b.type) && nb.row[1] !== b.row[1])) ? nb.id : null;
      }).filter(Boolean));
      if (byData) offIds.clear(); // places came through the page data
      if (offIds.size > 1) {
        await setSectionRows(page, sec.index, Math.max(sec.editor?.rowCount ?? 0, ...deep.map((x) => x.row[1])) + offIds.size * 6).catch(() => {});
        await spreadOut(page, sec.index, sec.blocks.length, offIds).then(() => console.log(`section ${sec.index + 1}: ${offIds.size} block(s) moved aside before placing`)).catch((e) => console.log(`section ${sec.index + 1}: spreading out stopped early (${e.message.split(String.fromCharCode(10))[0]})`));
        deep = (await previewOf(page).evaluate(readPageDeep, {}))[sec.index]?.blocks ?? [];
      }
      // Lowest layer first, so a block placed later (on top) never covers one still to place.
      for (const b of [...sec.blocks].sort((x, y) => (Number(x.z) || 0) - (Number(y.z) || 0))) {
        const nb = pickBlock(deep, b, state.sections[sec.index].ids);
        if (!nb) continue;
        // An image block still without its picture gets it first (an empty image block will not size).
        if (/image/i.test(b.type) && b.image?.src && !/squarespace-cdn|static1/.test(nb.image?.src ?? '')) {
          await step('image picture', () => setPicture(page, nb.id, b.image, console.log), { page, retries: 1, label: `section ${sec.index + 1}, picture` })
            .then(() => console.log(`section ${sec.index + 1}: picture added`)).catch((e) => console.log(`section ${sec.index + 1}: picture NOT added (${e.message.split(String.fromCharCode(10))[0]})`));
        }
        // Wrong grid place (desktop): move and size it again (text and code may stay taller).
        const tall = b.type === 'html' || b.type === 'code';
        if (!byData && (nb.col[0] !== b.col[0] || nb.col[1] !== b.col[1] || nb.row[0] !== b.row[0] || (!tall && nb.row[1] !== b.row[1]) || (tall && nb.row[1] !== b.row[1]))) {
          try {
            const s2 = await step('place block', () => placeBlock(page, nb.id, sec.index, b.col, b.row, { tall }), { page, label: `section ${sec.index + 1}, ${b.type} back to c${b.col.join('-')} r${b.row.join('-')}` });
            console.log(`section ${sec.index + 1}: ${b.type} re-placed at c${s2.c1}-${s2.c2} r${s2.r1}-${s2.r2} (source c${b.col.join('-')} r${b.row.join('-')})`);
          } catch (e) { console.log(`section ${sec.index + 1}: ${b.type} NOT re-placed (${e.message.split(String.fromCharCode(10))[0]})`); }
        }
        if (!byData && b.type === 'html' && nb.row[1] > b.row[1] && nb.col[0] === b.col[0] && nb.row[0] === b.row[0]) {
          await resizeTo(page, nb.id, sec.index, b.col[1], b.row[1]).then((s3) => console.log(`section ${sec.index + 1}: text sized back to r${s3.r1}-${s3.r2} (plan r${b.row.join('-')}; it cannot be smaller than its text)`)).catch(() => {});
        }
        const fix = async (what, fn) => step(what, fn, { page, label: `section ${sec.index + 1}, ${b.type} ${what}` }).then(() => console.log(`section ${sec.index + 1}: ${b.type} ${what} fixed`)).catch((e) => console.log(`section ${sec.index + 1}: ${b.type} ${what} NOT fixed (${e.message.split(String.fromCharCode(10))[0]})`));
        if (b.button?.kind && nb.button?.kind && nb.button.kind !== b.button.kind) await fix('button style', () => setButtonKind(page, nb.id, b.button.kind));
        if (b.type === 'shape' && nb.shape?.name && nb.shape.name !== (b.shape?.name || 'rectangle')) await fix('shape style', () => setShapeStyle(page, nb.id, b.shape?.name || 'rectangle'));
        if (b.shape?.palette && nb.shape?.palette !== b.shape.palette && hexOf(nb.shape?.fill) !== hexOf(b.shape.fill)) await fix('shape colour', () => setShapeColour(page, nb.id, b.shape.fill, b.shape.palette));
        if (b.newsletter && nb.newsletter && ['description', 'disclaimer', 'button', 'layout', 'title', 'nameField'].some((k) => String(b.newsletter[k] ?? '') !== String(nb.newsletter[k] ?? ''))) await fix('newsletter', () => setNewsletter(page, nb.id, b.newsletter));
        if (b.video?.video?.systemDataId && !nb.video?.video?.systemDataId) await fix('video', () => setVideoFromLibrary(page, nb.id, b.video));
        if (b.image?.fit && nb.image?.fit && nb.image.fit !== b.image.fit) await fix('image fit', () => setImageFit(page, nb.id, b.image.fit));
        if (JSON.stringify(b.transform ?? null) !== JSON.stringify(nb.transform ?? null) && b.transform) await fix('transforms', () => setTransforms(page, nb.id, b.transform));
      }
      // Row count LAST: fixing blocks can grow the section again.
      if (!byData && sec.editor?.rowCount) { await step('row count', () => setSectionRows(page, sec.index, sec.editor.rowCount), { page, label: `section ${sec.index + 1} rows` }); console.log(`section ${sec.index + 1}: ${sec.editor.rowCount} rows`); }
      } catch (e) { console.log(`section ${sec.index + 1}: repair stopped early (${e.message.split(String.fromCharCode(10))[0]})`); }
      // Keep each section's fixes: save before moving on.
      await saveNow(page).then(() => console.log(`section ${sec.index + 1}: saved`)).catch((e) => console.log(`section ${sec.index + 1}: NOT saved (${e.message.split(String.fromCharCode(10))[0]})`));
    }
    await saveNow(page);
    await exitWithoutSaving(page).catch(() => {});
    console.log('saved');
  } finally {
    await tracked.closeAll();
    if (own) await own.hidden.close();
  }
}

/**
 * Moves every block of section `idx` to its own rows below the section's content, so none overlaps
 * another (used before laying a section out on the phone, where blocks start piled up). A block
 * that is still covered waits until the blocks over it have moved.
 */
async function spreadOut(page, idx, expected, only = null, { budgetMs = Number(process.env.PHONE_SPREAD_MS ?? 120000) } = {}) {
  // A TIME BUDGET (25 Nov): spreading only makes blocks easier to grab; it must never eat the stage's time.
  const t0 = Date.now();
  const blocksNow = async () => (await previewOf(page).evaluate(readPageDeep, {}))[idx]?.blocks ?? [];
  let all = await blocksNow();
  for (let w = 0; w < 15 && !all.length; w++) { await sleep(2000); all = await blocksNow(); }
  if (!all.length) throw new Error('the section shows no blocks');
  if (only) all = all.filter((b) => only.has(b.id));
  if (!all.length) return;
  const done = new Set();
  // Spreading moves with the KEYBOARD only (a drag fallback per block cost minutes); a block the keys cannot
  // move stays where it is and is placed in its own turn.
  const keys0 = MOVE.keysOnly; MOVE.keysOnly = true;
  try {
  const everything = (await blocksNow());
  let next = Math.max(...everything.map((b) => b.row[1])) + 2; // first free row below everything
  for (let pass = 0; pass < expected + 2 && done.size < all.length; pass++) {
    let moved = false;
    for (const b of all) {
      if (done.has(b.id)) continue;
      if (Date.now() - t0 > budgetMs) { console.log(`  NOTE: spreading out stopped after ${Math.round((Date.now() - t0) / 1000)}s (time budget); ${all.length - done.size} block(s) are placed where they are`); return; }
      const free = await pointIn(page, b.id).then(() => true).catch(() => false);
      if (!free) continue;
      try {
        const span = await spanOf(page, b.id);
        await moveTo(page, b.id, idx, 2, next);
        next += Math.max(1, span.r2 - span.r1) + 1;
        done.add(b.id);
        moved = true;
      } catch { /* still covered after scrolling: tried again in the next pass */ }
    }
    if (!moved) break;
  }
  if (done.size < all.length) console.log(`  NOTE: ${all.length - done.size} block(s) could not be spread out`);
  } finally { MOVE.keysOnly = keys0; }
}

/**
 * A block's content signature: the same block on two pages (or before and after a save, when ids and
 * page order can change) has the same type and content. Plain shapes and lines are interchangeable.
 */
export function signatureOf(b) {
  const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
  if (b.button) return `button|${b.button.text ?? ''}`;
  if (b.type === 'html') return `html|${plain(b.html).slice(0, 40)}`;
  // A design's code block carries its block id in its class name (kx-<id>), and that id changes when
  // the block is built: compare the class without it.
  if (b.type === 'code') { const h = b.code?.html ?? ''; return `code|${((h.match(/class="([^"]+)"/) || [])[1] ?? '').replace(/\bkx-\S+/g, 'kx')}|${plain(h.replace(/<style[\s\S]*?<\/style>/gi, '').replace(/<script[\s\S]*?<\/script>/gi, '')).slice(0, 30)}`; }
  if (/image/i.test(b.type)) return `image|${decodeURIComponent(String(b.image?.src ?? '').split('?')[0].split('/').pop() ?? '').replace(/\+/g, ' ').replace(/\.[a-z0-9]+$/i, '')}`;
  return b.type;
}

/**
 * Runs in the page: each block's DESKTOP place, read from the site's own style rules (the
 * "(min-width: 768px)" grid-area), so it can be read even while Mobile View shows the phone layout.
 * Returns { blockId: { col: [start, end], row: [start, end] } }.
 */
function desktopPlaces() {
  const out = {};
  for (const ss of document.styleSheets) {
    let rules; try { rules = ss.cssRules; } catch { continue; }
    for (const r of rules) {
      if (!r.media || !/min-width:\s*768px/.test(r.media.mediaText)) continue;
      for (const x of r.cssRules) {
        const m = (x.selectorText ?? '').match(/^\.fe-block-([\w-]+)$/);
        const g = (x.style?.gridArea ?? '').split('/').map((v) => parseInt(v, 10));
        if (m && g.length === 4 && g.every(Number.isFinite)) out[m[1]] = { row: [g[0], g[2]], col: [g[1], g[3]] };
      }
    }
  }
  return out;
}

/**
 * The page block that IS this source block: same type and same desktop start (column and row), so
 * identical blocks (plain shapes, icon code blocks, cards with the same words) are never mixed up.
 * Falls back to the content signature when the desktop place is not readable.
 */
function sameBlock(cands, b, places, zOk = false) {
  // The layer number (z) is unique in a section, shared by desktop and phone, and read live from the
  // block itself, so it is the surest identity when the page's layers are the plan's layers.
  if (zOk && b.z != null) { const byZ = cands.filter((x) => String(x.z) === String(b.z)); if (byZ.length === 1) return byZ[0]; }
  const atPlace = cands.filter((x) => places[x.id] && places[x.id].col[0] === b.col[0] && places[x.id].row[0] === b.row[0]);
  if (atPlace.length === 1) return atPlace[0];
  const pool = atPlace.length ? atPlace : cands;
  return pool.find((x) => signatureOf(x) === signatureOf(b)) ?? null;
}

/** True when this section's blocks on the page carry exactly the plan's layer numbers (z). */
function layersMatch(live, sec) {
  const a = live.map((x) => String(x.z)).sort().join(',');
  const b = sec.blocks.map((x) => String(x.z)).sort().join(',');
  return live.length > 0 && a === b && new Set(live.map((x) => x.z)).size === live.length;
}

/**
 * The MEASURED phone places of a design page, read from the plan (design.json) at the moment the phone stage
 * starts. The page's source.json is written by the desktop update only, so it can be older than the last
 * phone measurement, and earlier phone runs changed it ("the plan follows the page"): the phone stage then
 * placed blocks on places the design never had (25 Nov: 15-41% on every page). A block without a measured
 * place is marked (phoneMeasured false) and is never given an estimated place between measured ones.
 */
export function freshPhonePlan(src) {
  if (!src?.design || !src.client || !src.page) return null;
  const plan = readJson(path.join(DATA, 'clients', src.client, 'design.json'))?.plan;
  const pg = plan?.pages?.find((p) => p.slug === (src.page === 'home' ? '/' : `/${src.page}`));
  if (!pg) return null;
  const out = { measured: 0, unmeasured: 0, stale: 0 };
  for (const sec of src.sections) {
    const ps = pg.sections?.[sec.index];
    if (!ps) continue;
    const usedK = (ps.blocks ?? []).map((b, k) => ({ b, k })).filter(({ b }) => Array.isArray(b.col) && Array.isArray(b.row));
    const used = usedK.map((u) => u.b);
    // The stage's plan and the design plan should hold the SAME blocks in this section (same kinds in the same order).
    // When they do not (the design plan was measured again after the build: a stray shape left the plan, an accent bar
    // or caption joined it), each built block is paired with ITS plan block (same kind on the same desktop place, else
    // the same words, else the same kind in order when the counts agree); a built block with no plan block keeps no
    // measured phone place. Only when fewer than 60% pair is the section left alone (25 Nov: a whole section was skipped
    // because ONE stray shape was still on the page, so the fit's moves were never written and its overlap stayed).
    const kinds = (list, key) => list.map((b) => b[key] ?? b.type).join(',');
    let map = null;
    if (!sec.blocks.some((b) => !b.design) && kinds(sec.blocks, 'design') === kinds(used, 'type')) map = sec.blocks.map((_, i) => usedK[i]);
    else {
      const claimed = new Set();
      const wordsOf = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
      map = sec.blocks.map((sb) => {
        if (!sb.design) return null;
        const c = usedK.filter((u) => !claimed.has(u.k) && u.b.type === sb.design);
        const hit = c.find((u) => String(u.b.col) === String(sb.col) && String(u.b.row) === String(sb.row)) ?? (wordsOf(sb.html) ? c.find((u) => wordsOf(u.b.html) === wordsOf(sb.html)) : null) ?? null;
        if (hit) claimed.add(hit.k);
        return hit;
      });
      for (const kind of new Set(sec.blocks.map((b) => b.design).filter(Boolean))) {
        const si = sec.blocks.map((b, i) => i).filter((i) => !map[i] && sec.blocks[i].design === kind);
        const pu = usedK.filter((u) => !claimed.has(u.k) && u.b.type === kind);
        if (si.length && si.length === pu.length) si.forEach((i, j) => { map[i] = pu[j]; claimed.add(pu[j].k); });
      }
      const got = map.filter(Boolean).length;
      if (got < Math.ceil(sec.blocks.length * 0.6)) { sec.stalePlan = true; out.stale += sec.blocks.length; continue; }
      sec.partialPlan = sec.blocks.length - got; out.partial = (out.partial ?? 0) + (sec.blocks.length - got);
    }
    sec.blocks.forEach((b, i) => {
      const m = map[i];
      if (!m) { b.phoneMeasured = false; b.noPlan = true; out.unmeasured++; return; }
      const pb = m.b; b.planK = m.k;
      // The plan's CURRENT desktop place too (blocks are told apart by it).
      b.col = [...pb.col]; b.row = [...pb.row];
      if (pb.phoneExact?.col && pb.phoneExact?.row) { b.phone = { col: [...pb.phoneExact.col], row: [...pb.phoneExact.row] }; b.phoneMeasured = true; out.measured++; } else { b.phoneMeasured = false; out.unmeasured++; }
    });
    if (ps.phoneRows) sec.phone = { grid: { columns: 10, rows: ps.phoneRows }, spaceRows: 0 };
  }
  return out;
}

/**
 * PHONE LAYOUT, NATIVE AND FAST (25 Nov pilot; design pages). In Mobile View every block is put on its measured
 * phone place with the editor's own arrow keys (builder.js fastPlace: select by focus, every key confirmed on
 * the grid), section by section: place, check, phone Row Count, save. No spreading out, no moving aside, no
 * mouse drag: the keys do not care what covers a block. The blocks stay native: the client can still rearrange
 * them in Mobile View. Every step has a time limit and a log line with its duration; a block that cannot be
 * placed is reported and the rest goes on; a section that must not be saved is left unsaved, the editor is
 * opened again and the next section goes on.
 */
async function phoneFast(name, { only = null } = {}) {
  const log0 = console.log;
  console.log = (...m) => log0(new Date().toTimeString().slice(0, 8), ...m);
  const NL = String.fromCharCode(10);
  const first = (e) => String(e?.message ?? e).split(NL)[0];
  const secsSince = (t) => Math.round((Date.now() - t) / 100) / 10;
  const T0 = Date.now();
  const PAGE_MS = Number(process.env.PHONE_PAGE_MS ?? 1200000); // 20 minutes for the whole page
  const BLOCK_MS = Number(process.env.PHONE_BLOCK_MS ?? 90000); // one block
  const src = readJson(path.join(dirOf(name), 'source.json'));
  const state = readJson(path.join(dirOf(name), 'state.json'));
  const stats = { blocks: 0, placed: 0, already: 0, failed: 0, unmeasured: 0, steps: 0, saved: 0, unsaved: 0 };
  console.log(`PHONE LAYOUT (native, keyboard): ${name}`);
  const fresh = freshPhonePlan(src);
  if (fresh) console.log(`  phone places from the plan: ${fresh.measured} measured, ${fresh.unmeasured} without a measured place${fresh.stale ? `, ${fresh.stale} block(s) in section(s) whose page plan is older than the design plan` : ''}`);
  const own = await practiceBrowser();
  const tracked = trackedContext(own.ctx);
  const ctx = tracked.proxy;
  try { startRun('copy-phone', PRACTICE, { name }); } catch (e) { await own.hidden.close().catch(() => {}); console.log = log0; throw e; }
  let result = 'stopped';
  let page = null;
  const phoneWidth = () => previewOf(page).evaluate(() => innerWidth).catch(() => 9999);
  const phoneOk = async () => {
    if ((await phoneWidth()) <= 600) return;
    for (let k = 0; k < 4 && (await phoneWidth()) > 600; k++) {
      await page.locator('[data-test="mobile-device-view-button"]').click({ timeout: 15000 }).catch(() => {});
      for (let w = 0; w < 24 && (await phoneWidth()) > 600; w++) await sleep(250);
    }
    if ((await phoneWidth()) > 600) throw new Error('Mobile View did not open (the preview is still desktop-width); nothing is moved');
    await sleep(1500); // the editor redraws the page for the phone
  };
  const open = async () => {
    const t = Date.now();
    page = await enterEdit(ctx, state.urlId);
    await waitEditable(page);
    await phoneOk();
    console.log(`  editor open in Mobile View (${secsSince(t)}s)`);
  };
  // A step with a hard time limit; a placement given up is cancelled (MOVE.gen) and waited for, so it never
  // keeps pressing keys while the next block is placed.
  const limited = async (ms, what, p) => {
    let t; let late = false;
    try { return await Promise.race([p, new Promise((_, no) => { t = setTimeout(() => { late = true; no(new Error(`${what} took more than ${Math.round(ms / 1000)}s (time limit)`)); }, ms); })]); }
    catch (e) { if (late) { MOVE.gen++; await Promise.race([p.catch(() => {}), sleep(15000)]); } throw e; }
    finally { clearTimeout(t); }
  };
  const words = (b) => String(b.button?.text ?? b.html ?? b.code?.html ?? b.image?.src ?? '').replace(/<style[\s\S]*?<\/style>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/local:\/\/[a-z0-9]+-/i, '').replace(/\s+/g, ' ').trim().slice(0, 28);
  const label = (b) => `${b.design ?? b.type}${words(b) ? ` "${words(b)}"` : ''}`;
  const holdsWords = (b) => /^(html|code|form|accordion|newsletter)$/.test(b.type); // may stay taller: its content needs the rows
  const onPlace = (x, b, exactEnd = true) => x && String(x.col) === String(b.phone.col) && x.row[0] === b.phone.row[0] && (x.row[1] === b.phone.row[1] || (!exactEnd && holdsWords(b) && x.row[1] > b.phone.row[1]));
  const sectionPhone = async (sec) => {
    const n = sec.index + 1; const t1 = Date.now();
    await phoneOk();
    const read = async () => (await previewOf(page).evaluate(readPageDeep, { full: true }).catch(() => []))[sec.index]?.blocks ?? [];
    let live = [];
    for (let w = 0; w < 10 && !live.length; w++) { live = await read(); if (!live.length) await sleep(1500); }
    if (!live.length) throw new Error('the section shows no blocks');
    const desktopBefore = await previewOf(page).evaluate(desktopPlaces).catch(() => ({}));
    const countBefore = live.length;
    // Which page block is which plan block: layer number when the layers are the plan's, else the desktop place,
    // else the content; a block of a kind that occurs once needs no more.
    const zOk = layersMatch(live, sec);
    const taken = new Set(); const pairs = []; const lost = [];
    const want = sec.blocks.filter((b) => b.phone && !b.noPlan); // a built block the design plan no longer has (a stray) is left where it is: the desktop update removes it
    for (const b of want) {
      const hit = sameBlock(live.filter((x) => !taken.has(x.id) && x.type === b.type), b, desktopBefore, zOk);
      if (hit) { taken.add(hit.id); pairs.push({ b, id: hit.id }); } else lost.push(b);
    }
    for (const b of lost) {
      const cands = live.filter((x) => !taken.has(x.id) && x.type === b.type);
      const hit = cands.length === 1 ? cands[0] : null;
      if (hit) { taken.add(hit.id); pairs.push({ b, id: hit.id }); } else { stats.failed++; console.log(`  NOT FOUND on the page: ${label(b)} (${cands.length} candidate(s) of its kind); not placed`); }
    }
    // Retain the saved position of blocks with no measured match. These need visual review.
    const measured = pairs.filter((p) => p.b.phoneMeasured !== false);
    for (const p of pairs.filter((q) => q.b.phoneMeasured === false)) {
      stats.unmeasured++;
      console.log(`  NO MEASURED PHONE PLACE: ${label(p.b)} retains its saved position for visual review`);
    }
    const order = measured.sort((p, q) => p.b.phone.row[0] - q.b.phone.row[0] || p.b.phone.col[0] - q.b.phone.col[0]);
    const todo = order.filter((p) => !onPlace(live.find((x) => x.id === p.id), p.b));
    stats.already += order.length - todo.length;
    console.log(`Section ${n}: ${order.length} block(s), ${todo.length} to move (identified by ${zOk ? 'layer number' : 'desktop place'}), ${sec.phone?.grid?.rows ?? '?'} phone rows planned`);
    const place = async (p, again = false) => {
      const { b, id } = p; const t = Date.now();
      if (Date.now() - T0 > PAGE_MS) { console.log(`  NOT PLACED (the page's ${Math.round(PAGE_MS / 60000)}-minute budget is used): ${label(b)}`); return false; }
      try {
        await phoneOk();
        const s = await limited(BLOCK_MS + 20000, `placing ${label(b)}`, fastPlace(page, id, b.phone.col, b.phone.row, { atLeast: holdsWords(b), budgetMs: BLOCK_MS }));
        stats.steps += s.steps;
        const at = `c${s.c1}-${s.c2} r${s.r1}-${s.r2}`;
        if (s.ok) { console.log(`  ${again ? 'again: ' : ''}${label(b)} -> ${at}${s.r2 !== b.phone.row[1] ? ` (planned to r${b.phone.row[1]}: its content needs the rows)` : ''} (${s.steps} keys, ${secsSince(t)}s)`); return true; }
        console.log(`  NOT ON ITS PLACE${again ? ' (second try)' : ''}: ${label(b)} is at ${at}, planned c${b.phone.col.join('-')} r${b.phone.row.join('-')} (${s.steps} keys, ${secsSince(t)}s)`);
        return false;
      } catch (e) {
        await page.keyboard.press('Escape').catch(() => {});
        console.log(`  NOT PLACED${again ? ' (second try)' : ''}: ${label(b)}: ${first(e)} (${secsSince(t)}s)`);
        return false;
      }
    };
    for (const p of todo) { checkStop(); await place(p); }
    // Check: every block read again from the page; the wrong ones get ONE more try.
    live = await read();
    let wrong = order.filter((p) => !onPlace(live.find((x) => x.id === p.id), p.b, false));
    if (wrong.length) {
      console.log(`  check: ${wrong.length} block(s) not on their phone place; one more try each`);
      for (const p of wrong) await place(p, true);
      live = await read();
      wrong = order.filter((p) => !onPlace(live.find((x) => x.id === p.id), p.b, false));
    }
    stats.placed += order.length - wrong.length; stats.failed += wrong.length;
    for (const p of wrong) { const x = live.find((y) => y.id === p.id); console.log(`  PROBLEM: ${label(p.b)} stays at ${x ? `c${x.col.join('-')} r${x.row.join('-')}` : 'an unknown place'} (planned c${p.b.phone.col.join('-')} r${p.b.phone.row.join('-')})`); }
    // Phone Row Count: the planned rows, or the rows the lowest block needs.
    const need = Math.max(...live.map((x) => x.row[1] - 1));
    const rows = Math.max(sec.phone?.grid?.rows ?? 0, need);
    if (rows > 0) {
      const t = Date.now();
      const got = await limited(60000, `the phone Row Count of section ${n}`, setPhoneRows(page, sec.index, rows)).catch(async (e) => { console.log(`  NOTE: phone rows not set (${first(e)}) (${secsSince(t)}s)`); await page.keyboard.press('Escape').catch(() => {}); return null; });
      if (got != null) console.log(`  phone rows ${got}${got !== rows ? ` (wanted ${rows})` : ''}${rows !== (sec.phone?.grid?.rows ?? rows) ? ` (planned ${sec.phone.grid.rows}: the lowest block ends on row ${need})` : ''} (${secsSince(t)}s)`);
    }
    // Never save a section whose DESKTOP layout changed, or that lost a block.
    await phoneOk();
    const desktopAfter = await previewOf(page).evaluate(desktopPlaces).catch(() => ({}));
    const moved = Object.keys(desktopBefore).filter((id) => desktopAfter[id] && JSON.stringify(desktopAfter[id]) !== JSON.stringify(desktopBefore[id]));
    if (moved.length) throw new Error(`the phone step changed ${moved.length} DESKTOP block(s)`);
    const countAfter = (await read()).length;
    if (countAfter < countBefore) throw new Error(`${countBefore - countAfter} block(s) were lost (${countBefore} -> ${countAfter})`);
    const ts = Date.now();
    await step('save', () => saveNow(page), { page, retries: 1, label: `saving the phone layout of section ${n}` });
    stats.saved++;
    console.log(`  saved (${secsSince(ts)}s); section ${n} took ${secsSince(t1)}s`);
  };
  try {
    await open();
    for (const sec of src.sections) {
      if (!state.sections[sec.index]?.done || (only && sec.index + 1 !== only)) continue;
      checkStop();
      stats.blocks += sec.blocks.filter((b) => b.phone).length;
      if (sec.stalePlan) { const left = sec.blocks.filter((b) => b.phone).length; stats.failed += left; console.log(`Section ${sec.index + 1}: NOT DONE: its page plan holds other blocks than the design plan (the desktop update must run first); ${left} block(s) stay where they are`); continue; }
      if (Date.now() - T0 > PAGE_MS) { const left = sec.blocks.filter((b) => b.phone).length; stats.failed += left; console.log(`Section ${sec.index + 1}: NOT DONE: the page's ${Math.round(PAGE_MS / 60000)}-minute budget is used; ${left} block(s) stay where they are`); continue; }
      try { await sectionPhone(sec); } catch (e) {
        if (/stopped by the owner|refused to save|Couldn.t Save/i.test(String(e?.message ?? e) + String(e?.cause?.message ?? ""))) throw e;
        stats.unsaved++;
        console.log(`  SECTION ${sec.index + 1} NOT SAVED: ${first(e)}; the editor is left without saving and opened again for the next section`);
        await exitWithoutSaving(page).catch(() => {});
        await page.close().catch(() => {});
        await open();
      }
    }
    await exitWithoutSaving(page).catch(() => {});
    result = stats.failed || stats.unsaved ? 'problems' : 'done';
    console.log(`PHONE LAYOUT ${result === 'done' ? 'DONE' : 'DONE WITH PROBLEMS'}: ${stats.placed} of ${stats.blocks} block(s) on their phone place (${stats.already} were already there), ${stats.failed} not placed, ${stats.unmeasured} without a measured place, ${stats.saved} section(s) saved, ${stats.unsaved} not saved; ${stats.steps} keys; ${Math.round((Date.now() - T0) / 1000)}s`);
    if (result !== 'done') process.exitCode = 1;
  } finally {
    console.log = log0;
    endRun(result);
    await tracked.closeAll();
    await own.hidden.close();
  }
}

/**
 * Phone layout: in Mobile View every block is moved and sized onto its source phone place (10 columns),
 * section by section, then the phone row count is set and the page saved. Blocks are matched to the
 * source on the desktop layout first (type + desktop grid start), so ids do not matter.
 */
export async function phone(name, { only = null, shared = null } = {}) {
  // DESIGN PAGES take the fast native path (25 Nov pilot: keyboard only, every key confirmed, measured phone places
  // read fresh from the plan). The older drag-and-spread path below is for the footer mode (shared) only: the PHONE_OLD
  // switch is removed (W3b G1, 3 Dec 2026).
  const phoneOld = false;
  if (!shared && !phoneOld && readJson(path.join(dirOf(name), 'source.json'))?.design) {
    // FIRST CHOICE: the page's own mobile layout written through the editor's save call (phone-layout-data.js:
    // seconds for a page, exact, read back and compared). The keyboard in Mobile View is the fallback when that
    // call fails (PHONE_KEYS=1 uses the keyboard straight away). NOT ON until the owner has seen it on a test copy:
    // only with PHONE_DATA=1, or once data/builder/phone-data-approved exists.
    if (fastOn('phone')) {
      const log0 = console.log; const log = (...m) => log0(new Date().toTimeString().slice(0, 8), ...m);
      // PRIMARY (owner, 25 Nov: "the page-data method is the main feature; whenever there is an issue we can move to the
      // first one"): the page data + the closed-loop fit against the real page at 390 (phone-layout-fit.js). The
      // keyboard in Mobile View takes over on ANY issue: a refused save, a read-back difference (the backup was put
      // back), a changed address or data format (the run throws: the whole page or section), blocks NOT FOUND (their
      // sections), words still on other words after the fit's last round (their sections). Which path ran and why is
      // logged.
      // RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35): the page data is tried up to 3 times (each
      // try reads the page document again); a section it still cannot do gets the keyboard in Mobile View for THAT
      // section only, logged as "EDITOR FOR ONE TASK" and put on the card. Never the whole page by the editor.
      if (!oldMethodAllowed()) {
        const srcNow = readJson(path.join(dirOf(name), 'source.json'));
        const cid = srcNow?.client ?? null;
        const leftOf = (r) => [...new Set([...(r?.notFoundIn ?? []), ...(r?.overlapIn ?? [])])].sort((p, q) => p - q);
        const whyOf = (r) => `${r.notFoundIn?.length ? `blocks NOT FOUND in section(s) ${r.notFoundIn.join(', ')}` : ''}${r.notFoundIn?.length && r.overlapIn?.length ? '; ' : ''}${r.overlapIn?.length ? `words still on other words after the fit in section(s) ${r.overlapIn.join(', ')}` : ''}`;
        if (only) {
          log(`PHONE PATH: page data (phone-layout-data.js), section ${only}`);
          const { phoneByData } = await import('./phone-layout-data.js');
          const r = await retryPageData(`page ${name}, phone layout of section ${only}`, () => phoneByData(name, { only, log }), { log, accept: (d) => (d?.notFound ? `${d.notFound} block(s) NOT FOUND in the page document` : null) });
          if (r.ok) return r.value;
          editorForOneTask(`page ${name}`, `the phone layout of section ${only}`, r.why, { clientId: cid, log });
          return phoneFast(name, { only });
        }
        log('PHONE PATH: page data (phone-layout-data.js) + closed-loop fit at 390 (phone-layout-fit.js)');
        const { phoneFit } = await import('./phone-layout-fit.js');
        // the whole page: tried again only when it fails outright; sections with faults left get their own tries below
        const w = await retryPageData(`page ${name}, phone layout`, () => phoneFit(name, { rounds: 5, log }), { log });
        if (w.ok && !leftOf(w.value).length) { log(`PHONE PATH DONE: page data + fit, ${w.value.rounds} round(s), no faults left`); return w.value; }
        const todo = w.ok ? leftOf(w.value) : (srcNow?.sections ?? []).map((q) => q.index + 1);
        if (w.ok) log(`PHONE PATH: ${whyOf(w.value)}; each of these sections is tried on its own`);
        let res = w.ok ? w.value : null;
        for (const n of todo) {
          const r = await retryPageData(`page ${name}, phone layout of section ${n}`, () => phoneFit(name, { rounds: 5, only: n, log }), {
            log, tries: w.ok ? PAGE_DATA_TRIES - 1 : PAGE_DATA_TRIES, // the whole run was this section's first try
            accept: (x) => (leftOf(x).includes(n) ? whyOf(x) : null),
          });
          if (r.ok) { res = r.value; continue; }
          editorForOneTask(`page ${name}`, `the phone layout of section ${n}`, r.why, { clientId: cid, log });
          res = await phoneFast(name, { only: n });
        }
        return res;
      }
      let fallback = null;
      try {
        if (only) {
          log(`PHONE PATH: page data (phone-layout-data.js), section ${only}`);
          const { phoneByData } = await import('./phone-layout-data.js');
          const done = await phoneByData(name, { only, log });
          if (!done.notFound) return done;
          fallback = { why: `${done.notFound} block(s) NOT FOUND in the page document`, sections: [only] };
        } else {
          log('PHONE PATH: page data (phone-layout-data.js) + closed-loop fit at 390 (phone-layout-fit.js)');
          const { phoneFit } = await import('./phone-layout-fit.js');
          const r = await phoneFit(name, { rounds: 5, log });
          const left = [...new Set([...(r.notFoundIn ?? []), ...(r.overlapIn ?? [])])].sort((p, q) => p - q);
          if (!left.length) { log(`PHONE PATH DONE: page data + fit, ${r.rounds} round(s), no faults left`); return r; }
          fallback = { why: `${r.notFoundIn?.length ? `blocks NOT FOUND in section(s) ${r.notFoundIn.join(', ')}` : ''}${r.notFoundIn?.length && r.overlapIn?.length ? '; ' : ''}${r.overlapIn?.length ? `words still on other words after the fit in section(s) ${r.overlapIn.join(', ')}` : ''}`, sections: left };
        }
      } catch (e) { fallback = { why: `the page-data path failed: ${String(e?.message ?? e).split(String.fromCharCode(10))[0]}`, sections: only ? [only] : null }; }
      // LATEST METHOD ONLY (owner, 28 Nov 2026): no keyboard-in-Mobile-View fallback; the run stops and says where and why.
      stopInsteadOfEditor(`page ${name}, phone layout, ${fallback.sections ? `section(s) ${fallback.sections.join(', ')}` : 'the whole page'}`, fallback.why, log);
      log(`PHONE PATH FALLBACK: the keyboard in Mobile View (editor method) for ${fallback.sections ? `section(s) ${fallback.sections.join(', ')}` : 'the whole page'}, because ${fallback.why}`);
      if (!fallback.sections) return phoneFast(name, { only });
      let res = null;
      for (const n of fallback.sections) res = await phoneFast(name, { only: n });
      return res;
    }
    return phoneFast(name, { only });
  }
  // Every line of the phone stage carries its time (25 Nov: a stall of 40 minutes could not be located in the log).
  const log0 = console.log;
  if (!shared) console.log = (...m) => log0(new Date().toTimeString().slice(0, 8), ...m);
  const src = readJson(path.join(dirOf(name), 'source.json'));
  const state = readJson(path.join(dirOf(name), 'state.json'));
  const own = shared ? null : await practiceBrowser();
  const tracked = trackedContext((shared ?? own).ctx);
  const ctx = tracked.proxy;
  if (!shared) { try { startRun('copy-phone', PRACTICE, { name }); } catch (e) { await own?.hidden.close().catch(() => {}); throw e; } }
  let result = 'stopped';
  try {
    const page = await enterEdit(ctx, state.urlId);
    await waitEditable(page);
    // Blocks are found by their content signature at the moment they are moved (ids and page order
    // can change when the page is saved).
    // 2. Mobile View.
    // Mobile View, confirmed: the preview must really be phone-width before anything is moved
    // (otherwise every "phone" move would change the DESKTOP layout).
    const phoneWidth = () => previewOf(page).evaluate(() => innerWidth).catch(() => 9999);
    for (let k = 0; k < 4 && (await phoneWidth()) > 600; k++) {
      await page.locator('[data-test="mobile-device-view-button"]').click({ timeout: 15000 }).catch(() => {});
      await sleep(5000);
    }
    if ((await phoneWidth()) > 600) throw new Error('Mobile View did not open (the preview is still desktop-width); nothing was moved');
    const phoneOk = async () => {
      if ((await phoneWidth()) <= 600) return;
      console.log('  Mobile View had switched back to desktop: opening it again before moving anything');
      for (let k = 0; k < 3 && (await phoneWidth()) > 600; k++) { await page.locator('[data-test="mobile-device-view-button"]').click({ timeout: 15000 }).catch(() => {}); await sleep(4000); }
      if ((await phoneWidth()) > 600) throw new Error('Mobile View switched back to desktop and could not be opened again; stopped so no desktop block is moved');
    };
    // FAIL FAST (25 Nov: the phone stage crawled in one section until its 40-minute limit killed it, nothing
    // saved, no line logged for 40 min). Every move has a time limit; a section that has used its budget, or a
    // page past its own, places the rest with the keyboard only (seconds per block, no drag fallback).
    const STEP_MS = Number(process.env.PHONE_STEP_MS ?? 75000);
    const SECTION_MS = Number(process.env.PHONE_SECTION_MS ?? 420000);
    const PAGE_MS = Number(process.env.PHONE_PAGE_MS ?? 1500000);
    const pageT0 = Date.now(); let secT0 = Date.now();
    const hurry = () => { const on = Date.now() - secT0 > SECTION_MS || Date.now() - pageT0 > PAGE_MS; if (on && !MOVE.keysOnly) console.log(`  NOTE: time budget used (section ${Math.round((Date.now() - secT0) / 1000)}s, page ${Math.round((Date.now() - pageT0) / 1000)}s): the rest of this section is placed with the keyboard only`); MOVE.keysOnly = on; };
    // On the time limit the move is CANCELLED (MOVE.gen: it stops at its next round) and awaited (max 30s), so it
    // never keeps dragging in the background while the next block is placed.
    const limited = async (what, p) => {
      let t; let late = false;
      try { return await Promise.race([p, new Promise((_, no) => { t = setTimeout(() => { late = true; no(new Error(`${what} took more than ${Math.round(STEP_MS / 1000)}s: skipped (time limit)`)); }, STEP_MS); })]); }
      catch (e) { if (late) { MOVE.gen++; MOVE.keysOnly = true; await Promise.race([p.catch(() => {}), sleep(30000)]); } throw e; }
      finally { clearTimeout(t); }
    };
    const unstick = async () => { await page.mouse.up().catch(() => {}); await page.keyboard.press('Escape').catch(() => {}); await page.keyboard.press('Escape').catch(() => {}); };
    const phonePlace = async (...a) => { hurry(); await phoneOk(); return limited(`placing a block (${a[1]})`, placeBlock(...a)).catch(async (e) => { if (/time limit/.test(e.message)) { await unstick(); MOVE.keysOnly = true; } throw e; }); };
    const phoneMove = async (...a) => { hurry(); await phoneOk(); return limited(`moving a block (${a[1]})`, moveTo(...a)).catch(async (e) => { if (/time limit/.test(e.message)) { await unstick(); MOVE.keysOnly = true; } throw e; }); };
    let desktopChanged = 0;
    await waitEditable(page);
    for (const sec of src.sections) {
      if (!state.sections[sec.index]?.done || (only && sec.index + 1 !== only)) continue;
      checkStop();
      secT0 = Date.now(); MOVE.keysOnly = Date.now() - pageT0 > PAGE_MS;
      console.log(`Section ${sec.index + 1}: phone layout`);
      await phoneOk();
      const desktopBefore = await previewOf(page).evaluate(desktopPlaces).catch(() => ({}));
      const countBefore = (await previewOf(page).evaluate(readPageDeep, {}).catch(() => []))[sec.index]?.blocks?.length ?? 0;
      // 1. Spread out: blocks piled on top of each other cannot be grabbed, so every block is first
      // moved to its own free rows below the content (top-most first; each move uncovers the next).
      // Which blocks are not yet on their phone place (found by content)?
      const current = (await previewOf(page).evaluate(readPageDeep, { full: true }).catch(() => []))[sec.index]?.blocks ?? [];
      const places = await previewOf(page).evaluate(desktopPlaces).catch(() => ({}));
      const taken = new Set(); const off = new Set();
      for (const b of sec.blocks.filter((x) => x.phone)) {
        const hit = sameBlock(current.filter((x) => !taken.has(x.id) && x.type === b.type), b, places, layersMatch(current, sec));
        if (!hit) continue;
        taken.add(hit.id);
        const tall = b.type === 'code'; // text gets its exact phone rows (a taller text block covers what follows)
        if (hit.col[0] !== b.phone.col[0] || hit.col[1] !== b.phone.col[1] || hit.row[0] !== b.phone.row[0] || (!tall && hit.row[1] !== b.phone.row[1])) off.add(hit.id);
      }
      console.log(`  ${off.size} block(s) to move`);
      if (off.size) await phoneOk().then(() => (MOVE.keysOnly ? null : spreadOut(page, sec.index, sec.blocks.length, off))).catch((e) => console.log(`  NOTE: spreading the blocks out stopped early (${e.message.split(String.fromCharCode(10))[0]})`));
      // 2. Phone Transforms (Mobile View keeps its own: e.g. a divider rotated on desktop is flat on the
      // phone). Set while the blocks are spread out and easy to grab.
      for (const b of sec.blocks.filter((x) => x.phoneTransform)) {
        const all = (await previewOf(page).evaluate(readPageDeep, { full: true }).catch(() => []))[sec.index]?.blocks ?? [];
        const cands = all.filter((x) => x.type === b.type && signatureOf(x) === signatureOf(b) && JSON.stringify(x.phoneTransform ?? null) !== JSON.stringify(b.phoneTransform));
        if (!cands.length) continue;
        await step('phone transforms', () => setTransforms(page, cands[0].id, b.phoneTransform), { page, label: `section ${sec.index + 1}, ${b.type} phone transforms ${JSON.stringify(b.phoneTransform)}` })
          .then(() => console.log(`  ${b.type}: phone transforms ${JSON.stringify(b.phoneTransform)}`)).catch((e) => console.log(`  NOTE: phone transforms not set (${e.message.split(String.fromCharCode(10))[0]})`));
      }
      // Spare rows at the bottom while placing (a block moved near the bottom must fit); the phone row
      // count set at the end removes them again. Only ever adds rows.
      if (sec.phone?.grid?.rows) {
        const haveRows = await previewOf(page).evaluate((i) => getComputedStyle([...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i].querySelector('.fluid-engine')).gridTemplateRows.split(' ').length, sec.index).catch(() => 0);
        if (haveRows && haveRows < sec.phone.grid.rows + 6) await setSectionRows(page, sec.index, sec.phone.grid.rows + 6).catch(() => {});
      }
      const usedIds = new Set();
      const target = new Map(); // page block id -> the plan block it was matched to
      const order = [...sec.blocks].filter((b) => b.phone).sort((x, y) => (Number(x.z) || 0) - (Number(y.z) || 0));
      // Blocks covered by another (not yet moved) block are tried again after the others have moved.
      let todo = order;
      const asides = new Set(); // blocks moved out of the way, put back at the end
      let asideRow = null; // each moved-aside block gets its own rows (they must not cover each other)
      for (let round = 1; round <= 3 && todo.length; round++) {
        const later = [];
        for (const b of todo) {
          // After a save the editor redraws the page: wait until this section's blocks are back.
          let all = [];
          for (let w = 0; w < 15; w++) {
            all = (await previewOf(page).evaluate(readPageDeep, { full: true }).catch(() => []))[sec.index]?.blocks ?? [];
            if (all.length) break;
            await sleep(2000);
          }
          const now = all.filter((x) => x.type === b.type && !usedIds.has(x.id));
          if (process.env.DEBUG_COPY) console.log(`  debug: section ${sec.index + 1} has ${all.length} blocks (${all.map((x) => x.type).join(',')}); ${now.length} ${b.type} not used yet; used ${[...usedIds].length}`);
          const want = signatureOf(b);
          // Exact signature first; else the block whose first words agree most; else the only one left.
          const words = (sig) => sig.toLowerCase().replace(/[^a-z0-9|]+/g, ' ').split(/[\s|]+/).filter(Boolean);
          const score = (x) => { const a = words(signatureOf(x)); const w = words(want); let n = 0; while (n < a.length && n < w.length && a[n] === w[n]) n++; return n; };
          const best = [...now].sort((x, y) => score(y) - score(x))[0];
          // Block ids can change when the page saves: read the desktop places again each time.
          const placesNow = await previewOf(page).evaluate(desktopPlaces).catch(() => ({}));
          const hit = sameBlock(now, b, placesNow, layersMatch(all, sec))
            ?? now.find((x) => signatureOf(x) === want)
            ?? (best && score(best) >= 3 ? best : null)
            ?? (now.length === 1 || !/^(html|button|code)\|/.test(want) ? now[0] : null);
          const id = hit?.id;
          if (!id) { console.log(`  NOTE: section ${sec.index + 1}, ${b.type}: not found on the page (${want})`); continue; }
          target.set(id, b); // remembered: a block moved aside later goes back to THIS place
          const where = `section ${sec.index + 1}, ${b.type} -> phone c${b.phone.col.join('-')} r${b.phone.row.join('-')}`;
          try {
            const s = await step('phone place', () => phonePlace(page, id, sec.index, b.phone.col, b.phone.row, { tall: b.type === 'code', lastLine: 11 }), { page, retries: 0, label: `${where}, placing and sizing it` });
            console.log(`  ${b.type} -> phone c${s.c1}-${s.c2} r${s.r1}-${s.r2}`);
            usedIds.add(id); // done: not matched again
          } catch (e) {
            // Covered by a block that belongs ON TOP of it (placed later, lowest layer first): move the
            // covering block out of the way (below the content), place this one, and the other is
            // placed in its own turn.
            // Bring the covered block on screen first, then see which block is on top at several points.
            if (/covered/.test(e.message)) await wheelIntoView(page, (i) => { const el = document.querySelector(`.fe-block-${i}`); if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }, id).catch(() => {});
            const cover = /covered/.test(e.message) ? await previewOf(page).evaluate((i) => {
              const el = document.querySelector(`.fe-block-${i}`); if (!el) return null;
              const r = el.getBoundingClientRect();
              const votes = {};
              for (const fy of [0.5, 0.25, 0.75]) for (const fx of [0.5, 0.2, 0.8]) {
                const y = Math.max(5, Math.min(innerHeight - 5, r.top + r.height * fy));
                const hit = document.elementFromPoint(r.left + r.width * fx, y)?.closest('.fe-block');
                if (hit && hit !== el) { const k = ([...hit.classList].find((c) => /^fe-block-./.test(c)) || '').replace('fe-block-', ''); votes[k] = (votes[k] ?? 0) + 1; }
              }
              return Object.entries(votes).sort((a, b) => b[1] - a[1])[0]?.[0] ?? null;
            }, id).catch(() => null) : null;
            if (cover && round < 3) {
              const rows = await previewOf(page).evaluate((i) => getComputedStyle([...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[i].querySelector('.fluid-engine')).gridTemplateRows.split(' ').length, sec.index);
              if (asideRow == null || asideRow < rows + 2) asideRow = rows + 2;
              const coverSpan = await spanOf(page, cover).catch(() => ({ r1: 0, r2: 2 }));
              await phoneMove(page, cover, sec.index, 2, asideRow).catch(() => {});
              asideRow += Math.max(1, coverSpan.r2 - coverSpan.r1) + 2;
              asides.add(cover);
              console.log(`  ${b.type}: covered by another block; moved that one aside, trying again`);
              // Several blocks can lie on top of it: keep moving the one on top aside (up to 4) until it is free.
              for (let tries = 1; tries <= 4; tries++) {
                try {
                  const s = await phonePlace(page, id, sec.index, b.phone.col, b.phone.row, { tall: b.type === 'code', lastLine: 11 });
                  console.log(`  ${b.type} -> phone c${s.c1}-${s.c2} r${s.r1}-${s.r2}`);
                  usedIds.add(id);
                  break;
                } catch (e2) {
                  if (!/covered/.test(e2.message) || tries === 4) { console.log(`  NOTE: ${where}: ${e2.message.split(String.fromCharCode(10))[0]}`); break; }
                  await wheelIntoView(page, (i) => { const el = document.querySelector(`.fe-block-${i}`); if (!el) return null; const r = el.getBoundingClientRect(); return { top: r.top, bottom: r.bottom }; }, id).catch(() => {});
                  const next = await previewOf(page).evaluate((i) => {
                    const el = document.querySelector(`.fe-block-${i}`); if (!el) return null;
                    const r = el.getBoundingClientRect(); const votes = {};
                    for (const fy of [0.5, 0.25, 0.75]) for (const fx of [0.5, 0.2, 0.8]) { const hit = document.elementFromPoint(r.left + r.width * fx, Math.max(5, Math.min(innerHeight - 5, r.top + r.height * fy)))?.closest('.fe-block'); if (hit && hit !== el) { const k = ([...hit.classList].find((c) => /^fe-block-./.test(c)) || '').replace('fe-block-', ''); votes[k] = (votes[k] ?? 0) + 1; } }
                    return Object.entries(votes).sort((a, c) => c[1] - a[1])[0]?.[0] ?? null;
                  }, id).catch(() => null);
                  if (!next) { console.log(`  NOTE: ${where}: still covered, and the block on top could not be found`); break; }
                  const sp2 = await spanOf(page, next).catch(() => ({ r1: 0, r2: 2 }));
                  await phoneMove(page, next, sec.index, 2, asideRow).catch(() => {});
                  asideRow += Math.max(1, sp2.r2 - sp2.r1) + 2;
                  asides.add(next);
                  console.log(`  ${b.type}: another block on top; moved that one aside too`);
                }
              }
            } else if (/covered/.test(e.message) && round < 3) { later.push(b); console.log(`  ${b.type}: covered by another block, trying again after the others`); }
            else console.log(`  NOTE: ${where}: ${e.message.split(String.fromCharCode(10))[0]}`);
          }
        }
        todo = later;
      }
      // Every block moved aside goes back to its own phone place: the plan block it was matched to when
      // it was placed (remembered by id). Only a block never matched is looked up, by its DESKTOP place
      // first, else by content, and never onto a plan block another page block already has (identical
      // plain shapes once all went back onto card 1 and left the other cards without a background).
      const placesNow = await previewOf(page).evaluate(desktopPlaces).catch(() => ({}));
      const claimed = new Set(target.values());
      for (const aid of asides) {
        const all = (await previewOf(page).evaluate(readPageDeep, { full: true }).catch(() => []))[sec.index]?.blocks ?? [];
        const blk = all.find((x) => x.id === aid);
        const dp = placesNow[aid];
        const free = (x) => x.phone && blk && x.type === blk.type && !claimed.has(x);
        const srcb = target.get(aid) ?? (blk && ((dp && sec.blocks.find((x) => free(x) && x.col[0] === dp.col[0] && x.row[0] === dp.row[0]))
          ?? sec.blocks.find((x) => free(x) && signatureOf(x) === signatureOf(blk))));
        if (!srcb) { console.log(`  NOTE: a moved-aside ${blk?.type ?? 'block'} could not be matched to its plan place; left below the content`); continue; }
        claimed.add(srcb);
        if (blk && blk.col.join() === srcb.phone.col.join() && blk.row[0] === srcb.phone.row[0]) continue; // already back
        await phonePlace(page, aid, sec.index, srcb.phone.col, srcb.phone.row, { tall: srcb.type === 'code', lastLine: 11 })
          .then((sp) => console.log(`  ${srcb.type} (moved aside before) -> phone c${sp.c1}-${sp.c2} r${sp.r1}-${sp.r2}`)).catch((e) => console.log(`  NOTE: could not put a moved-aside ${srcb.type} back (${e.message.split(String.fromCharCode(10))[0]})`));
      }
      // Text often comes out TALLER on the phone than planned (it cannot be smaller than its words).
      // Then everything planned under it moves down by the same rows and the box around it (a card
      // shape) grows, so buttons never cover the end of a paragraph. The plan (source.json) is kept in
      // step so the repair and check stages expect the new places.
      if (src.design) {
        try {
          const live = (await previewOf(page).evaluate(readPageDeep, { full: true }).catch(() => []))[sec.index]?.blocks ?? [];
          const want = new Map(); // page id -> { b, col, row } (planned phone place, shifted as we go)
          for (const [id, b] of target) if (b.phone && live.some((x) => x.id === id)) want.set(id, { b, col: [...b.phone.col], row: [...b.phone.row] });
          const texts = [...want].filter(([, w]) => w.b.type === 'html').sort((p, q) => p[1].row[0] - q[1].row[0]);
          let extra = 0;
          const changed = new Set();
          for (const [tid, tw] of texts) {
            const real = live.find((x) => x.id === tid);
            const d = (real.row[1] - real.row[0]) - (tw.b.phone.row[1] - tw.b.phone.row[0]);
            if (d <= 0) continue;
            const end = tw.row[1];
            for (const [id, w] of want) {
              if (id === tid) continue;
              if (w.row[0] >= end) { w.row = [w.row[0] + d, w.row[1] + d]; changed.add(id); } // under the text
              else if (w.b.type === 'shape' && w.row[0] <= tw.row[0] && w.row[1] >= end) { w.row = [w.row[0], w.row[1] + d]; changed.add(id); } // the card around it
            }
            tw.row = [tw.row[0], tw.row[1] + d];
            extra += d;
            console.log(`  phone text ${d} row(s) taller than planned: the blocks under it move down`);
          }
          if (changed.size) {
            const rows = (sec.phone?.grid?.rows ?? 0) + extra;
            if (sec.phone?.grid) { await setSectionRows(page, sec.index, rows).catch(() => {}); sec.phone.grid.rows = rows; }
            // Lowest first, so a block never lands on one that has not moved yet.
            for (const id of [...changed].sort((p, q) => want.get(q).row[0] - want.get(p).row[0])) {
              const w = want.get(id);
              await phonePlace(page, id, sec.index, w.col, w.row, { tall: w.b.type === 'code', lastLine: 11 })
                .then((sp) => console.log(`  ${w.b.type} moved down -> phone c${sp.c1}-${sp.c2} r${sp.r1}-${sp.r2}`))
                .catch((e) => console.log(`  NOTE: could not move a ${w.b.type} down (${e.message.split(String.fromCharCode(10))[0]})`));
            }
          }
          for (const [, w] of want) w.b.phone.row = w.row; // the plan follows the page
        } catch (e) { console.log(`  NOTE: phone push-down skipped (${e.message.split(String.fromCharCode(10))[0]})`); }
      }
      // Final check of this section's phone layout: every block is identified by its DESKTOP place (always
      // readable, never mixed up) and must stand on its planned phone place. Identical card shapes were
      // swapped by the moves before (each then covered the other card's text). Wrong ones are moved
      // aside, then placed again lowest layer first.
      for (let pass = 1; pass <= 2; pass++) {
        const live = (await previewOf(page).evaluate(readPageDeep, { full: true }).catch(() => []))[sec.index]?.blocks ?? [];
        const dp = await previewOf(page).evaluate(desktopPlaces).catch(() => ({}));
        const wrong = [];
        const zOk = layersMatch(live, sec);
        if (pass === 1) console.log(`  phone check: blocks identified by ${zOk ? 'layer number' : 'desktop place'}`);
        for (const x of live) {
          const d = dp[x.id];
          const b = zOk ? sec.blocks.find((y) => y.phone && y.type === x.type && String(y.z) === String(x.z))
            : d && sec.blocks.find((y) => y.phone && y.type === x.type && y.col[0] === d.col[0] && y.row[0] === d.row[0]);
          if (!b) continue;
          const grows = b.type === 'html' || b.type === 'code';
          if (x.col.join() !== b.phone.col.join() || x.row[0] !== b.phone.row[0] || (!grows && x.row[1] !== b.phone.row[1])) wrong.push({ id: x.id, b });
        }
        if (!wrong.length) { if (pass > 1) console.log('  phone check: every block on its place now'); break; }
        console.log(`  phone check (pass ${pass}): ${wrong.length} block(s) not on their phone place: placing them again`);
        hurry();
        await phoneOk().then(() => (MOVE.keysOnly ? null : spreadOut(page, sec.index, sec.blocks.length, new Set(wrong.map((w) => w.id)), { budgetMs: 60000 }))).catch((e) => console.log(`  NOTE: spreading them out stopped early (${e.message.split(String.fromCharCode(10))[0]})`));
        for (const w of wrong.sort((p, q) => (Number(p.b.z) || 0) - (Number(q.b.z) || 0))) {
          await phonePlace(page, w.id, sec.index, w.b.phone.col, w.b.phone.row, { tall: w.b.type === 'code', lastLine: 11 })
            .then((sp) => console.log(`  ${w.b.type} -> phone c${sp.c1}-${sp.c2} r${sp.r1}-${sp.r2}`))
            .catch((e) => console.log(`  NOTE: ${w.b.type} not placed (${e.message.split(String.fromCharCode(10))[0]})`));
        }
      }
      // Phone row count (Edit Section in Mobile View has its own): removes empty rows left at the bottom.
      if (sec.phone?.grid?.rows) await step('phone rows', () => setSectionRows(page, sec.index, sec.phone.grid.rows), { page, label: `section ${sec.index + 1} phone rows ${sec.phone.grid.rows}` }).then(() => console.log(`  phone rows ${sec.phone.grid.rows}`)).catch((e) => console.log(`  NOTE: phone rows not set (${e.message.split(String.fromCharCode(10))[0]})`));
      // The phone step must never change the DESKTOP layout: compare this section's desktop places.
      const desktopAfter = await previewOf(page).evaluate(desktopPlaces).catch(() => ({}));
      const moved = Object.keys(desktopBefore).filter((id) => desktopAfter[id] && JSON.stringify(desktopAfter[id]) !== JSON.stringify(desktopBefore[id]));
      if (moved.length) { desktopChanged += moved.length; console.log(`  DESKTOP CHANGED during the phone layout: ${moved.length} block(s); NOT saving this section (left without saving)`); throw new Error(`the phone step changed ${moved.length} desktop block(s) in section ${sec.index + 1}; left without saving`); }
      // A block can vanish while blocks are dragged (Squarespace glitch: two card shapes were lost this way).
      // Never save a section that has fewer blocks than when the phone step began.
      const countAfter = (await previewOf(page).evaluate(readPageDeep, {}).catch(() => []))[sec.index]?.blocks?.length ?? 0;
      if (countAfter < countBefore) { console.log(`  BLOCKS LOST during the phone layout: ${countBefore} -> ${countAfter}; NOT saving this section (left without saving)`); throw new Error(`section ${sec.index + 1} lost ${countBefore - countAfter} block(s) during the phone layout; left without saving`); }
      await step('save', () => saveNow(page), { page, retries: 1, label: `saving the phone layout of section ${sec.index + 1}` });
      console.log('  saved');
      // The plan follows the page (phone push-down), written only once the section is saved.
      if (src.design) fs.writeFileSync(path.join(dirOf(name), 'source.json'), JSON.stringify(src, null, 1));
    }
    await exitWithoutSaving(page).catch(() => {});
    result = 'done';
  } finally {
    console.log = log0; MOVE.keysOnly = false;
    if (!shared) endRun(result);
    await tracked.closeAll();
    if (own) await own.hidden.close();
  }
}

/** Deletes the tool's OWN copy page (only if it is on the own-pages list) and forgets the copy state. */
async function reset(name) {
  const stateFile = path.join(dirOf(name), 'state.json');
  const state = readJson(stateFile);
  if (!state?.urlId) { console.log('nothing to reset'); return; }
  const own = ownPages().map((p) => p.urlId);
  if (!own.includes(state.urlId)) throw new Error(`refused: /${state.urlId} is not on the tool's own-pages list`);
  const { hidden, ctx } = await practiceBrowser();
  try {
    const r = await deleteToolPage(ctx, state.urlId, own);
    console.log(`/${state.urlId}: ${r.deleted ? 'deleted' : r.note ?? 'not deleted'}`);
    if (r.deleted || r.note === 'already gone') fs.renameSync(stateFile, stateFile.replace(/.json$/, `.${Date.now()}.old.json`));
  } finally {
    await hidden.close();
  }
}

// ---------------------------------------------------------------- check

async function check(name) {
  const src = readJson(path.join(dirOf(name), 'source.json'));
  const state = readJson(path.join(dirOf(name), 'state.json'));
  if (!src || !state?.urlId) throw new Error('nothing to check yet');
  const { hidden, ctx } = await practiceBrowser({ readOnly: true });
  try {
    const copy = await readPage(ctx, state.urlId);
    const out = { at: new Date().toISOString(), sections: [] };
    let issues = 0;
    for (const sec of src.sections) {
      const ids = state.sections[sec.index]?.ids;
      const c = copy[sec.index];
      const res = { section: sec.index + 1, desktop: [], phone: [] };
      if (!ids || !c) { res.missing = true; out.sections.push(res); continue; }
      if ((c.theme ?? null) !== (sec.theme ?? null)) res.desktop.push(`theme ${c.theme} (source ${sec.theme})`);
      if (!src.design && ((c.settings?.backgroundMode ?? 'none') !== (sec.settings?.backgroundMode ?? 'none') || c.background !== sec.background)) res.desktop.push(`background ${c.background}/${c.settings?.backgroundMode} (source ${sec.background}/${sec.settings?.backgroundMode})`);
      if (c.grid?.rows !== sec.grid?.rows) res.desktop.push(`rows ${c.grid?.rows} (source ${sec.grid?.rows})`);
      for (const k of ['colGap', 'rowGap', 'rowPx', 'top', 'left']) if (sec.grid?.[k] != null && Math.abs((c.grid?.[k] ?? 0) - sec.grid[k]) > 2) res.desktop.push(`grid ${k} ${c.grid?.[k]}px (source ${sec.grid[k]}px)`);
      if (c.phone?.grid?.rows !== sec.phone?.grid?.rows) res.phone.push(`rows ${c.phone?.grid?.rows} (source ${sec.phone?.grid?.rows})`);
      for (const b of sec.blocks) {
        // By id, or (ids can change when a page is saved) by type and grid start.
        const nb = c.blocks.find((x) => x.id === ids[b.id]) ?? c.blocks.find((x) => x.type === b.type && x.col[0] === b.col[0] && x.row[0] === b.row[0]);
        const label = `${b.type} ${String(b.html ?? b.button?.text ?? '').replace(/<[^>]+>/g, ' ').replace(/\s+/g, ' ').trim().slice(0, 30)}`;
        if (!nb) { res.desktop.push(`${label}: missing`); continue; }
        if (nb.col.join() !== b.col.join() || nb.row.join() !== b.row.join()) res.desktop.push(`${label}: c${nb.col.join('-')} r${nb.row.join('-')} (source c${b.col.join('-')} r${b.row.join('-')})`);
        if (b.phone && nb.phone && (nb.phone.col.join() !== b.phone.col.join() || nb.phone.row.join() !== b.phone.row.join())) res.phone.push(`${label}: c${nb.phone.col.join('-')} r${nb.phone.row.join('-')} (source c${b.phone.col.join('-')} r${b.phone.row.join('-')})`);
        const off = (p, q) => p && q && ['x', 'y', 'w', 'h'].some((k) => Math.abs(p[k] - q[k]) > 4);
        if (off(nb.box, b.box)) res.desktop.push(`${label}: box ${JSON.stringify(nb.box)} (source ${JSON.stringify(b.box)})`);
        if (off(nb.picture, b.picture)) res.desktop.push(`${label}: picture shows at ${JSON.stringify(nb.picture)} (source ${JSON.stringify(b.picture)})`);
        if (b.shape?.palette && nb.shape?.palette !== b.shape.palette && hexOf(nb.shape?.fill) !== hexOf(b.shape.fill)) res.desktop.push(`${label}: shape colour ${nb.shape?.palette ?? 'default'} (source palette ${b.shape.palette} ${hexOf(b.shape.fill)})`);
        if (b.video?.video?.systemDataId && nb.video?.video?.systemDataId !== b.video.video.systemDataId) res.desktop.push(`${label}: video ${nb.video?.video?.systemDataId ?? 'missing'} (source ${b.video.video.systemDataId})`);
        if (b.image?.fit && nb.image?.fit !== b.image.fit) res.desktop.push(`${label}: image ${nb.image?.fit} (source ${b.image.fit})`);
        if (b.button && (nb.button?.kind !== b.button.kind || nb.button?.text !== b.button.text)) res.desktop.push(`${label}: button ${nb.button?.kind} "${nb.button?.text}" (source ${b.button.kind} "${b.button.text}")`);
      }
      issues += res.desktop.length + res.phone.length;
      out.sections.push(res);
    }
    fs.writeFileSync(path.join(dirOf(name), 'check.json'), JSON.stringify(out, null, 1));
    for (const s of out.sections) {
      if (s.missing) { console.log(`Section ${s.section}: not built yet`); continue; }
      console.log(`Section ${s.section}: desktop ${s.desktop.length ? s.desktop.length + ' differences' : 'matches'}, phone ${s.phone.length ? s.phone.length + ' differences' : 'matches'}`);
      for (const x of s.desktop) console.log(`   desktop: ${x}`);
      for (const x of s.phone) console.log(`   phone:   ${x}`);
    }
    // Pictures of both pages for a side-by-side look.
    for (const [label, address] of src.design ? [['copy', state.urlId]] : [['source', src.address], ['copy', state.urlId]]) {
      const { page } = await openPracticePage(ctx, address);
      await stitchedShot(page, path.join(dirOf(name), `${label}-desktop.jpg`)).catch((e) => console.log(`picture of ${label} failed: ${e.message.split('\n')[0]}`));
      await page.close();
    }
    console.log(`${issues} differences. Saved data/copies/${name}/check.json and pictures`);
  } finally {
    await hidden.close();
  }
}

export { pickStockImage as __pickStockImage, openBlockPanel as __openBlockPanel, closePanel as __closePanel, setAccordion as __setAccordion, setForm as __setForm, setShapeStyle as __setShapeStyle };
/** One source section built as a NEW section at the end (the page's, or the footer's in footer mode). */
export { copySection as buildSourceSection, addSourceBlock, waitEditable, setShapeStyle, setShapeColour, setSectionGap, gapOf, setButtonKind, setButtonContent, removeSectionAt, setPicture, setImageFit }; // for debugging and correction scripts

// ---------------------------------------------------------------- CLI

if (process.argv[1] && path.basename(process.argv[1]) === 'copy-page.js') {
  const [cmd, a, b] = process.argv.slice(2);
  const flag = (n) => (process.argv.includes(n) ? process.argv[process.argv.indexOf(n) + 1] : null);
  const run = {
    extract: () => extract(a ?? '', b ?? (a || 'home')),
    build: () => build(a && !a.startsWith('--') ? a : 'home', { only: flag('--only') ? Number(flag('--only')) : null }),
    check: () => check(a ?? 'home'),
    settings: () => settings(a && !a.startsWith('--') ? a : 'home', { only: flag('--only') ? Number(flag('--only')) : null }),
    reset: () => reset(a ?? 'home'),
    phone: () => phone(a && !a.startsWith('--') ? a : 'home', { only: flag('--only') ? Number(flag('--only')) : null }),
  }[cmd];
  if (!run) console.log('Usage: node squarespace/copy-page.js extract [address] [name] | build [name] [--only N] | check [name]');
  else run().catch((e) => { console.error('Stopped:', e.message.split('\n')[0]); process.exitCode = 1; });
}
