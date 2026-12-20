// Adds (or replaces) one marked block in the site's Custom CSS (Pages > Custom Code > Custom CSS), keeping
// everything else that is already there. The block is found again by its first and last comment lines.
//   SQSP_SITE_URL=<site> node squarespace/custom-css.js <file.css> [--dry]
import fs from 'node:fs';
import path from 'node:path';
import { practiceBrowser, openPages, openPracticePage, PRACTICE } from './practice.js';
import { startRun, endRun } from './runtime.js';
import { DATA } from '../server/util.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

async function main() {
  const [file] = process.argv.slice(2).filter((a) => !a.startsWith('--'));
  const dry = process.argv.includes('--dry');
  const block = fs.readFileSync(file, 'utf8').trim();
  // LESS check BEFORE saving (25 Nov: an unescaped hsla(var(--x), 1) from an older part broke the whole live
  // Custom CSS until the after-save check caught it): colour functions with var() must be escaped as ~"...".
  // Comments are not compiled: they are blanked (same length, so positions stay) before the check. 25 Nov: a
  // comment that only MENTIONED hsla(var(..)) made every save of that site fail.
  const code = block.replace(/\/\*[\s\S]*?\*\//g, (c) => c.replace(/[^\n]/g, ' '));
  const bad = [...code.matchAll(/(hsla?|rgba?)\(\s*var\(/g)].filter((m) => !/~"\s*$/.test(code.slice(Math.max(0, m.index - 3), m.index)));
  if (bad.length) {
    const lines = bad.slice(0, 3).map((m) => block.slice(block.lastIndexOf('\n', m.index) + 1, block.indexOf('\n', m.index)).trim().slice(0, 120));
    console.log(`CUSTOM CSS NOT SAVED: ${bad.length} colour function(s) with var() are not escaped for LESS (write ~"hsla(var(--x), 1)"): ${lines.join(' | ')}`);
    process.exitCode = 1; return;
  }
  const startMark = block.split('\n')[0].trim();
  const endMark = block.split('\n').pop().trim();
  const ss = await import('./site-styles-data.mjs');
  // FAST PATH (default with data/builder/fast-methods-approved; CSS_KEYS=1 / FAST_OFF=1 force the editor): the Custom CSS is
  // saved with the editor's own call (POST /api/template/SetTemplateCustomCss, site-styles-data.mjs saveCustomCss: in the
  // save queue, read back as sent, the old CSS put back on any difference), then the compiled custom.css is checked for
  // LESS errors (a failing compile puts the old CSS back). Any issue (an open editor tab, a refused save): the editor's
  // CSS panel below does it, as before.
  const fm = await import('./fast-methods.mjs');
  if (fm.fastOn('css')) {
    // RETRY, THEN THE EDITOR FOR THAT ONE TASK (owner, 28 Nov 2026 23:35): the site's own save is tried up to 3 times
    // (each try reads the saved CSS again); only if it still fails, the editor's CSS panel below saves it (the CSS save
    // is one task), logged as "EDITOR FOR ONE TASK" and put on the card when SQSP_CLIENT_ID is known.
    // OLD_METHOD_ALLOWED=1: one try, then the editor, as before.
    const once = async () => {
      if (!dry) await ss.writeGuard(PRACTICE);
      return ss.withSite(PRACTICE, async ({ api }) => {
        const { css } = await ss.getCustomCss(api);
        fs.writeFileSync(path.join(DATA, 'builder', `custom-css-before-${new Date().toISOString().replace(/[:.]/g, '-')}.css`), css);
        console.log(`custom CSS now: ${css.length} characters (backup saved; saved through the site's own call, not the editor panel)`);
        const next = ss.withCssBlock(css, block);
        if (dry) { console.log('dry run: would write', next.length, 'characters'); return true; }
        if (next === css) { console.log(`custom CSS after: ${next.length} characters; our block present (no change)`); console.log('compiled custom.css: unchanged, no save needed'); return true; }
        const r = await ss.saveCustomCss(api, PRACTICE, next, { log: console.log });
        console.log(`custom CSS after: ${next.length} characters; our block ${next.includes(startMark) && next.includes(endMark) ? 'present' : 'MISSING'} (HTTP ${r.status}, read back as sent, version ${r.versionBefore} -> ${r.versionAfter})`);
        const p = await ss.compiledCssProblems(api);
        if (p && /^LESS/.test(p)) {
          await ss.saveCustomCss(api, PRACTICE, css, { log: console.log }).catch(() => {});
          console.log(`CUSTOM CSS DOES NOT COMPILE (Squarespace uses LESS; escape CSS-only values as ~"..."): ${p}; the CSS from before was put back`);
          process.exitCode = 1; return true;
        }
        if (p) throw new Error(`compiled CSS could not be verified: ${p}`);
        console.log('compiled custom.css: no LESS errors (fast path)');
        return true;
      }, { log: () => {} });
    };
    const r = await fm.retryPageData('custom CSS, the site\'s own save', once, { log: console.log, tries: fm.oldMethodAllowed() ? 1 : fm.PAGE_DATA_TRIES, accept: (done) => (done ? null : 'the site call did not finish') });
    if (r.ok) return;
    if (fm.oldMethodAllowed()) console.log(`CUSTOM CSS FAST PATH FALLBACK: ${r.why}; the editor's CSS panel saves it`);
    else fm.editorForOneTask('site styles', 'the custom CSS save', r.why, { log: console.log });
  }
  const { hidden, ctx } = await practiceBrowser({ readOnly: dry });
  let result = 'stopped'; let started = false;
  try {
    // Inside try: a refused start must still close (disconnect) the browser, else the process never ends.
    if (!dry) { startRun('custom-css', PRACTICE, { name: 'css' }); started = true; }
    const page = await openPages(ctx);
    await page.setViewportSize({ width: 1696, height: 2600 }); await sleep(1500);
    const css = page.locator('[data-test="menuItem-custom-css"]').first();
    await css.evaluate((el) => el.click()); // inside the collapsed "Custom Code" group: clicked from the page itself
    // Custom CSS uses CodeMirror 5: its full text is read and set through the editor itself.
    await page.waitForSelector('.CodeMirror', { timeout: 60000 });
    await sleep(2000);
    const current = await page.evaluate(() => document.querySelector('.CodeMirror').CodeMirror.getValue());
    const readSavedCss = () => ss.withSite(PRACTICE, async ({ api }) => (await ss.getCustomCss(api)).css);
    const sameCss = (a, b) => a.replace(/\r\n/g, '\n').trim() === b.replace(/\r\n/g, '\n').trim();
    if (!dry && !sameCss(current, await readSavedCss())) throw new Error('The CSS editor is out of date. The saved stylesheet was left intact.');
    fs.writeFileSync(path.join(DATA, 'builder', `custom-css-before-${new Date().toISOString().replace(/[:.]/g, '-')}.css`), current);
    console.log(`custom CSS now: ${current.length} characters (backup saved)`);
    let next;
    const a = current.indexOf(startMark); const b = current.indexOf(endMark);
    if (a >= 0 && b > a) next = current.slice(0, a) + block + current.slice(b + endMark.length);
    else next = (current.trim() ? current.replace(/\s+$/, '') + '\n\n' : '') + block + '\n';
    if (dry) { console.log('dry run: would write', next.length, 'characters'); result = 'done'; return; }
    await page.evaluate((text) => { const cm = document.querySelector('.CodeMirror').CodeMirror; cm.setValue(text); cm.focus(); }, next);
    await sleep(1500);
    const save = page.getByRole('button', { name: /^save$/i }).filter({ visible: true });
    if (await save.count()) { await save.last().click({ timeout: 10000 }); await sleep(3000); }
    const after = await page.evaluate(() => document.querySelector('.CodeMirror').CodeMirror.getValue());
    console.log(`custom CSS after: ${after.length} characters; our block ${after.includes(startMark) && after.includes(endMark) ? 'present' : 'MISSING'}`);
    if (!sameCss(next, await readSavedCss())) throw new Error('The CSS editor changes were not confirmed by the saved stylesheet.');
    await page.screenshot({ path: path.join(DATA, 'builder', 'evidence', `${new Date().toISOString().replace(/[:.]/g, '-')}-custom-css.png`) }).catch(() => {});
    // Squarespace compiles Custom CSS as LESS: ONE error (e.g. hsla(var(--x), 1) written plainly) stops the
    // WHOLE file and the site gets an error page as its custom.css. Read the compiled file back and fail loudly.
    const { page: v, frame } = await openPracticePage(ctx, process.env.CSS_CHECK_PAGE ?? '');
    const href = await frame.evaluate(() => [...document.querySelectorAll('link[rel="stylesheet"]')].map((l) => l.href).find((h) => /custom\.css/.test(h)));
    let compiled = '';
    try {
      if (href) compiled = await frame.evaluate(async (url) => {
        const response = await fetch(url, { cache: 'no-store' });
        if (!response.ok) throw new Error(`compiled stylesheet returned HTTP ${response.status}`);
        return response.text();
      }, href);
    } finally {
      await v.close();
    }
    if (!href || /ExecuteError|ParseError|SyntaxError|NameError|ArgumentError/.test(compiled)) {
      const msg = compiled.split('\n').filter((l) => /Error|^:\d+/.test(l)).slice(0, 4).join(' | ');
      console.log(`CUSTOM CSS DOES NOT COMPILE (Squarespace uses LESS; escape CSS-only values as ~"..."): ${msg || 'no custom.css on the page'}`);
      result = 'failed'; process.exitCode = 1; return;
    }
    console.log(`compiled custom.css: ${compiled.length} characters, no LESS errors`);
    result = 'done';
  } finally {
    if (started) endRun(result);
    await hidden.close();
  }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'custom-css.js') main().catch((e) => { console.error('Custom CSS stopped:', e.message.split('\n')[0]); process.exitCode = 1; });
