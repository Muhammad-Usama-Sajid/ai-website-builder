// THE PLANNED FOOTER (owner, 5 Dec 2026, EVERY site, a permanent tool change): "The footer needs a plan like the
// header ... a footer part in site.json ... drawn in every design instead of the site's current footer, approved with
// Home, and built ONCE at the site end from the same plan (backup first) ... The design check gives a DESIGN FAULT when
// a site has no footer plan." Before: every design showed the site's OLD footer (Wellness: her old footer, which she
// asked to replace), nothing planned it, and nothing could build it.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { checkFooter, siteDesignFaults, FOOTER_KINDS } from '../scripts/layout-check.mjs';
import { footerPlan, imageFitHtml, blockHtml } from '../scripts/design-from-layout.mjs';
import { footerSectionsFor, footerJob, footerCtx } from '../squarespace/build-footer.mjs';
import { JOB } from '../server/latest-method.js';

const shellDir = new URL('./fixtures/practice/shell/', import.meta.url);
const shell = fs.readFileSync(new URL('shell.html', shellDir), 'utf8');
const samples = JSON.parse(fs.readFileSync(new URL('samples.json', shellDir), 'utf8'));
const plan = {
  about: 'test',
  sections: [{
    theme: 'dark',
    rows: { d: 8, m: 14 },
    blocks: [
      { key: 'brand', type: 'text', style: 'h4', words: 'Test Studio', d: [2, 12, 2, 4], m: [2, 10, 2, 4] },
      { key: 'phone', type: 'text', style: 'p2', words: '<a href="tel:+100">100</a>', d: [18, 26, 2, 3], m: [2, 10, 5, 6] },
      { key: 'portal', type: 'button', text: 'Client Portal', href: 'https://portal.example.com', style: 'secondary', d: [18, 26, 4, 6], m: [2, 10, 7, 9] },
      { key: 'rule', type: 'line', d: [2, 26, 6, 7], m: [2, 10, 10, 11] },
    ],
  }],
};
const site = { site: 'https://x.squarespace.com', images: {}, look: { css: [], code: {} }, units: {}, footer: plan, colours: { palette: { a: '#000000' }, themes: {}, photoOverlay: 'a' } };

test('a site WITHOUT a footer plan is a design fault; with one, none', () => {
  const f = siteDesignFaults({ ...site, footer: undefined });
  assert.equal(f.length, 1);
  assert.match(f[0], /no footer plan.*site\.json/);
  assert.deepEqual(siteDesignFaults(site), []);
});

test('the footer plan is checked like a page (its faults stop every page) and named "footer ..."', () => {
  const ok = checkFooter(site);
  assert.deepEqual(ok.faults, []);
  assert.equal(ok.x.sections.length, 1);
  assert.deepEqual(ok.x.sections[0].blocks.map((b) => b.at), ['footer s1 brand', 'footer s1 phone', 'footer s1 portal', 'footer s1 rule']);
  assert.equal(checkFooter({ ...site, footer: undefined }).x, null, 'no plan: nothing to check (the design fault says it)');
  // only the kinds the footer build makes; no units, backgrounds, unknown fields; the page checks apply (grid lines)
  const bad = structuredClone(site);
  bad.footer.sections[0].blocks.push({ key: 'faq', type: 'accordion', items: [{ title: 'Q', body: 'A' }], d: [2, 12, 8, 9], m: [2, 10, 12, 13] });
  bad.footer.sections[0].blocks.push({ key: 'cards', unit: 'x', at: { d: [2, 2], m: [2, 2] }, copies: [] });
  bad.footer.sections[0].background = { gradient: { angle: 90, stops: ['white 0%', 'black 100%'] } };
  bad.footer.extra = 1;
  bad.footer.sections[0].blocks[0].d = [2, 30, 2, 4];
  const f = checkFooter(bad).faults.join('\n');
  assert.match(f, /footer s1 faq: a accordion block is not built in a footer \(text, button, line, shape, image\)/);
  assert.match(f, /footer s1 cards: no units in a footer/);
  assert.match(f, /footer s1: "background" is not built in a footer/);
  assert.match(f, /footer: field "extra"/);
  assert.match(f, /footer s1 brand/, 'the page block checks run on the footer too (a column past 27)');
  assert.deepEqual(FOOTER_KINDS, ['text', 'button', 'line', 'shape', 'image']);
});

