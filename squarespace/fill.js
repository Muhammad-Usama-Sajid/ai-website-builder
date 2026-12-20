// EXPERIMENTAL. The logic that replaces {{token}} text with a client's copy in an editor page.
//
// Verified (test/fill.test.js, headless Chrome, against a LOCAL IMITATION of an editor):
//   finding a token in any frame, selecting exactly the token text, typing single and
//   multi-paragraph values, and reporting "replaced" only when the token is gone and the
//   new text is there.
// NOT verified: anything about the real Squarespace editor. How the Edit and Save buttons
//   are found, how a text block is entered and how long to wait are guesses, kept in
//   selectors.json. This has never been run against a real Squarespace site.
//
// It only handles plain text. The caller owns the browser: this module never opens or
// closes one.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { flatten } from '../server/template.js';
import { readJson } from '../server/util.js';

const SELECTORS_FILE = path.join(path.dirname(fileURLToPath(import.meta.url)), 'selectors.json');

/** The guesses in selectors.json, with any overrides laid on top. */
export function loadSelectors(overrides = {}) {
  const defaults = readJson(SELECTORS_FILE);
  if (!defaults) throw new Error('squarespace/selectors.json is missing or is not valid JSON');
  return { ...defaults, ...overrides, waits: { ...defaults.waits, ...overrides.waits } };
}

const pattern = (source) => (source instanceof RegExp ? source : new RegExp(source, 'i'));

/** First visible button whose name matches one of the patterns, in any frame. Earlier patterns win. */
async function findButton(page, sources) {
  for (const source of [sources].flat()) {
    for (const frame of page.frames()) {
      const button = frame.getByRole('button', { name: pattern(source) }).first();
      if (await button.isVisible().catch(() => false)) return button;
    }
  }
  return null;
}

/** The element holding `{{token}}`, in whichever frame has it. */
async function findToken(page, token) {
  for (const frame of page.frames()) {
    const hit = frame.getByText(`{{${token}}}`, { exact: false }).first();
    if ((await hit.count().catch(() => 0)) > 0) return { frame, hit };
  }
  return null;
}

/** Runs in the page: select exactly the token text inside the element, ready for typing. */
function selectToken(el, { marker, requireEditable }) {
  const walker = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  for (let node = walker.nextNode(); node; node = walker.nextNode()) {
    const at = node.nodeValue.indexOf(marker);
    if (at === -1) continue;
    let host = node.parentElement;
    if (host.isContentEditable) {
      // Typed text goes to whatever has focus, so focus the editable area that owns the token.
      while (host.parentElement?.isContentEditable) host = host.parentElement;
      host.focus();
    } else if (requireEditable) {
      return 'the block did not become editable';
    }
    const range = document.createRange();
    range.setStart(node, at);
    range.setEnd(node, at + marker.length);
    const selection = window.getSelection();
    selection.removeAllRanges();
    selection.addRange(range);
    return 'selected';
  }
  return 'the token is split across formatting, so it could not be selected';
}

/** Runs in the page: is every paragraph of the new text now visible somewhere in this frame? */
function hasText(paragraphs) {
  const squash = (text) => text.replace(/\s+/g, ' ').trim();
  const text = squash(document.body.innerText);
  return paragraphs.every((paragraph) => text.includes(squash(paragraph)));
}

const splitParagraphs = (value) => String(value).split(/\n\s*\n/).filter((p) => p.trim());

/** Replaces the current selection. A blank line in the value becomes the Enter key. */
async function typeParagraphs(page, paragraphs) {
  for (let i = 0; i < paragraphs.length; i++) {
    if (i > 0) await page.keyboard.press('Enter');
    await page.keyboard.insertText(paragraphs[i]);
  }
}

/** Enter the block, swap the token for the value, and say what really happened. */
async function replaceToken(page, found, row, sel) {
  const timeout = sel.waits.actionTimeoutMs;
  const paragraphs = splitParagraphs(row.value);
  if (!paragraphs.length) return 'skipped: no text for this token';
  await found.hit.scrollIntoViewIfNeeded({ timeout });
  if (sel.enterBlock === 'dblclick') await found.hit.dblclick({ timeout });
  else if (sel.enterBlock === 'click') await found.hit.click({ timeout });
  await page.waitForTimeout(sel.waits.afterEnterBlockMs);

  const again = await findToken(page, row.token); // the editor may redraw the block on entering it
  if (!again) throw new Error('the token disappeared on entering the block');
  const state = await again.hit.evaluate(selectToken, { marker: `{{${row.token}}}`, requireEditable: sel.requireEditable });
  if (state !== 'selected') throw new Error(state);
  await typeParagraphs(page, paragraphs);
  await page.waitForTimeout(sel.waits.afterTypeMs);

  if (await findToken(page, row.token)) return 'typed but token still present';
  // A token that cannot be found is not proof of success (the frame may have reloaded or
  // gone away), so "replaced" also needs the new text to be on the page.
  const seen = await again.frame.evaluate(hasText, paragraphs);
  return seen ? 'replaced' : 'token gone but the new text was not seen';
}

