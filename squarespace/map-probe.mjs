// SQUARESPACE MAP PROBE (phase 1B, 3 Dec 2026; work order knowledge/archive/work-orders/squarespace-map-work-order.md Part A).
// PRACTICE SITE ONLY, page zz-map-test (one reused page; no page is made or deleted here).
//
//   node squarespace/map-probe.mjs list [--block "<text of a block>"]
//     Opens zz-map-test in the editor (shared browser, desktop size) and SAVES NOTHING: it reads what the editor offers
//     and writes the raw lists + pictures to data/sqsp-map/raw/<date>/:
//       add-block-menu.json   every item of the Add Block menu (by category)
//       block-toolbar-<kind>.json  the toolbar buttons of a selected block (one per block kind on the page)
//       block-editor-<kind>.json   the block editor's tabs and the controls of each tab
//       section-settings.json the section editor's tabs and the controls of each tab
//       site-styles.json      the Site Styles panel's first level
//     Then it leaves edit mode WITHOUT saving.
//   The completeness count (editor items vs map rows) is printed by: node scripts/sqsp-map.mjs count
//   node squarespace/map-probe.mjs stack <blockId> <blockId> [...]
//     RECORDS how a Stack is stored: selects the blocks in the editor, presses Stack Blocks, SAVES in the editor
//     (zz-map-test only), records the editor's write calls and the page data before / after (stack-record.json).
import { pacedEval } from './site-pace.mjs';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { practiceBrowser, enterEdit, previewOf, openBlockMenu, openSectionSettings, exitWithoutSaving, PRACTICE, EDITOR_VIEWPORT } from './practice.js';
import { withSaveLock } from './runtime.js';
import { openSiteTab } from './upload-image-data.mjs';
import { collectionOf } from './add-section-data.mjs';
import { pageDoc } from './page-data-blocks.mjs';
import { buildRunning } from './probe-page-calls.mjs';

export const MAP_PAGE = 'zz-map-test';
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
const day = () => new Date().toISOString().slice(0, 10);
export const RAW_DIR = (d = day()) => path.join(DATA, 'sqsp-map', 'raw', d);

/** Runs in a document: visible controls with a name (text / aria-label / title / data-test). */
function visibleControls(scope) {
  const root = scope ? document.querySelector(scope) : document;
  if (!root) return [];
  const vis = (el) => { const r = el.getBoundingClientRect(); const s = getComputedStyle(el); return r.width > 0 && r.height > 0 && s.visibility !== 'hidden' && s.display !== 'none' && s.opacity !== '0'; };
  return [...root.querySelectorAll('button, a[href], [role="button"], [role="menuitem"], [role="option"], [role="tab"], [role="switch"], [role="slider"], [role="radio"], [role="checkbox"], [role="combobox"], input, select, textarea, label, [data-test], [data-testid], h1, h2, h3, h4, legend')]
    .filter(vis)
    .map((el) => {
      const r = el.getBoundingClientRect();
      return {
        tag: el.tagName.toLowerCase(), role: el.getAttribute('role'),
        text: (el.innerText || el.value || '').replace(/\s+/g, ' ').trim().slice(0, 80),
        label: el.getAttribute('aria-label') || el.getAttribute('title') || null,
        test: el.getAttribute('data-test') || el.getAttribute('data-testid') || null,
        checked: el.getAttribute('aria-checked') ?? el.getAttribute('aria-pressed') ?? el.getAttribute('aria-selected') ?? null,
        box: [Math.round(r.x), Math.round(r.y), Math.round(r.width), Math.round(r.height)],
      };
    })
    .filter((c) => c.text || c.label || c.test)
    .slice(0, 800);
}
const key = (c) => `${c.tag}|${c.text}|${c.label}|${c.test}`;
async function both(page) {
  const main = await page.evaluate(visibleControls, null).catch(() => []);
  const f = previewOf(page);
  const frame = f ? await f.evaluate(visibleControls, null).catch(() => []) : [];
  return { main, frame };
}
const fresh = (before, after) => ({
  main: after.main.filter((c) => !new Set(before.main.map(key)).has(key(c))),
  frame: after.frame.filter((c) => !new Set(before.frame.map(key)).has(key(c))),
});
function save(dir, name, data) { fs.writeFileSync(path.join(dir, `${name}.json`), JSON.stringify(data, null, 1)); }
async function shot(page, dir, name) { await page.screenshot({ path: path.join(dir, `${name}.jpg`), type: 'jpeg', quality: 70 }).catch(() => {}); return path.relative(path.join(DATA, '..'), path.join(dir, `${name}.jpg`)).replace(/\\/g, '/'); }

