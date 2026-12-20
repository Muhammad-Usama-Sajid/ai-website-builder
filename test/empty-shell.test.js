// MAKE THE EMPTY SHELL PAGE (owner, 8 Dec 2026): every site gets ONE empty hidden page new pages are copied from. When
// Squarespace's own Blank page does not work, the SAFEST page is duplicated (never one with a form: removing a form
// block can delete the real form), every block taken off and its settings cleared, then checked empty.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { shellDocProblems, shellSettingsProblems, pickShellSource, removeAllSpec, SHELL } from '../squarespace/empty-shell.mjs';

const blk = (id, value = { html: '<p>x</p>' }, definitionName = 'website.components.html') => ({ content: { value: { id, definitionName, value } } });
const doc = (...secs) => ({ regions: [{ sections: secs.map((b, i) => (b === 'list' ? { id: `L${i}` } : { id: `s${i}`, fluidEngineContext: { gridContents: b } })) }] });

test('the shell: ZZ Empty Shell at /zz-empty-shell', () => { assert.deepEqual(SHELL, { title: 'ZZ Empty Shell', url: 'zz-empty-shell' }); });

test('a shell holds nothing: blocks, a form, a code / newsletter / booking block or another section kind are named', () => {
  assert.deepEqual(shellDocProblems(doc()), []);
  assert.deepEqual(shellDocProblems(doc([], [])), [], 'empty sections are fine');
  const p = shellDocProblems(doc([blk('a'), blk('f', { formId: 'F1' }), blk('c', { html: '<b>x</b>', wysiwyg: {} })], 'list'));
  assert.ok(p.includes('3 block(s)') && p.includes('a form block') && p.includes('a code block') && p.some((x) => /1 list \/ gallery/.test(x)));
  assert.ok(shellDocProblems(doc([blk('n', { html: '' }, 'website.components.newsletter')])).includes('a newsletter block'));
});

test('copied page settings are named: a description, SEO, code injection, a social image', () => {
  assert.deepEqual(shellSettingsProblems({ description: { html: '', raw: false }, title: 'x' }), []);
  const p = shellSettingsProblems({ description: { html: '<p>About us</p>' }, seoData: { seoTitle: 'Contact | Stacy', seoHidden: false }, pageCodeInjection: { header: '<script>x</script>' }, socialImageId: 'img1' });
  assert.equal(p.length, 4);
});

test('the page to duplicate: NEVER one with a form (Contact), a code block or injection; the fewest blocks', () => {
  const cands = [
    { url: 'contact', doc: doc([blk('f', { formId: 'F1' })]), col: {} },
    { url: 'about', doc: doc([blk('a'), blk('b'), blk('c')]), col: {} },
    { url: 'menu-home', doc: doc([blk('a')]), col: { pageCodeInjection: { header: '<script>tracking()</script>' } } },
    { url: 'services', doc: doc([blk('a'), blk('b')]), col: {} },
    { url: 'zz-empty-shell', doc: doc(), col: {} },
  ];
  assert.equal(pickShellSource(cands).url, 'services');
  assert.equal(pickShellSource(cands.slice(0, 1)), null, 'only a page with a form = no source: make the blank page by hand');
});

test('every block of the copy comes off (a change list per grid section)', () => {
  const spec = removeAllSpec(doc([blk('a1'), blk('a2')], [], 'list', [blk('b1')]));
  assert.deepEqual(spec.sections.map((s) => [s.id, s.remove]), [['s0', ['a1', 'a2']], ['s3', ['b1']]]);
});

test('the practice site named in SQSP_SITE_URL is the practice site (the Blank page step was refused on it)', async () => {
  const { execFileSync } = await import('node:child_process');
  const cfg = JSON.parse((await import('node:fs')).readFileSync(new URL('../config.json', import.meta.url), 'utf8'));
  const url = String(cfg.squarespace?.practiceSite?.url ?? '').replace(/\/+$/, '');
  const out = execFileSync(process.execPath, ['--input-type=module', '-e', "const m = await import('./squarespace/practice.js'); console.log(m.PRACTICE)"], { env: { ...process.env, SQSP_SITE_URL: `${url}/` }, encoding: 'utf8' }).trim();
  assert.equal(out.replace(/\/+$/, ''), url);
});

