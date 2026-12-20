// RECIPE menu-colours.mjs (29 Nov 2026): the phone menu's colour keys. Plain code only: a fake site answers the
// reads; no browser, no site is written (the real writeDoc runs in its dry mode; the save itself is a fake).
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { test } from 'node:test';
import { MENU_KEYS, parseMenuArgs, pageThemes, pickMenuTheme, planMenuChange, unaskedDiffs, menuColoursJob, parseHsla,
  themeMenuColours, themesMatching, checkByMeasure } from '../squarespace/recipes/menu-colours.mjs';
import { diff } from '../squarespace/site-styles-data.mjs';

const SITE = 'https://cedar-lantern-p8f2.squarespace.com';
const PALETTE = ['white', 'lightAccent', 'accent', 'darkAccent', 'black', 'safeLightAccent', 'safeDarkAccent', 'safeInverseAccent', 'safeInverseLightAccent', 'safeInverseDarkAccent'];
const map = (variableName, colorName) => ({ variableName, paletteColorMapping: { colorName, alphaModifier: 1 } });
/** A small colours document in the real shape (Northwind, before the change). */
const colours = () => ({
  palette: PALETTE.map((id) => ({ id, value: { values: { hue: 0, saturation: 0, lightness: 50 }, userFormat: 'hex' } })),
  defaultTheme: 'light-bold',
  colorThemes: [
    { themeName: 'light-bold', mappings: [map('siteBackgroundColor', 'lightAccent'), map('menuOverlayBackgroundColor', 'lightAccent'), map('menuOverlayNavigationLinkColor', 'black'), map('menuOverlayButtonBackgroundColor', 'safeDarkAccent'), map('menuOverlayButtonTextColor', 'safeInverseDarkAccent')] },
    { themeName: 'black', mappings: [map('siteBackgroundColor', 'black'), map('menuOverlayBackgroundColor', 'black'), map('menuOverlayNavigationLinkColor', 'white'), map('menuOverlayButtonBackgroundColor', 'safeLightAccent'), map('menuOverlayButtonTextColor', 'safeInverseLightAccent')] },
  ],
});
// the live Northwind header: no theme of its own (data-section-theme=""), a JSON attribute with ">" inside it
const NORTHWIND_HTML = '<html><body><header data-test="header" id="header" class="header theme-col--primary" data-section-theme="" '
  + 'data-current-styles="{&quot;a&quot;: &quot;x > y&quot;}" data-header-style="theme">'
  + '<div class="header-menu header-menu--folder-list\n  " data-section-theme="" data-section-id="overlay-nav"></div>'
  + '<div class="header-menu-bg theme-bg--primary"></div></header></body></html>';

function fakeApi({ html = NORTHWIND_HTML, doc = colours(), status = 200 } = {}) {
  const calls = [];
  const api = async (u, o = {}) => {
    calls.push([o.method ?? 'GET', u]);
    if (u.startsWith('/?')) return { status, text: html };
    if (u === '/api/website-colors' && !o.method) return { status: 200, text: JSON.stringify(doc) };
    throw new Error(`unexpected call ${o.method ?? 'GET'} ${u}`);
  };
  return { api, calls };
}

test('menu-colours: the command words', () => {
  const a = parseMenuArgs([SITE, '--background', 'black', '--links', 'white', '--dry']);
  assert.deepEqual(a, { site: SITE, want: { menuOverlayBackgroundColor: 'black', menuOverlayNavigationLinkColor: 'white' }, theme: null, dry: true, measure: true });
  const b = parseMenuArgs([SITE, '--buttons', 'safeLightAccent', '--button-text', 'safeInverseLightAccent', '--theme', 'black']);
  assert.equal(b.dry, false); assert.equal(b.theme, 'black');
  assert.deepEqual(Object.keys(b.want), [MENU_KEYS.buttons, MENU_KEYS['button-text']]);
  assert.throws(() => parseMenuArgs([SITE]), /at least one colour/);
  assert.throws(() => parseMenuArgs([SITE, '--backgroud', 'black']), /unknown option --backgroud/);
  assert.throws(() => parseMenuArgs([SITE, '--background']), /needs a value/);
  assert.throws(() => parseMenuArgs(['--background', 'black']), /one site address/);
});

