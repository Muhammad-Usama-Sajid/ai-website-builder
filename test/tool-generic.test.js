// Owner, 2 Dec 2026: "make sure these changes are for all future sites, no site-specific changes in the tool, think
// vast". The tool code (squarespace/, scripts/, server/) must not hold a client's id, a site's address, a fixed folder
// of this PC, or another project's name. Client values live in data/clients/<id>/ and come in as arguments.
// Comments may name where a rule came from (they explain history, they do not change behaviour).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.resolve(new URL('..', import.meta.url).pathname.replace(/^\/([A-Za-z]:)/, '$1'));
const DIRS = ['squarespace', 'squarespace/recipes', 'scripts', 'server', 'server/design'];
const SERVICE = new Set(['www', 'login', 'account', 'media-api', 'api', 'static1', 'images', 'assets', 'support', 'client-site', 'your-site', 'example']);
const files = DIRS.flatMap((d) => {
  const dir = path.join(ROOT, d);
  return fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => /\.(mjs|js)$/.test(f)).map((f) => path.join(dir, f)) : [];
});
/** The code of a file without its comments (line comments, block comments, JSDoc). */
const codeOf = (src) => src.replace(/\/\*[\s\S]*?\*\//g, '').split(/\r?\n/).map((l) => l.replace(/(^|[^:'"`\\])\/\/.*$/, '$1')).join('\n');

test('the tool code holds no client id, site address, fixed PC folder or other project name', () => {
  const clients = fs.readdirSync(path.join(ROOT, 'data', 'clients'), { withFileTypes: true })
    .filter((e) => e.isDirectory() && /^m[a-z0-9]{11}$/.test(e.name)).map((e) => e.name);
  const bad = [];
  for (const f of files) {
    const code = codeOf(fs.readFileSync(f, 'utf8'));
    const rel = path.relative(ROOT, f);
    for (const id of clients) if (code.includes(id)) bad.push(`${rel}: client id ${id}`);
    // Squarespace's own service hosts (login, www, account, media-api, ...) and example names are generic.
    for (const m of code.matchAll(/https?:\/\/([a-z0-9-]+)\.squarespace\.com/g)) if (!SERVICE.has(m[1])) bad.push(`${rel}: site address ${m[0]}`);
    if (/[A-Za-z]:[\\/]+Users[\\/]/.test(code)) bad.push(`${rel}: a fixed folder of this PC`);
    // Allowed: the rule that forbids the name, and the PC-status pattern that recognises the video editor's processes
    // (shown to the owner as "Video editor").
    const named = code.replace(/never another project name/g, '').replace(/\/OtherProject-Run\//g, '');
    if (/OtherProject/i.test(named)) bad.push(`${rel}: another project's name (OtherProject)`);
  }
  assert.deepEqual(bad, []);
});
