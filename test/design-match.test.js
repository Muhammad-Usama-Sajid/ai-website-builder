// 1 Dec 2026, owner: Harbor Health Home passed the finish gate ("0 open items"), then he looked and found 61% of the
// page built as code blocks, no hero overlay gradient, no CTA gradients, a background photo in the CTA, other font
// sizes and too much spacing. These tests fail on the gate as it was: none of it was measured, the font check let
// 25% pass, and accepted.json could hide anything.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { parseGradients, gradientsAlike, backgroundItems, spaceItems, gapPairs, codeItems, ownerCodedOf, pairSections, spaceLimit } from '../squarespace/design-match.mjs';
import { splitItems, acceptedFor, NOT_WAIVABLE, reviewProblems, fixHint } from '../squarespace/finish-page.mjs';
import { styleFaults, sizeOff, lineOff, splitAccepted } from '../squarespace/parts-check.mjs';
import { promptFor } from '../scripts/auto-work.mjs';

const HERO = 'linear-gradient(90deg, rgba(14, 42, 59, 0.96) 0%, rgba(14, 42, 59, 0.88) 34%, rgba(14, 42, 59, 0.35) 66%, rgba(14, 42, 59, 0.15) 100%), linear-gradient(0deg, rgba(14, 42, 59, 0.9) 0%, rgba(14, 42, 59, 0) 30%)';
const sec = (o = {}) => ({ h: 600, label: 'Hero', words: ['restore', 'look'], texts: [], media: [], boxes: [], grads: [], photo: 0, sqsPhoto: false, overlay: null, code: [], ...o });

test('gradients are read from a computed background (also next to a url() photo) and compared by direction, colours and strength', () => {
  const g = parseGradients(`${HERO}, url("https://x/photo.jpg")`);
  assert.equal(g.length, 2, 'the url() layer is not a gradient');
  assert.equal(g[0].angle, 90); assert.equal(g[0].stops.length, 4); assert.equal(g[1].angle, 0);
  assert.equal(parseGradients('linear-gradient(to right, rgb(0, 0, 0), rgba(0, 0, 0, 0))')[0].angle, 90);
  assert.equal(parseGradients('linear-gradient(rgb(0, 0, 0), rgb(255, 255, 255))')[0].angle, 180, 'no direction = to bottom');
  const [d] = g;
  assert.equal(gradientsAlike(d, 1, d, 1).ok, true);
  // the same gradient drawn the other way round (270deg, stops reversed) is the same picture
  const rev = parseGradients('linear-gradient(270deg, rgba(14, 42, 59, 0.15) 0%, rgba(14, 42, 59, 0.96) 100%)')[0];
  assert.equal(gradientsAlike(d, 1, rev, 1).ok, true);
  assert.match(gradientsAlike(d, 1, parseGradients('linear-gradient(180deg, rgba(14, 42, 59, 0.96), rgba(14, 42, 59, 0.15))')[0], 1).why, /direction/);
  assert.match(gradientsAlike(d, 1, d, 0.3).why, /strength/, 'the same gradient at 30% opacity is too weak');
  assert.match(gradientsAlike(d, 1, parseGradients('linear-gradient(90deg, rgba(200, 120, 60, 0.96), rgba(200, 120, 60, 0.15))')[0], 1).why, /colour/);
});

test('a flat tint where the design has a gradient is an item; a built gradient like the design is not (Wellness hero s1)', () => {
  const D = [sec({ grads: [{ css: HERO, cov: 1, op: 1 }], photo: 1 })];
  const flat = [sec({ sqsPhoto: true, overlay: { color: { r: 14, g: 42, b: 59, a: 1 }, op: 0.15 } })];
  const items = backgroundItems(D, flat, [0], 1440);
  assert.equal(items.length, 2, items.join('\n'));
  assert.match(items[0], /^GRADIENT MISSING 1440px s1 "Hero": the design has linear 90deg rgba\(14,42,59,.96\) -> rgba\(14,42,59,.15\); built: only a flat tint rgb\(14,42,59\) at .15, no gradient/);
  const good = [sec({ sqsPhoto: true, grads: [{ css: HERO, cov: 0.95, op: 1 }] })];
  assert.deepEqual(backgroundItems(D, good, [0], 1440), []);
  // a small card gradient (under half the section) is not the section's background
  assert.deepEqual(backgroundItems([sec({ grads: [{ css: HERO, cov: 0.2, op: 1 }] })], [sec()], [0], 1440), []);
});