test('menu-colours: the theme is read from the live page (menu, then header, then the default)', () => {
  assert.deepEqual(pageThemes(NORTHWIND_HTML), { header: '', menu: '' });
  const c = colours();
  assert.equal(pickMenuTheme({ html: NORTHWIND_HTML, colors: c }).theme, 'light-bold');
  const own = NORTHWIND_HTML.replace('class="header theme-col--primary" data-section-theme=""', 'class="header" data-section-theme="black"');
  assert.deepEqual(pageThemes(own), { header: 'black', menu: '' });
  // the live Northwind page code: header "black", menu empty -> the open menu shows the DEFAULT theme (probe, 29 Nov);
  // the first version took the header's theme here (wrong)
  const p = pickMenuTheme({ html: own, colors: c });
  assert.equal(p.theme, 'light-bold');
  assert.match(p.why, /header's own theme black is not used/);
  const menuOwn = NORTHWIND_HTML.replace('data-section-theme="" data-section-id="overlay-nav"', 'data-section-theme="black" data-section-id="overlay-nav"');
  assert.equal(pickMenuTheme({ html: menuOwn, colors: c }).theme, 'black');
  assert.throws(() => pickMenuTheme({ html: '<html><body>locked</body></html>', colors: c }), /no header tag.*--theme/);
  assert.equal(pickMenuTheme({ html: null, colors: c, theme: 'black' }).why, 'given with --theme');
  assert.throws(() => pickMenuTheme({ html: null, colors: c, theme: 'nope' }), /no colour theme "nope"/);
});

test('menu-colours: the plan changes ONLY the asked keys of that one theme', () => {
  const c = colours();
  const p = planMenuChange(c, 'light-bold', { menuOverlayBackgroundColor: 'black', menuOverlayNavigationLinkColor: 'black' });
  assert.deepEqual(p.changes, [{ key: 'menuOverlayBackgroundColor', was: 'lightAccent', now: 'black' }]);
  assert.deepEqual(p.same, ['menuOverlayNavigationLinkColor']);
  const d = diff(c, p.doc);
  assert.equal(d.length, 1);
  assert.equal(d[0].path, 'colorThemes[light-bold].mappings[menuOverlayBackgroundColor].paletteColorMapping.colorName');
  assert.deepEqual(unaskedDiffs(d, 'light-bold', ['menuOverlayBackgroundColor']), []);
  assert.equal(colours().colorThemes[0].mappings[1].paletteColorMapping.colorName, 'lightAccent', 'the read copy is not changed');
  assert.throws(() => planMenuChange(c, 'light-bold', { menuOverlayBackgroundColor: 'purple' }), /not a palette colour/);
  assert.throws(() => planMenuChange(c, 'light-bold', { siteBackgroundColor: 'black' }), /not a phone menu key/);
  assert.throws(() => planMenuChange(c, 'dark', { menuOverlayBackgroundColor: 'black' }), /no colour theme/);
  // a difference outside the asked keys is caught
  const other = [{ path: 'colorThemes[light-bold].mappings[siteBackgroundColor].paletteColorMapping.colorName', a: 'lightAccent', b: 'black' }];
  assert.equal(unaskedDiffs(other, 'light-bold', ['menuOverlayBackgroundColor']).length, 1);
});

test('menu-colours: --dry shows the 4 Northwind differences and sends nothing', async () => {
  const { api, calls } = fakeApi();
  const lines = [];
  const r = await menuColoursJob({ api, site: SITE, dry: true, log: (...m) => lines.push(m.join(' ')),
    want: { menuOverlayBackgroundColor: 'black', menuOverlayNavigationLinkColor: 'white', menuOverlayButtonBackgroundColor: 'safeLightAccent', menuOverlayButtonTextColor: 'safeInverseLightAccent' } });
  assert.equal(r.theme, 'light-bold'); assert.equal(r.sent, false); assert.equal(r.changes.length, 4);
  assert.ok(calls.every(([m]) => m === 'GET'), 'a dry run only reads');
  assert.ok(lines.some((l) => /differences \(dry run\) \(4\)/.test(l)));
  assert.ok(lines.some((l) => /dry run: nothing saved/.test(l)));
});

test('menu-colours: nothing to change = nothing sent', async () => {
  const { api } = fakeApi();
  let wrote = false;
  const r = await menuColoursJob({ api, site: SITE, want: { menuOverlayNavigationLinkColor: 'black' }, log: () => {}, write: async () => { wrote = true; } });
  assert.equal(r.sent, false); assert.equal(wrote, false);
});

test('menu-colours: a save read back with another difference puts the backup back', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'recipes-menu-'));
  const backup = path.join(dir, 'colors-backup.json');
  const before = colours(); fs.writeFileSync(backup, JSON.stringify(before));
  const { api } = fakeApi({ doc: before });
  const fakeWrite = (extra) => async (_api, _site, kind, change) => {
    assert.equal(kind, 'colors');
    const next = await change(structuredClone(before));
    const after = structuredClone(next);
    if (extra) after.colorThemes[0].mappings[0].paletteColorMapping.colorName = 'black'; // the server changed more
    return { diffs: diff(before, next), backup, sent: true, after, putStatus: 200 };
  };
  let restored = null;
  const restore = async (_api, _site, kind, file) => { restored = [kind, file]; };
  // good save: no restore
  const ok = await menuColoursJob({ api, site: SITE, want: { menuOverlayBackgroundColor: 'black' }, log: () => {}, write: fakeWrite(false), restore });
  assert.equal(ok.sent, true); assert.equal(restored, null);
  // bad read back: restore from the backup, then stop
  await assert.rejects(menuColoursJob({ api, site: SITE, want: { menuOverlayBackgroundColor: 'black' }, log: () => {}, write: fakeWrite(true), restore }), /backup was put back/);
  assert.deepEqual(restored, ['colors', backup]);
});