test('the design draws the PLANNED footer instead of the site\'s current one (marked, so the fit check measures it)', () => {
  const fx = checkFooter(site).x;
  assert.match(shell, /id="footer-sections"[\s\S]*Quillmoor Joinery/, 'the practice shell has its own old footer');
  const h = footerPlan(shell, fx, { samples, site, look: { css: [], codeOf: () => '' } });
  const foot = /<footer\b[^>]*id="footer-sections"[^>]*>[\s\S]*?<\/footer>/.exec(h)[0];
  assert.match(foot, /data-footer-plan/);
  assert.doesNotMatch(foot, /Quillmoor Joinery/, 'the old footer is gone');
  assert.match(foot, /data-section-id="F1"/);
  assert.match(foot, /data-section-theme="dark"/);
  assert.match(foot, /data-layout-at="footer s1 brand"[\s\S]*Test Studio/);
  assert.match(foot, /Client Portal/);
  assert.doesNotMatch(foot, /fe-block-L1-/, 'footer blocks have their own ids, never a page section\'s');
  assert.equal(footerPlan(shell, null, {}), shell, 'no plan: the shell footer as it is');
});

test('the site-end build: exactly the plan\'s sections, every old block off, the plan\'s blocks on, rows and theme set', async () => {
  const sec = (id, blocks) => ({ id, styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 3 }, mobile: { rows: 3 } } }, gridContents: blocks.map((b) => ({ content: { value: { id: b } } })) } });
  const two = footerSectionsFor([sec('aaaaaaaaaaaaaaaaaaaaaaaa', ['yui_1_old'])], 2);
  assert.equal(two.length, 2);
  assert.deepEqual(two[1].fluidEngineContext.gridContents, [], 'a missing section = a copy of the last, emptied');
  assert.notEqual(two[1].id, two[0].id);
  assert.equal(footerSectionsFor([sec('a1', []), sec('b2', []), sec('c3', [])], 1).length, 1, 'an extra section is taken off');
  assert.throws(() => footerSectionsFor([{ id: 'x' }], 1), /not a Fluid Engine grid section/);
  const fx = checkFooter(site).x;
  const job = footerJob(fx, [sec('aaaaaaaaaaaaaaaaaaaaaaaa', ['yui_1_old', 'yui_2_old'])], await footerCtx());
  const s = job.sections[0];
  assert.deepEqual(s.remove, ['yui_1_old', 'yui_2_old']);
  assert.deepEqual(s.add.map((a) => a.type), ['text', 'text', 'button', 'line']);
  assert.equal(s.add[2].text, 'Client Portal');
  assert.deepEqual(s.add[0].d, [2, 12, 2, 4]);
  assert.equal(s.desktopRows, 8); assert.equal(s.mobileRows, 14);
  // CHANGED 19 Dec 2026 (Northwind 2 site end): the height is set too; the server's blank section was "medium" (min height)
  assert.deepEqual(s.styles, { sectionHeight: 'section-height--custom', customSectionHeight: 0, sectionTheme: 'dark' });
  assert.doesNotMatch(JSON.stringify(s.add), /style="[^"]*(font-size|margin|padding|line-height)/, 'native text only, no inline sizes');
});

// CHANGED W6 (owner 5 Dec 2026): the header + footer plan is a step of the design job file, the line names it
test('every new site\'s Home design order asks for the header AND footer plan', () => {
  assert.match(JOB.design, /header \+ footer plan/);
  const job = fs.readFileSync(new URL('../knowledge/jobs/design.md', import.meta.url), 'utf8');
  assert.match(job, /Colour plan \+ header \+ footer plan, once per site/);
  const build = fs.readFileSync(new URL('../knowledge/jobs/build.md', import.meta.url), 'utf8');
  assert.match(build, /Header \+ footer \(backup first; `squarespace\/build-footer\.mjs <id>` dry run, then `--write`\)/);
});

