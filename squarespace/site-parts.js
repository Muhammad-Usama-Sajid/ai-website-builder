// The parts of a site that are not on one page: the site header (its button), the site footer and
// Site Styles settings such as the site's max width. Every function works on the site chosen by
// SQSP_SITE_URL (practice.js refuses any site that is not the practice site or a site the owner chose
// for a card), and checks its own result.
//
//   node squarespace/site-parts.js header-button "<text>" "<link>" [--dry]   (dry = leave without saving)
import path from 'node:path';
import { practiceBrowser, enterEdit, previewOf, exitWithoutSaving } from './practice.js';
import { saveNow } from './builder.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Opens the site header editor (hover the header, EDIT SITE HEADER). */
export async function openHeaderEditor(page) {
  const f = previewOf(page);
  const fr = await (await f.frameElement()).boundingBox();
  const hb = await f.evaluate(() => { const h = document.querySelector('header'); const r = h.getBoundingClientRect(); return { x: r.x + r.width / 2, y: r.y + r.height / 2 }; });
  await page.mouse.move(fr.x + hb.x, fr.y + hb.y);
  await sleep(1500);
  await f.getByText(/edit site header/i).first().click({ timeout: 10000 });
  await sleep(3000);
}

/** The header's saved settings (data-current-styles on the header). */
export const headerStyles = (page) => previewOf(page).evaluate(() => { try { return JSON.parse(document.querySelector('header')?.getAttribute('data-current-styles') || 'null'); } catch { return null; } });

/**
 * The header button's text and link: header editor > click the button > Edit Button > Content:
 * "Button Text" field, LINK > EDIT (a link field). Leaves the header editor open (save after).
 */
export async function setHeaderButton(page, { text, link }) {
  await openHeaderEditor(page);
  const f = previewOf(page);
  const fr = await (await f.frameElement()).boundingBox();
  const box = await f.evaluate(() => { const e = [...document.querySelectorAll('.header-actions-action--cta a')].find((x) => x.getBoundingClientRect().width > 0); const r = e?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; });
  if (!box) throw new Error('the header has no button shown (switch the header button on first)');
  await page.mouse.click(fr.x + box.x, fr.y + box.y);
  await sleep(2000);
  await page.getByRole('button', { name: 'Edit Button' }).click({ timeout: 8000 });
  await sleep(2000);
  await page.getByRole('button', { name: 'Content', exact: true }).filter({ visible: true }).first().click({ timeout: 5000 }).catch(() => {});
  await sleep(800);
  const form = page.locator('[data-test="site-header-editor-form"]').filter({ visible: true }).first();
  const field = form.getByLabel('Button Text', { exact: true }).first();
  await field.click();
  await field.fill(text);
  await sleep(600);
  if (link) {
    await form.getByRole('button', { name: /^edit$/i }).first().click({ timeout: 8000 });
    await sleep(1800);
    const url = page.locator('input[type="text"], input[type="url"], input:not([type])').filter({ visible: true }).last();
    await url.click();
    await page.keyboard.press('Control+A');
    await page.keyboard.insertText(link);
    await sleep(500);
    const apply = page.getByRole('button', { name: /^(apply|save|done|ok)$/i }).filter({ visible: true });
    if (await apply.count()) await apply.last().click({ timeout: 8000 }); else await page.keyboard.press('Enter');
    await sleep(1500);
  }
  const shown = await form.innerText().catch(() => '');
  return { shown: shown.replace(/\s+/g, ' ').slice(0, 200) };
}

/**
 * Site title and logo sizes: header editor > click the logo > "Edit Site Title & Logo": SITE TITLE
 * (shown in browser tabs and search results; "Your Site Title" by default), Logo Height and Mobile
 * Logo Max Height (Squarespace's default 30px makes the logo tiny on phones, 2026-11-21).
 * Sliders are moved with the keyboard and read back from their value.
 */