// the real Northwind palette and its light / light-bold / black menu keys (backup colors-2026-11-29T13-20-37-121Z.json)
const NORTHWIND_PAL = { white: [0, 0, 100], lightAccent: [30, 57.14, 97.25], accent: [37.14, 65.62, 74.9], darkAccent: [272.5, 20, 23.53],
  black: [266.25, 24.24, 12.94], safeLightAccent: [37.14, 65.62, 74.9], safeDarkAccent: [266.25, 24.24, 12.94],
  safeInverseAccent: [266.25, 24.24, 12.94], safeInverseLightAccent: [266.25, 24.24, 12.94], safeInverseDarkAccent: [0, 0, 100] };
const menu4 = (bg, link, btn, btnText) => [map('menuOverlayBackgroundColor', bg), map('menuOverlayNavigationLinkColor', link),
  map('menuOverlayButtonBackgroundColor', btn), map('menuOverlayButtonTextColor', btnText)];
const northwind = () => ({
  palette: Object.entries(NORTHWIND_PAL).map(([id, [hue, saturation, lightness]]) => ({ id, value: { values: { hue, saturation, lightness }, userFormat: 'hex' } })),
  defaultTheme: 'light-bold',
  colorThemes: [
    { themeName: 'light', mappings: menu4('lightAccent', 'black', 'safeDarkAccent', 'safeInverseDarkAccent') },
    { themeName: 'light-bold', mappings: menu4('lightAccent', 'black', 'safeDarkAccent', 'safeInverseDarkAccent') },
    { themeName: 'dark', mappings: menu4('darkAccent', 'white', 'safeLightAccent', 'safeInverseLightAccent') },
    { themeName: 'black', mappings: menu4('black', 'white', 'safeLightAccent', 'safeInverseLightAccent') },
  ],
});
// what the open Northwind menu showed before the change (backup/menu-probe-before.json, DIV.header-menu)
const MEASURED_BEFORE = { menuOverlayBackgroundColor: 'hsla(30,57.14%,97.25%,1)', menuOverlayNavigationLinkColor: 'hsla(266.25,24.24%,12.94%,1)',
  menuOverlayButtonTextColor: 'hsla(0,0%,100%,1)', menuOverlayButtonBackgroundColor: 'hsla(266.25,24.24%,12.94%,1)' };
const MEASURED_BLACK = { menuOverlayBackgroundColor: 'hsla(266.25,24.24%,12.94%,1)', menuOverlayNavigationLinkColor: 'hsla(0,0%,100%,1)',
  menuOverlayButtonTextColor: 'hsla(266.25,24.24%,12.94%,1)', menuOverlayButtonBackgroundColor: 'hsla(37.14,65.62%,74.9%,1)' };

