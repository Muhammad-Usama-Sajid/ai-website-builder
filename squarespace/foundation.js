// SITE FOUNDATION (owner's method, 2026-11-24): before any page is built or corrected, set the site's
// Site Styles from the approved design, then CHECK that every value took:
//   1. palette (5 colours)
//   2. fonts: headings and paragraphs (weight, uppercase, line height, letter spacing, H1-H4 / P1-P3
//      sizes) and Monospace ("Miscellaneous")
//   3. buttons: Primary / Secondary / Tertiary shape, fill, outline, padding
//   4. colour themes: only the themes the design uses, element by element (palette slots)
//   5. a measured check: real rendered sizes of H1-H4 / P1-P3 compared with the design; sizes are
//      corrected and checked again until they match (within 1px).
// Values come from data/clients/<id>/foundation.json. Every step reads its result back; anything that
// does not match is reported as a FAILURE (never a silent note).
//
//   node squarespace/foundation.js <clientId> [--only palette,fonts,buttons,themes,check] [--page new-home]
import fs from 'node:fs';
import path from 'node:path';
import { DATA, readJson } from '../server/util.js';
import { practiceBrowser, enterEdit, exitWithoutSaving, openPracticePage, previewOf, setPalette, setSiteFont, pickFontInOpenList, PRACTICE } from './practice.js';
import { saveNow } from './builder.js';
import { startRun, endRun } from './runtime.js';
import { remFor1440 } from './site-styles-data.mjs';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
/** A screenshot of the editor when a step fails (data/builder/evidence), printed with the error. */
const evidence = async (page, e) => { const file = path.join(DATA, 'builder', 'evidence', `${new Date().toISOString().replace(/[:.]/g, '-')}-foundation.jpg`); await page.screenshot({ path: file, type: 'jpeg', quality: 60 }).then(() => console.log(`  evidence: ${file} (${String(e?.message ?? e).split('\n')[0]})`)).catch(() => {}); };
const failures = [];
const fail = (what) => { failures.push(what); console.log(`  FAILED: ${what}`); };

// ---------------------------------------------------------------- panel helpers

async function openStyles(page) {
  // On a loaded PC the toolbar button can take longer than 10s to take clicks: wait for it, then try twice.
  const btn = page.locator('[data-test="frameToolbarSiteStyles"]').or(page.getByRole('button', { name: 'Toggle Site Styles editing' })).first();
  for (let k = 1; k <= 2; k++) {
    try { await btn.click({ timeout: 30000 }); break; } catch (e) { if (k === 2) throw new Error(`opening Site Styles: ${String(e.message).split('\n')[0]}`); await page.keyboard.press('Escape').catch(() => {}); await sleep(3000); }
  }
  await sleep(2500);
}
async function openGroup(page, group) {
  // Under load a click can need more than 8s; one more try opens the popover again first.
  for (let k = 1; k <= 2; k++) {
    try {
      await page.locator(`[data-test="${group}-popover-trigger"]`).click({ timeout: 20000 });
      await sleep(1600);
      await page.getByRole('button', { name: /^customize$/i }).filter({ visible: true }).first().click({ timeout: 20000 });
      break;
    } catch (e) { if (k === 2) throw e; await page.keyboard.press('Escape').catch(() => {}); await sleep(3000); }
  }
  await sleep(2200);
}
async function back(page) {
  await page.locator('[data-test="menuHeader-back"]').filter({ visible: true }).first().click({ timeout: 6000 }).catch(() => {});
  await sleep(1500);
}
async function closePanel(page) {
  for (let i = 0; i < 4; i++) await back(page);
  await page.locator('[data-test="menuHeader-close"]').filter({ visible: true }).first().click({ timeout: 6000 }).catch(() => {});
  await sleep(1200);
}
const clickText = async (page, re) => {
  const el = page.getByText(re).filter({ visible: true }).first();
  await el.click({ timeout: 8000 });
  await sleep(1800);
};

/** Types `value` into the panel's text input labelled `label` (e.g. "Heading 1"), presses Enter, reads it back. */
async function setInput(page, label, value) {
  // The value boxes carry the label as aria-label (no type attribute); the slider beside them is type="range".
  const box = page.locator(`input[aria-label="${label}"]:not([type="range"]), input[data-test="${label}"]`).filter({ visible: true }).first();
  if (!(await box.count())) { fail(`no input "${label}"`); return null; }
  const before = await box.inputValue();
  if (before === value) return before;
  // A box that cannot be clicked is a FAILURE line (with evidence), not a stop: the other values still get set.
  try { await box.scrollIntoViewIfNeeded({ timeout: 6000 }).catch(() => {}); await box.click({ timeout: 15000 }); } catch (e) { await evidence(page, e); fail(`"${label}" box could not be clicked (${String(e.message).split('\n')[0]})`); return null; }
  await page.keyboard.press('Control+A');
  await page.keyboard.type(value, { delay: 25 });
  await page.keyboard.press('Enter');
  await sleep(900);
  const now = await box.inputValue();
  if (now !== value && parseFloat(now) !== parseFloat(value)) fail(`"${label}" shows ${now} after typing ${value}`);
  return now;
}

