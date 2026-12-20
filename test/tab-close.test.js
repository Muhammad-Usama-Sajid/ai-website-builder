// SHARED BROWSER TABS ARE ALWAYS CLOSED (1 Dec 2026): the shared browser (127.0.0.1:9555) had 37 tabs open, 34 of
// them "<site>/robots.txt" left over by tools (Wellness 15, Lumo's 8, practice 5, Bloom 3, Cobalt 3); pages took
// over 120 s to load and the finish gate's steps could not run.
//   1. STATIC: every tab a tool opens on a site's robots.txt (and every call of the shared helpers that open one)
//      sits inside a try whose finally closes it (or, in a helper that returns the tab, a catch that closes it and
//      throws again). The old page-data-blocks.mjs openSite() and quick.mjs open() had no such try.
//   2. SAFETY NET: squarespace/leftover-tabs.mjs, started by shared-browser.js, closes a robots.txt / about:blank tab
//      open 20+ minutes and quiet 15+ minutes; never another page, never the last tab.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const FOLDERS = ['squarespace', 'squarespace/recipes', 'server', 'server/design', 'scripts'];
const codeFiles = () => FOLDERS.flatMap((d) => fs.readdirSync(path.join(ROOT, d), { withFileTypes: true })
  .filter((e) => e.isFile() && /\.(m?js|cjs)$/.test(e.name)).map((e) => `${d}/${e.name}`));

/**
 * The source with comments, strings, template text and regex literals blanked (same length; the code inside a
 * template's ${...} stays), so the braces of the code can be counted.
 */
