// Tests for the generic mechanics of squarespace/fill.js: find a token in any frame, select
// exactly the token text, type the copy, and report honestly. They run in real Chrome,
// headless, against test/fixtures/fake-editor, a LOCAL IMITATION of the editor flow that
// fill.js assumes. They do not touch Squarespace and prove nothing about the real editor's
// buttons, frames or timing.
import assert from 'node:assert/strict';
import fs from 'node:fs';
import http from 'node:http';
import path from 'node:path';
import { after, afterEach, before, beforeEach, test } from 'node:test';
import { fileURLToPath } from 'node:url';
import { chromium } from 'playwright-core';
import { flatten, loadTemplate, skeleton } from '../server/template.js';
import { fillSite } from '../squarespace/fill.js';

const FIXTURE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'fixtures', 'fake-editor');
const VARIANT = /^\/(no-edit|no-save)(?=\/|$)/;
const STORY = 'We opened the studio in a railway arch.\n\nToday the same four people still run it.';
// The fixture answers at once, so the pauses a real editor needs are switched off. "load"
// waits for the framed site, which the real run covers with its afterLoadMs pause instead.
const FAST = {
  waitUntil: 'load',
  waits: { actionTimeoutMs: 5000, afterLoadMs: 0, afterEditMs: 0, afterEnterBlockMs: 0, afterTypeMs: 0, afterSaveMs: 0, afterConfirmSaveMs: 0 },
};

const tpl = loadTemplate('atelier');
const onlyPage = (id) => ({ ...tpl, pages: tpl.pages.filter((p) => p.id === id) });

/** Copy for every slot, named after its token so each value is unique and easy to spot. */
function samplePages() {
  const fill = (value, where) => {
    if (Array.isArray(value)) return value.map((v, i) => fill(v, `${where}.${i + 1}`));
    if (value && typeof value === 'object') {
      return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, fill(v, where ? `${where}.${k}` : k)]));
    }
    return `Copy for ${where}`;
  };
  const pages = fill(skeleton(tpl).pages, '');
  pages.about.story.body = STORY;
  return pages;
}

/** The tokens each fixture page really contains, read from the fixture itself. */
function fixtureTokens() {
  const html = fs.readFileSync(path.join(FIXTURE, 'site.html'), 'utf8');
  const byPage = {};
  for (const [, id, body] of html.matchAll(/<template data-page="(\w+)">([\s\S]*?)<\/template>/g)) {
    byPage[id] = [...body.matchAll(/\{\{([a-z0-9_.]+)\}\}/g)].map((m) => m[1]);
  }
  return byPage;
}

function startServer() {
  const server = http.createServer((req, res) => {
    const pathname = new URL(req.url, 'http://localhost').pathname.replace(VARIANT, '') || '/';
    const file = pathname === '/site.html' ? 'site.html' : tpl.pages.some((p) => p.path === pathname) ? 'editor.html' : null;
    if (!file) {
      res.writeHead(404).end('Not found');
      return;
    }
    res.writeHead(200, { 'content-type': 'text/html; charset=utf-8', 'cache-control': 'no-store' });
    res.end(fs.readFileSync(path.join(FIXTURE, file)));
  });
  return new Promise((resolve) => server.listen(0, '127.0.0.1', () => resolve(server)));
}

async function launchBrowser() {
  try {
    return await chromium.launch({ channel: 'chrome', headless: true });
  } catch {
    return chromium.launch({ channel: 'msedge', headless: true });
  }
}

const pages = samplePages();
const values = Object.fromEntries(flatten(tpl, pages).map((row) => [row.token, row.value]));
const present = fixtureTokens();
const WONT_TYPE = ['services.hero.heading', 'services.faq.heading']; // the stubborn and the locked block
let server;
let browser;
let origin;
let context;
let page;

before(async () => {
  server = await startServer();
  origin = `http://127.0.0.1:${server.address().port}`;
  browser = await launchBrowser();
});

