// CLIENT PHOTOS NOT USED (owner 8 Dec 2026, every site): during the build, every client photo that is NOT put on the
// site is logged with the page and section it was meant for and the reason (a woman in it, nudity / too much skin, too
// small or blurry, ...). The partner's delivery message always lists them, with a note that the client can add them
// herself; scripts/deliver-site.mjs REFUSES when the log is missing (write `none` when every photo is used) or when a
// logged photo is missing from the message.
//   node scripts/photo-skips.mjs add <clientId> <photo file> --page <page> --section "<section>" --reason "<reason>"
//   node scripts/photo-skips.mjs none <clientId>      every client photo is used (the log exists, empty)
//   node scripts/photo-skips.mjs list <clientId>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const skipsFile = (client, root = ROOT) => path.join(root, 'data', 'clients', client, 'photos-skipped.json');

/** The log, or null when it was never written. */
export function readSkips(client, { file = skipsFile(client) } = {}) {
  if (!fs.existsSync(file)) return null;
  return JSON.parse(fs.readFileSync(file, 'utf8')).skipped ?? [];
}

export function addSkip(client, { photo, page, section, reason }, { file = skipsFile(client), now = new Date() } = {}) {
  for (const [k, v] of Object.entries({ photo, page, section, reason })) if (!String(v ?? '').trim()) throw new Error(`photo-skips add: the ${k} is missing`);
  const list = readSkips(client, { file }) ?? [];
  const name = path.basename(String(photo));
  const entry = { photo: name, page, section, reason, at: now.toISOString() };
  const i = list.findIndex((x) => x.photo === name);
  if (i >= 0) list[i] = entry; else list.push(entry);
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ skipped: list }, null, 1));
  return list;
}

export function noSkips(client, { file = skipsFile(client) } = {}) {
  const list = readSkips(client, { file }) ?? [];
  fs.mkdirSync(path.dirname(file), { recursive: true });
  fs.writeFileSync(file, JSON.stringify({ skipped: list }, null, 1));
  return list;
}

/** The paragraph for the partner's message ('' when no photo was skipped). */
export function skipsParagraph(list) {
  if (!list?.length) return '';
  const lines = list.map((x) => `- ${x.photo} (${x.page}, ${x.section}): ${x.reason}`);
  return `Client photos not used on the site:\n${lines.join('\n')}\nThe client can add any of these photos in the Squarespace editor at any time, wherever they like.`;
}

/** The logged photos the message does not name (the delivery check fails on any). */
export const missingSkips = (message, list) => (list ?? []).filter((x) => !String(message).includes(x.photo));

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, client, photo] = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && !all[i - 1]?.startsWith('--'));
  const opt = (k) => { const i = process.argv.indexOf(k); return i > 0 ? process.argv[i + 1] : undefined; };
  if (!client || !['add', 'none', 'list'].includes(cmd)) {
    console.log('usage: node scripts/photo-skips.mjs add <clientId> <photo> --page <page> --section "<section>" --reason "<reason>" | none <clientId> | list <clientId>');
    process.exit(2);
  }
  if (cmd === 'add') addSkip(client, { photo, page: opt('--page'), section: opt('--section'), reason: opt('--reason') });
  if (cmd === 'none') noSkips(client);
  const list = readSkips(client);
  console.log(list == null ? 'no photo log yet' : list.length ? skipsParagraph(list) : 'photo log: every client photo is used');
}
