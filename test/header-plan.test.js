// THE PLANNED HEADER in the design (owner, 4 Dec 2026, Wellness restart: "the new Home must follow her mockup
// closely: layout, colours, menu, both buttons ... Squarespace has one native header button, so plan the second one
// the look kit way"). Before: the design always showed the shell page's OLD menu and button (the header is built only
// at the site end), so the owner could not judge the menu and the two buttons of her mockup.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { headerPlan } from '../scripts/design-from-layout.mjs';

const shell = fs.readFileSync(new URL('./fixtures/practice/shell/shell.html', import.meta.url), 'utf8');
const plan = {
  items: [
    { title: 'Home', href: '/' },
    { title: 'Services', folder: [{ title: 'Joint', href: '/joint' }, { title: 'Skin', href: '/skin' }] },
    { title: 'About', href: '/about' },
    { title: 'Patient Portal', href: 'https://portal.example.com', external: true, newWindow: true, part: 'header portal button' },
  ],
  button: { text: 'Book a Consultation', href: 'https://book.example.com/x', newWindow: true },
};
const navs = (h) => [...h.matchAll(/<nav class="header-nav-list">([\s\S]*?)<\/nav>/g)].map((m) => m[1]);

test('no plan = the shell header as it is (old pages and sites keep their design)', () => {
  assert.equal(headerPlan(shell, undefined), shell);
});

