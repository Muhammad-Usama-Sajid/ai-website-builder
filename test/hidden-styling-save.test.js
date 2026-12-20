// PHASE 3 (3 Dec 2026, TOOL-FIX-PLAN "hidden styling cannot be saved"): ONE check (squarespace/code-rules.mjs) is used
// by the finish gate AND at the moment of saving. One test per refusal kind; each fails on the old tool, where
// saveDocument / saveCustomCss sent whatever they were given (the gate found it later, or never: transforms on a turned
// shape, code injection, a CSS part added twice through another save path).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { saveDocument } from '../squarespace/page-data-blocks.mjs';
import { saveCustomCss, SITE_BACKUPS } from '../squarespace/site-styles-data.mjs';
import { hiddenStyling, pageSaveRefusal, cssSaveRefusal, injectionItems } from '../squarespace/code-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const tmp = fs.mkdtempSync(path.join(fs.realpathSync(process.env.TEMP ?? process.env.TMP ?? '/tmp'), 'hidden-save-'));
// CHANGED W3b G4 (3 Dec 2026): a block has a desktop place, as every real page document has (the save step now STOPS on
// a page document without the known shape, squarespace/stop-tell.mjs pageShapeFaults); the checks below are unchanged
const blk = (id, def, value) => ({ content: { value: { id, definitionName: `website.components.${def}`, value } }, layout: { desktop: { start: { x: 0, y: 0 }, end: { x: 4, y: 2 } }, mobile: {} } });
const page = (extra = []) => ({ regions: [{ sections: [{ id: 's1', fluidEngineContext: { gridContents: [blk('t1', 'html', { engine: 'wysiwyg', html: '<p style="white-space:pre-wrap;">Hello</p>' }), ...extra] } }] }] });
const neutral = (over = {}) => ({ offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: 0 } }, opacity: { unit: '%', value: 100 }, rotation: { z: { unit: 'deg', value: 0 } }, scale: { x: { unit: '%', value: 100 }, y: { unit: '%', value: 100 } }, skew: { x: { unit: 'deg', value: 0 }, y: { unit: 'deg', value: 0 } }, ...over });

/** A fake signed-in tab of the PRACTICE site: GET returns the page, a PUT is recorded (it must never come). */
function fakeTab(docText) {
  const puts = [];
  return { puts, url: () => 'https://maple-river-k3d1.squarespace.com/robots.txt', evaluate: async (_fn, { body }) => { if (body != null) { puts.push(body); return { status: 200, text: '' }; } return { status: 200, text: docText, crumb: true }; } };
}
/** Tries ONE page save that adds `extra` blocks; returns { error, puts }. */
async function trySave(extra) {
  const tab = fakeTab(JSON.stringify(page()));
  let error = null;
  try {
    await saveDocument(tab, 'c1', { change: (doc) => { doc.regions[0].sections[0].fluidEngineContext.gridContents.push(...extra); return { changed: 1 }; }, check: () => null, backupDir: path.join(tmp, 'b'), log: () => {}, withSaveLock: (f) => f() });
  } catch (e) { error = String(e.message); }
  return { error, puts: tab.puts };
}

test('1. an inline text style is refused at save (the editor colour span, pre-wrap and text-align pass)', async () => {
  const bad = await trySave([blk('t2', 'html', { engine: 'wysiwyg', html: '<h2 style="white-space:pre-wrap;font-size:min(50px, 3.4vw);line-height:1.1;">Big</h2>' })]);
  assert.match(bad.error ?? '', /^HIDDEN STYLING: NOT SAVED.*CODE RULE inline text style \[block t2\]/);
  assert.equal(bad.puts.length, 0, 'nothing was sent');
  const ok = await trySave([blk('t3', 'html', { engine: 'wysiwyg', html: '<h2 style="text-align:center;white-space:pre-wrap;">Fine <span class="sqsrte-text-color--custom" style="color:#BF602E">copper</span></h2>' })]);
  assert.equal(ok.error, null); assert.equal(ok.puts.length, 1);
});

