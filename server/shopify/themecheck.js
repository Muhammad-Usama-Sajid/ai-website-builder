// Runs Shopify Theme Check on a theme folder on disk. No store, no sign-in.
// Uses the programmatic API of @shopify/theme-check-node (installed with
// @shopify/dev-mcp), which is the same checker `shopify theme check` runs.
import { createRequire } from 'node:module';
import os from 'node:os';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const require = createRequire(import.meta.url);

// Theme Check tries to refresh its Liquid docs (filters, objects, schemas)
// from GitHub on every run, and that fetch has no timeout. Pointing
// SHOPIFY_TLD_ROOT at a folder that does not exist makes the refresh fail at
// once, so Theme Check uses its last cached copy or the bundled data instead.
// Set SHOPIFY_CHECK_ONLINE=1 to let it refresh.
export function offlineDocsEnv() {
  if (process.env.SHOPIFY_TLD_ROOT || process.env.SHOPIFY_CHECK_ONLINE) return {};
  return { SHOPIFY_TLD_ROOT: path.join(os.tmpdir(), 'sqsp-builder-no-theme-docs-download') };
}

let lib;
function themeCheckLib() {
  if (!lib) {
    Object.assign(process.env, offlineDocsEnv());
    lib = require('@shopify/theme-check-node');
  }
  return lib;
}

const SEVERITY = ['error', 'warning', 'info'];

/** Theme-relative path with forward slashes, e.g. "sections/hero.liquid". */
function relFile(themeDir, uri) {
  const abs = uri.startsWith('file:') ? fileURLToPath(uri) : uri;
  return path.relative(themeDir, abs).split(path.sep).join('/');
}

function toRow(themeDir, o) {
  return {
    file: relFile(themeDir, o.uri),
    // Theme Check positions are 0-based; editors and people count from 1.
    line: o.start.line + 1,
    column: o.start.character + 1,
    severity: SEVERITY[o.severity] ?? 'error',
    check: o.check,
    message: o.message,
  };
}

function countBySeverity(offenses) {
  const counts = { error: 0, warning: 0, info: 0, total: offenses.length };
  for (const o of offenses) counts[o.severity]++;
  return counts;
}

/**
 * Check a theme folder. The whole theme is always checked (cross-file checks
 * such as missing snippets or translation keys need it); `files` only limits
 * which files' offenses are returned.
 */
export async function themeCheck(themeDir, { files } = {}) {
  const root = path.resolve(themeDir);
  const { themeCheckRun } = themeCheckLib();
  const run = await themeCheckRun(root, undefined, () => {});
  let offenses = run.offenses.map((o) => toRow(root, o));
  if (files?.length) {
    const wanted = new Set(files.map((f) => String(f.path ?? f).replace(/\\/g, '/')));
    offenses = offenses.filter((o) => wanted.has(o.file));
  }
  offenses.sort((a, b) => a.file.localeCompare(b.file) || a.line - b.line || a.column - b.column);
  return { offenses, counts: countBySeverity(offenses) };
}

const key = (o) => `${o.file}\u0000${o.check}\u0000${o.message}`;

/**
 * Offenses in `after` that were not in `before`. Matches on file + check +
 * message and ignores line numbers, because an edit higher up in a file moves
 * old offenses without making them new. Counts duplicates, so a second copy
 * of an old mistake still shows up as new.
 */
export function newOffenses(before, after) {
  const list = (x) => (Array.isArray(x) ? x : x?.offenses ?? []);
  const seen = new Map();
  for (const o of list(before)) seen.set(key(o), (seen.get(key(o)) ?? 0) + 1);
  return list(after).filter((o) => {
    const left = seen.get(key(o)) ?? 0;
    if (left > 0) {
      seen.set(key(o), left - 1);
      return false;
    }
    return true;
  });
}
