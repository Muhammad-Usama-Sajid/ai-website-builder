// Owner 8 Dec 2026 (tool consolidation item 14): "the approved free design gave almost every text its own size and used
// more button colours than the site has. Squarespace has only 8 text styles and 3 button styles, so the build can never
// match. Fix it at the DESIGN step, for every site: before designing, the design job sets the site's native type scale
// ... and the design may ONLY use those; exceptions only where Scale text or the owner's allowed CSS can do them
// (listed); a design check fails when a text or button does not match one of the site's styles."
// Test data: NEUTRAL fixtures in test/fixtures/design-faults/ (no client folder is read).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { scaleFromFoundation, scaleCss, typeScaleFaults, checkDesignFile, phonePx, renderedPx, remFor1440, STYLES, BUTTONS } from '../scripts/type-scale.mjs';
import * as styles from '../squarespace/site-styles-data.mjs';

const F = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'design-faults');
const S = JSON.parse(fs.readFileSync(path.join(F, 'site-styles.json'), 'utf8'));
const SCALE = scaleFromFoundation(S.foundation, { ...S.colours, overrides: S.overrides });
const bulletsOnly = (k) => k === 'bullets';

test('the scale: 8 text styles and 3 buttons from the foundation, phone sizes by Squarespace\'s own formula', () => {
  assert.deepEqual(Object.keys(SCALE.styles), STYLES); assert.deepEqual(Object.keys(SCALE.buttons), BUTTONS);
  assert.deepEqual([SCALE.styles.h1.px, SCALE.styles.h1.phonePx, SCALE.styles.p2.phonePx], [66, 47.7, 16.6]);
  assert.equal(SCALE.styles.h4.font, 'Great Vibes', 'a style font set by an override');
  assert.deepEqual([SCALE.buttons.primary.fill, SCALE.buttons.secondary.fill, SCALE.buttons.secondary.outline, SCALE.buttons.tertiary.fill], [true, false, 1, false]);
  assert.ok(SCALE.buttonColours.some((c) => c.style === 'primary' && c.fill === '#9C3D5E' && c.text === '#FFFFFF'));
  // the formula is the same as the measured one the builder uses
  for (const px of [11.5, 13, 15, 17, 21, 30, 44, 54, 66, 84]) {
    assert.equal(remFor1440(px), +styles.remFor1440(px).toFixed(3), `rem of ${px}`);
    for (const vp of [{ vw: 1440, vh: 900 }, { vw: 390, vh: 844 }]) assert.ok(Math.abs(renderedPx(remFor1440(px), vp) - styles.renderedPx(styles.remFor1440(px), vp)) < 0.05, `${px} at ${vp.vw}`);
  }
  assert.equal(phonePx(66), 47.7);
  const css = scaleCss(SCALE);
  assert.match(css, /\.ts-h1,h1\{font-family:"Cormorant Garamond";font-weight:500;font-size:66px;line-height:1\.08/);
  assert.match(css, /@media \(max-width:767px\)\{[\s\S]*\.ts-h1,h1\{font-size:47\.7px\}/);
  assert.match(css, /\.ts-btn-primary\{[^}]*white-space:nowrap/);
});

test('the check (pure): a free size, capitals, an extra weight and an extra button colour fail; Scale text and allowed CSS are listed', () => {
  const T = (o = {}) => ({ kind: 'text', k: 1, tag: 'h1', text: 'a heading', lines: 1, font: { family: 'cormorant garamond', size: 66, weight: 500, italic: false, lineHeight: 71.3, letterSpacing: 0, caps: false }, ...o });
  const P = (els) => ({ sections: [{ els }] });
  const ok = typeScaleFaults(P([T()]), P([T({ font: { ...T().font, size: 47.7 } })]), SCALE);
  assert.deepEqual(ok.faults, []);
  const big = T({ font: { ...T().font, size: 74 } });
  assert.match(typeScaleFaults(P([big]), P([T({ font: { ...T().font, size: 44 } })]), SCALE).faults[0], /TYPE SCALE s1 text "a heading": a page heading must be h1, it is none of the site's 8 styles; nearest h1: 74px at 1440 \(style: 66px\)/);
  const scale = typeScaleFaults(P([{ ...big, native: 'scale' }]), P([{ ...big, native: 'scale', font: { ...big.font, size: 52 } }]), SCALE);
  assert.deepEqual(scale.faults, []); assert.match(scale.exceptions[0], /Scale text \(h1 at 74px \/ 52px\)/);
  assert.match(typeScaleFaults(P([{ ...big, native: 'scale', lines: 2 }]), null, SCALE).faults[0], /Scale text is ONE line/);
  assert.match(typeScaleFaults(P([{ ...T(), native: 'css:spin' }]), null, SCALE, { allowedKind: bulletsOnly }).faults[0], /marked css:spin, a kind knowledge\/OWNER-PERMISSIONS.md does not allow/);
  const bold = T({ font: { ...T().font, weight: 700 } });
  assert.deepEqual(typeScaleFaults(P([bold]), null, SCALE).faults, [], 'bold is the editor\'s own mark');
  // STYLES BY ROLE (owner 8 Dec 2026, order b): a card heading set in the page heading's style is a fault
  assert.match(typeScaleFaults(P([T({ tag: 'h3' })]), null, SCALE).faults[0], /a card \/ small heading is h3 \(styles by role\); it is set as h1/);
});

test('the check (real Chrome): the approved sample fails on each free style; the same page on the scale passes with its exceptions listed', async () => {
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  try {
    const tab = await (await b.newContext()).newPage();
    const a = await checkDesignFile(tab, SCALE, path.join(F, 'approved.html'), { allowedKind: bulletsOnly });
    const has = (rx) => assert.ok(a.faults.some((x) => rx.test(x)), `${rx} in:\n${a.faults.join('\n')}`);
    has(/s1 text "welcome to the sample studio": .*CAPITALS by CSS \(the style has none/); // capitals no style has
    has(/s1 text "calm days ahead": .*52px at 1440 \(style: 44px\)/); // free sizes
    has(/s1 text "kind support for growing families": .*74px at 1440 \(style: 66px\)/);
    has(/s2 text "01": .*120px at 1440/);
    has(/s2 text "prepare with personal guidance clear inf": .*25px at 1440/);
    has(/s2 text "what planning can include": .*weight 600 \(style: 500; bold = 700\)/); // an extra weight
    has(/s2 button "ask about planning": colours fill #F2DADF \+ text #9C3D5E are not a button colour of any of the site's themes/); // an extra button colour
    assert.ok(a.faults.every((x) => !/"book a free call"|"call the studio"/.test(x)), 'the primary and the outline button are the site\'s');
    const f = await checkDesignFile(tab, SCALE, path.join(F, 'fixed.html'), { allowedKind: bulletsOnly });
    assert.deepEqual(f.faults, [], f.faults.join('\n'));
    assert.ok(f.exceptions.some((x) => /s2 text "01": Scale text/.test(x)), f.exceptions.join('\n'));
    assert.equal(f.exceptions.filter((x) => /owner-allowed CSS "bullets"/.test(x)).length, 4);
  } finally {
    await b.close();
  }
});

test('the design build refuses a page without the type scale or with a miss, and the design job sets the scale first', () => {
  const ROOT = path.join(path.dirname(fileURLToPath(import.meta.url)), '..');
  const s = fs.readFileSync(path.join(ROOT, 'scripts', 'free-design-build.mjs'), 'utf8');
  assert.ok(s.indexOf('REFUSED (type scale): no design/type-scale.json') > 0 && s.indexOf('checkDesignFile') < s.indexOf('// The card: read, change and write'), 'checked before the card');
  assert.match(s, /type-scale\.css/);
  const job = fs.readFileSync(path.join(ROOT, 'knowledge', 'jobs', 'design.md'), 'utf8');
  assert.ok(job.indexOf('node scripts/type-scale.mjs set <id>') > 0 && job.indexOf('node scripts/type-scale.mjs set <id>') < job.indexOf('3. **Free design in HTML**'), 'set before any page is designed');
  for (const f of ['scripts/type-scale.mjs', 'knowledge/jobs/design.md']) assert.doesNotMatch(fs.readFileSync(path.join(ROOT, f), 'utf8'), /data\/clients\/mx|\bmx[0-9a-z]{10}\b/i, `${f} names no client`);
});
