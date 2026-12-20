// COMMIT-READY PATCHES WITHOUT AI (owner 16 Dec 2026, "OKay" to plan A after "A lot of ai is consumed whats the reason":
// 12 AI sessions of 15 Dec = 8% of all AI use only waited for a clean npm test and committed one patch).
// A session whose tool fix cannot be committed now (npm test red on other sessions' unfinished work) saves ONLY its own
// hunks as data/trello-sync/commit-ready/<name>.patch (applies to HEAD) and the commit message as <name>.msg, and writes NO
// "TOOL FIX (commit only)" line. This script commits them, plain code, no AI:
//   node scripts/commit-ready.mjs          (every Trello sync starts it in the background; one run at a time)
//   node scripts/commit-ready.mjs --dry    (only says what it would do)
// A patch that is already in HEAD is moved to done/; one that does not apply waits (a chat looks, the status file says
// why). npm test runs once for all (at most 2 tries: load flakes); each patch is then committed through a temporary
// index from HEAD (other sessions' staged / changed work stays out), with the batch note. An open inbox line naming the
// patch is closed with the commit id.
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { spawnSync, execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const DIR = path.join(ROOT, 'data', 'trello-sync', 'commit-ready');
const INBOX = path.join(ROOT, 'data', 'trello-sync', 'inbox.md');
const LOCK = path.join(DIR, '.lock');
const STATUS = path.join(DIR, 'status.txt');
export const NOTE = "unit tests pass; full test = next batch (owner's OK)";

/** The repository paths a patch touches (pure). */
export const patchPaths = (patch) => [...new Set([...String(patch).matchAll(/^diff --git a\/(\S+) b\/(\S+)$/gm)].flatMap((m) => [m[1], m[2]]))];
/** The commit message of a patch (pure): its .msg text (or the patch name), the batch note, and who committed it. */
export function commitMessage(name, msg = '') {
  const body = String(msg).replace(/\r/g, '').trim() || `Tool fix ${name} (commit-ready patch)`;
  return `${body.replace(new RegExp(`\\s*${NOTE.replace(/[()']/g, '\\$&')}\\s*`, 'g'), '\n').trim()}\n\n${NOTE}\n\n(committed by scripts/commit-ready.mjs from data/trello-sync/commit-ready/${name}.patch, no AI)\n`;
}
/** The inbox with every open line that names the patch closed (pure), or null when none names it. */
export function closeLines(text, name, sha, now = new Date()) {
  let hit = false;
  const out = String(text).split('\n').map((raw) => {
    if (!raw.startsWith('- [ ] ') || !raw.includes(`commit-ready/${name}.patch`)) return raw;
    hit = true;
    return `${raw.replace(/^- \[ \]/, '- [x]')} -- DONE ${now.toISOString().slice(0, 16)}: commit ${sha} by scripts/commit-ready.mjs (no AI)`;
  });
  return hit ? out.join('\n') : null;
}
/** What the data snapshot commits (tracked files only, plus new files in archive/knowledge-history/). */
export const SNAPSHOT_PATHS = ['data/', 'knowledge/STATUS.md', 'knowledge/QUESTIONS-FOR-OWNER.md', 'archive/knowledge-history/'];
/** Is a site data snapshot due? (pure) At most one per `hours`; only when tracked data files changed. */
export const snapshotDue = ({ changed = 0, lastAt = null, now = Date.now(), hours = 6 }) => changed > 0 && (lastAt == null || now - lastAt >= hours * 3600e3);

/** True for an inbox line that only asks to commit a saved patch: the script does it, never an AI session (pure). */
export const isPatchCommitLine = (text) => /\bTOOL FIX \(commit only\)/.test(String(text ?? '')) && /commit-ready\/[\w.-]+\.patch\b/.test(String(text ?? ''));

const git = (args, env = {}) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', env: { ...process.env, ...env }, stdio: ['ignore', 'pipe', 'pipe'] });
const tryGit = (args, env) => { try { git(args, env); return true; } catch { return false; } };

/** Another npm test (node --test) running now? (Windows: one PowerShell look; elsewhere: no.) */
function testRunning() {
  if (process.platform !== 'win32') return false;
  try {
    const out = execFileSync('powershell', ['-NoProfile', '-Command', "Get-CimInstance Win32_Process -Filter \"Name='node.exe'\" | ForEach-Object { $_.CommandLine }"], { encoding: 'utf8', timeout: 60000, windowsHide: true });
    return /--test\b/.test(out);
  } catch { return false; }
}

function main() {
  const dry = process.argv.includes('--dry');
  fs.mkdirSync(DIR, { recursive: true });
  const say = (s) => { console.log(s); if (!dry) fs.appendFileSync(STATUS, `${new Date().toISOString()} ${s}\n`); };
  if (!dry) {
    try { const l = JSON.parse(fs.readFileSync(LOCK, 'utf8')); if (Date.now() - Date.parse(l.at) < 40 * 60e3) { try { process.kill(l.pid, 0); console.log(`another run (pid ${l.pid}) works`); return; } catch { /* gone */ } } } catch { /* no lock */ }
    fs.writeFileSync(LOCK, JSON.stringify({ pid: process.pid, at: new Date().toISOString() }));
  }
  try {
    const idx = path.join(os.tmpdir(), `commit-ready-${process.pid}.idx`);
    const env = { GIT_INDEX_FILE: idx };
    // SITE DATA SNAPSHOT (owner 16 Dec 2026, point 1): changed TRACKED files under data/ (designs, lists, records) are
    // committed as they are, at most every 6 hours (no tool code: no test needed); new untracked files stay out
    try {
      // + the two note files and their archive (scripts/notes-archive.mjs moves old entries there at each sync)
      const changed = git(['diff', '--name-only', 'HEAD', '--', ...SNAPSHOT_PATHS]).split('\n').filter(Boolean);
      let lastAt = null; try { lastAt = Number(git(['log', '-1', '--format=%ct', '--grep=^Site data snapshot']).trim()) * 1000 || null; } catch { /* none */ }
      if (snapshotDue({ changed: changed.length, lastAt })) {
        if (dry) console.log(`would commit a site data snapshot of ${changed.length} file(s)`);
        else {
          fs.rmSync(idx, { force: true }); git(['read-tree', 'HEAD'], env); git(['add', '-u', '--', ...SNAPSHOT_PATHS], env); tryGit(['add', '--', 'archive/knowledge-history/'], env);
          const mf = path.join(os.tmpdir(), `commit-ready-${process.pid}-data.msg`);
          fs.writeFileSync(mf, `Site data snapshot (${changed.length} files)\n\n(committed by scripts/commit-ready.mjs, no AI)\n`);
          git(['commit', '-q', '-F', mf], env); for (const f of changed) tryGit(['reset', '-q', '--', f]);
          say(`site data snapshot committed (${changed.length} files)`);
        }
      }
    } catch (e) { say(`site data snapshot NOT committed: ${String(e.stderr || e.message).trim().slice(0, 200)}`); }
    const names = fs.readdirSync(DIR).filter((f) => f.endsWith('.patch')).map((f) => f.slice(0, -6)).sort();
    if (!names.length) { console.log('no patch waits'); return; }
    const fresh = () => { fs.rmSync(idx, { force: true }); git(['read-tree', 'HEAD'], env); };
    const done = (n, why) => { say(`${n}: ${why}`); if (dry) return; fs.mkdirSync(path.join(DIR, 'done'), { recursive: true }); for (const ext of ['.patch', '.msg']) { const f = path.join(DIR, n + ext); if (fs.existsSync(f)) fs.renameSync(f, path.join(DIR, 'done', n + ext)); } };
    const ready = [];
    for (const n of names) {
      const p = path.join(DIR, `${n}.patch`);
      fresh();
      if (tryGit(['apply', '--cached', '--check', '--unidiff-zero', p], env)) ready.push(n);
      else if (tryGit(['apply', '--cached', '--check', '--reverse', '--unidiff-zero', p], env)) done(n, 'already in HEAD (moved to done/)');
      else say(`${n}: does NOT apply to HEAD; waits for a chat (make the patch again from HEAD)`);
    }
    if (!ready.length) return;
    if (dry) { console.log(`would run npm test, then commit: ${ready.join(', ')}`); return; }
    if (testRunning()) { say('another npm test runs now: the next sync tries again'); return; }
    let ok = false;
    for (let t = 1; t <= 2 && !ok; t++) {
      // try 2 = one test file at a time (19 Dec 2026: with 6 page sessions on the PC, the parallel run timed out 6
      // real-Chrome tests on both tries; one at a time passed 2058 / 0 on the same code)
      const r = spawnSync(process.execPath, [path.join(ROOT, 'scripts', 'unit-tests.mjs'), ...(t === 2 ? ['--test-concurrency=1'] : [])], { cwd: ROOT, encoding: 'utf8', timeout: 30 * 60e3, windowsHide: true, maxBuffer: 1e9 });
      ok = r.status === 0;
      if (!ok) { const fails = [...String(r.stdout).matchAll(/^✖ (.+?) \(\d/gm)].map((m) => m[1]).slice(0, 5); say(`npm test try ${t} FAILED${fails.length ? `: ${fails.join(' | ')}` : ''}`); }
    }
    if (!ok) { say(`not committed (npm test red, likely other sessions' unfinished work): ${ready.join(', ')}; the next sync tries again`); return; }
    for (const n of ready) {
      const p = path.join(DIR, `${n}.patch`);
      const paths = patchPaths(fs.readFileSync(p, 'utf8'));
      const before = git(['rev-parse', 'HEAD']).trim();
      fresh();
      if (!tryGit(['apply', '--cached', '--unidiff-zero', p], env)) { say(`${n}: does not apply any more (HEAD moved); next sync`); continue; }
      let msg = ''; try { msg = fs.readFileSync(path.join(DIR, `${n}.msg`), 'utf8'); } catch { /* the name */ }
      const mf = path.join(os.tmpdir(), `commit-ready-${process.pid}.msg`); fs.writeFileSync(mf, commitMessage(n, msg));
      try { git(['commit', '-q', '-F', mf], env); } catch (e) { say(`${n}: commit REFUSED: ${String(e.stderr || e.message).trim().slice(0, 300)}`); continue; }
      const sha = git(['rev-parse', '--short', 'HEAD']).trim();
      // the real index: a path nobody else staged follows the new HEAD (else it would show the old text as staged)
      for (const f of paths) {
        let staged = ''; try { staged = git(['ls-files', '-s', '--', f]).split(/\s+/)[1] ?? ''; } catch { /* none */ }
        let old = ''; try { old = git(['rev-parse', `${before}:${f}`]).trim(); } catch { /* new file */ }
        if (!staged || staged === old) tryGit(['reset', '-q', '--', f]);
      }
      done(n, `committed ${sha}`);
      try { const t = closeLines(fs.readFileSync(INBOX, 'utf8'), n, sha); if (t != null) { fs.writeFileSync(`${INBOX}.tmp`, t); fs.renameSync(`${INBOX}.tmp`, INBOX); } } catch { /* no inbox */ }
    }
    fs.rmSync(idx, { force: true });
  } finally {
    if (!dry) fs.rmSync(LOCK, { force: true });
  }
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) main();