// tool consolidation item 11 (owner 8 Dec 2026): the Blank page path proven on a CLIENT site (WRK HRD, read-only probe:
// "BLANK PAGE PATH OK ... {add, dialog, options, blank: true, added: 0}"); the probe uses the same controls as the real
// step and never clicks the Blank page option
test('the Blank page probe: read-only, the same editor controls as createBlankPage, no site.json needed', async () => {
  const fs = await import('node:fs');
  const p = fs.readFileSync(new URL('../squarespace/practice.js', import.meta.url), 'utf8');
  const probe = p.slice(p.indexOf('export async function probeBlankPage'), p.indexOf('export async function createBlankPage'));
  const create = p.slice(p.indexOf('export async function createBlankPage'), p.indexOf('async function createPracticePage'));
  assert.ok(probe.includes('BLANK.add') && probe.includes('BLANK.dialog') && probe.includes('BLANK.options') && probe.includes('BLANK.blank'));
  assert.ok(!/BLANK\.blank\)\.(first\(\)\.)?click/.test(probe), 'the probe never chooses Blank page');
  assert.match(probe, /keyboard\.press\('Escape'\)/); assert.match(probe, /steps\.added = after\.filter/);
  assert.match(create, /page\.locator\(BLANK\.blank\)\.click/);
  const s = fs.readFileSync(new URL('../squarespace/empty-shell.mjs', import.meta.url), 'utf8');
  assert.ok(s.indexOf("args.includes('--probe')") < s.indexOf('const siteFile'), 'the probe runs before site.json is read');
});

// Owner 8 Dec 2026 (item 11): "the blank page step left Squarespace's default name and timed out. Make it name the page
// itself and not time out". Squarespace saves a Blank page only when its inline title ("New Page") is confirmed, so the
// name is typed FIRST, then the page is found by polling (no fixed long wait), then a wrong title is fixed through the
// page data. Proven 8 Dec 2026 on the practice site: "ZZ Blank Proof" at /zz-blank-proof in 22 s (then removed).
test('the Blank page is named by the tool and found by polling, with a hard time limit', async () => {
  const { slugOf, waitNewPages } = await import('../squarespace/practice.js');
  assert.equal(slugOf('ZZ Empty Shell'), 'zz-empty-shell'); assert.equal(slugOf(' A & B! '), 'a-b');
  const before = [{ id: '1' }]; let n = 0;
  const list = async () => (++n < 3 ? [{ id: '1' }] : [{ id: '1' }, { id: '2', title: 'New Page' }]);
  assert.deepEqual(await waitNewPages(null, before, { ms: 5000, every: 1, list }), [{ id: '2', title: 'New Page' }]);
  assert.equal(n, 3, 'polled until the page appeared');
  const t0 = Date.now(); assert.deepEqual(await waitNewPages(null, before, { ms: 50, every: 5, list: async () => before }), []);
  assert.ok(Date.now() - t0 < 2000, 'gives up at its limit');
  const fs = await import('node:fs'); const src = fs.readFileSync(new URL('../squarespace/practice.js', import.meta.url), 'utf8');
  const fn = src.slice(src.indexOf('export async function createBlankPage'), src.indexOf('async function createPracticePage'));
  assert.ok(fn.indexOf('titleFieldWait(') > 0 && fn.indexOf('titleFieldWait(') < fn.indexOf('waitNewPages('), 'the name is typed before the page is looked for');
  assert.match(fn, /renamePageData\(page, \{ page: added\[0\]\.id \?\? added\[0\]\.url, title: name, slug \}/, 'a wrong title is fixed through the page data');
  const shell = fs.readFileSync(new URL('../squarespace/empty-shell.mjs', import.meta.url), 'utf8');
  assert.match(shell, /Promise\.race\(\[createBlankPage\(ctx, SHELL\.title\), limit\]\)/); assert.match(shell, /180000\)\.unref\(\)/);
});