/** Returns why the run must stop here, or null when this page is finished with. */
async function clickSave(page, entry, sel, log) {
  const save = await findButton(page, sel.saveButtons);
  if (!save) {
    entry.saved = 'Save button not found. Save by hand in the open window';
    log('  Could not find the Save button. Stopping here so the typed text is not lost.');
    return 'Save button not found, so the run stopped with this page left open and unsaved';
  }
  await save.click({ timeout: sel.waits.actionTimeoutMs });
  await page.waitForTimeout(sel.waits.afterSaveMs);
  const confirmSave = await findButton(page, sel.confirmSaveButton);
  if (confirmSave) await confirmSave.click({ timeout: sel.waits.actionTimeoutMs });
  await page.waitForTimeout(sel.waits.afterConfirmSaveMs);
  entry.saved = 'clicked save (check the page to confirm)';
  return null;
}

/** One template page. Returns why the run must stop here, or null to carry on. */
async function fillPage({ page, url, rows, entry, write, sel, log }) {
  await page.goto(url, { waitUntil: sel.waitUntil, timeout: sel.waits.pageLoadTimeoutMs });
  await page.waitForTimeout(sel.waits.afterLoadMs); // the editor shell loads after the page itself

  if (write) {
    const edit = await findButton(page, sel.editButton);
    if (!edit) {
      entry.editMode = 'Edit button not found';
      log('  Could not find the Edit button, so nothing was changed on this page.');
      return null;
    }
    await edit.click({ timeout: sel.waits.actionTimeoutMs });
    await page.waitForTimeout(sel.waits.afterEditMs);
    entry.editMode = 'entered';
  }

  let replaced = 0;
  for (const row of rows) {
    const found = await findToken(page, row.token);
    let result = found ? 'found' : 'not found';
    if (found && write) {
      try {
        result = await replaceToken(page, found, row, sel);
      } catch (err) {
        result = `failed: ${err.message.slice(0, 120)}`;
      }
    }
    entry.tokens.push({ token: row.token, result });
    if (result === 'replaced') replaced++;
  }
  return write && replaced > 0 ? clickSave(page, entry, sel, log) : null;
}

function countResults(tokens) {
  const counts = {};
  for (const { result } of tokens) {
    const key = result.split(':')[0];
    counts[key] = (counts[key] ?? 0) + 1;
  }
  return counts;
}

/**
 * Walk the template's pages on `site` and, for every plain-text token, report whether it
 * is there (dry run) or replace it with the client's copy (`write`).
 *
 * `page` is a Playwright Page the caller opened and will close. `pages` is the client's
 * `spec.pages`. `selectors` overrides values from selectors.json. `log` receives progress
 * lines. Returns `{ site, mode, at, pages: [{ page, tokens: [{ token, result }], editMode, saved }] }`.
 * A page that could not be finished also gets `error`, and the report gets `stopped`:
 * the run ends there instead of leaving a half-edited page behind.
 */
export async function fillSite({ page, site, tpl, pages, write = false, selectors = {}, log = console.log }) {
  const sel = loadSelectors(selectors ?? {});
  const rows = flatten(tpl, pages).filter((row) => row.kind === 'text');
  const report = { site, mode: write ? 'write' : 'dry-run', at: new Date().toISOString(), pages: [] };

  for (const tplPage of tpl.pages) {
    const entry = { page: tplPage.id, tokens: [], editMode: null, saved: null };
    report.pages.push(entry);
    const url = `${site}${tplPage.path}`;
    log(`\n${tplPage.title}: ${url}`);
    let stop = null;
    try {
      stop = await fillPage({ page, url, rows: rows.filter((row) => row.page === tplPage.id), entry, write, sel, log });
    } catch (err) {
      entry.error = err.message.slice(0, 200);
      stop = `stopped on the ${tplPage.title} page: ${entry.error}`;
      log(`  Stopped: ${entry.error}`);
    }
    log(`  ${JSON.stringify(countResults(entry.tokens))}`);
    if (stop) {
      report.stopped = stop;
      break;
    }
  }
  return report;
}
