// Owner 8 Dec 2026 (tool consolidation item 15, every site and job): "a page that already exists is FIXED IN PLACE,
// never rebuilt as a new copy; fixes use the change-only mode (layout-changes): only the blocks with the error change;
// a before/after check fails if an unchanged block changed; look fixes never touch the sections; a whole section/page
// is rebuilt only for a real redesign, with the owner's OK; a new page only for a page that does not exist yet; if
// change-only cannot do a fix: STOP and tell the owner." (The Wellness chat rebuilt existing pages as new -v3 copies.)
import { test } from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { rebuildRefusal, basePage } from '../squarespace/page-rules.mjs';
import { rebuildApproval } from '../squarespace/approvals.mjs';
import { unchangedBlockFaults, readBackCheck, applyLayoutChanges } from '../squarespace/layout-changes.mjs';
import { canon, gridSections } from '../squarespace/page-data-blocks.mjs';

const read = (f) => fs.readFileSync(new URL(`../${f}`, import.meta.url), 'utf8');
const PAGES = [{ url: 'about', title: 'About' }, { url: 'about-v2', title: 'About (new build)' }, { url: 'contact', title: 'Contact' }];

test('the builder refuses a new copy of an existing page, a page it did not build, a finished page; "OK REBUILD" lifts it', () => {
  assert.equal(basePage('about-v3'), 'about'); assert.equal(basePage('/home-new-build'), 'home');
  assert.match(rebuildRefusal({ page: 'about-v3', title: 'About', pages: PAGES, pageExists: false }), /NEW COPY of the existing page \/about/);
  assert.match(rebuildRefusal({ page: 'about-new', title: 'About (new build)', pages: PAGES, pageExists: false }), /NEW COPY/, 'the same title is the same page');
  assert.equal(rebuildRefusal({ page: 'services', title: 'Services', pages: PAGES, pageExists: false }), null, 'a page that does not exist yet: built from the empty shell');
  assert.match(rebuildRefusal({ page: 'contact', title: 'Contact', pages: PAGES, pageExists: true }), /not built by this tool/);
  assert.equal(rebuildRefusal({ page: 'contact', title: 'Contact', pages: PAGES, pageExists: true, empty: true }), null, 'an empty copy of the shell is still a new page');
  assert.equal(rebuildRefusal({ page: 'contact', title: 'Contact', pages: PAGES, pageExists: true, madeByTool: true }), null, 'a new page still being built');
  assert.match(rebuildRefusal({ page: 'contact', title: 'Contact', pages: PAGES, pageExists: true, madeByTool: true, finished: true }), /finished/);
  assert.match(rebuildRefusal({ page: 'about-v3', title: 'About', pages: PAGES, pageExists: false }), /--change-only.*STOP and tell the owner WHAT it cannot do. Never ask the owner for "OK REBUILD"/);
  assert.equal(rebuildRefusal({ page: 'about-v3', title: 'About', pages: PAGES, pageExists: false, approved: true }), null);
  const owner = (text) => ({ id: 'c1', from: 'board', by: 'owner', text });
  assert.ok(rebuildApproval([owner('OK REBUILD about')], 'about-v3'), 'his OK names the page');
  assert.equal(rebuildApproval([owner('OK REBUILD contact')], 'about-v3'), null);
  assert.equal(rebuildApproval([{ id: 'c2', from: 'trello', text: 'OK REBUILD about' }], 'about'), null, 'only his own board comment');
  const b = read('squarespace/build-from-layout.mjs');
  assert.ok(b.indexOf('R.rebuildRefusal(') > 0 && b.indexOf('R.rebuildRefusal(') < b.indexOf("node(['squarespace/pages-data.mjs', 'create', SITE, r.x.title"), 'checked before a page is made or written');
});