test('2. <style> / <script> in a code block that is not on the owner list is refused at save', async () => {
  const style = await trySave([blk('c1', 'code', { html: '<div class="zz-pill">NEW</div><style>.zz-pill{border-radius:99px;padding:4px 12px}</style>' })]);
  assert.match(style.error ?? '', /HIDDEN STYLING: NOT SAVED.*CODE RULE coded part \[block c1\]/); assert.equal(style.puts.length, 0);
  const leak = await trySave([blk('c2', 'code', { html: '<div class="x"></div><style>.fe-block h2{font-size:60px}</style>' })]);
  assert.match(leak.error ?? '', /CODE RULE style on native blocks \[block c2\]/); assert.equal(leak.puts.length, 0);
  const script = await trySave([blk('c3', 'code', { html: '<div class="x">hello there friends</div><script>document.title="x"</script>' })]);
  assert.match(script.error ?? '', /CODE RULE script \[block c3\]/); assert.equal(script.puts.length, 0);
  // CHANGED in W2 F (owner D7, 3 Dec 2026): a NEW part passes the save only with his real approval (a board comment "OK
  // CODE ..." or the approved-design snapshot). Before W2 free words in "ownerDecision" were enough; now they are not.
  const html = '<div class="zz-ic"><svg viewBox="0 0 24 24"><circle cx="12" cy="12" r="9"/></svg></div><style>.zz-ic{width:48px}</style>';
  const words = { kind: 'code', match: 'zz-ic', ownerDecision: 'owner 3 Dec 2026: icons may be code blocks' };
  assert.match(pageSaveRefusal(page(), page([blk('c4', 'code', { html })]), { allowed: [words] }) ?? '', /CODE RULE coded part \[block c4\]/, 'free words alone: refused');
  assert.equal(pageSaveRefusal(page(), page([blk('c4', 'code', { html })]), { allowed: [{ ...words, _approval: { via: 'comment', commentId: 'k1', at: '2026-12-03T10:00:00Z' } }] }), null);
});

test('3. Design > Transforms offset / scale / rotate / skew are refused at save; only a LINE turned a quarter turn passes', async () => {
  for (const t of [neutral({ offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: 16.3 } } }), neutral({ scale: { x: { unit: '%', value: 100 }, y: { unit: '%', value: 112 } } }),
    neutral({ rotation: { z: { unit: 'deg', value: 12 } } }), neutral({ skew: { x: { unit: 'deg', value: 4 }, y: { unit: 'deg', value: 0 } } })]) {
    const r = await trySave([blk('s1x', 'shape', { transforms: t })]);
    assert.match(r.error ?? '', /CODE RULE block transform \[block s1x\]/, JSON.stringify(t)); assert.equal(r.puts.length, 0);
  }
  const turnedShape = await trySave([blk('s2x', 'shape', { transforms: neutral({ rotation: { z: { unit: 'deg', value: 90 } } }) })]);
  assert.match(turnedShape.error ?? '', /rotate 90/, 'a shape turned 90 is a nudge (old: passed)');
  const phone = await trySave([blk('s3x', 'shape', { transforms: neutral(), breakpointOverrides: { system_mobile: { transforms: neutral({ offset: { x: { unit: 'px', value: 0 }, y: { unit: 'px', value: 9 } } }) } } })]);
  assert.match(phone.error ?? '', /phone offset y 9px/);
  const line = await trySave([blk('l1', 'horizontalrule', { transforms: neutral({ rotation: { z: { unit: 'deg', value: 90 } } }) })]);
  assert.equal(line.error, null); assert.equal(line.puts.length, 1);
});

test('a save that only CLEANS (fewer hidden items) goes through; one that keeps an old item unchanged too', () => {
  const old = page([blk('t9', 'html', { engine: 'wysiwyg', html: '<h2 style="font-size:40px;line-height:1.2">x</h2>' })]);
  const cleaner = page([blk('t9', 'html', { engine: 'wysiwyg', html: '<h2 style="font-size:40px">x</h2>' })]);
  assert.equal(pageSaveRefusal(old, cleaner), null);
  assert.equal(pageSaveRefusal(old, old), null);
  assert.match(pageSaveRefusal(cleaner, old) ?? '', /line-height/);
});

