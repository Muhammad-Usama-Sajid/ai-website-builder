// The look check (quick.mjs, so the finish gate): a CODE block that holds only links (the real buttons the owner wants
// as code blocks, archive/owner-rules/feedback-real-buttons-code-blocks.md) laid on a photo with a scrim / shade is a button
// on that photo, like a native button or text (1 Dec 2026, Wellness Regenerative Medicine hero: the two hero buttons
// over the shaded dandelion photo were 3 "overlap" faults per width). A code block with other words still counts.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { test } from 'node:test';

// the measuring code moved unchanged to quick-measure.mjs (W5, 4 Dec 2026): both files are read
const src = ['quick.mjs', 'quick-measure.mjs'].map((f) => fs.readFileSync(new URL(`../squarespace/${f}`, import.meta.url), 'utf8')).join('\n');

test('quick.mjs marks a code block whose words are all links (ctrl) and lets it sit on a scrimmed photo', () => {
  assert.match(src, /const linksOnly = \(fe\) =>/);
  assert.match(src, /ctrl: linksOnly\(fe\)/);
  assert.match(src, /\(a\.hasText && \(!a\.code \|\| a\.ctrl\) && scrimmed\(c\)\)/);
});

test('linksOnly: only links -> true; words outside a link -> false (run in a fake DOM)', () => {
  const body = src.match(/const linksOnly = (\(fe\) => \{[\s\S]*?\.join\(''\)\); \};)/)[1];
  const linksOnly = new Function(`return ${body}`)();
  const el = (text, links) => ({ innerText: text, querySelector: (q) => (q === 'a' ? links[0] ?? null : null), querySelectorAll: () => links.map((t) => ({ innerText: t, parentElement: { closest: () => null } })) });
  const fe = (code) => ({ querySelector: (q) => (q === '.sqs-block-code' ? code : null) });
  assert.equal(linksOnly(fe(el('Book a Consultation  See the Four Pathways', ['Book a Consultation', 'See the Four Pathways']))), true);
  assert.equal(linksOnly(fe(el('Joint & Tissue Health PRP, joint evaluation Explore', ['Explore']))), false);
  assert.equal(linksOnly(fe(null)), false);
});
