// The free-design converter's parts that need no model and no browser (server/design/from-free.js):
// the owner's code budget, trimming to it, scrims over photos, and "every word is in the free design".
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { codeBudget, copyProblems, dropCodeBlocks, pageSlug, pageTitle, sourceWords } from '../server/design/from-free.js';

const here = path.dirname(fileURLToPath(import.meta.url));
const SAMPLE = JSON.parse(fs.readFileSync(path.join(here, '..', 'server', 'design', 'sample-plan.json'), 'utf8'));

const text = (html, col, row) => ({ type: 'text', html, col, row });
const raw = (col, row, html = '<div class="x"><style>.x{position:absolute;inset:0;background:linear-gradient(#000,#0000)}</style></div>') => ({ type: 'code', component: 'html', html, col, row });
const photo = (col, row) => ({ type: 'image', source: 'client', file: 'Team.jpg', query: '', alt: 'The team', fit: 'fill', col, row });
const section = (blocks, purpose = 'part') => ({ purpose, theme: 'white', gap: { column: 11, row: 11 }, blocks });
const page = (sections) => ({ title: 'Home', slug: '/', sections });
const plain = () => section([text('<h2>Hello</h2>', [2, 14], [4, 6])]);

test('code budget: a quarter of the sections and 25% of the page area', () => {
  // 8 sections: 2 may carry a coded part.
  const small = raw([2, 6], [4, 6]);
  const ok = page([section([small, text('<p>a</p>', [8, 14], [4, 6])]), section([raw([2, 6], [4, 6])]), ...Array.from({ length: 6 }, plain)]);
  const b = codeBudget(ok);
  assert.equal(b.sections, 8);
  assert.equal(b.allowed, 2);
  assert.deepEqual(b.codedSections, [1, 2]);
  assert.ok(b.share < 0.25 && b.ok, JSON.stringify(b));

  // A third coded section is over budget.
  const three = page([...ok.sections.slice(0, 2), section([raw([2, 6], [4, 6])]), ...Array.from({ length: 5 }, plain)]);
  assert.equal(codeBudget(three).ok, false);

  // One coded section, but code covering most of the page, is over budget too.
  const big = page([section([raw([1, 27], [1, 40])]), plain(), plain(), plain()]);
  const bb = codeBudget(big);
  assert.equal(bb.allowed, 1);
  assert.ok(bb.share > 0.25 && !bb.ok, JSON.stringify(bb));

  // Small components (eyebrow, icon) are free.
  const eyebrow = { type: 'code', component: 'eyebrow', props: { text: 'Hi', align: 'left', variant: 'soft', dot: true }, col: [2, 8], row: [3, 4] };
  const free = codeBudget(page([section([eyebrow]), section([{ ...eyebrow }]), plain(), plain()]));
  assert.deepEqual(free.codedSections, []);
  assert.equal(free.share, 0);
});

// PHASE 3 (3 Dec 2026, TOOL-FIX-PLAN "remove the converter paths that create code by design"): the converter's plan
// holds NO code block (rule 7 asked for image-card and gradient-band code blocks, rule 2 for scrims; both gone). These
// fail on the old converter (dropCodeBlocks did not exist; the prompt asked for code blocks).
test('the converter takes every code block out of the plan, and its prompt asks for none', () => {
  const eyebrow = { type: 'code', component: 'eyebrow', props: { text: 'Hi' }, col: [2, 8], row: [3, 4] };
  const plan = { ...JSON.parse(JSON.stringify(SAMPLE)), pages: [page([section([photo([1, 27], [1, 20]), raw([1, 27], [1, 20]), text('<h1>Earn it</h1>', [2, 14], [12, 16])], 'hero'), section([eyebrow, text('<h2>Part</h2>', [2, 14], [5, 7])])])] };
  const changes = dropCodeBlocks(plan);
  assert.equal(changes.length, 2);
  assert.ok(plan.pages[0].sections.every((s) => s.blocks.every((b) => b.type !== 'code')));
  assert.equal(codeBudget(plan.pages[0]).share, 0);
  const src = fs.readFileSync(path.join(here, '..', 'server', 'design', 'from-free.js'), 'utf8');
  assert.match(src, /2\. NO CODE BLOCKS/);
  assert.doesNotMatch(src, /ONE small raw html code block over the same area holding the card/);
  assert.doesNotMatch(src, /ONE full-width code block \(columns 1-27, every row, listed first, lowest layer\) holding only that gradient/);
  assert.doesNotMatch(src, /export function (trimToBudget|markScrims)/);
});

test('copy check: the plan may only use words from the free design', () => {
  const html = `<html><head><title>Not copy</title></head><body><h1 class="h1">Earn<br><em>Everything.</em></h1>
<p>More Than a Team. A Place to Develop, Compete, and Belong.</p><a class="btn">Join Bloom <span class="arr"></span></a>
<span class="src">Bloom &times; Baseball U Connecticut</span><p>We&rsquo;re always looking for athletes.</p><img alt="A coach claps"></body></html>`;
  const source = sourceWords(html);
  const plan = {
    pages: [page([section([
      text('<h1>Earn<br><em>Everything.</em></h1>', [2, 14], [2, 6]),
      text('<p>More Than a Team.&nbsp;A Place to Develop, Compete, and Belong.</p><p>We’re always looking for athletes.</p>', [2, 14], [7, 10]),
      text('<p class="sqsrte-small">Bloom × Baseball U Connecticut</p>', [2, 14], [11, 12]),
      { type: 'button', text: 'Join Bloom', link: '/join', style: 'primary', col: [2, 7], row: [13, 15] },
    ])])],
    headerButton: { text: 'Join Bloom', link: '/join' },
  };
  assert.deepEqual(copyProblems(plan, source), []);

  plan.pages[0].sections[0].blocks.push(text('<p>Ranked number one in New York.</p>', [2, 14], [16, 18]));
  plan.pages[0].sections[0].blocks.push({ type: 'button', text: 'Book a tryout', link: '/join', style: 'primary', col: [2, 7], row: [19, 21] });
  const bad = copyProblems(plan, source);
  assert.equal(bad.length, 2);
  assert.match(bad[0].text, /ranked number one/);
  assert.match(bad[1].where, /button/);
  assert.ok(!source.includes('not copy'), 'the <head> is not copy');
});

test('page names map to the slugs and titles of the site', () => {
  assert.equal(pageSlug('home'), '/');
  assert.equal(pageSlug('bloom-u'), '/bloom-u');
  assert.equal(pageTitle('home'), 'Home');
  assert.equal(pageTitle('player-development'), 'Player Development');
  assert.equal(pageTitle('bloom-u'), 'Bloom U');
});
