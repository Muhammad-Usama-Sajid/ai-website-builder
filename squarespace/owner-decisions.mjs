// OWNER DECISIONS (owner, 8 Dec 2026, order f): "every job reads the client's OWNER-DECISIONS.md and
// OWNER-PERMISSIONS.md and never asks again about a decided point."
//
// The client's decisions: data/clients/<id>/design/OWNER-DECISIONS.md (the one file new decisions go to), plus the
// older decision files a client may have (design/owner-section-decisions.md, design/owner-decisions-<date>.md,
// design/owner-chat-approvals-<date>.md). One decision = one numbered point, one bullet or one table row.
// The owner's standing permissions: knowledge/OWNER-PERMISSIONS.md (squarespace/owner-permissions.mjs).
//
//   node squarespace/owner-decisions.mjs show <clientId>                 every decision + the allowed CSS kinds
//   node squarespace/owner-decisions.mjs check <clientId> "<question>"   exit 2 + the decision when it is decided
//   node squarespace/owner-decisions.mjs add <clientId> "<point>" "<his words, date>"   records a new decision
//
// scripts/card-comment.mjs refuses a "QUESTION ..." on a decided point (--new: the chat says the point is new).
import fs from 'node:fs';
import path from 'node:path';
import { readPermissions } from './owner-permissions.mjs';

export const DECISIONS_NAME = 'OWNER-DECISIONS.md';
const OLDER = [/^owner-section-decisions\.md$/i, /^owner-decisions-[\w-]+\.md$/i, /^owner-chat-approvals-[\w-]+\.md$/i];

/** The client's decision files, the canonical one first (only those that exist). */
export function decisionFiles(clientDir) {
  const dir = path.join(clientDir, 'design');
  let names = [];
  try { names = fs.readdirSync(dir); } catch { return []; }
  const main = names.filter((n) => n === DECISIONS_NAME);
  const older = names.filter((n) => OLDER.some((rx) => rx.test(n))).sort();
  return [...main, ...older].map((n) => path.join(dir, n));
}

/** The decisions of one file's text (pure): numbered points, bullets and table rows, each with its lines joined. */
export function parseDecisions(md) {
  const out = [];
  let cur = null;
  const close = () => { if (cur) { const text = cur.join(' ').replace(/\s+/g, ' ').trim(); if (text) out.push(text); } cur = null; };
  for (const line of String(md ?? '').split(/\r?\n/)) {
    const row = /^\s*\|(.*)\|\s*$/.exec(line);
    if (row) {
      close();
      const cells = row[1].split('|').map((c) => c.trim());
      if (cells.every((c) => /^:?-{2,}:?$/.test(c) || !c)) continue;
      const header = /^(page|section|decision|point|what)\b/i.test(cells[0]) && cells.some((c) => /^decision/i.test(c));
      if (!header) out.push(cells.filter(Boolean).join(' | '));
      continue;
    }
    const item = /^\s*(?:\d+[.)]|[-*])\s+(.*)$/.exec(line);
    if (item) { close(); cur = [item[1]]; continue; }
    if (cur && /^\s+\S/.test(line)) { cur.push(line.trim()); continue; }
    close();
  }
  close();
  return out;
}

/** Every decision of the client: [{ file, n, text }]. */
export function readDecisions(clientDir) {
  const out = [];
  for (const file of decisionFiles(clientDir)) {
    let md = ''; try { md = fs.readFileSync(file, 'utf8'); } catch { continue; }
    parseDecisions(md).forEach((text, i) => out.push({ file, n: i + 1, text }));
  }
  return out;
}

// Words that say nothing about WHICH point a question is about.
const STOP = new Set(('the and for with that this these those from into onto over under then than they them their there '
  + 'here what which when where while should could would will shall must may might can not no yes all any each every '
  + 'some other another more most less very just only also both same such like about above below after before again '
  + 'question questions answer answers owner owners default please ok page pages section sections site sites client clients '
  + 'design designs approved approve approval tool chat chats make made use used using need needs want wants does done '
  + 'have has had been being is are was were its it our your you his her him she he we us way ways thing things one two '
  + 'kind kinds part parts now new old still keep keeps get gets set sets add adds added stay stays go goes').split(/\s+/));

/** The key words of a text (pure): lower case, 4+ letters, no stop words, a plural "s" removed. */
export function keyWords(text) {
  const words = String(text ?? '').toLowerCase().replace(/[^a-z0-9\s-]+/g, ' ').split(/[\s-]+/);
  const out = new Set();
  for (let w of words) {
    if (w.length < 4 || STOP.has(w)) continue;
    if (w.length > 4 && w.endsWith('s') && !w.endsWith('ss')) w = w.slice(0, -1);
    if (!STOP.has(w)) out.add(w);
  }
  return out;
}