after(async () => {
  await browser?.close();
  server?.closeAllConnections();
  await new Promise((resolve) => (server ? server.close(resolve) : resolve()));
});

// A fresh context per test, so nothing one test saved or changed can leak into the next.
beforeEach(async () => {
  context = await browser.newContext();
  page = await context.newPage();
});

afterEach(async () => {
  await context?.close();
});

async function run(options) {
  const lines = [];
  const report = await fillSite({ page, site: origin, tpl, pages, selectors: FAST, log: (line) => lines.push(line), ...options });
  return { report, log: lines.join('\n') };
}

/** What the fixture recorded across all pages: `mutations:<page>` counts and `saved:<page>` snapshots. */
const recorded = () => page.evaluate(() => Object.fromEntries(Object.entries(sessionStorage)));
const result = (report, token) => report.pages.flatMap((p) => p.tokens).find((t) => t.token === token)?.result;
const siteFrame = () => page.frameLocator('#site');

function assertUntouched(state, pageIds = tpl.pages.map((p) => p.id)) {
  for (const id of pageIds) assert.equal(state[`mutations:${id}`], '0', `the ${id} page was changed`);
  assert.deepEqual(Object.keys(state).filter((key) => key.startsWith('saved:')), []);
}

test('the fixture only uses real plain-text tokens from the template', () => {
  const real = new Set(flatten(tpl).filter((row) => row.kind === 'text').map((row) => row.token));
  assert.deepEqual(Object.keys(present), tpl.pages.map((p) => p.id));
  for (const token of Object.values(present).flat()) assert.ok(real.has(token), `${token} is not a text token in the template`);
  assert.ok(present.home.includes('home.services.items.2.title'));
  assert.ok(present.about.includes('about.story.body'));
  assert.ok(!present.home.includes('home.hero.eyebrow'), 'home.hero.eyebrow must stay absent to exercise "not found"');
});

test('dry run reports found and not found, and changes nothing', async () => {
  const { report } = await run({ write: false });
  assert.equal(report.mode, 'dry-run');
  assert.equal(report.site, origin);
  assert.equal(report.stopped, undefined);
  assert.deepEqual(report.pages.map((p) => p.page), ['home', 'about', 'services', 'contact']);
  for (const entry of report.pages) {
    assert.equal(entry.editMode, null);
    assert.equal(entry.saved, null);
    const expected = flatten(tpl, pages)
      .filter((row) => row.page === entry.page && row.kind === 'text')
      .map((row) => ({ token: row.token, result: present[entry.page].includes(row.token) ? 'found' : 'not found' }));
    assert.deepEqual(entry.tokens, expected);
  }
  assert.equal(result(report, 'home.hero.eyebrow'), 'not found');
  assert.equal(result(report, 'home.services.items.2.title'), 'found');

  assertUntouched(await recorded());
  assert.equal(await page.evaluate(() => window.__editing), false);
  assert.equal(await siteFrame().locator('#note').innerText(), 'Call us: {{contact.form.note}} today');
  assert.equal(await siteFrame().locator('[contenteditable]').count(), 0);
});