test('the plan replaces the old menu in every desktop menu list, with Squarespace\'s own item markup', () => {
  const h = headerPlan(shell, plan, { page: 'home' });
  assert.ok(navs(shell)[0].includes('Best Tools'), 'the practice shell has its own menu');
  for (const n of navs(h)) {
    assert.doesNotMatch(n, /Best Tools|Partnership/, 'the old menu is gone');
    assert.match(n, /header-nav-item--collection header-nav-item--active"><a href="\/"[^>]*>Home<\/a>/, 'Home is the page shown');
    assert.match(n, /header-nav-item--folder"><button class="header-nav-folder-title"[\s\S]*?Services<\/span>(<span class="header-dropdown-icon[\s\S]*?<\/span>)?<\/button><div class="header-nav-folder-content" id="services">.*Joint.*Skin/);
    assert.match(n, /header-nav-item header-nav-item--external" data-look-part="header portal button"><a href="https:\/\/portal\.example\.com" target="_blank"[^>]*>Patient Portal<\/a>/);
  }
});

test('the native header button gets the planned text and link, opening in a new tab', () => {
  const h = headerPlan(shell, plan, { page: 'gallery' });
  const ctas = [...h.matchAll(/header-actions-action--cta"[^>]*>\s*<a\b([^>]*)>([^<]*)<\/a>/g)];
  assert.equal(ctas.length, 2, 'desktop and phone');
  for (const [, attrs, text] of ctas) {
    assert.equal(text, 'Book a Consultation');
    assert.match(attrs, /href="https:\/\/book\.example\.com\/x"/); assert.match(attrs, /target="_blank"/);
    assert.match(attrs, /class="btn /, 'the site\'s own button classes stay');
  }
  assert.doesNotMatch(navs(h)[0], /header-nav-item--active/, 'no active item on a page that is not in the menu');
});

test('a wrong plan stops the design (nothing guessed)', () => {
  assert.throws(() => headerPlan(shell, { items: [{ title: 'X' }] }), /needs title and href or folder/);
  assert.throws(() => headerPlan(shell, { items: [{ title: 'X', href: '/', colour: 'red' }] }), /unknown colour/);
  assert.throws(() => headerPlan(shell, { logo: 'x' }), /unknown field\(s\) logo/);
});

test('the design uses the plan of site.json', () => {
  const src = fs.readFileSync(new URL('../scripts/design-from-layout.mjs', import.meta.url), 'utf8');
  assert.match(src, /headerTheme\(headerPlan\(shell\.html, site\.header, \{ page: x\.page \}\), x\.sections\[0\]\?\.theme \?\? 'white'\)/, 'the plan first, then the dynamic header takes the first section theme');
});

// Wellness (4 Dec 2026): her live header has the button OFF and the Solid (white) style; her mockup: a dark header
// with the button. Before: the design kept the white header and showed no button.
// a FROZEN copy of her shell as taken on 6 Dec (the live shell is re-taken after site changes, e.g. 7 Dec with the button on)
const wt = fs.readFileSync(new URL('./fixtures/wellness-shell-1206.html', import.meta.url), 'utf8');

test('a site whose header button is OFF gets the planned button in Squarespace\'s own markup', () => {
  assert.doesNotMatch(wt, /header-actions-action--cta/, 'her live header has no button');
  const h = headerPlan(wt, { button: { text: 'Book a Consultation', href: 'https://book.example.com/x', newWindow: true } });
  assert.match(h, /header-actions-action--cta"[^>]*><a class="btn [^"]*sqs-button-element--primary" href="https:\/\/book\.example\.com\/x" target="_blank">Book a Consultation<\/a>/);
});

test('planned folders keep the site\'s own dropdown arrow; style dynamic = the header takes the first section colours', async () => {
  const { headerTheme } = await import('../scripts/design-from-layout.mjs');
  const h = headerPlan(wt, { style: 'dynamic', items: [{ title: 'Regenerative Medicine', folder: [{ title: 'Joint', href: '/joint' }] }] });
  assert.match(h, /Regenerative Medicine<\/span><span class="header-dropdown-icon[^"]*"[\s\S]*?closedArrowHeadFilled[\s\S]*?<\/button>/);
  const tagOf = (x) => { const i = x.indexOf('<header'); return x.slice(i, x.indexOf('>', i)); };
  assert.match(tagOf(wt), /data-header-style="solid"/);
  const dark = tagOf(headerTheme(h, 'dark'));
  assert.match(dark, /data-header-style="dynamic"/); assert.match(dark, /data-section-theme="dark"/); assert.match(dark, /class="[^"]*\bdark\b/);
  const head = h.slice(h.indexOf('<header'), h.indexOf('</header>'));
  assert.deepEqual([...new Set([...head.matchAll(/data-header-style="([^"]*)"/g)].map((m) => m[1]))], ['dynamic'], 'every part of the header (else the text is dark-themed over the white background)');
  assert.throws(() => headerPlan(wt, { style: 'solid' }), /"dynamic" .* or "theme"/);
});

// Wellness (owner 8 Dec 2026): "the header must be dark on all pages" = Squarespace's "Theme" header style (header
// headerStyle "theme" + sectionTheme): ONE colour theme on every page, never the first section's colours.
test('style theme = one colour theme on every page, kept over a light first section', async () => {
  const { headerTheme } = await import('../scripts/design-from-layout.mjs');
  const h = headerPlan(wt, { style: 'theme', theme: 'black' });
  const tagOf = (x) => { const i = x.indexOf('<header'); return x.slice(i, x.indexOf('>', i)); };
  assert.match(tagOf(h), /data-section-theme="black"/); assert.match(tagOf(h), /class="[^"]*\bblack\b/);
  const head = h.slice(h.indexOf('<header'), h.indexOf('</header>'));
  assert.deepEqual([...new Set([...head.matchAll(/data-header-style="([^"]*)"/g)].map((m) => m[1]))], ['theme'], 'every part of the header');
  assert.match(tagOf(headerTheme(h, 'white')), /data-section-theme="black"/, 'a light first section does not change it');
  assert.throws(() => headerPlan(wt, { style: 'theme' }), /needs "theme"/);
  assert.throws(() => headerPlan(wt, { style: 'dynamic', theme: 'black' }), /needs style "theme"/);
  assert.throws(() => headerPlan(wt, { style: 'theme', theme: 'navy' }), /needs "theme"/);
});
