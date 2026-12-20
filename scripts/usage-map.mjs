// USAGE MAP of every helper script (owner, 5 Dec 2026, "helpers cleanup, the safe way"; plan W6: "a usage map MADE BY
// SCRIPT"). READ ONLY: it moves, changes and deletes nothing.
// For every script file in scripts/, server/, squarespace/, shopify/, extension/ and the root it lists:
//   - code users: other files that import it or name it (comments left out), html / json / package.json / git hook too
//   - protected: reached from the working chain (design -> html-to-layout -> block list -> build-from-layout -> gate ->
//     board) or the board server / worker, step by step through those code users; "via" = the first file on the way
//   - started: reached from another starter (package.json scripts, the root .cmd files, the Windows tasks)
//   - tests: test files that load or name it
//   - docs: the instruction files that name it (CURRENT-METHODS, WORKFLOW, BUILDER-BRIEF, TOOLS, CLAUDE.md)
//   - last run: the newest `node / bash / python <file>` command in this PC's Claude session logs, and the newest file
//     in data/ (logs, jobs, chains) that names it; last git change
// A suggested group per file: PROTECTED / LIVE (started) / USED BY CODE ONLY (by files nothing starts) / TESTS ONLY /
// DOCS ONLY / NOTHING. The group is a suggestion for the owner; moving is a separate step (scripts/archive-helper.mjs).
//   node scripts/usage-map.mjs            writes data/usage-map/usage-map.json + data/usage-map/<date>/usage-map.md
//   node scripts/usage-map.mjs --no-data  skips the slow data/ scan (tests)
import fs from 'node:fs';
import path from 'node:path';
import os from 'node:os';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const rel = (f) => path.relative(ROOT, f).replace(/\\/g, '/');

export const HELPER_DIRS = ['scripts', 'server', 'squarespace', 'shopify', 'extension'];
export const HELPER_EXT = /\.(m?js|cjs|sh|ps1|py|vbs|cmd|bat)$/i;
const USER_EXT = /\.(m?js|cjs|sh|ps1|py|vbs|cmd|bat|html|json|webmanifest)$/i;
const SKIP_DIRS = new Set(['node_modules', 'archive', '.git', 'data', '.venv', '.wrangler', 'shots']);

/** The free HTML design step and the build from a free design (owner, 6 Dec 2026). Never archived. */
export const FREE_DESIGN_PATH = [
  'scripts/free-design-build.mjs', // the free design pages + their desktop / phone pictures on the card
  'scripts/attach-design-photos.mjs', // its photos on the card, by name, for the converter and the builder
  'server/free-design.js', // the board's "approve design" + the design view of a free design
  'server/design/mockup.js', // the board's design/mockup view
  'server/design/from-free.js', // free design -> Squarespace plan (measured in a browser)
  'squarespace/convert-card.sh', // runs from-free.js for a card's pages
  'server/design/foundation-from-design.js',
  'server/design/exact-place.js', // exact places from the approved design
  'server/design/exact-phone.js',
  'squarespace/build-design.js', // the build of a converted plan
  'squarespace/build-card.js',
  'squarespace/design-measure.mjs', // measures the approved free design
  'scripts/mockup-compare.mjs', // design / mockup band by band
  'scripts/mockup-compare-stitch.py',
  'squarespace/space-compare.mjs', // design sections vs built sections (+ --shots)
  'squarespace/side-by-side.py', // one design section next to the built one
];

// The owner's protected chain (5 Dec 2026) + the board server and the worker. Everything they reach is protected.
export const PROTECTED_ROOTS = [
  'scripts/html-to-layout.mjs', // html design -> block list
  'scripts/layout-check.mjs', // the block list check
  'scripts/design-from-layout.mjs', // block list -> design
  'scripts/colour-plan.mjs', // design method: colour plan first
  'scripts/client-material-read.mjs', // design method: client material first
  'squarespace/build-from-layout.mjs', // block list -> page
  'squarespace/build-footer.mjs', // the planned footer
  'squarespace/quick-queue.sh', // every page save
  'squarespace/finish-page.mjs', // the gate
  'scripts/full-test.mjs', // G5 quick full test + git hook
  'server/index.js', // the board
  'scripts/auto-work.mjs', // the worker
  'squarespace/resume-all.ps1', // logon task: starts board, shared browser, tab watchdog
  'squarespace/shared-browser.js',
  'squarespace/tab-watchdog.mjs',
  'scripts/trello-sync.vbs', // Windows task "Trello sync"
  'extension/panel.html', // the board app: server/index.js serves extension/ (APP_DIR)
  'extension/manifest.json',
  'extension/manifest.webmanifest',
  'extension/sw.js',
  // THE FREE-DESIGN PATH (owner, 6 Dec 2026, work order 5 CHANGE step 1: "free design comes back ... do NOT archive
  // anything used by the free HTML design step: the free design, its mockup pictures, the design board view, the build
  // from a free design"). The board view (design/mockup) and the approval are reached through server/index.js.
  ...FREE_DESIGN_PATH,
];

