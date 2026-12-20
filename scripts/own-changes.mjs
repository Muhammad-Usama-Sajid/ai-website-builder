// EVERY JOB SAVES ITS OWN TOOL CHANGES (owner 16 Dec 2026, "okay do that", point 1 of the reliable plan): on 16 Dec 163
// files were changed but not in git (20 of them tool code) from many sessions; nobody could commit, because npm test
// failed on each other's unfinished work. Now the worker, when a job ends, reads the job's record (its Edit / Write
// steps), keeps ONLY the parts of each changed file that this job wrote, and saves them as ONE patch in
// data/trello-sync/commit-ready/ (scripts/commit-ready.mjs commits it after npm test, no AI). A rule line the job added
// takes its rule-ledger entry along. Changes made by shell commands cannot be told apart: they stay and are listed.
//   node scripts/own-changes.mjs save <record.jsonl|log> <name>   (the worker does this at every job end)
//   node scripts/own-changes.mjs sweep [--dry]                     (ONCE: the leftovers of all sessions since 10 Dec)
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { execFileSync } from 'node:child_process';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const READY = path.join(ROOT, 'data', 'trello-sync', 'commit-ready');
const nl = (s) => String(s ?? '').replace(/\r\n/g, '\n');

/** The repository path of a file a session wrote, or null when it is outside the folder (pure). */
export function repoPath(file, root = ROOT) {
  const f = String(file ?? '').replace(/\\/g, '/'); const r = String(root).replace(/\\/g, '/').replace(/\/$/, '');
  const rel = f.toLowerCase().startsWith(`${r.toLowerCase()}/`) ? f.slice(r.length + 1) : /^[A-Za-z]:|^\//.test(f) ? null : f;
  return rel && !rel.startsWith('..') ? rel : null;
}
/** The file edits of a session record (stream-json log or chat transcript) (pure): [{ file, old, new, whole }]. */
export function editsOf(record, root = ROOT) {
  const out = [];
  for (const row of String(record).split('\n')) {
    if (!row.includes('"tool_use"')) continue;
    let e; try { e = JSON.parse(row); } catch { continue; }
    if (e.type !== 'assistant') continue;
    for (const c of e.message?.content ?? []) {
      if (c.type !== 'tool_use') continue;
      const i = c.input ?? {}; const file = repoPath(i.file_path, root); if (!file) continue;
      if (c.name === 'Edit') out.push({ file, old: nl(i.old_string), new: nl(i.new_string) });
      else if (c.name === 'MultiEdit') for (const x of i.edits ?? []) out.push({ file, old: nl(x.old_string), new: nl(x.new_string) });
      else if (c.name === 'Write') out.push({ file, whole: nl(i.content) });
    }
  }
  return out;
}
/** The hunks of `git diff -U0` for one file (pure): { head: [header lines], hunks: [{ text, added, removed }] }. */
export function hunksOf(diff) {
  const lines = nl(diff).split('\n'); const head = []; const hunks = []; let cur = null;
  for (const l of lines) {
    if (l.startsWith('@@')) { cur = { lines: [l], added: [], removed: [] }; hunks.push(cur); continue; }
    if (!cur) { if (l) head.push(l); continue; }
    if (l.startsWith('+')) cur.added.push(l.slice(1)); else if (l.startsWith('-')) cur.removed.push(l.slice(1));
    if (l || cur.lines.length) cur.lines.push(l);
  }
  for (const h of hunks) { while (h.lines.length && h.lines.at(-1) === '') h.lines.pop(); h.text = `${h.lines.join('\n')}\n`; }
  return { head, hunks };
}
/** Did this session write this hunk? (pure) Its added lines are inside one of its edits' new text (or a whole Write);
 *  a hunk that only removes lines: they are inside one of its edits' old text. */
export function ownHunk(h, edits) {
  const add = h.added.join('\n').trim(); const rem = h.removed.join('\n').trim();
  if (add) return edits.some((e) => (e.whole ?? e.new ?? '').includes(add));
  return !!rem && edits.some((e) => e.old != null && e.old.includes(rem) && !(e.new ?? '').includes(rem));
}

const git = (args, opt = {}) => execFileSync('git', args, { cwd: ROOT, encoding: 'utf8', maxBuffer: 1e9, stdio: ['ignore', 'pipe', 'pipe'], ...opt });
const tracked = (f) => { try { git(['ls-files', '--error-unmatch', '--', f]); return true; } catch { return false; } };
const ignored = (f) => { try { git(['check-ignore', '-q', '--', f]); return true; } catch { return false; } };
const isData = (f) => f.startsWith('data/') || f.startsWith('.scratch/');

