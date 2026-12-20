import assert from 'node:assert/strict';
import { test } from 'node:test';
import { contrast, fixPalette, hexToHsl, reviewCopy } from '../server/checks.js';
import { renderPreview } from '../server/preview.js';
import { draftPrompt, polishPrompt, writePrompt } from '../server/prompts.js';
import { renderSheet, renderTemplateGuide } from '../server/sheet.js';
import { flatten, loadTemplate, pagesSchema, skeleton, validatePages } from '../server/template.js';
import { extractJson } from '../server/util.js';

const tpl = loadTemplate('atelier');

/** A complete, valid set of pages built from the template itself. */
function samplePages() {
  const fill = (value, path) => {
    if (Array.isArray(value)) return value.map((v, i) => fill(v, `${path}.${i + 1}`));
    if (value && typeof value === 'object') {
      if ('link' in value) return { text: 'Book a visit', link: '/contact' };
      if ('keywords' in value) return { keywords: 'florist arranging bouquet', alt: 'A florist at work' };
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, `${path}.${k}`)]));
    }
    return `Text for ${path}`;
  };
  return fill(skeleton(tpl).pages, 'pages');
}

function sampleSpec(pages) {
  return {
    business: { name: 'Bloom & Co', location: 'Leeds', phone: '0113 496 0000', email: 'hello@example.com', address: '', hours: '' },
    brand: {
      palette: fixPalette({}).palette,
      paletteRationale: '',
      fonts: { heading: 'Fraunces', body: 'Inter' },
      tagline: 'Flowers for Leeds weddings',
      positioning: 'p',
      voice: {},
      imageDirection: 'i',
    },
    pages,
    seo: Object.fromEntries(tpl.pages.map((p) => [p.id, { title: `${p.title} title`, description: 'Description' }])),
    images: {},
    testimonials: [{ quote: 'Lovely <b>work</b>', name: 'A client' }],
    editNotes: ['Note'],
    warnings: [{ level: 'high', where: 'home.hero.heading', message: 'Check this' }],
  };
}

test('extractJson reads plain, fenced and wrapped JSON', () => {
  assert.deepEqual(extractJson('{"a":1}'), { a: 1 });
  assert.deepEqual(extractJson('Here you go:\n```json\n{"a":{"b":"x } y"}}\n```\nDone'), { a: { b: 'x } y' } });
  assert.deepEqual(extractJson('note {not json} then {"ok":true}'), { ok: true });
  assert.throws(() => extractJson('no json here'));
});

test('the schema, skeleton and validator agree on the template shape', () => {
  const schema = pagesSchema(tpl);
  assert.deepEqual(Object.keys(schema.properties), ['home', 'about', 'services', 'contact']);
  const result = validatePages(tpl, samplePages());
  assert.deepEqual(result.errors, []);
});

test('validatePages reports missing content and repairs what it safely can', () => {
  const pages = samplePages();
  pages.home.hero.heading = '   ';
  pages.home.hero.cta_primary.link = 'https://elsewhere.example/pricing';
  pages.home.services.items.push({ title: 'Extra', description: 'Extra' });
  pages.services.faq.items = pages.services.faq.items.slice(0, 2);
  pages.about.story.body = 'One.\n\n\n  Two  spaced.';
  const result = validatePages(tpl, pages);
  const where = result.errors.map((e) => e.where);
  assert.ok(where.includes('home.hero.heading'));
  assert.ok(where.includes('services.faq.items'));
  assert.equal(result.pages.home.hero.cta_primary.link, '/contact');
  assert.equal(result.pages.home.services.items.length, 3);
  assert.equal(result.pages.about.story.body, 'One.\n\nTwo spaced.');
});

test('validatePages accepts full URLs and trailing slashes for site pages', () => {
  const pages = samplePages();
  pages.home.hero.cta_primary.link = 'https://example.com/services/';
  pages.home.hero.cta_secondary.link = 'tel:+441134960000';
  const result = validatePages(tpl, pages);
  assert.equal(result.pages.home.hero.cta_primary.link, '/services');
  assert.equal(result.pages.home.hero.cta_secondary.link, 'tel:+441134960000');
});

test('flatten gives one token per value and lists the full template when empty', () => {
  const rows = flatten(tpl, samplePages());
  const tokens = rows.map((r) => r.token);
  assert.equal(new Set(tokens).size, tokens.length);
  assert.ok(tokens.includes('home.hero.cta_primary.text'));
  assert.ok(tokens.includes('services.list.items.1.includes.3'));
  // Empty template lists the maximum number of list items (6 services), filled lists the actual number (3).
  assert.ok(flatten(tpl).some((r) => r.token === 'services.list.items.6.title'));
  assert.ok(!tokens.includes('services.list.items.6.title'));
});