export async function setTitleAndLogo(page, { title = null, logoHeight = null, mobileLogoHeight = null } = {}) {
  await openHeaderEditor(page);
  const f = previewOf(page);
  const fr = await (await f.frameElement()).boundingBox();
  const lb = await f.evaluate(() => { const e = [...document.querySelectorAll('header .header-title-logo, header .header-title')].find((x) => x.getBoundingClientRect().width > 0); const r = e?.getBoundingClientRect(); return r ? { x: r.x + r.width / 2, y: r.y + r.height / 2 } : null; });
  if (!lb) throw new Error('the header has no site title or logo to click');
  await page.mouse.click(fr.x + lb.x, fr.y + lb.y); await sleep(1500);
  await page.getByRole('button', { name: 'Edit Site Title & Logo' }).filter({ visible: true }).first().click({ timeout: 8000 });
  await sleep(2500);
  const done = {};
  if (title) {
    const t = page.getByLabel(/site title/i).filter({ visible: true }).first();
    const box = (await t.count()) ? t : page.locator('input[type="text"], input:not([type])').filter({ visible: true }).first();
    await box.click(); await box.fill(title); await sleep(600);
    done.title = await box.inputValue().catch(() => null);
  }
  // A slider by its label: read min/max/value, then arrow keys to the wanted value.
  const slide = async (label, want) => {
    const handle = await page.evaluate((lab) => {
      const l = [...document.querySelectorAll('*')].find((e) => e.childElementCount === 0 && e.textContent.trim() === lab && e.getBoundingClientRect().width > 0);
      if (!l) return null;
      let p = l; let r = null;
      for (let k = 0; k < 5 && p && !r; k++) { p = p.parentElement; r = p?.querySelector('input[type="range"], [role="slider"]'); }
      if (!r) return null;
      r.setAttribute('data-kx-slider', lab);
      return { min: Number(r.min ?? r.getAttribute('aria-valuemin') ?? 0), max: Number(r.max ?? r.getAttribute('aria-valuemax') ?? 100), value: Number(r.value ?? r.getAttribute('aria-valuenow')), step: Number(r.step || 1) || 1 };
    }, label);
    if (!handle) throw new Error(`no "${label}" slider in the Site Title & Logo panel`);
    const el = page.locator(`[data-kx-slider="${label}"]`);
    await el.focus();
    const steps = Math.round((Math.max(handle.min, Math.min(handle.max, want)) - handle.value) / handle.step);
    for (let k = 0; k < Math.abs(steps); k++) await page.keyboard.press(steps > 0 ? 'ArrowRight' : 'ArrowLeft');
    await sleep(800);
    return Number(await el.evaluate((r) => r.value ?? r.getAttribute('aria-valuenow')));
  };
  if (logoHeight) done.logoHeight = await slide('Logo Height', logoHeight);
  if (mobileLogoHeight) done.mobileLogoHeight = await slide('Mobile Logo Max Height', mobileLogoHeight);
  await page.keyboard.press('Escape'); await sleep(800);
  return done;
}

/**
 * FOOTER MODE for a browser context: every helper finds "the page's sections" with
 * el.closest('footer, header') (to skip the header and footer). In footer mode that test is turned
 * around inside the site frame, so the helpers see ONLY the footer's sections (index 0 = the first
 * footer section) and the same section builder builds the footer. Use a context of its own.
 */
const FOOTER_MODE = `(() => {
  if (location.pathname.startsWith('/config')) return;
  const orig = Element.prototype.closest;
  Element.prototype.closest = function (sel) {
    if (sel === 'footer, header' || sel === 'header, footer') return orig.call(this, 'footer') ? orig.call(this, 'header') : this;
    return orig.call(this, sel);
  };
})();`;

/** Scrolls the editor preview to the bottom (where the footer is). */
async function toBottom(page) {
  const f = previewOf(page);
  const fr = await (await f.frameElement()).boundingBox();
  await page.mouse.move(fr.x + fr.width / 2, fr.y + fr.height / 2);
  for (let i = 0; i < 40; i++) { await page.mouse.wheel(0, 1500); await sleep(120); }
  await sleep(1500);
}