/** HEAD's text with only the given -U0 hunks applied (pure; the hunks count lines of HEAD). */
export function applyHunks(headText, hunks, { eofNewline = null } = {}) {
  const t = nl(headText); const end = t.endsWith('\n'); const ls = (end ? t.slice(0, -1) : t).split('\n');
  if (t === '') ls.length = 0;
  const parsed = hunks.map((h) => { const m = /^@@ -(\d+)(?:,(\d+))? /.exec(h.lines[0]); return { a: +m[1], b: m[2] == null ? 1 : +m[2], add: h.added }; });
  for (const p of parsed.sort((x, y) => y.a - x.a)) ls.splice(p.b === 0 ? p.a : p.a - 1, p.b, ...p.add);
  return `${ls.join('\n')}${(eofNewline ?? end) && ls.length ? '\n' : ''}`;
}
/** A patch with 3 lines of context from HEAD (git refuses it instead of placing it wrong when the file moved). */
function contextPatch(file, headText, newText) {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'own-'));
  const a = path.join(dir, 'a'); const b = path.join(dir, 'b'); fs.writeFileSync(a, headText); fs.writeFileSync(b, newText);
  let d = ''; try { git(['diff', '--no-index', '-U3', a, b]); } catch (e) { d = String(e.stdout ?? ''); }
  fs.rmSync(dir, { recursive: true, force: true });
  const at = d.indexOf('\n@@'); if (at < 0) return '';
  return `diff --git a/${file} b/${file}\n--- a/${file}\n+++ b/${file}\n${nl(d.slice(at + 1))}`;
}

/** A new file as a patch (pure). */
export function newFilePatch(file, content) {
  const t = nl(content); const ls = t.endsWith('\n') ? t.slice(0, -1).split('\n') : t.split('\n');
  return `diff --git a/${file} b/${file}\nnew file mode 100644\n--- /dev/null\n+++ b/${file}\n@@ -0,0 +1,${ls.length} @@\n${ls.map((l) => `+${l}`).join('\n')}\n${t.endsWith('\n') ? '' : '\\ No newline at end of file\n'}`;
}