/** The Add Block menu: every item (name + its category heading). Runs in the preview frame. */
function readBlockMenu() {
  const menu = document.querySelector('[data-test="insert-block-menu"]');
  if (!menu) return null;
  const items = []; let cat = null;
  const walk = (el) => {
    for (const ch of el.children) {
      const t = (ch.innerText || '').replace(/\s+/g, ' ').trim();
      const r = ch.getBoundingClientRect();
      const isHead = /^H[1-6]$/.test(ch.tagName) || (ch.children.length === 0 && t && t === t.toUpperCase() && t.length < 30 && r.height < 30);
      const isItem = ch.querySelector('svg, img') && r.height >= 30 && r.height <= 90 && t && t.length < 40 && !ch.querySelector('[data-test="insert-block-menu"]');
      if (isHead && !ch.querySelector('svg')) { cat = t; continue; }
      if (isItem && (ch.children.length === 0 || ![...ch.children].some((c) => c.querySelector('svg, img') && (c.innerText || '').trim() && c.getBoundingClientRect().height >= 30))) { items.push({ name: t, category: cat, test: ch.getAttribute('data-test') }); continue; }
      walk(ch);
    }
  };
  walk(menu);
  return { items, text: menu.innerText.replace(/\n+/g, ' | ').slice(0, 4000) };
}

/** Clicks the middle of the first block whose text includes `text` (or of block number `n`). */
async function selectBlock(page, { text = null, n = null }) {
  const f = previewOf(page);
  const fbox = await (await f.frameElement()).boundingBox();
  const r = await f.evaluate(({ text, n }) => {
    const all = [...document.querySelectorAll('section[data-section-id] .fe-block')].filter((e) => !e.closest('footer, header'));
    const el = text ? all.find((e) => (e.innerText || '').includes(text)) : all[n ?? 0];
    if (!el) return null;
    el.scrollIntoView({ block: 'center' });
    const b = el.getBoundingClientRect();
    return { x: b.x + Math.min(b.width / 2, 60), y: b.y + Math.min(b.height / 2, 20), cls: el.className };
  }, { text, n });
  if (!r) throw new Error(`no block ${text ? `with "${text}"` : `number ${n}`}`);
  await page.mouse.click(fbox.x + r.x, fbox.y + r.y);
  await sleep(1500);
  return r.cls;
}

/** Clicks each tab (role=tab) visible in the editor window and records the controls of each. */
async function readTabs(page, dir, prefix, base) {
  const tabs = await page.getByRole('tab').filter({ visible: true }).evaluateAll((els) => els.map((e) => (e.innerText || e.getAttribute('aria-label') || '').trim()).filter(Boolean));
  const out = { tabs, perTab: {} };
  for (const t of tabs) {
    await page.getByRole('tab', { name: t, exact: true }).filter({ visible: true }).first().click({ timeout: 5000 }).catch(() => {});
    await sleep(1200);
    const now = await both(page);
    out.perTab[t] = { controls: fresh(base, now).main.map((c) => ({ text: c.text, label: c.label, test: c.test, role: c.role, tag: c.tag, checked: c.checked })), shot: await shot(page, dir, `${prefix}-${t.toLowerCase().replace(/[^a-z0-9]+/g, '-')}`) };
  }
  return out;
}