// ---------------------------------------------------------------- the Custom CSS save (site-styles-data.mjs saveCustomCss)
const SITE = 'https://zz-phase3-test.example';
function fakeApi(css) {
  const posts = []; let now = css;
  const api = async (u, o = {}) => { if (o.method === 'POST') { posts.push(o.form.css); now = o.form.css; return { status: 200, text: '{}' }; } return { status: 200, text: JSON.stringify({ templateInstallation: { customCss: now, customCssVersion: 1 } }) }; };
  return { api, posts };
}
const BUTTONS = '/* Buttons site-wide */\n.sqs-button-element--primary { border-radius: 99px; }\n';
const GRAD = '/* New Home > hero gradient */\nsection[data-section-id="abc123"] .section-background::after { content: ""; position: absolute; inset: 0; background: linear-gradient(180deg, rgba(0,0,0,.6), rgba(0,0,0,0)); }\n';
async function tryCss(before, after, opts = {}) {
  const f = fakeApi(before); let error = null;
  try { await saveCustomCss(f.api, SITE, after, { log: () => {}, ...opts }); } catch (e) { error = String(e.message); }
  return { error, posts: f.posts };
}
test.after(() => { try { fs.rmSync(path.join(SITE_BACKUPS, new URL(SITE).hostname), { recursive: true, force: true }); } catch { /* none */ } fs.rmSync(tmp, { recursive: true, force: true }); });

test('4. a page CSS part that sets more than a gradient / photo shade / shadow / hover is refused at save', async () => {
  const bad = await tryCss(BUTTONS, `${BUTTONS}/* New Home > sizes */\nsection[data-section-id="abc123"] h2 { font-size: 60px; }\nsection[data-section-id="abc123"] .sqs-block-button-element { padding: 22px; }\n`);
  assert.match(bad.error ?? '', /^HIDDEN STYLING: CUSTOM CSS NOT SAVED - 2 page rule/); assert.equal(bad.posts.length, 0);
  const force = await tryCss(BUTTONS, `${BUTTONS}/* New Home > sizes */\n.fe-block-b7 { margin-top: 12px; }\n`, { force: true });
  assert.match(force.error ?? '', /HIDDEN STYLING/, 'force (send the same CSS again) never skips it'); assert.equal(force.posts.length, 0);
  const ok = await tryCss(BUTTONS, BUTTONS + GRAD);
  assert.equal(ok.error, null); assert.equal(ok.posts.length, 1);
  // a part the owner approved by name (allowed-code.json, kind code) passes; CHANGED in W2 F: only with his real approval
  // (board comment / snapshot), his free words alone no longer let a NEW part be saved
  const acc = `${BUTTONS}/* New Home > approved accordion look */\nsection[data-section-id="abc123"] .accordion-item__title { font-size: 26px; }\n`;
  const words = { kind: 'code', match: 'approved accordion look', ownerDecision: 'owner 2 Dec 2026: default accordion, then modified with custom CSS' };
  assert.match((await tryCss(BUTTONS, acc, { allowed: [words] })).error ?? '', /HIDDEN STYLING/, 'free words alone: refused');
  const named = await tryCss(BUTTONS, acc, { allowed: [{ ...words, _approval: { via: 'comment', commentId: 'k2', at: '2026-12-03T10:00:00Z' } }] });
  assert.equal(named.error, null);
});

test('5. a CSS part added twice is refused at save (a part is replaced, never added again)', async () => {
  const twice = await tryCss(BUTTONS + GRAD, BUTTONS + GRAD + GRAD);
  assert.match(twice.error ?? '', /more than once \("new home > hero gradient" x2\)/); assert.equal(twice.posts.length, 0);
  assert.equal(cssSaveRefusal(BUTTONS + GRAD + GRAD, BUTTONS + GRAD), null, 'removing a copy is fine');
  // quick.mjs REPLACES a part whose heading is already there (it never adds it again)
  const src = fs.readFileSync(path.join(ROOT, 'squarespace', 'quick.mjs'), 'utf8');
  assert.match(src, /const rx = partHeadingRx\(h\);/);
  assert.match(src, /REPLACED, not added again/);
});