/**
 * Removes ONE footer section, found by its own id, in footer edit mode: one of its blocks is focused, Escape selects
 * the section, then the section toolbar's delete button (anywhere on the tall window: the footer sits low, so the
 * page helper's "toolbar in the top 1000px" search never finds it) and the confirmation. Exactly that id must go.
 */
async function removeFooterSection(page, id) {
  const { sectionsNow } = await import('./builder.js');
  const before = (await sectionsNow(page)).map((s) => s.id);
  const sec = (await sectionsNow(page)).find((s) => s.id === id);
  if (!sec?.blocks[0]) throw new Error(`footer section ${id} has no block to select it by`);
  const f = previewOf(page);
  for (let i = 0; i < 3; i++) { await page.keyboard.press('Escape'); await sleep(300); }
  await f.evaluate((sid) => document.querySelector(`section[data-section-id="${sid}"]`)?.scrollIntoView({ block: 'center' }), id); await sleep(1200);
  // Select the section by clicking its side margin (outside the grid, no block there), as a person does.
  const fb = await (await f.frameElement()).boundingBox();
  const rect = async () => f.evaluate((sid) => { const b = document.querySelector(`section[data-section-id="${sid}"]`)?.getBoundingClientRect(); return b ? { x: b.x, y: b.y, w: b.width, h: b.height } : null; }, id);
  const r0 = await rect();
  if (!r0 || !fb) throw new Error(`footer section ${id} is not on screen`);
  await page.mouse.click(fb.x + r0.x + 8, fb.y + r0.y + Math.min(r0.h / 2, 120)); await sleep(1800);
  // Of all visible delete buttons, only one whose toolbar sits on THIS section counts (25 Nov: the first visible
  // one belonged to the other footer section, and the new footer was removed; the safety check left unsaved).
  const findDel = async () => {
    const r = await rect();
    for (const w of [f, page]) {
      const all = w.locator('[data-test="toolbar-button-delete"]');
      for (let i = 0; i < await all.count(); i++) {
        const b = await all.nth(i).boundingBox().catch(() => null);
        if (!b || !(await all.nth(i).isVisible().catch(() => false))) continue;
        const yy = b.y - fb.y; // boundingBox is relative to the main page, also for elements in the frame
        if (yy >= r.y - 70 && yy <= r.y + r.h) return all.nth(i);
      }
    }
    return null;
  };
  const del = await findDel();
  if (!del) throw new Error('the section delete button did not show');
  await del.click({ timeout: 15000 }); await sleep(1500);
  const confirm = page.getByRole('button', { name: /^(remove|delete|confirm)$/i }).filter({ visible: true }).last();
  if (await confirm.count()) await confirm.click({ timeout: 15000 });
  await sleep(2500);
  const after = (await sectionsNow(page)).map((s) => s.id);
  const lost = before.filter((x) => !after.includes(x));
  if (lost.length !== 1 || lost[0] !== id) throw new Error(`footer removal went wrong (${lost.join(', ') || 'nothing'} removed, not ${id}); leaving without saving`);
}

/**
 * Builds the site footer from one builder section (design-to-source footerToSource) in the editor of
 * page `urlId`: footer ADD SECTION > blank section, then every block as on a page. Refuses when the
 * footer already has content (the owner's footer is never replaced). `dry` leaves without saving.
 */
