// quick.mjs TRY hides the blocks a job removes (1 Dec 2026, Wellness Home s1): before, the removed buttons still stood
// in the trial page, the blocks moved into their place overlapped them, and the save was refused for 33 false "new"
// overlaps. layout-changes.mjs removedIds() gives the full ids; quick.mjs hides them in applyTrial.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';
import { removedIds, applyLayoutChanges } from '../squarespace/layout-changes.mjs';

const cell = (id, y) => ({ content: { value: { id: `yui_3_17_${id}`, definitionName: 'website.components.button', value: {} } },
  layout: { desktop: { start: { x: 1, y }, end: { x: 10, y: y + 2 } }, mobile: { start: { x: 1, y }, end: { x: 8, y: y + 2 } } } });
const doc = () => ({ regions: [{ sections: [
  { id: 'secAAA', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: 9 }, desktop: { rows: 9 } } }, gridContents: [cell('2982', 0), cell('3794', 3)] } },
  { id: 'secBBB', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { mobile: { rows: 9 }, desktop: { rows: 9 } } }, gridContents: [cell('5555', 0)] } }] }] });

test('removedIds gives the full ids of the removed blocks of the named sections', () => {
  const spec = { sections: [{ n: 1, remove: ['2982'] }, { n: 2, remove: ['5555', 'nope'] }] };
  assert.deepEqual(removedIds(doc(), spec), ['yui_3_17_2982', 'yui_3_17_5555']);
});

test('removedIds is empty without removals, and the apply still removes them', () => {
  assert.deepEqual(removedIds(doc(), { sections: [{ n: 1, blocks: [] }] }), []);
  const d = doc(); applyLayoutChanges(d, { sections: [{ n: 1, remove: ['2982'] }] });
  assert.equal(d.regions[0].sections[0].fluidEngineContext.gridContents.length, 1);
});

test('quick.mjs hides the removed blocks in the try (the old try showed them)', () => {
  const src = ['quick.mjs', 'quick-measure.mjs'].map((n) => fs.readFileSync(new URL(`../squarespace/${n}`, import.meta.url), 'utf8')).join('\n'); // the measure moved unchanged to quick-measure.mjs (W5, 4 Dec 2026)
  assert.match(src, /removedBlocks = removedIds\(docNow, changes\)/);
  assert.match(src, /applyTrial\(\{ css: cssTrial, touched, removed: removedBlocks(, extras)? \}\)/); // 3 Dec 2026: + the try extras (rows, phone hide, copies, padding)
  assert.match(src, /for \(const id of removed\) places \+= `\.fe-block-\$\{CSS\.escape\(id\)\} \{ display: none !important; \}/);
});

test('a code block html change also updates its editor copy (wysiwyg.source); the old code left the editor stale', () => {
  const d = doc(); const g = d.regions[0].sections[0].fluidEngineContext.gridContents[0];
  g.content.value.definitionName = 'website.components.code';
  g.content.value.value = { html: '<p>old</p>', wysiwyg: { engine: 'code', isSource: false, mode: 'htmlmixed', source: '<p>old</p>' } };
  applyLayoutChanges(d, { sections: [{ n: 1, blocks: [{ id: '2982', html: '<p>new</p>' }] }] });
  assert.equal(g.content.value.value.html, '<p>new</p>');
  assert.equal(g.content.value.value.wysiwyg.source, '<p>new</p>');
  assert.equal(g.content.value.value.wysiwyg.engine, 'code');
});

test('the look check reports a code-block card whose text is taller than the card (card-overflow), with its fixer', async () => {
  const src = ['quick.mjs', 'quick-measure.mjs'].map((n) => fs.readFileSync(new URL(`../squarespace/${n}`, import.meta.url), 'utf8')).join('\n'); // the measure moved unchanged to quick-measure.mjs (W5, 4 Dec 2026)
  assert.match(src, /type: 'card-overflow'/);
  assert.match(src, /el\.scrollHeight > el\.clientHeight \+ 2/);
  const { fixHint } = await import('../squarespace/finish-page.mjs');
  assert.match(fixHint('LOOK 1024px card-overflow 35px "Hyannis, MA Hello" [907327]'), /code block is too small/);
});

test('the look check measures text at its line box: a big "6" with line height under 1 is not "across its box" (1 Dec 2026, Bloom Home); the old code used the whole font box', () => {
  const src = ['quick.mjs', 'quick-measure.mjs'].map((n) => fs.readFileSync(new URL(`../squarespace/${n}`, import.meta.url), 'utf8')).join('\n'); // the measure moved unchanged to quick-measure.mjs (W5, 4 Dec 2026)
  assert.match(src, /const lineBoxOf = \(el\) =>/);
  assert.match(src, /const lb = lineBoxOf\(n\.parentElement\)/);
  assert.match(src, /Math\.max\(q\.top, c\.T, lb\.top\)/);
  assert.match(src, /Math\.min\(q\.bottom, c\.B, lb\.bottom\)/);
});

// 1 Dec 2026 (Wellness Home native rebuild): a native image card (a picture block with its own gradient shade as a
// ::before / ::after, and NATIVE words on it) is a photo with a scrim, like a code-block scrim: its words are the
// design, not overlaps. The old check only knew gradients drawn inside code blocks (6 false overlaps per width).
test('the look check counts a picture block with its own gradient shade as a scrim', () => {
  const src = ['quick.mjs', 'quick-measure.mjs'].map((n) => fs.readFileSync(new URL(`../squarespace/${n}`, import.meta.url), 'utf8')).join('\n'); // the measure moved unchanged to quick-measure.mjs (W5, 4 Dec 2026)
  assert.match(src, /\['::before', '::after'\]\.some\(\(pe\) => \{\s*const ps = getComputedStyle\(el, pe\); return ps\.content && ps\.content !== 'none' && \/gradient\/\.test\(ps\.backgroundImage\);/);
  assert.match(src, /if \(shaded && q\.width > 100 && q\.height > 100\) scrims\.push/);
});