test('menu-colours: the measured open menu names its themes', () => {
  assert.deepEqual(parseHsla('hsla(30,57.14%,97.25%,1)'), { h: 30, s: 57.14, l: 97.25, a: 1 });
  assert.deepEqual(parseHsla('hsl(0, 0%, 100%)'), { h: 0, s: 0, l: 100, a: 1 });
  assert.equal(parseHsla('hsla(var(--x-hsl), 1)'), null);
  assert.deepEqual(themeMenuColours(northwind(), 'black').menuOverlayNavigationLinkColor, { h: 0, s: 0, l: 100, a: 1 });
  assert.deepEqual(themesMatching(northwind(), MEASURED_BEFORE), ['light', 'light-bold']);
  assert.deepEqual(themesMatching(northwind(), MEASURED_BLACK), ['black']);
  assert.deepEqual(themesMatching(northwind(), { ...MEASURED_BEFORE, menuOverlayBackgroundColor: 'hsla(120,50%,50%,1)' }), []);
  assert.throws(() => themesMatching(northwind(), { menuOverlayBackgroundColor: 'hsla(30,57.14%,97.25%,1)' }), /could not be read/);
  assert.throws(() => themesMatching(northwind(), {}), /could not be read/);
});

test('menu-colours: the measure checks the rule (kept, corrected, or stop)', () => {
  const rule = { theme: 'light-bold', why: 'default' };
  const ok = checkByMeasure(rule, northwind(), MEASURED_BEFORE);
  assert.equal(ok.theme, 'light-bold'); assert.match(ok.why, /CHECKED.*the same as light/);
  // the menu really shows one other theme -> that one (this is what would have caught the first version's guess)
  assert.equal(checkByMeasure({ theme: 'light-bold', why: 'rule' }, northwind(), MEASURED_BLACK).theme, 'black');
  assert.throws(() => checkByMeasure({ theme: 'black', why: 'x' }, northwind(), MEASURED_BEFORE), /several themes \(light, light-bold\).*nothing sent/);
  assert.throws(() => checkByMeasure(rule, northwind(), { ...MEASURED_BEFORE, menuOverlayBackgroundColor: 'hsla(120,50%,50%,1)' }), /no colour theme/);
});

test('menu-colours: the job measures before any write; a failed or wrong measure sends nothing', async () => {
  const { api } = fakeApi({ doc: northwind() });
  const lines = [];
  const r = await menuColoursJob({ api, site: SITE, dry: true, log: (...m) => lines.push(m.join(' ')), measure: async () => MEASURED_BEFORE,
    want: { menuOverlayBackgroundColor: 'black' } });
  assert.equal(r.theme, 'light-bold'); assert.match(r.why, /CHECKED/);
  const noWrite = async () => assert.fail('no write');
  await assert.rejects(menuColoursJob({ api, site: SITE, want: { menuOverlayBackgroundColor: 'black' }, log: () => {}, write: noWrite,
    measure: async () => { throw new Error('no burger button'); } }), /measuring the open menu failed \(no burger button\).*--no-measure.*nothing sent/);
  await assert.rejects(menuColoursJob({ api, site: SITE, want: { menuOverlayBackgroundColor: 'black' }, log: () => {}, write: noWrite,
    measure: async () => ({ menuOverlayBackgroundColor: 'hsla(120,50%,50%,1)', menuOverlayNavigationLinkColor: 'hsla(0,0%,0%,1)' }) }), /no colour theme/);
  // --theme given: the owner chose; no page read and no measure
  let measured = false;
  const t = await menuColoursJob({ api, site: SITE, dry: true, theme: 'black', log: () => {}, measure: async () => { measured = true; return {}; },
    want: { menuOverlayBackgroundColor: 'white' } });
  assert.equal(t.theme, 'black'); assert.equal(measured, false);
  assert.equal(parseMenuArgs([SITE, '--background', 'black']).measure, true);
  assert.equal(parseMenuArgs([SITE, '--background', 'black', '--no-measure']).measure, false);
});

test('menu-colours: a home page that cannot be read stops before any write', async () => {
  const { api } = fakeApi({ status: 403 });
  await assert.rejects(menuColoursJob({ api, site: SITE, want: { menuOverlayBackgroundColor: 'black' }, log: () => {}, write: async () => assert.fail('no write') }), /HTTP 403.*--theme/);
});