test('fixPalette repairs invalid and unreadable colours', () => {
  const { palette, notes } = fixPalette({
    background: '#FFFFFF', surface: 'cream', text: '#DDDDDD', muted: '#CCCCCC', accent: '#FFE600', accent_contrast: '#FFFFFF', dark: '#111111',
  });
  assert.ok(notes.length >= 4);
  assert.match(palette.surface, /^#[0-9A-F]{6}$/);
  assert.ok(contrast(palette.text, palette.background) >= 7);
  assert.ok(contrast(palette.muted, palette.background) >= 4.5);
  assert.ok(contrast(palette.accent_contrast, palette.accent) >= 4.5);
});

test('contrast and hexToHsl match known values', () => {
  assert.equal(Math.round(contrast('#000000', '#FFFFFF')), 21);
  assert.equal(hexToHsl('#FF0000'), '0.0, 100.0%, 50.0%');
  assert.equal(hexToHsl('#808080'), '0.0, 0.0%, 50.2%');
});

test('reviewCopy flags numbers that are not in the brief, placeholders and generic phrases', () => {
  const pages = validatePages(tpl, samplePages()).pages;
  pages.home.hero.subheading = 'Trusted by 500+ couples over 12 years';
  pages.home.intro.heading = 'Welcome to [Business Name]';
  const warnings = reviewCopy(tpl, pages, 'Florist in Leeds. Trading for 12 years.');
  const forSub = warnings.filter((w) => w.where === 'home.hero.subheading').map((w) => w.message);
  assert.equal(forSub.length, 1);
  assert.match(forSub[0], /500\+/);
  const forIntro = warnings.filter((w) => w.where === 'home.intro.heading').map((w) => w.message).join(' | ');
  assert.match(forIntro, /placeholder/);
  assert.match(forIntro, /welcome to/);
});

test('preview and build sheet render every value and escape HTML', () => {
  const pages = validatePages(tpl, samplePages()).pages;
  pages.home.hero.heading = 'Flowers <script>alert(1)</script>';
  const spec = sampleSpec(pages);
  const html = renderPreview(tpl, spec, { sheetUrl: '/sheet/x' });
  assert.ok(!html.includes('<script>alert(1)</script>'));
  assert.ok(html.includes('Flowers &lt;script&gt;'));
  assert.ok(html.includes('Lovely &lt;b&gt;work&lt;/b&gt;'));
  for (const row of flatten(tpl, pages)) {
    if (row.kind === 'text') assert.ok(html.includes(`data-t="${row.token}"`), `preview is missing ${row.token}`);
  }
  const sheet = renderSheet(tpl, spec);
  for (const row of flatten(tpl, pages)) assert.ok(sheet.includes(`{{${row.token}}}`), `sheet is missing ${row.token}`);
  assert.ok(renderTemplateGuide(tpl).includes('{{services.list.items.6.title}}'));
});

test('draft prompt carries the brief, the rules and the JSON shape', () => {
  const { prompt } = draftPrompt(tpl, { businessName: 'Bloom & Co', niche: 'Florist', notes: 'We do weddings' }, null, {
    positioning: 'x', palette: {}, fonts: {},
  });
  assert.ok(prompt.includes('Bloom & Co'));
  assert.ok(prompt.includes('We do weddings'));
  assert.ok(prompt.includes('"cta_primary":{"text":"","link":""}'));
  assert.ok(prompt.includes('exactly 3'));
});

test('the direct-write and edit prompts both carry the brief, the limits, the feedback and the SEO request', () => {
  const brief = { businessName: 'Bloom & Co', niche: 'Florist', facts: 'Trading since 2011' };
  const strategy = { positioning: 'Flowers for Leeds weddings', palette: { accent: '#123456' }, fonts: {} };
  const write = writePrompt(tpl, brief, { locale: 'en-GB' }, strategy, 'Make it warmer');
  const edit = polishPrompt(tpl, brief, { locale: 'en-GB' }, strategy, { home: { hero: { heading: 'Old heading' } } }, 'Make it warmer');
  for (const { prompt, schema } of [write, edit]) {
    assert.ok(prompt.includes('Trading since 2011'));
    assert.ok(prompt.includes('SPELLING: en-GB'));
    assert.ok(prompt.includes('Make it warmer'));
    assert.ok(prompt.includes('max 65 characters'));
    assert.ok(prompt.includes('Flowers for Leeds weddings'));
    // The palette is a design decision; writers do not need it.
    assert.ok(!prompt.includes('#123456'));
    assert.deepEqual(Object.keys(schema.properties), ['pages', 'seo', 'edit_notes']);
  }
  assert.ok(edit.prompt.includes('Old heading'));
  assert.ok(!write.prompt.includes('DRAFT'));
});