export function walk(dir, out = []) {
  if (!fs.existsSync(dir)) return out;
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    if (SKIP_DIRS.has(e.name)) continue;
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walk(f, out); else out.push(f);
  }
  return out;
}

export function listHelpers(root = ROOT) {
  const out = [];
  for (const d of HELPER_DIRS) for (const f of walk(path.join(root, d))) if (HELPER_EXT.test(f)) out.push(path.relative(root, f).replace(/\\/g, '/'));
  for (const e of fs.readdirSync(root)) if (HELPER_EXT.test(e) && fs.statSync(path.join(root, e)).isFile()) out.push(e);
  return out.sort();
}

// Comments out: a mention in a comment ("replaces old.mjs") is no use.
export function stripComments(text, file) {
  if (/\.(m?js|cjs)$/i.test(file)) {
    return text.replace(/\/\*[\s\S]*?\*\//g, ' ').split('\n').map((l) => l.replace(/(^|[^:'"`\\/])\/\/.*$/, '$1')).join('\n');
  }
  if (/\.(sh|ps1|py)$/i.test(file)) return text.replace(/<#[\s\S]*?#>/g, ' ').split('\n').filter((l) => !/^\s*#/.test(l)).join('\n');
  if (/\.vbs$/i.test(file)) return text.split('\n').filter((l) => !/^\s*('|rem\s)/i.test(l)).join('\n');
  if (/\.(cmd|bat)$/i.test(file)) return text.split('\n').filter((l) => !/^\s*(rem\s|::)/i.test(l)).join('\n');
  if (/\.html$/i.test(file)) return text.replace(/<!--[\s\S]*?-->/g, ' ');
  return text;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');

// One regex for all helper file names; a name that two helpers share is settled by the folder named just before it
// ("design/checks.js", "'design', 'checks.js'") or by the user's own folder; otherwise it counts for both.
export function makeMatcher(helpers) {
  const byBase = new Map();
  for (const h of helpers) { const b = path.posix.basename(h); if (!byBase.has(b)) byBase.set(b, []); byBase.get(b).push(h); }
  const names = [...byBase.keys()].sort((a, b) => b.length - a.length).map(esc);
  const re = new RegExp(`(?<![\\w.-])(${names.join('|')})(?![\\w-])`, 'g');
  return function find(text, userFile) {
    const hits = new Map(); // helper -> [index of each mention]
    const add = (h, i) => { if (h === userFile) return; if (!hits.has(h)) hits.set(h, []); hits.get(h).push(i); };
    for (const m of text.matchAll(re)) {
      const cands = byBase.get(m[1]);
      if (cands.length === 1) { add(cands[0], m.index); continue; }
      const before = text.slice(Math.max(0, m.index - 40), m.index).replace(/\\/g, '/');
      const byDir = cands.filter((c) => { const d = path.posix.basename(path.posix.dirname(c)); return d !== '.' && new RegExp(`${esc(d)}['"]?\\s*[,/]\\s*['"]?$`).test(before); });
      const own = cands.filter((c) => path.posix.dirname(c) === path.posix.dirname(userFile));
      for (const c of byDir.length ? byDir : own.length ? own : cands) add(c, m.index);
    }
    return hits;
  };
}

// Relative imports / requires / new URL('../x', import.meta.url), resolved to a file.
export function relImports(text, userFile, exists) {
  const out = new Set();
  const re = /(?:from\s*|import\s*\(\s*|require\s*\(\s*|new URL\(\s*)['"`](\.{1,2}\/[^'"`]+)['"`]/g;
  for (const m of text.matchAll(re)) {
    const base = path.posix.normalize(path.posix.join(path.posix.dirname(userFile), m[1]));
    const hit = [base, `${base}.js`, `${base}.mjs`, `${base}/index.js`].find(exists);
    if (hit) out.add(hit);
  }
  return out;
}

// A CALL: an import, or the name within 6 lines of a spawn / exec / fork / import / require / new URL in JS code, or
// any line of a shell / PowerShell / cmd / vbs / html / json file. Otherwise the file only NAMES it (advice text,
// instructions for a session, a list of refused ways).
const CALL_NEAR = /\b(spawn|spawnSync|execFile|execFileSync|execSync|exec|fork|import|require)\s*\(|new URL\(|Start-Process/; // static imports are resolved exactly (relImports)
export function callChecker(code, userFile) {
  if (!/\.(m?js|cjs)$/i.test(userFile)) return () => true;
  const lines = code.split('\n');
  const starts = []; let p = 0;
  for (const l of lines) { starts.push(p); p += l.length + 1; }
  const callLine = lines.map((l) => CALL_NEAR.test(l));
  return (index) => {
    let lo = 0, hi = starts.length - 1;
    while (lo < hi) { const mid = (lo + hi + 1) >> 1; if (starts[mid] <= index) lo = mid; else hi = mid - 1; }
    for (let i = Math.max(0, lo - 6); i <= Math.min(lines.length - 1, lo + 6); i++) if (callLine[i]) return true;
    return false;
  };
}

export function buildEdges(root, helpers, userFiles) {
  const helperSet = new Set(helpers);
  const find = makeMatcher(helpers);
  const edges = new Map(); // user -> Set(helper), every link
  const calls = new Map(); // user -> Set(helper), calls only
  for (const u of userFiles) {
    let text;
    try { text = fs.readFileSync(path.join(root, u), 'utf8'); } catch { continue; }
    if (text.length > 3e6) continue;
    const code = stripComments(text, u);
    const hits = find(code, u);
    const c = new Set([...relImports(code, u, (p) => helperSet.has(p))]);
    const isCall = callChecker(code, u);
    for (const [h, idx] of hits) if (idx.some(isCall)) c.add(h);
    const all = new Set([...hits.keys(), ...c]);
    all.delete(u); c.delete(u);
    if (all.size) edges.set(u, all);
    if (c.size) calls.set(u, c);
  }
  return Object.assign(edges, { calls });
}

export function reach(roots, edges) {
  const via = new Map(); // file -> the file it was reached from
  const queue = [];
  for (const r of roots) if (!via.has(r)) { via.set(r, null); queue.push(r); }
  while (queue.length) {
    const f = queue.shift();
    for (const h of edges.get(f) ?? []) if (!via.has(h)) { via.set(h, f); queue.push(h); }
  }
  return via;
}

export function suggestGroup(r) {
  if (r.protected) return 'PROTECTED';
  if (r.started) return 'LIVE (started)';
  if (r.namedByLive?.length) return 'NAMED BY LIVE CODE';
  if (r.codeUsers.length) return 'USED BY CODE ONLY';
  if (r.tests.length) return 'TESTS ONLY';
  if (r.docs.length) return 'DOCS ONLY';
  return 'NOTHING';
}

// `node x.mjs`, `bash x.sh`, `python x.py` ... in Bash / PowerShell commands of the Claude session logs.
function sessionRuns(helpers) {
  const dir = path.join(os.homedir(), '.claude', 'projects', ROOT.replace(/[:\\/]/g, '-').replace(/^(\w)-/, (m, d) => `${d}-`));
  const alt = path.join(os.homedir(), '.claude', 'projects', 'd--sqsp-builder');
  const base = fs.existsSync(dir) ? dir : alt;
  const byBase = new Map(helpers.map((h) => [path.posix.basename(h), h]));
  const last = new Map(); const count = new Map();
  let from = null;
  const files = fs.existsSync(base) ? walkAll(base).filter((f) => f.endsWith('.jsonl')) : [];
  const runRe = /(?:^|[\s;&|(])(?:node|bash|sh|python3?|py|powershell(?:\.exe)?(?:\s+-\S+)*\s+-File|wscript(?:\.exe)?)\s+["']?([^\s"';|&]+\.(?:m?js|cjs|sh|py|ps1|vbs))/g;
  for (const f of files) {
    for (const line of fs.readFileSync(f, 'utf8').split('\n')) {
      if (!line.includes('"tool_use"')) continue;
      let j; try { j = JSON.parse(line); } catch { continue; }
      const ts = j.timestamp; if (!ts) continue;
      if (!from || ts < from) from = ts;
      for (const c of j.message?.content ?? []) {
        if (c?.type !== 'tool_use' || !/^(Bash|PowerShell)$/.test(c.name)) continue;
        for (const m of String(c.input?.command ?? '').matchAll(runRe)) {
          const h = byBase.get(path.posix.basename(m[1].replace(/\\/g, '/')));
          if (!h) continue;
          count.set(h, (count.get(h) ?? 0) + 1);
          if (!last.has(h) || last.get(h) < ts) last.set(h, ts);
        }
      }
    }
  }
  return { last, count, from, files: files.length };
}

function walkAll(dir, out = []) {
  for (const e of fs.readdirSync(dir, { withFileTypes: true })) {
    const f = path.join(dir, e.name);
    if (e.isDirectory()) walkAll(f, out); else out.push(f);
  }
  return out;
}

// The newest file in data/ (logs, jobs, chains, notes) that names the helper.
function dataMentions(helpers) {
  const skip = new Set(['chrome-profile', 'shopify-profile', 'models', 'faces', 'node_modules', 'usage-map', 'secrets', 'rule-backups', 'code-backups', 'section-data-backups', 'backups', 'backups-portability']);
  const names = [...new Set(helpers.map((h) => path.posix.basename(h)))].sort((a, b) => b.length - a.length).map(esc);
  const re = new RegExp(`(?<![\\w.-])(${names.join('|')})(?![\\w-])`, 'g');
  const byBase = new Map(); for (const h of helpers) { const b = path.posix.basename(h); if (!byBase.has(b)) byBase.set(b, []); byBase.get(b).push(h); }
  const last = new Map(); const nfiles = new Map(); let scanned = 0;
  const stack = [path.join(ROOT, 'data')];
  while (stack.length) {
    const d = stack.pop();
    let ents; try { ents = fs.readdirSync(d, { withFileTypes: true }); } catch { continue; }
    for (const e of ents) {
      const f = path.join(d, e.name);
      if (e.isDirectory()) { if (!skip.has(e.name)) stack.push(f); continue; }
      if (!/\.(log|jsonl|sh|err|out)$/i.test(e.name) || /^npm-test/i.test(e.name)) continue; // run records only: no doc copies, no test logs
      let st; try { st = fs.statSync(f); } catch { continue; }
      if (st.size > 3e6 || st.size === 0) continue;
      let text; try { text = fs.readFileSync(f, 'utf8'); } catch { continue; }
      scanned++;
      const seen = new Set();
      for (const m of text.matchAll(re)) seen.add(m[1]);
      const t = st.mtime.toISOString();
      for (const b of seen) for (const h of byBase.get(b)) {
        nfiles.set(h, (nfiles.get(h) ?? 0) + 1);
        if (!last.has(h) || last.get(h).t < t) last.set(h, { t, file: rel(f) });
      }
    }
  }
  return { last, nfiles, scanned };
}

function gitLast() {
  const out = new Map();
  try {
    const log = execFileSync('git', ['log', '--format=@%cs', '--name-only'], { cwd: ROOT, encoding: 'utf8', maxBuffer: 1 << 28 });
    let date = null;
    for (const l of log.split('\n')) {
      if (l.startsWith('@')) date = l.slice(1); else if (l.trim() && !out.has(l.trim())) out.set(l.trim(), date);
    }
  } catch { /* no git */ }
  return out;
}

export function makeMap({ root = ROOT, data = true } = {}) {
  const helpers = listHelpers(root);
  const users = [];
  for (const d of HELPER_DIRS) for (const f of walk(path.join(root, d))) if (USER_EXT.test(f)) users.push(path.relative(root, f).replace(/\\/g, '/'));
  for (const e of fs.readdirSync(root)) if (USER_EXT.test(e) && fs.statSync(path.join(root, e)).isFile() && !/^package-lock/.test(e)) users.push(e);
  for (const f of walk(path.join(root, '.githooks'))) users.push(rel(f));
  const tests = walk(path.join(root, 'test')).filter((f) => /\.(m?js|cjs)$/.test(f)).map((f) => path.relative(root, f).replace(/\\/g, '/'));
  const docsList = ['knowledge/CURRENT-METHODS.md', 'knowledge/WORKFLOW.md', 'knowledge/DESIGN-GUIDE.md', 'knowledge/LAYOUT-LIST.md', 'knowledge/TOOLS.md', 'CLAUDE.md'];

  const edges = buildEdges(root, helpers, users);
  const testEdges = buildEdges(root, helpers, tests);
  const docEdges = buildEdges(root, helpers, docsList.filter((d) => fs.existsSync(path.join(root, d))));
  // Windows tasks start these (knowledge/MOVING.md); the git hook is in users already.
  const starters = ['package.json', ...fs.readdirSync(root).filter((e) => /\.(cmd|bat)$/i.test(e)), '.githooks/commit-msg'];
  const prot = reach(PROTECTED_ROOTS.filter((p) => fs.existsSync(path.join(root, p))), edges.calls);
  const live = reach([...PROTECTED_ROOTS.filter((p) => fs.existsSync(path.join(root, p))), ...starters], edges.calls);

  const usersOf = (map, h) => [...map].filter(([, s]) => s.has(h)).map(([u]) => u).sort();
  const runs = data ? sessionRuns(helpers) : { last: new Map(), count: new Map(), from: null, files: 0 };
  const dm = data ? dataMentions(helpers) : { last: new Map(), nfiles: new Map(), scanned: 0 };
  const git = gitLast();

  const rows = helpers.map((h) => {
    const codeUsers = usersOf(edges, h);
    const r = {
      file: h,
      lines: fs.readFileSync(path.join(root, h), 'utf8').split('\n').length,
      protected: prot.has(h),
      protectedVia: prot.has(h) ? (prot.get(h) ?? '(root)') : null,
      started: !prot.has(h) && live.has(h),
      startedVia: !prot.has(h) && live.has(h) ? (live.get(h) ?? '(root)') : null,
      codeUsers,
      callers: usersOf(edges.calls, h),
      namedByLive: codeUsers.filter((u) => live.has(u) && !edges.calls.get(u)?.has(h)),
      tests: usersOf(testEdges, h),
      docs: usersOf(docEdges, h),
      lastSessionRun: runs.last.get(h) ?? null,
      sessionRuns: runs.count.get(h) ?? 0,
      lastDataMention: dm.last.get(h)?.t ?? null,
      lastDataFile: dm.last.get(h)?.file ?? null,
      dataFiles: dm.nfiles.get(h) ?? 0,
      lastGitChange: git.get(h) ?? null,
    };
    r.group = suggestGroup(r);
    return r;
  });
  return { made: new Date().toISOString(), sessionLogsFrom: runs.from, sessionLogFiles: runs.files, dataFilesScanned: dm.scanned, protectedRoots: PROTECTED_ROOTS, rows };
}

const d10 = (t) => (t ? String(t).slice(0, 10) : '-');
const short = (list, n = 3) => (list.length ? list.slice(0, n).join(', ') + (list.length > n ? ` +${list.length - n}` : '') : '-');

export function toMarkdown(map) {
  const order = ['NOTHING', 'DOCS ONLY', 'TESTS ONLY', 'USED BY CODE ONLY', 'NAMED BY LIVE CODE', 'LIVE (started)', 'PROTECTED'];
  const L = [`# Usage map of the helper scripts (${map.made.slice(0, 10)})`, '',
    `Made by \`node scripts/usage-map.mjs\` (read only). ${map.rows.length} script files. Session logs from ${d10(map.sessionLogsFrom)} (this PC only); ${map.dataFilesScanned} data/ files read.`,
    'Columns: code = files that load or name it (comments left out); tests; docs = instruction files naming it; run = last `node <file>` in a Claude session; data = newest data/ file naming it (log, job, chain); git = last change.', ''];
  L.push('| Group | Files |', '|---|---|');
  for (const g of order) L.push(`| ${g} | ${map.rows.filter((r) => r.group === g).length} |`);
  for (const g of order) {
    const rows = map.rows.filter((r) => r.group === g);
    if (!rows.length) continue;
    L.push('', `## ${g} (${rows.length})`, '', '| File | Lines | Via / code users | Tests | Docs | Run | Data | Git |', '|---|---|---|---|---|---|---|---|');
    for (const r of rows) {
      const via = r.protected ? `via ${r.protectedVia}` : r.started ? `via ${r.startedVia}` : r.namedByLive.length ? `named by ${short(r.namedByLive)}` : short(r.codeUsers);
      L.push(`| ${r.file} | ${r.lines} | ${via} | ${r.tests.length} | ${r.docs.length} | ${d10(r.lastSessionRun)} | ${d10(r.lastDataMention)} | ${d10(r.lastGitChange)} |`);
    }
  }
  return L.join('\n') + '\n';
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const map = makeMap({ data: !process.argv.includes('--no-data') });
  const outDir = path.join(ROOT, 'data', 'usage-map');
  fs.mkdirSync(outDir, { recursive: true });
  fs.writeFileSync(path.join(outDir, 'usage-map.json'), JSON.stringify(map, null, 1));
  const repDir = path.join(ROOT, 'data', 'usage-map', map.made.slice(0, 10)); // 14 Dec 2026 (PLAN step 3): reports are history, never in knowledge/
  fs.mkdirSync(repDir, { recursive: true });
  fs.writeFileSync(path.join(repDir, 'usage-map.md'), toMarkdown(map));
  const counts = {};
  for (const r of map.rows) counts[r.group] = (counts[r.group] ?? 0) + 1;
  console.log(`usage map: ${map.rows.length} files`, counts);
  console.log(`written: data/usage-map/usage-map.json, ${rel(path.join(repDir, 'usage-map.md'))}`);
}
