// recipes/design-tags.mjs: a design row of tags becomes NATIVE text in the design's own case (not theme buttons, which
// the theme writes in capitals so they wrap and stack on phones; 30 Nov 2026, Aesthetics s3/s4/s5). Since 3 Dec 2026
// (phase 3) never a code block.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { designTags, tagsHtml } from '../squarespace/recipes/design-tags.mjs';

const html = '<section>x</section><section><h2>Skin</h2><p class="pills"><span>PRP</span><span>Exosomes</span>'
  + '<span>Wharton&rsquo;s jelly</span></p><a class="btn" href="/b"><span>Book</span></a></section>';

test('the tag words of a design section, in order, without the button text', () => {
  assert.deepEqual(designTags(html, 2), ['PRP', 'Exosomes', 'Wharton’s jelly']);
  assert.deepEqual(designTags(html, 1), []);
});

// CHANGED in phase 3 (3 Dec 2026, no code by design): the tags are NATIVE text (Monospace / Paragraph 3 + the site-wide
// label part), not one code block with its own <style> (the old test checked that style; it is in archive/).
test('the tags are native text in their own case: no code, no inline size; the save step finds nothing hidden', async () => {
  const { inlineTextStyleFaults, codeRuleItems } = await import('../squarespace/code-rules.mjs');
  const mono = tagsHtml(['PRP', 'Wharton’s jelly']);
  assert.equal(mono, '<pre><code>PRP</code></pre><pre><code>Wharton’s jelly</code></pre>');
  const p3 = tagsHtml(['PRP', 'Fillers'], { role: 'p3', right: true });
  assert.match(p3, /^<p class="sqsrte-small" style="text-align:right;white-space:pre-wrap;"/);
  assert.match(p3, /PRP · Fillers/);
  for (const h of [mono, p3]) {
    assert.ok(!/<style|<script|text-transform|uppercase/.test(h), h);
    assert.deepEqual(inlineTextStyleFaults(h), []);
    assert.deepEqual(codeRuleItems([{ id: 't', html: h, code: false, text: true }]), []);
  }
});

test('tags written as a plain short list are found; a list of long sentences or links is not', () => {
  const h = '<section><p>Body.</p><ul><li>Reiki</li><li>Emotion Code</li><li>Complementary energy healing</li></ul></section>'
    + '<section><ul><li>Explore how nutrition and daily habits fit into your well-being</li><li><a href="/x">Link</a></li></ul></section>';
  assert.deepEqual(designTags(h, 1), ['Reiki', 'Emotion Code', 'Complementary energy healing']);
  assert.deepEqual(designTags(h, 2), []);
});