/** Opens the dropdown whose visible text starts with `trigger` (e.g. "Weight") and picks `option`. */
/** A panel field's "<label> <value>" text and a click point (e.g. "Shape Pill"), or null. */
const fieldText = (page, label) => page.evaluate((t) => {
  const re = new RegExp(`^${t}\\s+\\S`);
  const els = [...document.querySelectorAll('div, button, label')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left > innerWidth * 0.5 && re.test(e.innerText.replace(/\s+/g, ' ').trim()); });
  els.sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height);
  const e = els[0]; if (!e) return null;
  const r = e.getBoundingClientRect();
  return { text: e.innerText.replace(/\s+/g, ' ').trim(), x: r.left + r.width - 30, y: r.top + r.height / 2 };
}, label);

async function pickOption(page, trigger, option) {
  // The dropdown is the smallest element whose text is "<trigger> <value>" (e.g. "Weight 500").
  const find = () => page.evaluate((t) => {
    const re = new RegExp(`^${t}\\s+\\S`);
    const els = [...document.querySelectorAll('div, button')].filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && r.left > innerWidth * 0.5 && re.test(e.innerText.replace(/\s+/g, ' ').trim()); });
    els.sort((a, b) => a.getBoundingClientRect().width * a.getBoundingClientRect().height - b.getBoundingClientRect().width * b.getBoundingClientRect().height);
    const e = els[0]; if (!e) return null;
    const r = e.getBoundingClientRect();
    return { text: e.innerText.replace(/\s+/g, ' ').trim(), x: r.left + r.width - 30, y: r.top + r.height / 2 };
  }, trigger);
  const t = await find();
  if (!t) { fail(`no "${trigger}" dropdown`); return; }
  if (t.text.endsWith(` ${option}`)) return;
  await page.mouse.click(t.x, t.y);
  await sleep(1000);
  await page.locator('li[role="option"]').filter({ hasText: new RegExp(`^${option}$`) }).filter({ visible: true }).first().click({ timeout: 6000 }).catch(() => {});
  await sleep(1200);
  const now = await find();
  if (!now?.text.endsWith(` ${option}`)) fail(`"${trigger}" shows "${now?.text}" after choosing ${option}`);
}

// ---------------------------------------------------------------- sizes

// 3 Dec 2026 (tool fix phase 8): the measured Squarespace size formula lives in site-styles-data.mjs (renderedPx /
// remFor1440); the old "(px - 16) / 17.28 + 1" made every heading 1-5px smaller than the design at 1440.
const headingRem = remFor1440;
const paraRem = remFor1440;