/** The patch of a session's own changes against HEAD (+ the ledger entries of its rule lines), and what was left. */
export async function ownPatch(edits) {
  const files = [...new Set(edits.map((e) => e.file))].filter((f) => !isData(f) && fs.existsSync(path.join(ROOT, f)));
  const parts = []; const left = []; const ruleLines = {};
  for (const f of files) {
    const mine = edits.filter((e) => e.file === f);
    if (!tracked(f)) {
      if (ignored(f)) continue;
      if (mine.some((e) => e.whole != null)) parts.push(newFilePatch(f, fs.readFileSync(path.join(ROOT, f), 'utf8'))); else left.push(`${f} (new file, not written whole by this job)`);
      continue;
    }
    const d = hunksOf(git(['diff', '-U0', 'HEAD', '--', f]));
    if (!d.hunks.length) continue;
    const own = d.hunks.filter((h) => ownHunk(h, mine));
    if (own.length < d.hunks.length) left.push(`${f}: ${d.hunks.length - own.length} of ${d.hunks.length} change(s) not this job's`);
    if (!own.length) continue;
    const headText = nl(git(['show', `HEAD:${f}`]));
    const eof = own.some((h) => h.lines.some((l) => l.startsWith('\\'))) ? nl(fs.readFileSync(path.join(ROOT, f), 'utf8')).endsWith('\n') : null;
    parts.push(contextPatch(f, headText, applyHunks(headText, own, { eofNewline: eof })));
    if (/\.md$/.test(f)) ruleLines[f] = own.flatMap((h) => h.added);
  }
  // a rule line this job added takes its rule-ledger entry along (else HEAD would hold an unmarked rule)
  const { unitId, LEDGER } = await import('./rule-ledger.mjs');
  if (Object.keys(ruleLines).length && !edits.some((e) => e.file === 'knowledge/rule-ledger.json')) {
    let headL = {}; try { headL = JSON.parse(git(['show', 'HEAD:knowledge/rule-ledger.json'])); } catch { /* none */ }
    let wt = {}; let raw = ''; try { raw = fs.readFileSync(LEDGER, 'utf8'); wt = JSON.parse(raw); } catch { /* none */ }
    let added = 0;
    for (const [f, ls] of Object.entries(ruleLines)) for (const l of ls) {
      const k = unitId(l); if (wt[f]?.[k] && !headL[f]?.[k]) { (headL[f] ??= {})[k] = wt[f][k]; added++; }
    }
    if (added) {
      parts.push(contextPatch('knowledge/rule-ledger.json', nl(git(['show', 'HEAD:knowledge/rule-ledger.json'])), JSON.stringify(headL, null, /\n( +)"/.exec(raw)?.[1].length ?? 1) + (raw.endsWith('\n') ? '\n' : '')));
    }
  }
  return { patch: parts.join(''), left };
}

/** Checks a patch applies to HEAD (temporary index). */
export function appliesToHead(patchFile) {
  const idx = path.join(os.tmpdir(), `own-${process.pid}-${Date.now()}.idx`);
  try { git(['read-tree', 'HEAD'], { env: { ...process.env, GIT_INDEX_FILE: idx } }); git(['apply', '--cached', '--check', patchFile], { env: { ...process.env, GIT_INDEX_FILE: idx } }); return true; } catch { return false; } finally { fs.rmSync(idx, { force: true }); }
}

/** Saves a session's own changes as commit-ready/<name>.patch + .msg. -> { saved, left, why } */
export async function saveOwn(recordText, name, { msg = '' } = {}) {
  const edits = editsOf(recordText);
  if (!edits.length) return { saved: false, left: [], why: 'no file edits' };
  const { patch, left } = await ownPatch(edits);
  if (!patch) return { saved: false, left, why: 'nothing of this job is still uncommitted' };
  fs.mkdirSync(READY, { recursive: true });
  const pf = path.join(READY, `${name}.patch`);
  fs.writeFileSync(pf, patch);
  if (!appliesToHead(pf)) { fs.renameSync(pf, path.join(READY, `${name}.patch.not-applying`)); return { saved: false, left, why: 'its patch does not apply to HEAD (kept as .patch.not-applying for a look)' }; }
  fs.writeFileSync(path.join(READY, `${name}.msg`), `${String(msg || `Tool changes of job ${name}`).slice(0, 200)}\n\n(saved by the worker at the job's end: only this job's own changes)\n`);
  return { saved: true, left, why: '' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, a, b] = process.argv.slice(2);
  if (cmd === 'save' && a && b) {
    const r = await saveOwn(fs.readFileSync(a, 'utf8'), b);
    console.log(r.saved ? `saved commit-ready/${b}.patch` : `not saved: ${r.why}`); for (const l of r.left) console.log(`  left: ${l}`);
  } else if (cmd === 'sweep') {
    // ONCE (16 Dec 2026): every worker log and chat record since 10 Dec, oldest first; a record changed in the last 30 min
    // belongs to a running session and is skipped
    const dry = process.argv.includes('--dry');
    const logs = path.join(ROOT, 'data', 'trello-sync', 'auto-work');
    const chats = path.join(os.homedir(), '.claude', 'projects', 'd--sqsp-builder');
    const recs = [
      ...fs.readdirSync(logs).filter((f) => /^2026-12-(1\d|2\d)-.*\.log$/.test(f)).map((f) => path.join(logs, f)),
      ...(fs.existsSync(chats) ? fs.readdirSync(chats).filter((f) => f.endsWith('.jsonl')).map((f) => path.join(chats, f)) : []),
    ].map((f) => ({ f, t: fs.statSync(f).mtimeMs })).filter((x) => x.t > Date.parse('2026-12-10') && Date.now() - x.t > 30 * 60e3).sort((x, y) => x.t - y.t);
    let n = 0; const seen = new Set(); // a worker job is recorded twice (its log and its chat record): one patch
    for (const { f } of recs) {
      const edits = editsOf(fs.readFileSync(f, 'utf8'));
      if (!edits.length) continue;
      { const { patch } = await ownPatch(edits); if (!patch || seen.has(patch)) continue; seen.add(patch); }
      const name = `sweep-${path.basename(f).replace(/\.(log|jsonl)$/, '').slice(0, 40)}`;
      if (dry) { const { patch, left } = await ownPatch(edits); if (patch) { n++; console.log(`${name}: ${patch.split('\ndiff --git').length} file(s)`); } for (const l of left) console.log(`  left: ${l}`); continue; }
      const r = await saveOwn(fs.readFileSync(f, 'utf8'), name, { msg: `Leftover tool changes of ${path.basename(f)} (sorted out 16 Dec 2026)` });
      if (r.saved) { n++; console.log(`saved ${name}`); } else if (r.why !== 'nothing of this job is still uncommitted' && r.why !== 'no file edits') console.log(`${name}: ${r.why}`);
    }
    console.log(`${n} patch(es)${dry ? ' would be saved' : ' saved'}; scripts/commit-ready.mjs commits them`);
  } else { console.log('node scripts/own-changes.mjs save <record> <name> | sweep [--dry]'); process.exitCode = 2; }
}