export async function buildFooter(ctx, urlId, sec, { log = console.log, dry = false, replace = null } = {}) {
  const { buildSourceSection, waitEditable, removeSectionAt } = await import('./copy-page.js');
  const { sectionsNow, DRAG } = await import('./builder.js');
  DRAG.edge = 40;
  await ctx.addInitScript(FOOTER_MODE);
  const page = await enterEdit(ctx, urlId);
  await waitEditable(page);
  // The footer is the bottom of the page: the page cannot scroll further, and drags must stay 220px
  // from the window's edges. A tall window keeps every footer row inside the safe area.
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 1696, height: 2000 });
  await sleep(1500);
  // The footer has its OWN edit mode (rule: EDIT SITE FOOTER): without it its section shows no toolbar, so it can
  // be neither saved (Save Section) nor removed, and a new section would go to the page (25 Nov: "the Save Section
  // button is not shown").
  await toBottom(page);
  {
    const f = previewOf(page);
    const fb = await (await f.frameElement()).boundingBox();
    const r = await f.evaluate(() => { const b = document.querySelector('footer')?.getBoundingClientRect(); return b ? { x: b.x + b.width / 2, y: b.y + Math.min(60, b.height / 2) } : null; });
    if (r) { await page.mouse.move(fb.x + r.x, fb.y + r.y); await sleep(1500); }
    const edit = (await f.getByText(/^edit site footer$/i).filter({ visible: true }).count()) ? f.getByText(/^edit site footer$/i).filter({ visible: true }) : page.getByText(/^edit site footer$/i).filter({ visible: true });
    if (await edit.count()) { await edit.first().click({ timeout: 15000 }); await sleep(3500); log('  footer edit mode on'); } else log('  NOTE: no "Edit site footer" button (footer may be editable inline)');
  }
  const before = await sectionsNow(page);
  const blocksBefore = before.reduce((n, s) => n + s.blocks.length, 0);
  if (blocksBefore && !replace) { await exitWithoutSaving(page); return { skipped: `the footer already has ${before.length} section(s) with ${blocksBefore} block(s); left as it is` }; }
  // REPLACE (owner: exactly ONE global footer): the existing footer section(s) are first kept with Save Section
  // ("<replace.name>"), the new section is built and saved, and only then are the old sections (found by their
  // own ids, never by counting) removed, so the site never has no footer and the original can be put back.
  // replace.removeOnly: the new section is already built and saved (an earlier run stopped at the removal): only
  // the named old sections are removed, nothing is built again.
  const oldIds = replace?.removeOnly?.length ? replace.removeOnly.filter((x) => before.some((s) => s.id === x)) : before.map((s) => s.id).filter(Boolean);
  if (replace?.removeOnly && !replace.alreadySaved) { await exitWithoutSaving(page); throw new Error('refused: the original footer was not kept with Save Section yet'); }
  if (blocksBefore && replace && !dry) {
    if (!replace.alreadySaved) {
      const { saveSectionAs } = await import('./footer-swap.js');
      for (let k = 0; k < before.length; k++) if (before[k].blocks.length) await saveSectionAs(page, k, before.length > 1 ? `${replace.name} (${k + 1})` : replace.name);
      replace.onSaved?.();
      log(`  original footer kept with Save Section as "${replace.name}"`);
    }
  }
  if (!replace?.removeOnly) {
    await toBottom(page);
    const r = await buildSourceSection(page, sec, log);
    await page.screenshot({ path: path.join('data', 'builder', 'footer-built.png') }).catch(() => {});
    if (dry) { await exitWithoutSaving(page); return { dry: true, ids: r.ids }; }
    await saveNow(page);
    await sleep(3000);
  }
  if (replace && oldIds.length) {
    for (const id of oldIds) {
      const now = (await sectionsNow(page)).map((s) => s.id);
      const k = now.indexOf(id);
      if (k < 0) continue;
      if (now.length < 2) throw new Error('refused to remove the only footer section');
      // Only a button that did not show falls back to the page helper; a wrong removal stops (nothing saved).
      await removeFooterSection(page, id).catch(async (e) => { if (!/did not show/.test(String(e.message))) throw e; log(`  footer section remove (own way): ${String(e.message).split('\n')[0]}; trying the page way`); await removeSectionAt(page, k); });
      log(`  old footer section ${id} removed`);
    }
    await saveNow(page);
    await sleep(3000);
  }
  const after = await sectionsNow(page);
  await exitWithoutSaving(page).catch(() => {});
  return { sections: after.length, blocks: after.at(-1)?.blocks.length ?? 0, expected: sec.blocks.length, oldLeft: after.filter((s) => oldIds.includes(s.id)).length };
}