export async function listEditor({ blockTexts = [] } = {}) {
  const practiceUrl = String(JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'config.json'), 'utf8')).squarespace?.practiceSite?.url ?? '').replace(/\/$/, '');
  if (!practiceUrl || String(PRACTICE ?? '').replace(/\/$/, '') !== practiceUrl) throw new Error(`map-probe runs on the practice site only (config.json squarespace.practiceSite; got ${PRACTICE})`);
  const busy = buildRunning(); if (busy) throw new Error(`a build holds a site lock (${busy.file}): not now`);
  process.env.SQSP_SHARED_CDP ||= 'http://127.0.0.1:9555';
  const dir = RAW_DIR(); fs.mkdirSync(dir, { recursive: true });
  const { hidden, ctx } = await practiceBrowser();
  const log = [];
  try {
    const page = await enterEdit(ctx, MAP_PAGE);
    await page.setViewportSize(EDITOR_VIEWPORT);
    const base0 = await both(page);
    save(dir, 'editor-edit-mode', { at: new Date().toISOString(), controls: base0 });
    await shot(page, dir, 'editor-edit-mode');
    // 1. Add Block menu
    try {
      const frame = await openBlockMenu(page, 0);
      await sleep(1500);
      // the menu may scroll: read, scroll to the end, read again
      const first = await frame.evaluate(readBlockMenu);
      await frame.evaluate(() => { const m = document.querySelector('[data-test="insert-block-menu"]'); const sc = [m, ...m.querySelectorAll('*')].find((e) => e.scrollHeight > e.clientHeight + 20); if (sc) sc.scrollTop = sc.scrollHeight; });
      await sleep(800);
      const second = await frame.evaluate(readBlockMenu);
      const items = [...new Map([...(first?.items ?? []), ...(second?.items ?? [])].map((i) => [i.name, i])).values()];
      save(dir, 'add-block-menu', { at: new Date().toISOString(), items, text: first?.text, shot: await shot(page, dir, 'add-block-menu') });
      log.push(`Add Block menu: ${items.length} items`);
      await page.keyboard.press('Escape'); await sleep(1000);
    } catch (e) { log.push(`Add Block menu NOT read: ${String(e.message).split('\n')[0]}`); }
    // 2. Each block kind on the page: toolbar, then its editor tabs
    const kinds = await previewOf(page).evaluate(() => [...document.querySelectorAll('section[data-section-id] .fe-block')].filter((e) => !e.closest('footer, header')).map((e, i) => ({ i, kind: String(e.querySelector('[data-definition-name]')?.getAttribute('data-definition-name') ?? 'unknown').split('.').pop(), text: (e.innerText || '').trim().slice(0, 30) })));
    const seen = new Set();
    for (const k of kinds) {
      if (seen.has(k.kind)) continue; seen.add(k.kind);
      if (blockTexts.length && !blockTexts.some((t) => k.text.includes(t))) continue;
      try {
        await page.keyboard.press('Escape'); await sleep(600);
        const before = await both(page);
        await selectBlock(page, { n: k.i });
        const after = await both(page);
        const tb = fresh(before, after);
        save(dir, `block-toolbar-${k.kind}`, { at: new Date().toISOString(), kind: k.kind, toolbar: tb, shot: await shot(page, dir, `block-toolbar-${k.kind}`) });
        // the pencil / Edit button opens the block editor
        const edit = page.getByRole('button', { name: /^edit$|edit block|^edit (text|image|shape|button|line)/i }).filter({ visible: true });
        let opened = false;
        if (await edit.count()) { await edit.first().click({ timeout: 5000 }).catch(() => {}); opened = true; }
        else { const fEdit = previewOf(page).getByRole('button', { name: /edit/i }).filter({ visible: true }); if (await fEdit.count()) { await fEdit.first().click({ timeout: 5000 }).catch(() => {}); opened = true; } }
        await sleep(2000);
        const ed = await both(page);
        const tabs = opened ? await readTabs(page, dir, `block-editor-${k.kind}`, after) : null;
        save(dir, `block-editor-${k.kind}`, { at: new Date().toISOString(), kind: k.kind, opened, panel: fresh(after, ed), tabs, shot: await shot(page, dir, `block-editor-${k.kind}`) });
        log.push(`block ${k.kind}: toolbar ${tb.main.length + tb.frame.length} controls; editor ${opened ? `tabs ${tabs?.tabs?.join('/')}` : 'NOT opened'}`);
        await page.keyboard.press('Escape'); await sleep(800); await page.keyboard.press('Escape'); await sleep(800);
      } catch (e) { log.push(`block ${k.kind}: ${String(e.message).split('\n')[0]}`); }
    }
    // 2b. the Align Vertically menu of a text block
    try {
      await page.keyboard.press('Escape'); await sleep(600);
      await selectBlock(page, { n: kinds.find((k) => k.kind === 'html')?.i ?? 0 });
      const before = await both(page);
      await page.getByRole('button', { name: /align vertically/i }).filter({ visible: true }).first().click({ timeout: 5000 });
      await sleep(1200);
      const after = await both(page);
      save(dir, 'block-align-menu', { at: new Date().toISOString(), menu: fresh(before, after), shot: await shot(page, dir, 'block-align-menu') });
      log.push(`Align Vertically menu: ${fresh(before, after).main.map((c) => c.label || c.text).join(' / ')}`);
      await page.keyboard.press('Escape'); await sleep(800);
    } catch (e) { log.push(`Align Vertically menu NOT read: ${String(e.message).split('\n')[0]}`); }
    // 2c. the text toolbar while typing in a text block (formats, colour, highlight, scale text ...)
    try {
      await page.keyboard.press('Escape'); await sleep(600); await page.keyboard.press('Escape'); await sleep(600);
      const before = await both(page);
      const f = previewOf(page); const fbox = await (await f.frameElement()).boundingBox();
      const r = await f.evaluate(() => { const e = [...document.querySelectorAll('section[data-section-id] .fe-block')].find((b) => /^Control$/.test((b.innerText || '').trim())); if (!e) return null; e.scrollIntoView({ block: 'center' }); const p = e.querySelector('p') ?? e; const b = p.getBoundingClientRect(); return { x: b.x + 10, y: b.y + b.height / 2 }; });
      if (!r) throw new Error('no text block "Control" on the page');
      // select the block, press Write (starts typing in it), then select its words: the text toolbar shows
      await page.mouse.click(fbox.x + r.x, fbox.y + r.y); await sleep(1000);
      await page.getByRole('button', { name: 'Write', exact: true }).filter({ visible: true }).first().click({ timeout: 8000 }).catch(async () => { await page.mouse.dblclick(fbox.x + r.x, fbox.y + r.y); });
      await sleep(1200);
      await f.evaluate(() => { const el = document.activeElement?.isContentEditable ? document.activeElement : document.querySelector('.ProseMirror, [contenteditable="true"]'); if (!el) return; el.focus(); const p = el.querySelector('p, h1, h2, h3, h4') ?? el; const rg = document.createRange(); rg.selectNodeContents(p); const sel = getSelection(); sel.removeAllRanges(); sel.addRange(rg); document.dispatchEvent(new Event('selectionchange')); });
      await page.mouse.move(fbox.x + r.x + 5, fbox.y + r.y); await sleep(1500);
      const after = await both(page);
      save(dir, 'text-toolbar', { at: new Date().toISOString(), toolbar: fresh(before, after), shot: await shot(page, dir, 'text-toolbar') });
      log.push(`text toolbar: ${[...fresh(before, after).main, ...fresh(before, after).frame].map((c) => c.label || c.text).filter(Boolean).slice(0, 40).join(' / ')}`);
      await page.keyboard.press('Escape'); await sleep(800); await page.keyboard.press('Escape'); await sleep(800);
    } catch (e) { log.push(`text toolbar NOT read: ${String(e.message).split('\n')[0]}`); }
    // 2d. TWO blocks selected (shift + click): the multi-select toolbar (Stack / group?)
    try {
      await page.keyboard.press('Escape'); await sleep(600);
      const before = await both(page);
      const f = previewOf(page); const fbox = await (await f.frameElement()).boundingBox();
      const pts = await f.evaluate(() => { const bs = [...document.querySelectorAll('section[data-section-id] .fe-block')].filter((e) => !e.closest('footer, header')).slice(0, 2); bs[0].scrollIntoView({ block: 'center' }); return bs.map((e) => { const b = e.getBoundingClientRect(); return { x: b.x + Math.min(b.width / 2, 60), y: b.y + Math.min(b.height / 2, 20) }; }); });
      await page.mouse.click(fbox.x + pts[0].x, fbox.y + pts[0].y); await sleep(1000);
      await page.keyboard.down('Shift'); await page.mouse.click(fbox.x + pts[1].x, fbox.y + pts[1].y); await page.keyboard.up('Shift'); await sleep(1500);
      const after = await both(page);
      save(dir, 'multi-select-toolbar', { at: new Date().toISOString(), toolbar: fresh(before, after), shot: await shot(page, dir, 'multi-select-toolbar') });
      log.push(`multi-select toolbar: ${[...fresh(before, after).main, ...fresh(before, after).frame].map((c) => c.label || c.text).filter(Boolean).join(' / ') || '(nothing new)'}`);
      await page.keyboard.press('Escape'); await sleep(800);
    } catch (e) { log.push(`multi-select toolbar NOT read: ${String(e.message).split('\n')[0]}`); }
    // 3. Section settings (section 1, and section 2 that has a background photo: overlay / effects show there)
    for (const si of [0, 1]) {
      try {
        await page.keyboard.press('Escape'); await sleep(800);
        const before = await both(page);
        await openSectionSettings(page, si);
        const tabs = await readTabs(page, dir, `section-settings-${si + 1}`, before);
        save(dir, si === 0 ? 'section-settings' : `section-settings-${si + 1}`, { at: new Date().toISOString(), tabs, shot: await shot(page, dir, `section-settings-${si + 1}`) });
        log.push(`section ${si + 1} settings: tabs ${tabs.tabs.join('/')}`);
        await page.keyboard.press('Escape'); await sleep(1000);
      } catch (e) { log.push(`section ${si + 1} settings NOT read: ${String(e.message).split('\n')[0]}`); }
    }
    // 4. Section toolbar (select the section: its own buttons)
    try {
      await page.keyboard.press('Escape'); await sleep(600);
      const before = await both(page);
      const f = previewOf(page); const fbox = await (await f.frameElement()).boundingBox();
      const r = await f.evaluate(() => { const s = [...document.querySelectorAll('section[data-section-id]')].filter((x) => !x.closest('footer, header'))[0]; const b = s.getBoundingClientRect(); return { x: b.right - 8, y: b.top + b.height / 2 }; });
      await page.mouse.click(fbox.x + r.x, fbox.y + r.y); await sleep(1500);
      const after = await both(page);
      save(dir, 'section-toolbar', { at: new Date().toISOString(), toolbar: fresh(before, after), shot: await shot(page, dir, 'section-toolbar') });
      log.push(`section toolbar: ${fresh(before, after).main.length} controls`);
    } catch (e) { log.push(`section toolbar NOT read: ${String(e.message).split('\n')[0]}`); }
    await exitWithoutSaving(page);
    fs.writeFileSync(path.join(dir, 'list.log'), log.join('\n'));
    return { dir, log };
  } finally {
    await hidden.close();
  }
}