export function blankText(src) {
  const out = src.split(''); const n = src.length; const stack = []; // stack: 'tpl' = inside ${...} of a template
  const blank = (a, b) => { for (let k = a; k < b; k++) if (out[k] !== '\n') out[k] = ' '; };
  let i = 0; let prev = ''; // the last code character that is not a space (tells a regex from a division)
  const template = () => { // i is just after a backtick: blank the text up to the closing backtick or a "${"
    const s = i;
    while (i < n && src[i] !== '`' && !(src[i] === '$' && src[i + 1] === '{')) i += src[i] === '\\' ? 2 : 1;
    blank(s, i);
    if (src[i] === '`') { i++; prev = 'x'; } else if (i < n) { stack.push('tpl'); blank(i, i + 2); i += 2; prev = '{'; }
  };
  while (i < n) {
    const c = src[i]; const d = src[i + 1];
    if (c === '/' && d === '/') { const s = i; while (i < n && src[i] !== '\n') i++; blank(s, i); continue; }
    if (c === '/' && d === '*') { const s = i; i = src.indexOf('*/', i + 2); i = i < 0 ? n : i + 2; blank(s, i); continue; }
    if (c === "'" || c === '"') { const s = ++i; while (i < n && src[i] !== c && src[i] !== '\n') i += src[i] === '\\' ? 2 : 1; blank(s, i); i++; prev = 'x'; continue; }
    if (c === '`') { i++; template(); continue; }
    if (c === '/' && (prev === '' || /[(,=:[!&|?{};+\-*%<>~^]/.test(prev) || /\b(return|typeof|case|of|in)\s*$/.test(src.slice(Math.max(0, i - 8), i)))) {
      const s = ++i; let cls = false;
      while (i < n && src[i] !== '\n' && (cls || src[i] !== '/')) { if (src[i] === '\\') i++; else if (src[i] === '[') cls = true; else if (src[i] === ']') cls = false; i++; }
      blank(s, i); i++; prev = 'x'; continue;
    }
    if (c === '{') stack.push('{');
    if (c === '}') { const top = stack.pop(); if (top === 'tpl') { out[i] = ' '; i++; template(); continue; } }
    if (!/\s/.test(c)) prev = c;
    i++;
  }
  return out.join('');
}

/** Index of the brace closing the one at `open`. */
function closeOf(t, open) { let depth = 0; for (let i = open; i < t.length; i++) { if (t[i] === '{') depth++; else if (t[i] === '}' && --depth === 0) return i; } return -1; }

/**
 * Is position `at` inside a try block whose finally (or a catch that throws again) runs one of the `closers`?
 * Returns the matching handler text or null.
 */
export function closedByTry(src, at, closers) {
  const t = blankText(src);
  for (const m of t.matchAll(/\btry\s*\{/g)) {
    const open = m.index + m[0].length - 1; const end = closeOf(t, open);
    if (!(open < at && at < end)) continue;
    let rest = end + 1; const handlers = [];
    const cm = /^\s*catch\s*(\([^)]*\))?\s*\{/.exec(t.slice(rest));
    if (cm) { const o = rest + cm[0].length - 1; const e = closeOf(t, o); const body = src.slice(o, e + 1); if (/\bthrow\b/.test(body)) handlers.push(body); rest = e + 1; }
    const fm = /^\s*finally\s*\{/.exec(t.slice(rest));
    if (fm) { const o = rest + fm[0].length - 1; handlers.push(src.slice(o, closeOf(t, o) + 1)); }
    const hit = handlers.find((h) => closers.some((re) => re.test(h)));
    if (hit) return hit;
  }
  return null;
}

/**
 * A helper that closes its own tab when it fails (openSite / openSiteTab), called on the line RIGHT BEFORE a try whose
 * finally closes the tab: nothing can fail between the two.
 */
export function tryRightAfter(src, at, closers) {
  const eol = src.indexOf('\n', at); if (eol < 0) return null;
  const m = /^\s*try\s*\{/.exec(src.slice(eol)); if (!m) return null;
  return closedByTry(src, eol + m[0].length, closers);
}

const closeRe = (v) => new RegExp(String.raw`\b${v}\??\.close\(`);
// hidden.close() (practice.js practiceBrowser) closes every tab the worker opened; close() / own.close() / s.close()
// are the close functions the shared helpers return.
const HELPER_CLOSERS = [closeRe('hidden'), /\bclose\(\)/, closeRe('own'), closeRe('s'), closeRe('o\.tab'), closeRe('site\.tab')];

// A tab kept for the whole run and closed by the run's own finally (named, with the reason; checked below).
const LONG_LIVED = { 'squarespace/quick.mjs': ['view'] };

/** Every robots.txt goto and every call of a tab-opening helper, with what has to close it. */
export function tabOpenings(src) {
  const out = [];
  for (const m of src.matchAll(/(\w+)\.goto\(\s*`[^`]*\/robots\.txt`/g)) out.push({ at: m.index, what: `${m[1]}.goto(robots.txt)`, v: m[1], closers: [closeRe(m[1]), ...HELPER_CLOSERS] });
  for (const m of src.matchAll(/(?<![.\w])(openSite|openSiteTab)\(/g)) {
    if (/function\s*$/.test(src.slice(0, m.index))) continue; // the helper itself
    out.push({ at: m.index, what: `${m[1]}()`, helper: true, closers: [closeRe('tab'), ...HELPER_CLOSERS] });
  }
  for (const m of src.matchAll(/\bwithSite\(/g)) if (!/function\s*$/.test(src.slice(0, m.index))) out.push({ at: m.index, what: 'withSite()', safe: true });
  return out;
}

test('every robots.txt tab and every tab-opening helper call is closed in a finally (on success, error and timeout)', () => {
  const bad = [];
  let seen = 0;
  for (const f of codeFiles()) {
    const src = fs.readFileSync(path.join(ROOT, f), 'utf8');
    for (const o of tabOpenings(src)) {
      if (o.safe) continue; // withSite() closes its tab in its own finally (checked below)
      seen++;
      if (o.v && LONG_LIVED[f]?.includes(o.v)) continue;
      if (!closedByTry(src, o.at, o.closers) && !(o.helper && tryRightAfter(src, o.at, o.closers))) bad.push(`${f}:${src.slice(0, o.at).split('\n').length} ${o.what}`);
    }
  }
  assert.ok(seen > 30, `found the tab openings (${seen})`);
  assert.deepEqual(bad, [], `tab opened outside a try/finally that closes it:\n${bad.join('\n')}`);
});

test('the shared helpers close their own tab when they fail, and withSite always closes it', () => {
  const pdb = fs.readFileSync(path.join(ROOT, 'squarespace/page-data-blocks.mjs'), 'utf8');
  const body = pdb.slice(pdb.indexOf('export async function openSite'));
  assert.ok(closedByTry(body, body.indexOf('tab.goto('), [closeRe('tab')]), 'page-data-blocks openSite: a catch closes the tab and throws again');
  const ss = fs.readFileSync(path.join(ROOT, 'squarespace/site-styles-data.mjs'), 'utf8');
  const w = ss.slice(ss.indexOf('export async function withSite'));
  assert.match(w.slice(0, 300), /finally\s*\{\s*await s\.close\(\)/, 'withSite closes its tab in a finally');
  const q = fs.readFileSync(path.join(ROOT, 'squarespace/quick.mjs'), 'utf8');
  assert.match(q, /async function close\(\) \{ await view\?\.close\(\)[^\n]*tab\?\.close\(\)/, 'quick.mjs close() closes both of its tabs');
  assert.match(q, /finally \{ await close\(\); \}\s*$/, 'quick.mjs runs close() in the finally of the whole run');
});

test('the static check itself: finds a tab without a finally, accepts one with', () => {
  const leak = "const tab = await ctx.newPage();\nawait tab.goto(`${S}/robots.txt`);\nawait work(tab);\nawait tab.close();";
  const okSrc = "const tab = await ctx.newPage();\ntry {\n  await tab.goto(`${S}/robots.txt`, { timeout: 1 });\n  if (x) { y(); }\n} finally { await tab.close().catch(() => {}); }";
  const helper = "export async function openSite(ctx) {\n  const tab = await ctx.newPage();\n  try { await tab.goto(`${S}/robots.txt`); return tab; } catch (e) { await tab.close().catch(() => {}); throw e; }\n}";
  const swallow = "const tab = await ctx.newPage();\ntry { await tab.goto(`${S}/robots.txt`); } catch (e) { await tab.close(); }";
  const at = (s) => tabOpenings(s)[0];
  assert.equal(closedByTry(leak, at(leak).at, at(leak).closers), null);
  assert.ok(closedByTry(okSrc, at(okSrc).at, at(okSrc).closers));
  assert.ok(closedByTry(helper, at(helper).at, at(helper).closers));
  assert.equal(closedByTry(swallow, at(swallow).at, at(swallow).closers), null, 'a catch that does not throw again is not a close on every path');
  // a "}" or "{" inside a string or comment does not end the try block
  const tricky = "try {\n  const s = '}'; // }\n  await tab.goto(`${S}/robots.txt`);\n} finally { await tab.close(); }";
  assert.ok(closedByTry(tricky, at(tricky).at, at(tricky).closers));
});

// ---------------------------------------------------------------- the safety net (squarespace/leftover-tabs.mjs)
const { isSpareTab, staleTabs, startTabWatchdog, SPARE_MAX_AGE_MS, SPARE_QUIET_MS, SPARE_HARD_MAX_MS } = await import('../squarespace/leftover-tabs.mjs');
const MIN = 60000;

test('watchdog: only robots.txt and about:blank tabs can ever be closed', () => {
  for (const u of ['about:blank', 'https://wellness-x.squarespace.com/robots.txt', 'https://www.lumo.com/robots.txt?x=1', 'http://127.0.0.1:1/robots.txt']) assert.equal(isSpareTab(u), true, u);
  for (const u of ['https://wellness-x.squarespace.com/config/pages', 'https://wellness-x.squarespace.com/', 'https://chatgpt.com/c/1', 'http://127.0.0.1:4000/board', 'https://x.com/robots.txt/more', 'chrome://newtab/', 'file:///C:/design/page.html', '', 'not a url']) assert.equal(isSpareTab(u), false, u);
});

test('watchdog: closes a robots.txt / about:blank tab open 20+ min and quiet 10+ min; keeps working, young and other tabs', () => {
  const now = 1_000_000_000; const T = (url, openMin, quietMin) => ({ url, openedAt: now - openMin * MIN, lastActive: now - quietMin * MIN });
  assert.equal(SPARE_MAX_AGE_MS, 20 * MIN); assert.equal(SPARE_QUIET_MS, 10 * MIN);
  const tabs = [
    T('https://editor-site.squarespace.com/config/pages', 600, 600), // 0 the editor: never
    T('https://wellness.squarespace.com/robots.txt', 45, 30), //         1 left over: CLOSE
    T('https://lumo.squarespace.com/robots.txt', 25, 2), //             2 a tool still loads in it: keep
    T('https://bloom.squarespace.com/robots.txt', 15, 15), //            3 only 15 min old: keep
    T('about:blank', 21, 21), //                                          4 left over: CLOSE
    T('https://chatgpt.com/', 900, 900), //                               5 ChatGPT: never
    T('https://cobalt.squarespace.com/robots.txt', 20, 10), //           6 exactly at the limits: CLOSE
    T('https://practice.squarespace.com/robots.txt', 95, 0), //          7 90+ min, still loading: CLOSE (hard limit)
  ];
  assert.deepEqual(staleTabs(tabs, { now }), [1, 4, 6, 7]);
  assert.ok(SPARE_HARD_MAX_MS >= 60 * MIN);
});

test('watchdog: always keeps at least one tab (the most recently used)', () => {
  const now = 5e9; const T = (openMin, quietMin) => ({ url: 'https://a.squarespace.com/robots.txt', openedAt: now - openMin * MIN, lastActive: now - quietMin * MIN });
  assert.deepEqual(staleTabs([T(60, 50), T(60, 40), T(60, 30)], { now }), [0, 1], 'index 2 (used last) stays');
  assert.deepEqual(staleTabs([T(60, 50)], { now }), [], 'the only tab stays');
  assert.deepEqual(staleTabs([], { now }), []);
});

test('watchdog in the browser: tracks every tab, counts loads as activity, closes only the stale ones', async () => {
  const { EventEmitter } = await import('node:events');
  let clock = 0;
  const page = (url) => { const p = new EventEmitter(); p._url = url; p.closed = false; p.url = () => p._url; p.isClosed = () => p.closed; p.close = async () => { p.closed = true; p.emit('close'); }; return p; };
  const pages = [page('https://ed.squarespace.com/config'), page('https://w.squarespace.com/robots.txt')];
  const ctx = new EventEmitter(); ctx.pages = () => pages.filter((p) => !p.closed);
  const logs = [];
  const w = startTabWatchdog(ctx, { clock: () => clock, every: 1e9, log: (t) => logs.push(t) });
  try {
    const busy = page('https://busy.squarespace.com/robots.txt'); pages.push(busy); ctx.emit('page', busy);
    clock = 19 * MIN; assert.equal(await w.sweep(), 0, 'nothing is 20 min old yet');
    clock = 25 * MIN; busy.emit('request', {}); // a tool still works in this one
    clock = 30 * MIN; assert.equal(await w.sweep(), 1);
    assert.equal(pages[1].closed, true, 'the left-over robots.txt tab is closed');
    assert.equal(busy.closed, false, 'the tab with a load 5 min ago stays');
    assert.equal(pages[0].closed, false, 'the editor stays');
    assert.match(logs.join('\n'), /LEFT-OVER TABS: closed a left-over tab https:\/\/w\.squarespace\.com\/robots\.txt \(open 30 min, quiet 30 min\)/);
    clock = 40 * MIN; assert.equal(await w.sweep(), 1, 'quiet 15 min now: closed');
    assert.equal(busy.closed, true);
  } finally { w.stop(); }
});

// CHANGED W3b G1 (3 Dec 2026): the TAB_WATCHDOG=0 switch is removed; the safety net always starts.
test('shared-browser.js always starts the safety net (no switch turns it off)', () => {
  const sb = fs.readFileSync(path.join(ROOT, 'squarespace/shared-browser.js'), 'utf8');
  assert.match(sb, /import \{ startTabWatchdog[^}]*\} from '\.\/leftover-tabs\.mjs'/);
  assert.match(sb, /^startTabWatchdog\(ctx,/m);
  assert.doesNotMatch(sb, /TAB_WATCHDOG !== '0'/);
});