/**
 * Puts every footer block on its planned grid place (blocks matched by type and their order in the
 * plan), top layer first so nothing is covered, then sets the footer's rows and saves.
 */
export async function repairFooter(ctx, urlId, sec, { log = console.log } = {}) {
  const { waitEditable, placeBlock } = await import('./copy-page.js');
  const { sectionsNow, DRAG } = await import('./builder.js');
  DRAG.edge = 40;
  const { setSectionRows } = await import('./practice.js');
  await ctx.addInitScript(FOOTER_MODE);
  const page = await enterEdit(ctx, urlId);
  await waitEditable(page);
  // The footer is the bottom of the page: the page cannot scroll further, and drags must stay 220px
  // from the window's edges. A tall window keeps every footer row inside the safe area.
  await page.setViewportSize({ width: page.viewportSize()?.width ?? 1696, height: 2000 });
  await sleep(1500);
  await toBottom(page);
  const now = (await sectionsNow(page))[0]?.blocks ?? [];
  if (!now.length) throw new Error('the footer has no blocks to repair');
  // Match by TEXT (the blocks come back in another order after a save); blocks without text by type.
  const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim().toLowerCase();
  const pairs = []; const used = new Set();
  for (const b of sec.blocks) {
    const want = plain(b.html).slice(0, 18);
    const hit = now.find((x) => !used.has(x.id) && x.type === b.type && (want ? plain(x.text).startsWith(want) : true));
    if (hit) { used.add(hit.id); pairs.push({ b, id: hit.id }); } else log(`  ${b.type} "${want}": not found in the footer`);
  }
  pairs.sort((x, y) => (Number(y.b.z) || 0) - (Number(x.b.z) || 0)); // top layer first
  // A new footer section is short: give it its rows FIRST, or blocks cannot be moved down into them.
  if (sec.editor?.rowCount) await setSectionRows(page, 0, sec.editor.rowCount + 4).catch((e) => log(`  rows not set (${e.message.split(String.fromCharCode(10))[0]})`));
  for (const { b, id } of pairs) {
    const s = await placeBlock(page, id, 0, b.col, b.row, { tall: b.type === 'html' || b.type === 'code' }).catch((e) => ({ error: e.message.split(String.fromCharCode(10))[0] }));
    log(s.error ? `  ${b.type}: NOT placed (${s.error})` : `  ${b.type} -> c${s.c1}-${s.c2} r${s.r1}-${s.r2} (plan c${b.col.join('-')} r${b.row.join('-')})`);
  }
  if (sec.editor?.rowCount) await setSectionRows(page, 0, sec.editor.rowCount).catch((e) => log(`  rows not set (${e.message.split(String.fromCharCode(10))[0]})`));
  await saveNow(page);
  await sleep(3000);
  const after = (await sectionsNow(page))[0]?.blocks ?? [];
  await exitWithoutSaving(page).catch(() => {});
  return after.map((x) => `${x.type} c${x.col?.join?.('-') ?? x.col} r${x.row?.join?.('-') ?? x.row}`);
}

/**
 * The footer's PHONE layout (Squarespace's automatic one put "©" above the contact details): the
 * normal phone step, run in footer mode on a record of its own (data/copies/d-<client>-footer).
 */