/** Real rendered font sizes (px) of H1-H4, P1-P3 and Monospace on a page, at the window's width. */
async function measureType(ctx, urlId) {
  const { page } = await openPracticePage(ctx, urlId);
  try {
    // Widen the window until the preview frame is exactly 1440 wide: the design's width.
    for (let k = 0; k < 4; k++) {
      const fb = await (await previewOf(page).frameElement()).boundingBox();
      if (!fb || Math.abs(fb.width - 1440) < 2) break;
      const vp = page.viewportSize();
      await page.setViewportSize({ width: Math.round(vp.width + (1440 - fb.width)), height: vp.height });
      await sleep(2500);
    }
    const frame = previewOf(page);
    return await frame.evaluate(() => {
      const host = document.querySelector('.sqs-html-content') ?? document.body;
      const box = document.createElement('div');
      box.innerHTML = '<h1>Aa</h1><h2>Aa</h2><h3>Aa</h3><h4>Aa</h4><p class="sqsrte-large">Aa</p><p>Aa</p><p class="sqsrte-small">Aa</p><pre><code>Aa</code></pre>';
      host.appendChild(box);
      const px = (sel) => parseFloat(getComputedStyle(box.querySelector(sel)).fontSize);
      const style = (sel) => { const s = getComputedStyle(box.querySelector(sel)); return { family: s.fontFamily.split(',')[0].replace(/"/g, ''), weight: s.fontWeight, transform: s.textTransform }; };
      const r = { 'Heading 1': px('h1'), 'Heading 2': px('h2'), 'Heading 3': px('h3'), 'Heading 4': px('h4'), 'Paragraph 1': px('p.sqsrte-large'), 'Paragraph 2': px('p:not([class])'), 'Paragraph 3': px('p.sqsrte-small'), heading: style('h1'), paragraph: style('p:not([class])'), width: innerWidth };
      box.remove();
      return r;
    });
  } finally { await page.close(); }
}

// ---------------------------------------------------------------- steps

/**
 * Font FAMILIES (Headings, Paragraphs, Monospace = "Miscellaneous"), each in its own fresh editor, saved through
 * the save queue. A site the tool did not create keeps its old fonts otherwise (the fonts step sets only sizes,
 * weights and spacing). Read back by the check step (the family a real heading / paragraph renders with).
 */
async function stepFamilies(ctx, urlId, f) {
  for (const [role, font] of [['Headings', f.headings?.font], ['Paragraphs', f.paragraphs?.font], ['Miscellaneous', f.monospace?.font]]) {
    if (!font) continue;
    const page = await enterEdit(ctx, urlId);
    try { const was = await setSiteFont(page, role, font); console.log(`  ${role}: ${was} -> ${font}`); } catch (e) { fail(`${role} font ${font}: ${String(e.message).split('\n')[0]}`); } finally { await exitWithoutSaving(page).catch(() => {}); await page.close().catch(() => {}); }
  }
}

async function stepFonts(ctx, urlId, f, sizes) {
  const page = await enterEdit(ctx, urlId);
  try {
    await openStyles(page);
    await openGroup(page, 'Fonts');
    // Headings
    await clickText(page, /^Headings/);
    await pickOption(page, 'Weight', f.headings.weight);
    await pickOption(page, 'Text Transform', f.headings.transform);
    await setInput(page, 'Line Height', f.headings.lineHeight);
    await setInput(page, 'Letter Spacing', f.headings.letterSpacing);
    for (const [k, v] of Object.entries(sizes.headings)) await setInput(page, k, `${v}rem`);
    await back(page);
    // Paragraphs
    await clickText(page, /^Paragraphs/);
    await setInput(page, 'Line Height', f.paragraphs.lineHeight);
    await setInput(page, 'Letter Spacing', f.paragraphs.letterSpacing);
    for (const [k, v] of Object.entries(sizes.paragraphs)) await setInput(page, k, `${v}rem`);
    await back(page);
    // Back to the Fonts list (the rows Headings / Paragraphs / Buttons / Miscellaneous), wherever a sub-panel left us.
    const toFontsList = async () => { for (let k = 0; k < 4 && !(await page.getByText(/^Miscellaneous/).filter({ visible: true }).count()); k++) await back(page); };
    // Buttons: font family (its picker is a button showing the current font), weight, uppercase, spacing, sizes.
    // A failure here is a FAILURE line, never a stop: the heading and paragraph values above are still saved.
    // --skip-button-font: no font picker clicks (a picker without a font list opens another panel; the button
    // font then comes from the global CSS, owner's rule).
    if (f.buttons) try {
      await clickText(page, /^Buttons/);
      if (process.argv.includes('--skip-button-font')) console.log(`  button font: left to the global CSS (${f.buttons.font})`); else {
      const pickers = () => page.evaluate((want) => [...document.querySelectorAll('button')].filter((b) => { const r = b.getBoundingClientRect(); const t = (b.innerText || '').trim(); return r.width > 0 && r.left > innerWidth * 0.78 && r.top > 80 && t && !b.getAttribute('aria-label') && !/^(Fonts|Close|phone|desktop|SUBSCRIBE|Buttons)$/i.test(t) && t.toLowerCase() !== want.toLowerCase(); }).map((b) => ({ t: b.innerText.trim(), x: b.getBoundingClientRect().left + 20, y: b.getBoundingClientRect().top + 15 })), f.buttons.font);
      const tried = new Set();
      for (let k = 0; k < 3; k++) {
        const p = (await pickers()).find((x) => !tried.has(`${x.t}@${Math.round(x.y)}`));
        if (!p) break;
        tried.add(`${p.t}@${Math.round(p.y)}`);
        await page.mouse.click(p.x, p.y); await sleep(1500);
        if (!(await page.getByPlaceholder(/search all fonts/i).count())) { console.log(`  button font picker "${p.t}" has no font list (left to CSS)`); continue; }
        await pickFontInOpenList(page, f.buttons.font).catch((e) => console.log(`  button font: ${e.message.split('\n')[0]}`));
        if (!(await pickers()).length && !(await page.getByText(/^Buttons/).filter({ visible: true }).count())) await clickText(page, /^Buttons/).catch(() => {});
      }
      // Re-enter Buttons from the list, so "Letter Spacing" is the BUTTONS' box (not a box of another panel).
      await toFontsList(); await clickText(page, /^Buttons/);
      }
      await setInput(page, 'Letter Spacing', f.buttons.letterSpacing);
      await back(page);
    } catch (e) { fail(`button fonts: ${String(e.message).split('\n')[0]}`); }
    await toFontsList();
    // Monospace (the "Miscellaneous" style): size, spacing (its font family is set separately)
    if (f.monospace) try {
      await clickText(page, /^Miscellaneous/);
      await setInput(page, 'Line Height', f.monospace.lineHeight);
      await setInput(page, 'Letter Spacing', f.monospace.letterSpacing);
      for (const [k, v] of Object.entries(sizes.monospace)) await setInput(page, k, `${v}rem`);
      await back(page);
    } catch (e) { fail(`monospace: ${String(e.message).split('\n')[0]}`); }
    await closePanel(page);
    await saveNow(page);
    console.log('  fonts saved');
  } catch (e) { await evidence(page, e); throw e; } finally { await exitWithoutSaving(page).catch(() => {}); await page.close().catch(() => {}); }
}

async function stepButtons(ctx, urlId, buttons) {
  const page = await enterEdit(ctx, urlId);
  try {
    await openStyles(page);
    await openGroup(page, 'Buttons');
    await clickText(page, /^Primary$/);
    for (const [type, b] of Object.entries(buttons)) {
      await page.getByRole('tab', { name: type, exact: true }).filter({ visible: true }).first().click({ timeout: 8000 });
      await sleep(1500);
      // Shape and fill: open the shape list by the field itself, set fill (radio) and shape, close it.
      const sf = await fieldText(page, 'Shape');
      if (!sf) { fail(`${type}: no Shape field`); continue; }
      await page.mouse.click(sf.x, sf.y);
      await sleep(1500);
      const fillBtn = page.locator('button[role="radio"]').filter({ hasText: new RegExp(`^${b.fill}$`) }).filter({ visible: true }).first();
      if (!(await fillBtn.count())) fail(`${type}: the shape list did not open (no "${b.fill}" option)`);
      else {
        const on = async () => ['true'].includes(await fillBtn.getAttribute('aria-checked')) || ['true'].includes(await fillBtn.getAttribute('aria-pressed'));
        if (!(await on())) { await fillBtn.click({ timeout: 6000 }); await sleep(800); }
        if (!(await on())) fail(`${type}: "${b.fill}" is not selected after clicking it`);
        if (!sf.text.endsWith(` ${b.shape}`)) { await page.locator(`button[aria-label="${b.shape}"]`).filter({ visible: true }).first().click({ timeout: 6000 }).catch(() => fail(`${type}: no "${b.shape}" shape`)); await sleep(1200); }
      }
      await page.mouse.click(sf.x, sf.y); // close the list again by its own field
      await sleep(900);
      // The panel must still be on this button type (Escape may have closed the shape list only).
      if (!(await page.getByRole('tab', { name: type, exact: true }).filter({ visible: true }).count())) { await openGroup(page, 'Buttons').catch(() => {}); await clickText(page, /^Primary$/).catch(() => {}); await page.getByRole('tab', { name: type, exact: true }).first().click().catch(() => {}); await sleep(1200); }
      const shapeNow = (await fieldText(page, 'Shape'))?.text ?? '';
      if (!shapeNow.includes(b.shape)) fail(`${type}: shape shows "${shapeNow}", wanted ${b.shape}`);
      await setInput(page, 'Outline', b.outline);
      for (const [side, v] of Object.entries(b.padding)) await setInput(page, side, v);
      console.log(`  ${type}: ${shapeNow}, outline ${b.outline}, padding ${Object.values(b.padding).join(' ')}`);
    }
    await closePanel(page);
    await saveNow(page);
    console.log('  buttons saved');
  } catch (e) { await evidence(page, e); throw e; } finally { await exitWithoutSaving(page).catch(() => {}); await page.close().catch(() => {}); }
}

const norm = (c) => { const m = String(c).match(/rgba?\(([^)]+)\)/); if (!m) return null; const [r, g, b, a = 1] = m[1].split(',').map((x) => parseFloat(x)); return a === 0 ? 'transparent' : `#${[r, g, b].map((x) => Math.round(x).toString(16).padStart(2, '0')).join('').toUpperCase()}`; };

/** The colour shown in a theme row's swatch (the circle at the right of the row). */
const rowColour = (page, name) => page.evaluate((n) => {
  const row = [...document.querySelectorAll('button')].find((b) => b.getAttribute('aria-label') === n && b.getBoundingClientRect().width > 0);
  if (!row) return null;
  const dots = [...row.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width >= 14 && r.width <= 40 && Math.abs(r.width - r.height) < 3 && parseFloat(s.borderRadius) >= r.width / 3; });
  const d = dots.find((e) => getComputedStyle(e).backgroundColor !== 'rgba(0, 0, 0, 0)') ?? dots[0];
  return d ? getComputedStyle(d).backgroundColor : null;
}, name);

/** Round, coloured elements on screen (to find the swatches a click just opened). */
const circles = (page) => page.evaluate(() => [...document.querySelectorAll('*')].filter((e) => { const r = e.getBoundingClientRect(); const s = getComputedStyle(e); return r.width >= 26 && r.width <= 52 && Math.abs(r.width - r.height) < 3 && parseFloat(s.borderRadius) >= r.width / 3 && r.left > innerWidth * 0.7 && s.visibility !== 'hidden'; }).map((e) => { const r = e.getBoundingClientRect(); return { x: Math.round(r.left + r.width / 2), y: Math.round(r.top + r.height / 2), bg: getComputedStyle(e).backgroundColor }; }));

// Each theme in its OWN editor session, saved as soon as it is done: one stuck row no longer throws away the
// themes before it (25 Nov: a row click timed out in the 4th theme and the 40 colours of the first three, all
// set and read back, were lost because the save came only at the end). A row that fails is a FAILURE line.
async function stepThemes(ctx, urlId, palette, themes) {
  for (const [card, t] of Object.entries(themes)) await stepTheme(ctx, urlId, palette, card, t).catch((e) => fail(`${t.name}: not set (${String(e.message).split('\n')[0]})`));
}
async function stepTheme(ctx, urlId, palette, card, t) {
  const page = await enterEdit(ctx, urlId);
  try {
    await openStyles(page);
    await openGroup(page, 'Colors');
    {
      { const c = page.locator(`[data-test="${card}"]`).filter({ visible: true }).first(); await c.scrollIntoViewIfNeeded({ timeout: 10000 }).catch(() => {}); await c.click({ timeout: 20000 }); }
      // The theme's rows take a while to show under load: wait for its first row before looking for any row
      // (25 Nov: every row of two themes was "not there" because they were read too early).
      await page.locator(`button[aria-label="${Object.keys(t.colours)[0]}"]`).filter({ visible: true }).first().waitFor({ timeout: 30000 }).catch(() => {});
      await sleep(2200);
      let changed = 0;
      // Close a picker by clicking the panel's title: clicking the row again can land ON the picker
      // (near the bottom of the panel it opens over its own row) and pick another colour by mistake.
      const closePicker = async () => {
        const title = page.getByText('Edit Color Theme', { exact: true }).filter({ visible: true }).first();
        if (await title.count()) await title.click({ timeout: 4000 }).catch(() => {}); else await page.keyboard.press('Escape').catch(() => {});
        await sleep(700);
      };
      const swatchOf = (want) => page.locator(`input[data-test="palette-sample"][aria-label="Color ${want}"]`).last();
      /** Opens a row's picker (the swatches are hidden checkboxes "Color #HEX"; the current one is checked). */
      const openPicker = async (row, want) => {
        await row.scrollIntoViewIfNeeded().catch(() => {});
        await sleep(300);
        await row.click({ timeout: 15000, force: true });
        await sleep(1300);
        if (!(await swatchOf(want).count())) { await closePicker(); await row.click({ timeout: 15000, force: true }).catch(() => {}); await sleep(1300); }
        return (await swatchOf(want).count()) > 0;
      };
      for (const [element, slot] of Object.entries(t.colours)) {
        const want = palette[slot].toUpperCase();
        try {
          const row = page.locator(`button[aria-label="${element}"]`).filter({ visible: true }).first();
          if (!(await row.count())) { fail(`${t.name}: no "${element}" row`); continue; }
          if (!(await openPicker(row, want))) { fail(`${t.name}: "${element}": no ${want} swatch in the picker`); await closePicker(); continue; }
          if (await swatchOf(want).isChecked()) { await closePicker(); continue; }
          await swatchOf(want).check({ force: true }).catch(() => {});
          await sleep(1000);
          await closePicker();
          // Check it held: reopen the row's picker and read which colour is selected.
          const held = (await openPicker(row, want)) && (await swatchOf(want).isChecked());
          await closePicker();
          if (!held) fail(`${t.name}: "${element}" did not keep ${want}`); else { changed++; console.log(`    ${t.name}: ${element} -> ${want}`); }
        } catch (e) { await evidence(page, e); fail(`${t.name}: "${element}": ${String(e.message).split('\n')[0]}`); await closePicker().catch(() => {}); }
      }
      console.log(`  ${t.name}: ${changed} colour(s) changed`);
      await back(page);
    }
    await closePanel(page);
    await saveNow(page);
    console.log(`  ${t.name}: saved`);
  } catch (e) { await evidence(page, e); throw e; } finally { await exitWithoutSaving(page).catch(() => {}); await page.close().catch(() => {}); }
}

/** Site Styles > Miscellaneous > Spacing: page width (max) and site margin, so the grid matches the design's container. */
async function stepSpacing(ctx, urlId, spacing) {
  const page = await enterEdit(ctx, urlId);
  try {
    await openStyles(page);
    await clickText(page, /^Miscellaneous$/);
    await clickText(page, /^Spacing$/);
    for (const [label, value] of Object.entries(spacing)) if (!label.startsWith('_')) await setInput(page, label, value);
    await closePanel(page);
    await saveNow(page);
    console.log('  spacing saved');
  } catch (e) { await evidence(page, e); throw e; } finally { await exitWithoutSaving(page).catch(() => {}); await page.close().catch(() => {}); }
}

/** The real grid at 1440 wide: where content starts and how wide it is (first content section), and the row pitch. */
async function measureGrid(ctx, urlId) {
  const { page } = await openPracticePage(ctx, urlId);
  try {
    for (let k = 0; k < 4; k++) {
      const fb = await (await previewOf(page).frameElement()).boundingBox();
      if (!fb || Math.abs(fb.width - 1440) < 2) break;
      const vp = page.viewportSize();
      await page.setViewportSize({ width: Math.round(vp.width + (1440 - fb.width)), height: vp.height });
      await sleep(2500);
    }
    return await previewOf(page).evaluate(() => {
      const g = [...document.querySelectorAll('section[data-section-id] .fluid-engine')].find((x) => !x.closest('header, footer'));
      const cs = getComputedStyle(g);
      const cols = cs.gridTemplateColumns.split(' ').map(parseFloat);
      const gap = parseFloat(cs.columnGap);
      const left = g.getBoundingClientRect().left + cols[0] + gap; // content starts after the gutter column and its gap
      const width = cols.slice(1, -1).reduce((a, b) => a + b, 0) + gap * (cols.length - 3);
      const row = parseFloat(cs.gridTemplateRows.split(' ')[0]);
      return { left: +left.toFixed(1), width: +width.toFixed(1), row: +row.toFixed(2), rowGap: parseFloat(cs.rowGap), colGap: gap, vw: innerWidth, page: document.documentElement.clientWidth };
    });
  } finally { await page.close(); }
}

// ---------------------------------------------------------------- main

if (process.argv[1] && path.basename(process.argv[1]) === 'foundation.js') {
  const clientId = process.argv[2];
  const arg = (n, d) => { const i = process.argv.indexOf(n); return i > 0 ? process.argv[i + 1] : d; };
  const only = (arg('--only', 'palette,spacing,families,fonts,buttons,themes,check')).split(',');
  // --page: the page whose editor opens Site Styles (on a live site: one no other tab is editing, never a page a
  // build is working on). --measure-page: a page WITH sections for the grid and type checks (read-only view).
  const urlId = arg('--page', 'new-home');
  const measureId = arg('--measure-page', urlId);
  const spec = readJson(path.join(DATA, 'clients', clientId ?? '-', 'foundation.json'));
  if (!spec) { console.log('Usage: node squarespace/foundation.js <clientId> [--only palette,fonts,buttons,themes,check] [--page urlId]  (needs data/clients/<id>/foundation.json)'); process.exit(1); }
  if (!process.env.SQSP_SITE_URL) { console.log('Refused: set SQSP_SITE_URL to the card\'s site (the foundation is never set on the practice site by accident).'); process.exit(2); }
  const statusFile = path.join(DATA, 'clients', clientId, 'foundation-status.json');
  const status = readJson(statusFile, {});
  const run = async () => {
    // FAST PATH (default, data/builder/fast-methods-approved; STYLES_KEYS=1 / FAST_OFF=1 force the editor): palette, fonts,
    // buttons and themes through the site's own calls (site-styles-data applySiteStyles: verified saves, read back); the
    // editor then does only the measured CHECK (rendered sizes) and anything the fast path could not set.
    const fm = await import('./fast-methods.mjs');
    if (fm.fastOn('styles') && only.some((k) => k !== 'check')) {
      const ss = await import('./site-styles-data.mjs');
      const parts = only.filter((k) => k !== 'check');
      const apply = (list) => ss.applySiteStyles(PRACTICE, spec, { sizes: status.sizes ?? null, only: list, log: console.log });
      if (fm.oldMethodAllowed()) {
        try {
          await apply(parts);
          console.log(`SITE STYLES BY SITE DATA: ${parts.join(', ')} set and read back; the editor does only the measured check`);
          only.splice(0, only.length, ...(only.includes('check') ? ['check'] : []));
          if (!only.length) return;
        } catch (e) {
          fm.stopInsteadOfEditor(`site styles (${parts.join(', ')})`, `the site's own save calls failed: ${String(e?.message ?? e).split(String.fromCharCode(10))[0]}`);
          console.log(`SITE STYLES BY SITE DATA FAILED (${String(e?.message ?? e).split(String.fromCharCode(10))[0]}): the editor sets them`);
        }
      } else {
        // RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35): all parts up to 3 tries (each reads the
        // site styles again); then each part on its own (3 tries); only a part that still fails (palette, fonts,
        // buttons ...) is set by the editor below, one task each, logged and put on the card.
        const res = await fm.wholeThenParts({
          label: `site styles (${parts.join(', ')})`, page: 'site styles', clientId, log: console.log, parts, taskOf: (p) => `the ${p} part`,
          whole: () => apply(parts), one: (p) => apply([p]),
        });
        const editorParts = res.editorParts.map((p) => p.part);
        console.log(`SITE STYLES BY SITE DATA: ${parts.filter((p) => !editorParts.includes(p)).join(', ') || 'nothing'} set and read back${editorParts.length ? `; EDITOR FOR ONE TASK: ${editorParts.join(', ')}` : ''}; the editor does the measured check`);
        only.splice(0, only.length, ...editorParts, ...(only.includes('check') ? ['check'] : []));
        if (!only.length) return;
      }
    }
    startRun('foundation', PRACTICE, { client: clientId });
    const { hidden, ctx } = await practiceBrowser();
    try {
      // Sizes: start from the formula; the check step corrects them from real measurements.
      const sizes = status.sizes ?? {
        headings: Object.fromEntries(Object.entries(spec.fonts.headings.px).map(([k, v]) => [k, headingRem(v)])),
        paragraphs: Object.fromEntries(Object.entries(spec.fonts.paragraphs.px).map(([k, v]) => [k, paraRem(v)])),
        monospace: Object.fromEntries(Object.entries(spec.fonts.monospace?.px ?? {}).map(([k, v]) => [k, paraRem(v)])),
      };
      if (only.includes('palette')) {
        console.log('Palette');
        const page = await enterEdit(ctx, urlId);
        const r = await setPalette(page, spec.palette);
        await page.close().catch(() => {});
        const bad = r.after.map((c, i) => (String(c).toUpperCase() === spec.palette[i].toUpperCase() ? null : `slot ${i + 1} ${c} (wanted ${spec.palette[i]})`)).filter(Boolean);
        if (bad.length) fail(`palette: ${bad.join(', ')}`); else console.log(`  palette was ${r.before.join(' ')}, now ${r.after.join(' ')}`);
      }
      if (only.includes('spacing') && spec.spacing) {
        console.log('Spacing');
        await stepSpacing(ctx, urlId, spec.spacing);
        const g = await measureGrid(ctx, measureId);
        const want = spec.spacing._content;
        console.log(`  real grid at ${g.vw}px: content starts ${g.left}px, ${g.width}px wide; rows ${g.row}px + ${g.rowGap}px gap`);
        // The preview has a 15px scrollbar: at a 1440 window the page is ~1425 wide, so the design's container
        // (max width, side margins) gives min(max, page - 2 x margin) there, not the 1440-wide value.
        const wantW = want ? Math.min(want.width, (g.page || g.vw) - 2 * want.left) : null;
        if (want && (Math.abs(g.left - want.left) > 2 || Math.abs(g.width - wantW) > 2)) fail(`grid content is ${g.left}px / ${g.width}px wide at a ${g.page}px page, the design's container gives ${want.left}px / ${wantW}px there`);
        else if (want) console.log(`  grid matches the design's container at this page width (${want.left}px / ${wantW}px; max ${want.width}px)`);
        // Written NOW (25 Nov: a later step stopped the run, the status was never written and the placement step
        // refused to run: "no measured grid").
        status.grid = g; fs.writeFileSync(statusFile, JSON.stringify(status, null, 1));
      }
      if (only.includes('families')) { console.log('Font families'); await stepFamilies(ctx, urlId, spec.fonts); }
      if (only.includes('fonts')) { console.log('Fonts'); await stepFonts(ctx, urlId, spec.fonts, sizes); }
      if (only.includes('buttons')) { console.log('Buttons'); await stepButtons(ctx, urlId, spec.buttons); }
      if (only.includes('themes')) { console.log('Colour themes'); await stepThemes(ctx, urlId, spec.palette, spec.themes); }
      if (only.includes('check') && failures.length) {
        // Never "correct" sizes when the inputs did not take: the corrections would run away.
        fail('size check skipped: earlier steps failed, so the measured sizes do not reflect the settings');
      } else if (only.includes('check')) {
        // Measure at exactly 1440 wide (the design's width); correct sizes and re-measure (3 rounds max).
        for (let round = 1; round <= 3; round++) {
          const m = await measureType(ctx, measureId);
          if (Math.abs(m.width - 1440) > 2) fail(`the page was measured at ${m.width}px wide, not 1440`);
          const want = { ...spec.fonts.headings.px, ...spec.fonts.paragraphs.px };
          const off = Object.entries(want).filter(([k, v]) => Math.abs(m[k] - v) > 1.5);
          console.log(`Check ${round} (page ${m.width}px wide): ${Object.keys(want).map((k) => `${k.replace('Heading ', 'H').replace('Paragraph ', 'P')} ${m[k]}px/${want[k]}`).join(', ')}; headings ${m.heading.family} ${m.heading.weight} ${m.heading.transform}; text ${m.paragraph.family}`);
          // Read back against the DESIGN's values (not a fixed "uppercase": designs differ).
          const wantUpper = /upper/i.test(spec.fonts.headings.transform ?? '');
          if ((m.heading.transform === 'uppercase') !== wantUpper) fail(`headings render "${m.heading.transform}", the design's are ${wantUpper ? 'uppercase' : 'not uppercase'}`);
          const famOk = (got, want) => !want || String(got).toLowerCase().includes(String(want).toLowerCase());
          if (!famOk(m.heading.family, spec.fonts.headings.font)) fail(`headings render in ${m.heading.family}, the design's font is ${spec.fonts.headings.font}`);
          if (!famOk(m.paragraph.family, spec.fonts.paragraphs.font)) fail(`paragraphs render in ${m.paragraph.family}, the design's font is ${spec.fonts.paragraphs.font}`);
          if (String(m.heading.weight) !== String(spec.fonts.headings.weight ?? m.heading.weight)) fail(`headings render at weight ${m.heading.weight}, the design's is ${spec.fonts.headings.weight}`);
          if (!off.length) { console.log('  sizes match the design'); break; }
          for (const [k, v] of off) {
            const target = v;
            const grp = k.startsWith('Heading') ? 'headings' : 'paragraphs';
            // One correction step is at most x2 or /2, and sizes stay between 0.5rem and 12rem.
            const f = Math.min(2, Math.max(0.5, target / m[k]));
            sizes[grp][k] = +Math.min(12, Math.max(0.5, sizes[grp][k] * f)).toFixed(3);
          }
          status.sizes = sizes; fs.writeFileSync(statusFile, JSON.stringify(status, null, 1));
          if (round === 3) { fail(`sizes still off after 3 rounds: ${off.map(([k]) => k).join(', ')}`); break; }
          console.log(`  correcting: ${off.map(([k]) => `${k} -> ${sizes[k.startsWith('Heading') ? 'headings' : 'paragraphs'][k]}rem`).join(', ')}`);
          await stepFonts(ctx, urlId, spec.fonts, sizes);
        }
      }
      status.sizes = sizes; status.at = new Date().toISOString(); status.failures = failures;
      fs.writeFileSync(statusFile, JSON.stringify(status, null, 1));
    } finally { await hidden.close(); endRun(); }
    console.log(failures.length ? `\nFOUNDATION NOT COMPLETE: ${failures.length} failure(s)\n - ${failures.join('\n - ')}` : '\nFoundation set and checked.');
    process.exitCode = failures.length ? 1 : 0;
  };
  run().catch((e) => { console.log(`Foundation stopped: ${e.message.split('\n')[0]}`); process.exitCode = 1; });
}