test('8 Dec 2026: a "fit" picture (the footer logo) is drawn whole (contain), a fill picture stays cover', () => {
  const sample = '<div class="sqs-block image-block" data-stretch="true"><div class="fluid-image-container content-fill" style="--image-component-object-fit: cover;"><img style="object-fit: cover;" src="%%SRC%%"></div></div>';
  const fit = imageFitHtml(sample, 'fit');
  assert.match(fit, /data-stretch="false"/); assert.match(fit, /content-fit/); assert.doesNotMatch(fit, /cover/);
  assert.match(fit, /object-fit: contain/);
  assert.equal(imageFitHtml(sample, undefined), sample); assert.equal(imageFitHtml(sample, 'fill'), sample);
  // 14 Dec 2026: a Fit picture has its own shape at the block width, at the top (live 100x47 in a 100x68 block)
  assert.match(fit, /<img style="object-fit: contain;width:100%;height:auto;max-height:100%;"/);
  assert.match(imageFitHtml('<div class="content-fill"><img src="a.png"></div>', 'fit'), /<img style="width:100%;height:auto;max-height:100%;" src="a.png">/);
  // through the real block drawing with a site's live image sample
  const samples = JSON.parse(fs.readFileSync(new URL('samples.json', shellDir), 'utf8'));
  const site = { images: { logo: { file: 'logo.png' } }, focal: {} };
  const h = blockHtml('b1', { type: 'image', img: 'logo', fit: 'fit', d: [2, 6, 1, 3] }, { samples, site, codeOf: () => '' });
  assert.doesNotMatch(h, /object-fit:\s*cover/); assert.match(h, /object-fit: contain/);
  const c = blockHtml('b2', { type: 'image', img: 'logo', d: [2, 6, 1, 3] }, { samples, site, codeOf: () => '' });
  assert.match(c, /object-fit:\s*cover/);
});

test('a site with NO footer section: the server makes a blank one (the editor\'s Add Section > Blank calls), the dry run uses a stand-in; the plan is then built in it (Stacy publish, owner 9 Dec 2026)', async () => {
  const { blankFooterSection, standInFooterSection } = await import('../squarespace/build-footer.mjs');
  const calls = [];
  const blank = { id: 'b'.repeat(24), regionId: 'r1', sectionName: 'FLUID_ENGINE', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 8 }, mobile: { rows: 8 } } }, gridContents: [] } };
  const api = async (u, o = {}) => { calls.push(`${o.method ?? 'GET'} ${u}`); return /catalog-preview/.test(u) ? { status: 200, text: JSON.stringify({ sectionId: 'tpl1' }) } : { status: 200, text: JSON.stringify(blank) }; };
  const sec = await blankFooterSection(api);
  assert.deepEqual(calls, ['GET /api/catalog-preview/blankFluidEngineSection', 'POST /api/content/add/fluidEngineSection?sectionId=tpl1&sectionDefinitionName=fluidEngineSection']);
  assert.equal(sec.id, blank.id); assert.equal(sec.regionId, undefined, 'not a page region\'s section');
  await assert.rejects(blankFooterSection(async () => ({ status: 403, text: 'no' })), /no blank section template/);
  await assert.rejects(blankFooterSection(async (u) => (/catalog/.test(u) ? { status: 200, text: '{"sectionId":"t"}' } : { status: 200, text: '{"id":"x"}' })), /no blank grid section/);
  // the plan built into it: as many sections as the plan, nothing to remove, the plan's blocks added
  const fx = checkFooter(site).x;
  for (const s0 of [sec, standInFooterSection()]) {
    const secs = footerSectionsFor([s0], fx.sections.length);
    const job = footerJob(fx, secs, await footerCtx());
    assert.deepEqual(job.sections[0].remove, []); assert.deepEqual(job.sections[0].add.map((a) => a.type), ['text', 'text', 'button', 'line']);
  }
  const src = fs.readFileSync(new URL('../squarespace/build-footer.mjs', import.meta.url), 'utf8');
  assert.match(src, /old = \[dry \|\| !api \? standInFooterSection\(\) : await blankFooterSection\(api\)\]/);
});
