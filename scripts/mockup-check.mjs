// CLIENT MOCKUPS ARE THE DESIGN (owner, 6 Dec 2026, every site: "the client says we did not follow her mockups. She is
// right. Her mockups come first. When a client sends mockups, they are the design. Follow them closely, improve only
// polish and buildability, and list every difference before the owner sees the design. Add a check that fails if a
// page has a client mockup and no mockup-vs-design difference list.")
//
// Files (per client):
//   client-material/mockups/<files>          her mockups, as she sent them
//   client-material/mockups.json             { "<page slug>": ["<mockup file>", ...] }  (pages without a mockup: absent)
//   client-material/differences/<slug>.md    the difference list: a table | # | her mockup | our design | ... with at
//                                            least one row, written BEFORE the owner sees the design
// The check: a page in mockups.json whose mockup files exist but has no difference list (or an empty one), or a list
// OLDER than the page's design source, fails. scripts/free-design-build.mjs refuses to put that page on the card.
//   node scripts/mockup-check.mjs <clientId> [slug ...]      exit 1 when a page fails
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const clientDir = (id) => path.join(ROOT, 'data', 'clients', id);

/** Rows of a markdown difference table (pure): table lines that are not the header or the --- line. */
export function differenceRows(md) {
  const lines = String(md ?? '').split(/\r?\n/).filter((l) => /^\s*\|/.test(l));
  return lines.filter((l) => !/^\s*\|\s*-{2,}/.test(l)).slice(1).filter((l) => l.replace(/[|\s-]/g, '').length > 0);
}

/**
 * The faults of the pages (pure on the inputs): map = mockups.json, files = { exists(p), read(p), mtime(p) }, dir = the
 * client folder, slugs = the pages to check (default: every page of the map). Returns [{ slug, why }].
 */
export function mockupFaults(map, { exists, read, mtime }, dir, slugs = Object.keys(map ?? {})) {
  const out = [];
  for (const slug of slugs) {
    const mocks = (map?.[slug] ?? []).filter((f) => exists(path.join(dir, 'client-material', 'mockups', f)));
    if (!mocks.length) continue;
    const diff = path.join(dir, 'client-material', 'differences', `${slug}.md`);
    if (!exists(diff)) { out.push({ slug, why: `the client sent a mockup for "${slug}" (${mocks.join(', ')}) and there is no difference list client-material/differences/${slug}.md (her mockup vs our design, every difference, before the owner sees it)` }); continue; }
    if (!differenceRows(read(diff)).length) { out.push({ slug, why: `client-material/differences/${slug}.md has no difference rows (a table: | # | her mockup | our design | ... |)` }); continue; }
    const src = path.join(dir, 'design', 'src', 'pages', `${slug}.html`);
    if (exists(src) && mtime(src) > mtime(diff) + 1000) out.push({ slug, why: `the design of "${slug}" changed after its difference list: update client-material/differences/${slug}.md` });
  }
  return out;
}

/** Reads the map of a client (null when the client has no mockups.json). */
export function mockupMap(id) {
  const f = path.join(clientDir(id), 'client-material', 'mockups.json');
  return fs.existsSync(f) ? JSON.parse(fs.readFileSync(f, 'utf8')) : null;
}

export const fsFiles = { exists: (p) => fs.existsSync(p), read: (p) => fs.readFileSync(p, 'utf8'), mtime: (p) => fs.statSync(p).mtimeMs };

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  const [id, ...slugs] = process.argv.slice(2);
  if (!id) { console.log('usage: node scripts/mockup-check.mjs <clientId> [slug ...]'); process.exit(2); }
  const map = mockupMap(id);
  if (!map) { console.log('no client-material/mockups.json: the client sent no mockups (nothing to check)'); process.exit(0); }
  const f = mockupFaults(map, fsFiles, clientDir(id), slugs.length ? slugs : undefined);
  for (const x of f) console.log(`MOCKUP CHECK FAILED ${x.slug}: ${x.why}`);
  if (!f.length) console.log(`MOCKUP CHECK PASSED: ${(slugs.length ? slugs : Object.keys(map)).length} page(s)`);
  process.exit(f.length ? 1 : 0);
}