test('a background photo where the design section has none is an item (Wellness Home CTA s9)', () => {
  const D = [sec({ grads: [{ css: 'linear-gradient(100deg, rgb(250, 250, 248) 0%, rgb(247, 234, 223) 50%, rgb(237, 201, 174) 100%)', cov: 1, op: 1 }] })];
  const B = [sec({ sqsPhoto: true, grads: [{ css: 'linear-gradient(100deg, rgb(250, 250, 248) 0%, rgb(247, 234, 223) 50%, rgb(237, 201, 174) 100%)', cov: 1, op: 1 }] })];
  const items = backgroundItems(D, B, [0], 390);
  assert.equal(items.length, 1, items.join('\n')); assert.match(items[0], /^BACKGROUND PHOTO 390px s1 .*the design section has none/);
  assert.deepEqual(backgroundItems([sec({ photo: 1 })], [sec({ sqsPhoto: true })], [0], 390), [], 'a photo the design has too is fine');
});

test('spacing: section height, top / bottom and the gap between stacked blocks, over max(24px, 10%) either way', () => {
  assert.equal(spaceLimit(100), 24); assert.equal(spaceLimit(900), 90);
  const t = (k, top, bot, l = 100, r = 700) => ({ k, text: k, t: top, b: bot, l, r });
  const D = [sec({ h: 600, texts: [t('find your path', 100, 160), t('each treatment has its own page', 180, 240), t('book now', 300, 340)] })];
  const same = structuredClone(D);
  assert.deepEqual(spaceItems(D, same, [0], 1440), []);
  // the old space check (48px / 12%, only taller, no block gaps) passed a section 68px taller and a gap 40px bigger
  const B = [sec({ h: 668, texts: [t('find your path', 100, 160), t('each treatment has its own page', 220, 280), t('book now', 340, 380)] })];
  const items = spaceItems(D, B, [0], 390);
  assert.ok(items.some((x) => /^SPACE HEIGHT 390px s1 "Hero": design 600px, built 668px \(\+68px; allowed 60px/.test(x)), items.join('\n'));
  assert.deepEqual(spaceItems(D, [sec({ ...structuredClone(D[0]), h: 656 })], [0], 390).filter((x) => /HEIGHT/.test(x)), [], '56px on 600px is inside 10%');
  assert.ok(spaceItems(D, [sec({ ...structuredClone(D[0]), h: 530 })], [0], 390).some((x) => /SPACE HEIGHT .*-70px/.test(x)), 'too short is a difference too');
  assert.ok(items.some((x) => /^SPACE GAP 390px s1 "Hero": "find your path" -> "each treatment has its own pag" design 20px, built 60px \(\+40px\)/.test(x)), items.join('\n'));
  assert.ok(!items.some((x) => /"each treatment.*-> "book now"/.test(x)), 'an equal gap is fine');
  // side by side (two columns) is no gap; a picture between two texts makes them not consecutive
  const cols = [sec({ texts: [t('left text here', 100, 160, 0, 300), t('right text here', 100, 160, 400, 700)] })];
  assert.deepEqual(gapPairs(cols[0], structuredClone(cols[0])), []);
  const withPic = sec({ texts: [t('find your path', 100, 160), t('book now', 400, 440)], media: [{ t: 180, b: 380, l: 100, r: 700 }] });
  const picBig = sec({ texts: [t('find your path', 100, 160), t('book now', 500, 540)], media: [{ t: 180, b: 480, l: 100, r: 700 }] });
  assert.deepEqual(gapPairs(withPic, picBig), [], 'a bigger picture is a parts / look matter, not a block gap');
  // a built header over the first section: the design's header counts into it
  assert.deepEqual(spaceItems([sec({ h: 843 })], [sec({ h: 930 })], [0], 1440, { headerAdd: 93 }), []);
});

test('code share over 25% and headings / 2-sentence texts inside code blocks are items; only an owner-named section is left out', () => {
  const blk = (id, area, code, heading = null, para = null) => ({ id, area, code, heading, para });
  const B = [sec({ label: 'Hero', code: [blk('1', 600, false), blk('2', 200, true)] }),
    sec({ label: 'In their own words.', code: [blk('3', 100, false), blk('4', 900, true, 'I feel 10 years younger', null)] }),
    sec({ label: 'Locations', code: [blk('5', 400, false), blk('6', 300, true, null, 'Close to home. Open six days.')] })];
  const r = codeItems(B);
  assert.equal(r.share, 56);
  assert.match(r.items[0], /^CODE SHARE 1440px: 56% of the page's block area is code blocks \(the owner's limit is 25%\); most coded: s2 90%, s3 43%/);
  assert.ok(r.items.some((x) => /^CODE TEXT s2 "In their own words\." \[4\]: heading "I feel 10 years younger"/.test(x)), r.items.join('\n'));
  assert.ok(r.items.some((x) => /^CODE TEXT s3 .*\[6\]: text of 2\+ sentences/.test(x)), r.items.join('\n'));
  assert.equal(r.items.length, 3);
  // the owner named s2 as coded: it leaves the share and its texts; the rest is still checked
  const own = ownerCodedOf([{ page: 'home', section: 2, ownerNamedCoded: 'owner 1 Dec: "the quotes may stay coded"' }, { page: 'home', section: 3, reason: 'no owner words' }], 'home');
  assert.deepEqual(Object.keys(own), ['2'], 'an entry without the owner\'s words names nothing');
  const r2 = codeItems(B, { ownerCoded: own });
  assert.equal(r2.share, 33); assert.equal(r2.accepted.length, 1);
  assert.ok(!r2.items.some((x) => /s2/.test(x)), r2.items.join('\n'));
  assert.deepEqual(codeItems([sec({ code: [blk('1', 900, false), blk('2', 100, true)] })]).items, []);
});

test('accepted.json can NEVER hide the new checks (only code in an owner-named section is left out, by design-match)', () => {
  const items = ['CODE SHARE 1440px: 61%', 'CODE TEXT s7 "x" [1]: heading', 'GRADIENT MISSING 1440px s1', 'BACKGROUND PHOTO 390px s9', 'SPACE GAP 390px s3', 'SPACE HEIGHT 1440px s1', 'PARTS TEXT STYLE big: 3 text(s) [at 390px]', 'PARTS TEXT STYLE tight: 1', 'LOOK 1440px overlap'];
  const { open, ok } = splitItems([...items, 'LOOK 1440px block-gap 9px'], acceptedFor([{ pattern: '.*', reason: 'everything', widths: [1440, 390] }], 'home'));
  // PHASE 2 (3 Dec 2026): an OVERLAP is on the always-fail list now (ALWAYS_FAIL), so it stays open too (old: accepted)
  assert.deepEqual(open, items); assert.equal(ok.length, 1, 'other items (not always-fail) may still be accepted with a reason');
  for (const t of items.slice(0, 8)) assert.match(t, NOT_WAIVABLE);
  // the parts check's own accepted list cannot hide a text size fault either
  // PHASE 2 (3 Dec 2026): nor a wrong colour (ALWAYS_FAIL; old: accepted while a question was open); a page-wide kind still can be
  const p = splitAccepted(['TEXT STYLE small: 2 text(s)', 'TEXT COLOUR x', 'PAGE TOO TALL: 10%'], [{ match: '.*', question: 'Q #1' }]);
  assert.deepEqual(p.open, ['TEXT STYLE small: 2 text(s)', 'TEXT COLOUR x']); assert.equal(p.ok.length, 1);
  for (const t of items.slice(0, 7)) assert.ok(fixHint(t), `a fix hint for ${t}`);
  assert.match(fixHint('CODE SHARE 1440px: 61%'), /native/i); // CHANGED in phase 3 (3 Dec 2026): a gradient is ONE page Custom CSS part, never a gradient code block
  assert.match(fixHint('GRADIENT MISSING'), /page Custom CSS gradient part/); assert.doesNotMatch(fixHint('GRADIENT MISSING'), /code-blocks\.mjs/);
});

test('text size: MORE than the owner 2px off is a fault (PHASE 2; before: 2px AND 8%); line height 0.1 off on a wrapping text', () => {
  // PHASE 2 (3 Dec 2026): exactly 2px is inside the owner's text tolerance (old: a fault); 3px on a 40px heading is a
  // fault (old: passed under 8%), like design-match's TEXT SIZE
  assert.equal(sizeOff(14, 16), false); assert.equal(sizeOff(14, 16.5), true); assert.equal(sizeOff(14, 15), false); assert.equal(sizeOff(40, 43), true); assert.equal(sizeOff(40, 44), true); assert.equal(sizeOff(18, 16), false); assert.equal(sizeOff(18, 15.5), true);
  assert.equal(lineOff(1.5, 1.42), false); assert.equal(lineOff(1.5, 1.4), true); assert.equal(lineOff(1.2, 1.32), true);
  const st = (o) => ({ size: 16, upper: false, italic: false, font: 'inter', ls: 0, lh: 1.6, lines: 3, ...o });
  const c = { r: 0, g: 0, b: 0, a: 1 };
  const d = { height: 1000, texts: [{ y: 100, text: 'Find your path to care', color: c, st: st({ size: 44, lh: 1.1, lines: 1 }) }, { y: 300, text: 'Each treatment has its own page with the details', color: c, st: st({ size: 18, lh: 1.6, lines: 2 }) }] };
  const b = structuredClone(d); b.texts[0].st.size = 40; b.texts[1].st.lh = 1.45; b.texts[0].st.lh = 1.3;
  const f = styleFaults(d, b);
  assert.ok(f.some((x) => /^TEXT STYLE small: 1 text.*44px -> 40px/.test(x)), f.join('\n'));
  assert.ok(f.some((x) => /^TEXT STYLE tight: 1 text.*1\.6 -> 1\.45/.test(x)), f.join('\n'));
  assert.ok(!f.some((x) => /loose/.test(x)), 'a one-line heading\'s line height is space (design-match measures it), not a text fault');
});

test('looked needs a REVIEW: every section with a verdict at 1440 and 390, written after the check (owner-is-not-the-checker)', () => {
  const report = { checkedAt: '2026-12-01T10:00:00Z', sections: 2, open: [] };
  assert.match(reviewProblems(null, report)[0], /no review record/);
  const good = { reviewer: 'fresh review helper', reviewedAt: '2026-12-01T10:30:00Z', sections: [{ n: 1, 1440: 'ok', 390: 'ok' }, { n: 2, 1440: 'ok - matches', 390: 'OK' }] };
  assert.deepEqual(reviewProblems(good, report), []);
  assert.ok(reviewProblems({ ...good, reviewedAt: '2026-12-01T09:00:00Z' }, report).some((x) => /older than the last check/.test(x)));
  assert.ok(reviewProblems({ ...good, sections: [good.sections[0]] }, report).some((x) => /section 2: no verdict/.test(x)));
  assert.ok(reviewProblems({ ...good, sections: [good.sections[0], { n: 2, 1440: 'ok' }] }, report).some((x) => /section 2: no verdict at 390px/.test(x)));
  assert.ok(reviewProblems({ ...good, sections: [good.sections[0], { n: 2, 1440: 'ok', 390: 'gap under the heading 40px too big' }] }, report).some((x) => /still open/.test(x)));
  assert.ok(reviewProblems({ ...good, reviewer: '' }, report).some((x) => /no reviewer/.test(x)));
  const src = fs.readFileSync(new URL('../squarespace/finish-page.mjs', import.meta.url), 'utf8');
  assert.match(src, /reviewProblems\(rv, r\)/, '`looked` checks the review');
  assert.match(src, /ACCEPTED FOR LATER - TELL THE OWNER/, 'accepted items are printed under a heading for the owner');
  assert.match(src, /run\('squarespace\/design-match\.mjs'/, 'the gate runs the new checks by default');
});

test('the worker prompt says the builder never declares its own page finished (review first)', () => {
  const p = promptFor({ text: 'BUILD: "W"' });
  assert.match(p, /BUILDER NEVER DECLARES ITS OWN PAGE FINISHED/);
  assert.match(p, /feedback-owner-is-not-the-checker\.md/);
  assert.match(p, /-review\.json/);
});

test('sections are paired by their words, not by order', () => {
  const D = [{ words: ['restore', 'look'] }, { words: ['path', 'care'] }, { words: ['words', 'younger'] }];
  const B = [{ words: ['restore', 'look'] }, { words: ['extra', 'band'] }, { words: ['path', 'care'] }, { words: ['words', 'younger'] }];
  assert.deepEqual(pairSections(D, B), [0, -1, 1, 2]);
});

test('a design gradient with stops in px is read against its box: the same stops in % on the built page match (15 Dec 2026)', () => {
  // made-up phone hero, 400x800: 0.1 at the top, 0.45 at 200px (25%), 1 at 400px (50%)
  const pxCss = 'linear-gradient(rgba(20, 20, 30, 0.1) 0px, rgba(20, 20, 30, 0.45) 200px, rgb(20, 20, 30) 400px)';
  const pcCss = 'linear-gradient(180deg, rgba(20, 20, 30, 0.1) 0%, rgba(20, 20, 30, 0.45) 25%, rgb(20, 20, 30) 50%)';
  const [d] = parseGradients(pxCss, { w: 400, h: 800 });
  assert.deepEqual(d.stops.map((s) => s.p), [0, 0.25, 0.5]);
  assert.equal(gradientsAlike(d, 1, parseGradients(pcCss)[0], 1).ok, true);
  // old way (no box): the px stops spread evenly, the same picture was called too strong
  assert.deepEqual(parseGradients(pxCss)[0].stops.map((s) => s.p), [0, 0.5, 1]);
  // a section with its box: backgroundItems pairs them (no GRADIENT MISSING)
  const D = [sec({ grads: [{ css: pxCss, cov: 1, op: 1, l: 0, r: 400, t: 0, b: 800 }], photo: 1 })];
  const B = [sec({ sqsPhoto: true, grads: [{ css: pcCss, cov: 1, op: 1, l: 0, r: 390, t: 0, b: 790 }] })];
  assert.deepEqual(backgroundItems(D, B, [0], 390), []);
});
