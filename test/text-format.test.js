// Card text formatting (30 Nov 2026): Lumo's card could not scroll. Its description line
// [**https://x/timeframe**](https://x/timeframe "") made a <strong> inside a link address that never closed, and the
// browser wrapped the whole comments column in it. The old code (card.js markdown) has no text-format.js = fails.
import test from 'node:test';
import assert from 'node:assert/strict';
import { inlineMarkdown, escHtml } from '../extension/js/text-format.js';

/** The tags of an HTML string, read outside quoted attribute values: [name, closing?]. */
function tags(html) {
  const out = [];
  const re = /<(\/?)([a-z]+)\b((?:[^>"']|"[^"]*"|'[^']*')*)>/gi;
  let m; while ((m = re.exec(html))) out.push([m[2].toLowerCase(), m[1] === '/']);
  return out;
}
/** True when every tag is closed in the right order and no tag sits inside an attribute value. */
function balanced(html) {
  const stack = [];
  for (const [name, closing] of tags(html)) {
    if (!closing) { stack.push(name); continue; }
    if (stack.pop() !== name) return false;
  }
  if (stack.length) return false;
  // no tag text inside href="..."
  return ![...html.matchAll(/href="([^"]*)"/g)].some((h) => /[<>]/.test(h[1]));
}

const LUMOS = '[**https://www.myagentfinder.com/timeframe**](https://www.myagentfinder.com/timeframe "‌")';

test("Lumo's line: one link with bold text, every tag closed", () => {
  const h = inlineMarkdown(LUMOS);
  assert.ok(balanced(h), h);
  assert.equal(h, '<a href="https://www.myagentfinder.com/timeframe" target="_blank" rel="noopener"><strong>https://www.myagentfinder.com/timeframe</strong></a>');
});

test('bold, italic, strike and code still work, and never cross a link', () => {
  assert.equal(inlineMarkdown('a **b** c'), 'a <strong>b</strong> c');
  assert.equal(inlineMarkdown('a *b* c'), 'a <em>b</em> c');
  assert.equal(inlineMarkdown('~~old~~'), '<s>old</s>');
  assert.equal(inlineMarkdown('run `a **b**`'), 'run <code>a **b**</code>');
  for (const line of [
    '**see https://x.com/a** and more',
    'https://x.com/a**b** text **c**',
    '**open [the page](https://x.com/p) now**',
    '[a *b*](https://x.com/q) *c',
    '**unclosed https://x.com/z',
    '[`code` link](https://x.com/c)',
  ]) assert.ok(balanced(inlineMarkdown(line)), `${line} -> ${inlineMarkdown(line)}`);
});

test('bare links are clickable, and text is escaped', () => {
  assert.equal(inlineMarkdown('go https://x.com/a.'), 'go <a href="https://x.com/a" target="_blank" rel="noopener">https://x.com/a</a>.');
  assert.equal(inlineMarkdown('<script>x</script> & "q"'), escHtml('<script>x</script> & "q"'));
  assert.ok(!inlineMarkdown('[x](https://a.com/"onmouseover=alert(1))').includes('"onmouseover'), 'no attribute break-out');
});