/** The decisions a question is about (pure): 3+ shared key words, or 2+ that are at least half of the question's. */
export function decidedFor(decisions, question) {
  const q = keyWords(question);
  if (!q.size) return [];
  const hits = [];
  for (const d of decisions) {
    const k = keyWords(d.text);
    const shared = [...q].filter((w) => k.has(w));
    if (shared.length >= 3 || (shared.length >= 2 && shared.length / q.size >= 0.5)) hits.push({ ...d, shared });
  }
  return hits.sort((a, b) => b.shared.length - a.shared.length);
}

/** An "OK CSS ..." question about a CSS kind the owner already allows (pure; perms = parsePermissions shape). */
export function permittedCssFor(question, perms = readPermissions()) {
  const s = String(question ?? '').toLowerCase();
  if (!/\bcss\b/.test(s)) return [];
  return (perms.css ?? []).filter((p) => [p.kind.toLowerCase(), ...p.words].some((w) => w && new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(s)));
}

/** Is this question decided already? { decided, hits, permitted } (clientDir: data/clients/<id>). */
export function checkQuestion(clientDir, question, perms = readPermissions()) {
  const hits = decidedFor(readDecisions(clientDir), question);
  const permitted = permittedCssFor(question, perms);
  return { decided: hits.length > 0 || permitted.length > 0, hits, permitted };
}

/** The refusal text for a decided question (pure). */
export function decidedText({ hits, permitted }, clientDir = '') {
  const lines = ['ALREADY DECIDED: do not ask again; follow the decision.'];
  for (const h of hits.slice(0, 5)) lines.push(`- ${clientDir ? path.relative(clientDir, h.file) : path.basename(h.file)} #${h.n}: ${h.text.slice(0, 300)}`);
  for (const p of permitted) lines.push(`- knowledge/OWNER-PERMISSIONS.md: CSS kind "${p.kind}" is allowed without an OK (heading words: ${p.words.join(', ')})`);
  lines.push('If the point is truly new (another page or another kind), say why in the question and post it with --new.');
  return lines.join('\n');
}

/** Adds one decision to design/OWNER-DECISIONS.md (creates the file). Returns the file. */
export function addDecision(clientDir, point, words, at = new Date().toISOString()) {
  if (!String(point ?? '').trim() || !String(words ?? '').trim()) throw new Error('a decision needs its point and the owner\'s words');
  const dir = path.join(clientDir, 'design');
  const file = path.join(dir, DECISIONS_NAME);
  fs.mkdirSync(dir, { recursive: true });
  if (!fs.existsSync(file)) {
    const older = decisionFiles(clientDir).filter((f) => path.basename(f) !== DECISIONS_NAME).map((f) => path.basename(f));
    fs.writeFileSync(file, '# The owner\'s decisions for this client\n\n'
      + 'Every job reads this file (node squarespace/owner-decisions.mjs show <id>) and never asks again about a point here.\n'
      + 'One point per line, with his words and the date.'
      + (older.length ? ` Older decisions stay in ${older.join(', ')} (read too).` : '') + '\n\n');
  }
  fs.appendFileSync(file, `- ${String(point).trim().replace(/\s+/g, ' ')}: "${String(words).trim().replace(/\s+/g, ' ')}" (recorded ${at.slice(0, 10)})\n`);
  return file;
}

// --- CLI ---
const isMain = process.argv[1] && path.resolve(process.argv[1]) === path.resolve(new URL(import.meta.url).pathname.replace(/^\/(\w:)/, '$1'));
if (isMain) {
  const { CLIENTS } = await import('../server/util.js');
  const [cmd, id, a, b] = process.argv.slice(2);
  if (!cmd || !id) { console.log('usage: owner-decisions.mjs show|check|add <clientId> ["<question>" | "<point>" "<his words>"]'); process.exit(1); }
  const clientDir = path.join(CLIENTS, id);
  if (cmd === 'show') {
    const files = decisionFiles(clientDir);
    console.log(files.length ? `decision files: ${files.map((f) => path.relative(clientDir, f)).join(', ')}` : `no decisions yet (data/clients/${id}/design/${DECISIONS_NAME})`);
    for (const d of readDecisions(clientDir)) console.log(`- ${path.basename(d.file)} #${d.n}: ${d.text}`);
    console.log('\nCSS kinds allowed without an OK (knowledge/OWNER-PERMISSIONS.md):');
    for (const p of readPermissions().css) console.log(`- ${p.kind}`);
  } else if (cmd === 'check') {
    if (!a) throw new Error('usage: owner-decisions.mjs check <clientId> "<question>"');
    const r = checkQuestion(clientDir, a);
    if (r.decided) { console.log(decidedText(r, clientDir)); process.exit(2); }
    console.log('not decided yet: the question may be asked (questions about the tool go on our own card, never the client\'s)');
  } else if (cmd === 'add') {
    console.log(`recorded in ${addDecision(clientDir, a, b)}`);
  } else { console.log(`unknown command ${cmd}`); process.exit(1); }
}