test('write run replaces every token it can type into, and only the token', async () => {
  const { report } = await run({ write: true });
  assert.equal(report.mode, 'write');
  assert.equal(report.stopped, undefined);
  for (const entry of report.pages) {
    assert.equal(entry.editMode, 'entered');
    for (const token of present[entry.page]) {
      if (!WONT_TYPE.includes(token)) assert.equal(result(report, token), 'replaced', token);
    }
    assert.ok(entry.tokens.every((t) => present[entry.page].includes(t.token) || t.result === 'not found'));
  }
  assert.equal(result(report, 'home.hero.eyebrow'), 'not found');

  const state = await recorded();
  const saved = (id) => JSON.parse(state[`saved:${id}`]);
  for (const id of ['home', 'about', 'contact']) {
    assert.equal(report.pages.find((p) => p.page === id).saved, 'clicked save (check the page to confirm)');
    assert.ok(!saved(id).text.includes('{{'), `a token was left on the saved ${id} page`);
    for (const token of present[id]) {
      for (const paragraph of values[token].split('\n\n')) assert.ok(saved(id).text.includes(paragraph), `${token} is missing from the saved ${id} page`);
    }
  }
  // Nothing was replaced on the services page, so there was nothing to save there.
  assert.equal(report.pages.find((p) => p.page === 'services').saved, null);
  assert.equal(state['saved:services'], undefined);

  // The list item took its own value, not a neighbour's.
  assert.match(saved('home').html, /<h3>Copy for home\.services\.items\.2\.title<\/h3>/);
  // A blank line in the value became a second paragraph; the heading above was left alone.
  assert.match(saved('about').html, /<h2>Copy for about\.story\.heading<\/h2>\s*<p>We opened the studio in a railway arch\.<\/p>\s*<p>Today the same four people still run it\.<\/p>/);
  assert.equal((saved('about').html.match(/<p>/g) ?? []).length, 2);
  // Only the token went; the text around it stayed. Contact is the last page, so it is still open.
  assert.equal(await siteFrame().locator('#note').innerText(), 'Call us: Copy for contact.form.note today');
  assert.deepEqual(await page.evaluate(() => window.__saved.text), saved('contact').text);
});

test('a token the editor will not let go of is never reported as replaced', async () => {
  const { report } = await run({ write: true, tpl: onlyPage('services') });
  const [entry] = report.pages;
  assert.equal(entry.editMode, 'entered');
  // Editable, but the typing was thrown away.
  assert.equal(result(report, 'services.hero.heading'), 'typed but token still present');
  assert.equal(await siteFrame().locator('#stubborn').getAttribute('contenteditable'), 'true');
  assert.equal(await siteFrame().locator('#stubborn').innerText(), '{{services.hero.heading}}');
  // Never became editable, so nothing was typed at all.
  assert.match(result(report, 'services.faq.heading'), /^failed: the block did not become editable/);
  assert.equal(await siteFrame().locator('#locked').innerText(), '{{services.faq.heading}}');
  assert.ok(entry.tokens.every((t) => t.result !== 'replaced'));
  // With nothing replaced there is nothing to save, so Save must not have been clicked.
  assert.equal(entry.saved, null);
  assert.equal(await page.evaluate(() => window.__saved), null);
});

test('write run without an Edit button changes nothing and says so', async () => {
  const { report, log } = await run({ write: true, site: `${origin}/no-edit` });
  assert.equal(report.pages.length, 4);
  for (const entry of report.pages) {
    assert.equal(entry.editMode, 'Edit button not found');
    assert.deepEqual(entry.tokens, []);
    assert.equal(entry.saved, null);
  }
  assert.equal(log.match(/Could not find the Edit button, so nothing was changed on this page\./g).length, 4);
  assertUntouched(await recorded());
  assert.equal(await siteFrame().locator('#note').innerText(), 'Call us: {{contact.form.note}} today');
});

test('write run without a Save button stops on that page instead of moving on and losing the text', async () => {
  const { report, log } = await run({ write: true, site: `${origin}/no-save` });
  assert.deepEqual(report.pages.map((p) => p.page), ['home']);
  assert.equal(report.pages[0].saved, 'Save button not found. Save by hand in the open window');
  assert.match(report.stopped, /Save button not found/);
  assert.match(log, /Could not find the Save button/);
  // Still on the home page, with the typed text in place for a person to save.
  assert.equal(new URL(page.url()).pathname, '/no-save/');
  assert.equal(await siteFrame().locator('h1').innerText(), 'Copy for home.hero.heading');
  assert.deepEqual(Object.keys(await recorded()), ['mutations:home']);
});