test('6. page / site code injection is a CODE RULE item of the gate, and no tool code writes an injection field', () => {
  const items = hiddenStyling({ codes: [], css: '', ids: {}, inject: { site: { headerInjectCode: '<script src="x.js"></script>', footerInjectCode: '' }, page: { pageHeaderInjectCode: '<style>h1{color:red}</style>' } } });
  assert.equal(items.length, 2); assert.match(items[0], /^CODE RULE code injection \[site headerInjectCode\]/); assert.match(items[1], /^CODE RULE code injection \[page pageHeaderInjectCode\]/);
  assert.match(hiddenStyling({ codes: [], css: '', injectRead: false })[0], /^CODE RULE code injection NOT READ/, 'not read is never a pass');
  assert.deepEqual(injectionItems({ site: { headerInjectCode: '<script>ok-analytics</script>' } }, { allowed: [{ match: 'ok-analytics', ownerDecision: 'owner: analytics ok' }] }), []);
  const files = []; const walk = (d) => { for (const f of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, f.name); if (f.isDirectory()) walk(p); else if (/\.(m?js)$/.test(f.name)) files.push(p); } };
  for (const d of ['squarespace', 'scripts', 'server']) walk(path.join(ROOT, d));
  // ONE writer since 15 Dec 2026: squarespace/live-page-only.mjs puts the tool's labelled page CSS element of a LIVE
  // page-only site into a NEW page's header code injection (owner decision, Northwind Delta), only after pageKitFaults is
  // empty (test/live-page-only.test.js); every other code stays a CODE RULE item
  const writers = files.filter((f) => /(InjectCode|injectCode|codeInjection)\s*[:=](?!=)/.test(fs.readFileSync(f, 'utf8')) && !/code-rules\.mjs$|build-rules\.js$|live-page-only\.mjs$/.test(f));
  assert.deepEqual(writers.map((f) => path.relative(ROOT, f)), []);
  const lp = fs.readFileSync(path.join(ROOT, 'squarespace', 'live-page-only.mjs'), 'utf8');
  assert.match(lp, /const faults = pageKitFaults\(pageKitOf\(next\)\.inner, \{ collection: cid \}\);\n\s*if \(faults\.length\) throw/, 'the page CSS writer refuses anything but the clean tool element');
});

test('EVERY page-document save path calls the hidden-styling refusal before its PUT; the CSS save too; no flag skips it', () => {
  const read = (f) => fs.readFileSync(path.join(ROOT, f), 'utf8');
  const savers = ['squarespace/page-data-blocks.mjs', 'squarespace/add-section-data.mjs', 'squarespace/desktop-layout-data.js', 'squarespace/phone-layout-data.js', 'squarespace/settings-data.js',
    'squarespace/remove-empty-section.mjs', 'squarespace/remove-leftover-section.mjs', 'squarespace/recipes/product-page-layout.mjs'];
  for (const f of savers) assert.match(read(f), /assertPageSave\(/, f);
  // any OTHER file that PUTs a page document must go through saveDocument (or call assertPageSave itself)
  const files = []; const walk = (d) => { for (const x of fs.readdirSync(d, { withFileTypes: true })) { const p = path.join(d, x.name); if (x.isDirectory()) walk(p); else if (/\.(m?js)$/.test(x.name)) files.push(p); } };
  walk(path.join(ROOT, 'squarespace')); walk(path.join(ROOT, 'scripts'));
  const putters = files.filter((f) => { const s = fs.readFileSync(f, 'utf8'); return /\/api\/pages\/by-(collection|content-item)-id/.test(s) && /method:\s*'PUT'|pageDoc, \{ id: [\w.]+, body|call, \{ (id: cid|url), (body|method: 'PUT')/.test(s); });
  // (form-fields.mjs PUTs /api/rest/forms/<id> - the form's fields, no styling - and only READS the page document;
  // restore-page-data.mjs restores a page through saveDocument, its own PUT is /api/content-items - a photo's focal point)
  const notPageDocPut = new Set(['form-fields.mjs', 'restore-page-data.mjs']);
  assert.match(fs.readFileSync(path.join(ROOT, 'squarespace', 'restore-page-data.mjs'), 'utf8'), /saveDocument\(tab, o\.cid/);
  for (const f of putters.filter((x) => !notPageDocPut.has(path.basename(x)))) assert.ok(/assertPageSave\(/.test(fs.readFileSync(f, 'utf8')), `${path.relative(ROOT, f)} PUTs a page document without the hidden-styling refusal`);
  assert.match(read('squarespace/site-styles-data.mjs'), /assertCssSave\(before\.css, css, \{ site: siteUrl, allowed \}\)/);
  for (const f of savers.concat(['squarespace/site-styles-data.mjs', 'squarespace/code-rules.mjs'])) assert.doesNotMatch(read(f), /QUICK_FORCE|OLD_INLINE_TEXT|skipHidden|allowHidden/, f);
});
