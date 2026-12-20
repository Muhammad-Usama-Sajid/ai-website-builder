// Read-only look at a Squarespace site's editor. Run: npm run sqsp:probe -- https://your-site.squarespace.com
// It changes nothing. It records what the editor looks like to automation (frames,
// buttons, and where each {{token}} sits) so the fill script can be matched to it.
import fs from 'node:fs';
import path from 'node:path';
import { flatten, loadTemplate } from '../server/template.js';
import { DATA, config } from '../server/util.js';
import { openSession, siteUrlFromArgs } from './session.js';

const site = siteUrlFromArgs();
if (!site) {
  console.error('Give the site address, e.g. npm run sqsp:probe -- https://your-site.squarespace.com');
  process.exit(1);
}

const tpl = loadTemplate(config.template ?? 'atelier');
const outDir = path.join(DATA, 'probe', new Date().toISOString().replace(/[:.]/g, '-'));
fs.mkdirSync(outDir, { recursive: true });

/** Runs inside a frame: every {{token}} in visible text, with the element holding it. */
function findTokens() {
  const found = [];
  const walker = document.createTreeWalker(document.body, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const matches = node.nodeValue.match(/\{\{[a-z0-9_.]+\}\}/gi);
    if (!matches) continue;
    const el = node.parentElement;
    const editable = el.closest('[contenteditable]');
    const block = el.closest('[class*="sqs-block"], [data-block-type]');
    for (const token of matches) {
      found.push({
        token: token.slice(2, -2),
        tag: el.tagName.toLowerCase(),
        classes: String(el.className).slice(0, 120),
        contenteditable: editable ? editable.getAttribute('contenteditable') : null,
        blockClasses: block ? String(block.className).slice(0, 160) : null,
        blockType: block ? block.getAttribute('data-block-type') : null,
      });
    }
  }
  return found;
}

/** Runs inside a frame: visible buttons and their accessible names. */
function findButtons() {
  return [...document.querySelectorAll('button, [role="button"], a[role="menuitem"]')]
    .filter((el) => el.offsetParent !== null)
    .map((el) => ({
      name: (el.getAttribute('aria-label') || el.textContent || '').replace(/\s+/g, ' ').trim().slice(0, 60),
      testId: el.getAttribute('data-test') || el.getAttribute('data-testid') || null,
    }))
    .filter((b) => b.name || b.testId)
    .slice(0, 150);
}

const { context, page } = await openSession();
const report = { site, at: new Date().toISOString(), template: tpl.id, pages: [] };
const expected = new Set(flatten(tpl).map((row) => row.token));

try {
  for (const tplPage of tpl.pages) {
    const target = `${site}${tplPage.path}`;
    console.log(`Opening ${target}`);
    await page.goto(target, { waitUntil: 'domcontentloaded', timeout: 60000 });
    await page.waitForTimeout(6000); // the editor shell loads after the page itself
    const entry = { page: tplPage.id, url: page.url(), title: await page.title(), frames: [] };
    for (const frame of page.frames()) {
      let tokens = [];
      let buttons = [];
      try {
        tokens = await frame.evaluate(findTokens);
        buttons = await frame.evaluate(findButtons);
      } catch (err) {
        entry.frames.push({ name: frame.name(), url: frame.url(), error: err.message.slice(0, 200) });
        continue;
      }
      entry.frames.push({ name: frame.name(), url: frame.url(), isMain: frame === page.mainFrame(), tokens, buttons });
    }
    const seen = new Set(entry.frames.flatMap((f) => (f.tokens ?? []).map((t) => t.token)));
    const wanted = [...expected].filter((token) => token.startsWith(`${tplPage.id}.`));
    entry.tokensFound = seen.size;
    entry.tokensMissing = wanted.filter((token) => !seen.has(token));
    await page.screenshot({ path: path.join(outDir, `${tplPage.id}.png`), fullPage: false });
    report.pages.push(entry);
    console.log(`  ${seen.size} tokens found, ${entry.tokensMissing.length} expected tokens not found`);
  }
} finally {
  fs.writeFileSync(path.join(outDir, 'report.json'), JSON.stringify(report, null, 2));
  await context.close();
}
console.log(`\nReport and screenshots saved in:\n${outDir}`);