/**
 * RECORD HOW SQUARESPACE STORES A STACK (work order 3.2 step 4: observed, not guessed). In the editor on zz-map-test:
 * select the given blocks (shift + click), press "Stack Blocks", SAVE in the editor (practice page only), and record
 * every write call of the editor tab (method, address, body) + the page data before and after. Output:
 * data/sqsp-map/raw/<date>/stack-record.json + pictures (editor before / after, live after).
 */
export async function recordStack(blockIds, { log = console.log } = {}) {
  const practiceUrl = String(JSON.parse(fs.readFileSync(path.join(path.dirname(fileURLToPath(import.meta.url)), '..', 'config.json'), 'utf8')).squarespace?.practiceSite?.url ?? '').replace(/\/$/, '');
  if (!practiceUrl || String(PRACTICE ?? '').replace(/\/$/, '') !== practiceUrl) throw new Error('recordStack runs on the practice site only');
  const busy = buildRunning(); if (busy) throw new Error(`a build holds a site lock (${busy.file}): not now`);
  process.env.SQSP_SHARED_CDP ||= 'http://127.0.0.1:9555';
  const dir = RAW_DIR(); fs.mkdirSync(dir, { recursive: true });
  const readDoc = async () => {
    const { tab, close } = await openSiteTab(practiceUrl);
    try { const cid = await collectionOf(tab, MAP_PAGE); return JSON.parse((await pacedEval(tab, pageDoc, { id: cid })).text); } finally { await close(); }
  };
  const before = await readDoc();
  const { hidden, ctx } = await practiceBrowser();
  const calls = [];
  try {
    const page = await enterEdit(ctx, MAP_PAGE);
    await page.setViewportSize(EDITOR_VIEWPORT);
    page.on('request', (r) => { if (r.method() !== 'GET' && /squarespace\.com\/api\//.test(r.url()) && !/events|tracing|census|log/i.test(r.url())) calls.push({ method: r.method(), url: r.url().replace(/^https:\/\/[^/]+/, ''), body: (r.postData() ?? '').slice(0, 3000) }); });
    const f = previewOf(page); const fbox = await (await f.frameElement()).boundingBox();
    const pts = await f.evaluate((ids) => ids.map((id) => { const e = document.querySelector(`.fe-block-${id}`); if (!e) return null; e.scrollIntoView({ block: 'center' }); const b = e.getBoundingClientRect(); return { x: b.x + Math.min(b.width / 2, 40), y: b.y + Math.min(b.height / 2, 12) }; }), blockIds);
    if (pts.some((p) => !p)) throw new Error(`not every block is on the page (${blockIds.join(', ')})`);
    // the points again after the last scroll (the first block may have moved)
    const pts2 = await f.evaluate((ids) => ids.map((id) => { const b = document.querySelector(`.fe-block-${id}`).getBoundingClientRect(); return { x: b.x + Math.min(b.width / 2, 40), y: b.y + Math.min(b.height / 2, 12) }; }), blockIds);
    // a fresh editor loses its first click (3 Dec 2026): a warm-up click on the page side + Escape first
    await page.mouse.click(fbox.x + 8, fbox.y + pts2[0].y); await sleep(800); await page.keyboard.press('Escape'); await sleep(600);
    await page.mouse.move(fbox.x + pts2[0].x, fbox.y + pts2[0].y); await sleep(300);
    await page.mouse.click(fbox.x + pts2[0].x, fbox.y + pts2[0].y); await sleep(1200);
    await page.keyboard.down('Shift'); for (const p of pts2.slice(1)) { await page.mouse.move(fbox.x + p.x, fbox.y + p.y); await sleep(300); await page.mouse.click(fbox.x + p.x, fbox.y + p.y); await sleep(800); } await page.keyboard.up('Shift'); await sleep(1200);
    await shot(page, dir, 'stack-selected');
    await page.getByRole('button', { name: /^stack blocks$/i }).filter({ visible: true }).first().click({ timeout: 8000 });
    await sleep(3000);
    const panel = await both(page);
    await shot(page, dir, 'stack-made');
    save(dir, 'stack-panel', { at: new Date().toISOString(), controls: panel });
    const btn = page.locator('[data-test="frameToolbarSave"]');
    await withSaveLock(async () => { await btn.click({ timeout: 15000 }); for (let i = 0; i < 25 && (await btn.isEnabled().catch(() => false)); i++) await sleep(1000); });
    await sleep(3000);
    await shot(page, dir, 'stack-saved-editor');
    await exitWithoutSaving(page);
  } finally { await hidden.close(); }
  const after = await readDoc();
  const ids = new Set(blockIds);
  const find = (d) => { for (const s of (d.regions ?? []).flatMap((r) => r.sections ?? [])) for (const g of s.fluidEngineContext?.gridContents ?? []) { const v = g.content?.value; const txt = JSON.stringify(g); if ([...ids].some((id) => txt.includes(id)) && v) return { sectionId: s.id, entry: g }; } return null; };
  const out = { at: new Date().toISOString(), blockIds, calls, before: find(before), after: find(after), afterSection: (() => { const f2 = find(after); return f2 ? (after.regions ?? []).flatMap((r) => r.sections ?? []).find((s) => s.id === f2.sectionId)?.fluidEngineContext?.gridContents?.map((g) => ({ def: g.content?.value?.definitionName, id: g.content?.value?.id, keys: Object.keys(g.content?.value?.value ?? {}) })) : null; })() };
  save(dir, 'stack-record', out);
  log(`stack: ${calls.length} write call(s); the stacked blocks now sit in: ${JSON.stringify(out.afterSection)?.slice(0, 600)}`);
  return out;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, ...rest] = process.argv.slice(2);
  const opt = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : null; };
  if (cmd === 'stack') {
    import('./site-pace.mjs').then(({ heavyRun }) => heavyRun(PRACTICE, 'map probe stack', () => recordStack(rest.filter((x) => !x.startsWith('--'))))).catch((e) => { console.error(`STOPPED: ${e.message}`); process.exitCode = 1; });
  } else if (cmd === 'list') {
    import('./site-pace.mjs').then(({ heavyRun }) => heavyRun(PRACTICE, 'map probe list', () => listEditor({ blockTexts: opt('--block') ? [opt('--block')] : [] }))).then((r) => { console.log(r.log.join('\n')); console.log(`raw lists: ${r.dir}`); }).catch((e) => { console.error(`STOPPED: ${e.message}`); process.exitCode = 1; });
  } else { console.log('Usage: node squarespace/map-probe.mjs list [--block "<text>"] | stack <blockId> <blockId> [...]'); process.exitCode = 1; }
}