export async function footerPhone(clientId, urlId, sec) {
  const fs = await import('node:fs');
  const { DATA } = await import('../server/util.js');
  const { phone } = await import('./copy-page.js');
  const { DRAG } = await import('./builder.js');
  DRAG.edge = 40;
  const name = `d-${clientId}-footer`;
  const dir = path.join(DATA, 'copies', name);
  fs.mkdirSync(dir, { recursive: true });
  fs.writeFileSync(path.join(dir, 'source.json'), JSON.stringify({ design: true, footer: true, client: clientId, address: urlId, name, sections: [{ ...sec, index: 0 }] }, null, 1));
  fs.writeFileSync(path.join(dir, 'state.json'), JSON.stringify({ title: 'Site footer', urlId, named: true, sections: [{ done: true, ids: {} }] }, null, 1));
  const shared = await practiceBrowser();
  try {
    await shared.ctx.addInitScript(FOOTER_MODE);
    await phone(name, { shared });
  } finally {
    await shared.hidden.close();
  }
}

async function main() {
  const [cmd, a, b] = process.argv.slice(2);
  const dry = process.argv.includes('--dry');
  const { hidden, ctx } = await practiceBrowser();
  try {
    if (cmd === 'header-button') {
      const page = await enterEdit(ctx, process.env.SQSP_PAGE ?? '');
      await sleep(4000);
      const r = await setHeaderButton(page, { text: a, link: b });
      console.log('header editor shows:', r.shown);
      await page.screenshot({ path: path.join('data', 'builder', 'header-button.png') }).catch(() => {});
      if (dry) { await exitWithoutSaving(page); console.log('dry run: left without saving'); return; }
      await saveNow(page);
      await sleep(3000);
      const page2 = await enterEdit(ctx, process.env.SQSP_PAGE ?? '');
      const st = await headerStyles(page2);
      await exitWithoutSaving(page2);
      const ok = st?.action?.buttonText === a && (!b || st?.action?.href === b);
      console.log(`${ok ? 'CHECK OK' : 'CHECK FAILED'}: header button "${st?.action?.buttonText}" -> ${st?.action?.href}`);
      if (!ok) process.exitCode = 1;
    } else if (cmd === 'title-logo') {
      // node squarespace/site-parts.js title-logo "<site title>" <logo height px> <mobile logo max height px> [--dry]
      const page = await enterEdit(ctx, process.env.SQSP_PAGE ?? '');
      await sleep(4000);
      const r = await setTitleAndLogo(page, { title: a, logoHeight: Number(b) || null, mobileLogoHeight: Number(process.argv[5]) || null });
      console.log('set:', JSON.stringify(r));
      await page.screenshot({ path: path.join('data', 'builder', 'title-logo.png') }).catch(() => {});
      if (dry) { await exitWithoutSaving(page); console.log('dry run: left without saving'); return; }
      await saveNow(page);
      console.log('saved');
    } else if (cmd === 'footer') {
      // node squarespace/site-parts.js footer <clientId> [--dry]: the footer of the client's design plan.
      const fs = await import('node:fs');
      const { DATA } = await import('../server/util.js');
      const { footerToSource } = await import('./design-to-source.js');
      const plan = JSON.parse(fs.readFileSync(path.join(DATA, 'clients', a, 'design.json'), 'utf8')).plan;
      const links = JSON.parse(process.env.SQSP_LINKS ?? '{}');
      const src = footerToSource(plan, { linkFor: (s) => links[s] ?? s });
      if (!src) { console.log('the design plan has no footer'); return; }
      if (process.argv.includes('--phone')) { await footerPhone(a, process.env.SQSP_PAGE ?? '', src.section); console.log('footer phone layout done'); return; }
      const r = process.argv.includes('--repair')
        ? { placed: await repairFooter(ctx, process.env.SQSP_PAGE ?? '', src.section) }
        : await buildFooter(ctx, process.env.SQSP_PAGE ?? '', src.section, { dry });
      console.log(JSON.stringify(r));
      if (r.expected != null && r.blocks < r.expected) process.exitCode = 1;
    } else {
      console.log('usage: node squarespace/site-parts.js header-button "<text>" "<link>" [--dry] | footer <clientId> [--dry]');
    }
  } finally {
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'site-parts.js') {
  main().catch((e) => { console.error('Failed:', e.message.split('\n')[0]); process.exitCode = 1; });
}