test('the quick full test may build its own zz- practice page again; a client page with a build record never (14 Dec 2026)', () => {
  const base = { page: 'zz-full-test', title: 'ZZ Full Test', pages: [{ url: 'zz-full-test', title: 'ZZ Full Test' }], pageExists: true, madeByTool: true, built: true };
  assert.match(rebuildRefusal(base), /built already/, 'outside a full-test run the rule stands');
  assert.equal(rebuildRefusal({ ...base, fullTest: true }), null, 'the full test rebuilds its own page');
  assert.match(rebuildRefusal({ ...base, page: 'home', fullTest: true }), /built already/, 'never a client page, even inside a full-test run');
  assert.match(rebuildRefusal({ ...base, madeByTool: false, built: false, fullTest: true }), /not built by this tool/, 'only a page the tool made');
  const b = read('squarespace/build-from-layout.mjs');
  assert.match(b, /fullTest: process\.env\.SQSP_FULL_TEST === '1'/);
  assert.match(read('scripts/full-test.mjs'), /SQSP_FULL_TEST: '1'/);
});

// a page document with one section and three blocks
const blk = (id, html) => ({ content: { value: { id, definitionName: 'website.components.html', value: { html } } }, layout: { desktop: { start: { x: 1, y: 0 }, end: { x: 10, y: 2 } }, mobile: { start: { x: 1, y: 0 }, end: { x: 6, y: 2 } } } });
const DOC = () => ({ regions: [{ sections: [{ id: 'sec1aaaaaaaaaaaa', styles: {}, fluidEngineContext: { gridSettings: { breakpointSettings: { desktop: { rows: 10 }, mobile: { rows: 10 } } }, gridContents: [blk('x_aaa', '<p>A</p>'), blk('x_bbb', '<p>B</p>'), blk('x_ccc', '<p>C</p>')] } }] }] });

test('change-only: the read-back fails when a block the job did not name changed', () => {
  const before = DOC(); const doc = DOC();
  const x = applyLayoutChanges(doc, { sections: [{ n: 1, blocks: [{ id: 'aaa', html: '<p>A fixed</p>' }] }] });
  const plan = { changed: x.changed, expected: x.expected, named: x.touched.map((t) => t.id) };
  assert.deepEqual(plan.named, ['x_aaa']);
  assert.equal(readBackCheck(before, doc, plan), null, 'only the named block changed: passes');
  // the saved page came back with ANOTHER block changed too
  const bad = JSON.parse(JSON.stringify(doc)); bad.regions[0].sections[0].fluidEngineContext.gridContents[2].content.value.value.html = '<p>C moved</p>';
  assert.deepEqual(unchangedBlockFaults(before, bad, plan.named), ['x_ccc']);
  const sent = { ...plan, expected: JSON.stringify(canon(gridSections(bad))) }; // even if it was "sent" that way
  assert.match(readBackCheck(before, bad, sent), /CHANGE-ONLY FAULT: 1 block\(s\) the job did not name changed \(x_ccc\)/);
  assert.match(read('squarespace/quick.mjs'), /named: x\.touched\.map\(\(t\) => t\.id\)/, 'quick.mjs passes the named blocks');
  assert.match(read('squarespace/layout-edit.mjs'), /named: touched\.map\(\(t\) => t\.id\)/, 'layout-edit.mjs too');
});

test('the rule is written in CLAUDE.md, BAD-HABITS and the job files', () => {
  // CHANGED 14 Dec 2026 (owner): built once, then fixed in place for accuracy; the tool never asks for OK REBUILD
  assert.match(read('CLAUDE.md'), /A page is BUILT ONCE, then FIXED IN PLACE for accuracy, never rebuilt from scratch or as a copy/);
  assert.match(read('CLAUDE.md'), /Look fixes never touch sections\. Never ask for "OK REBUILD"/);
  assert.match(read('knowledge/BAD-HABITS.md'), /^15\. Rebuilding an EXISTING page as a new copy/m);
  for (const f of ['build', 'revision', 'design']) {
    assert.match(read(`knowledge/jobs/${f}.md`), /asks? for\s+"OK REBUILD"/, f);
    assert.doesNotMatch(read(`knowledge/jobs/${f}.md`), /needs his "OK REBUILD <page>"|only for a real\s+redesign/, f);
  }
  assert.match(read('knowledge/jobs/build.md'), /Change-only cannot do it = STOP and\s+tell the owner what/);
});
