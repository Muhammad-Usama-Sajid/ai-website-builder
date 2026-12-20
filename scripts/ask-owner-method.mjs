// ASK THE OWNER FOR HIS METHOD (owner, 9 Dec 2026, new habit: "if the tool can't find how to build a section after the
// playbook, it asks the owner for his method (one short question with a picture) and saves the answer as an owner
// method"). Before asking: knowledge/NATIVE-PLAYBOOK.md (native settings + "Owner methods") and knowledge/LOOK-KIT.md.
// Never "impossible": Transforms (Scale, Opacity, Offset) and block alignment are normal tools; try variants by an
// eye-check first (owner 9 Dec 2026). Only then ask.
//   node scripts/ask-owner-method.mjs ask <clientId> <page> <section n> "<one short question>" <picture.jpg>
//       -> ONE board comment "QUESTION (owner method) ..." on that client's card (that client chat's question) with the
//          picture attached to the card; the open question in data/clients/<id>/design/method-questions.json
//   node scripts/ask-owner-method.mjs answer <clientId> <page> <section n> "<his words>" --name "<method>" --problem "<what it solves>"
//       -> saved as an OWNER METHOD row in knowledge/NATIVE-PLAYBOOK.md (every later page and site uses it) and the
//          question marked answered
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PLAYBOOK = path.join(ROOT, 'knowledge', 'NATIVE-PLAYBOOK.md');
export const METHODS_HEADING = '## Owner methods';
const readJson = (f, d) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const clean = (s) => String(s ?? '').replace(/\s+/g, ' ').replace(/\|/g, '/').trim();
const IMAGE = { '.jpg': 'image/jpeg', '.jpeg': 'image/jpeg', '.png': 'image/png', '.webp': 'image/webp' };

/** The one short question (pure). Refuses a long question or one without a picture. */
export function methodQuestion({ page, section, question, picture }) {
  const q = clean(question);
  if (!q) throw new Error('no question');
  if (q.length > 280) throw new Error(`the question is ${q.length} characters: ONE short question (at most 280)`);
  if (!picture) throw new Error('a picture of the section is needed (the approved design and/or the built page)');
  return `QUESTION (owner method) ${page} section ${section}: ${q} (picture: ${path.basename(picture)}; the playbook has no method for it. Your answer is saved as an owner method for every site.)`;
}
/** The OWNER METHOD row (pure): | method | problem it solves | his method (his words) | where it came from | */
export function ownerMethodRow({ name, problem, words, client, page, section, at = new Date() }) {
  if (!clean(name) || !clean(problem) || !clean(words)) throw new Error('an owner method needs --name, --problem and his words');
  return `| ${clean(name)} | ${clean(problem)} | ${clean(words)} | owner ${String(at.toISOString?.() ?? at).slice(0, 10)}, ${client} ${page} s${section} |`;
}
/** The playbook text with the row added under "## Owner methods" (pure; the section is made when missing). */
export function addOwnerMethod(md, row) {
  const text = String(md);
  if (text.includes(row)) return text;
  const at = text.indexOf(METHODS_HEADING);
  if (at < 0) return `${text.replace(/\s*$/, '')}\n\n${METHODS_HEADING}\n\n| Method | Problem it solves | The owner's method | From |\n|---|---|---|---|\n${row}\n`;
  // after the last table row of that section
  const next = text.indexOf('\n## ', at + METHODS_HEADING.length);
  const end = next < 0 ? text.length : next;
  const part = text.slice(at, end).replace(/\s*$/, '');
  return `${text.slice(0, at)}${part}\n${row}\n${next < 0 ? '' : `\n${text.slice(next + 1)}`}`;
}

export function ask({ client, page, section, question, picture, data = path.join(ROOT, 'data') }) {
  const text = methodQuestion({ page, section, question, picture });
  if (!fs.existsSync(picture)) throw new Error(`no picture at ${picture}`);
  const dir = path.join(data, 'clients', client);
  const jobFile = path.join(dir, 'job.json');
  const job = JSON.parse(fs.readFileSync(jobFile, 'utf8'));
  const at = new Date().toISOString(); const id = `${Date.now().toString(36)}${Math.random().toString(36).slice(2, 7)}`;
  const name = path.basename(picture).replace(/[^\w.-]+/g, '-'); const stored = `${id}-${name}`;
  fs.mkdirSync(path.join(dir, 'files'), { recursive: true }); fs.copyFileSync(picture, path.join(dir, 'files', stored));
  job.attachments = [...(job.attachments ?? []), { id, kind: 'file', name, type: IMAGE[path.extname(name).toLowerCase()] ?? 'application/octet-stream', size: fs.statSync(picture).size, stored, addedAt: at }];
  job.comments = [...(job.comments ?? []), { id: `${id}q`, at, text }];
  job.updatedAt = at;
  fs.writeFileSync(`${jobFile}.tmp`, JSON.stringify(job, null, 2)); fs.renameSync(`${jobFile}.tmp`, jobFile);
  const qf = path.join(dir, 'design', 'method-questions.json');
  fs.mkdirSync(path.dirname(qf), { recursive: true });
  fs.writeFileSync(qf, `${JSON.stringify([...readJson(qf, []), { page, section: String(section), question: clean(question), picture: stored, at, answered: false }], null, 1)}\n`);
  return { text, attachment: stored };
}

export function answer({ client, page, section, words, name, problem, data = path.join(ROOT, 'data'), playbook = PLAYBOOK }) {
  const row = ownerMethodRow({ name, problem, words, client, page, section });
  fs.writeFileSync(playbook, addOwnerMethod(fs.readFileSync(playbook, 'utf8'), row));
  const qf = path.join(data, 'clients', client, 'design', 'method-questions.json');
  const qs = readJson(qf, []);
  if (qs.length) fs.writeFileSync(qf, `${JSON.stringify(qs.map((q) => (q.page === page && q.section === String(section) && !q.answered ? { ...q, answered: true, answer: clean(words), method: clean(name) } : q)), null, 1)}\n`);
  return row;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const a = process.argv.slice(2);
  const opt = (k) => (a.includes(k) ? a[a.indexOf(k) + 1] : null);
  const pos = a.filter((x, i) => !x.startsWith('--') && !['--name', '--problem'].includes(a[i - 1]));
  try {
    if (pos[0] === 'ask') { const r = ask({ client: pos[1], page: pos[2], section: pos[3], question: pos[4], picture: pos[5] }); console.log(`asked on the card: ${r.text}`); }
    else if (pos[0] === 'answer') console.log(`saved as an owner method in knowledge/NATIVE-PLAYBOOK.md:\n${answer({ client: pos[1], page: pos[2], section: pos[3], words: pos[4], name: opt('--name'), problem: opt('--problem') })}`);
    else { console.log('usage: ask <clientId> <page> <section> "<question>" <picture> | answer <clientId> <page> <section> "<his words>" --name "<method>" --problem "<what it solves>"'); process.exitCode = 2; }
  } catch (e) { console.error(e.message); process.exitCode = 1; }
}
