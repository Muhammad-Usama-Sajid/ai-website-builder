// Trello REST helper (owner, 28 Nov 2026: orders and revisions come from the partner's Trello board).
// Key + token in data/secrets/trello.json (account icynexis_technologies, app "CLD"). No AI is used here.
//   node scripts/trello.mjs comment <cardShortLink> "text"
//   node scripts/trello.mjs move <cardShortLink> "<list name>"
//   node scripts/trello.mjs card <cardShortLink>
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { assertNoBanned } from '../squarespace/hard-rules.mjs';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const SECRET = path.join(ROOT, 'data', 'secrets', 'trello.json');

function auth() {
  const s = JSON.parse(fs.readFileSync(SECRET, 'utf8'));
  return `key=${encodeURIComponent(s.key)}&token=${encodeURIComponent(s.token)}`;
}

export async function api(method, route, params = {}) {
  const qs = new URLSearchParams(params).toString();
  const url = `https://api.trello.com/1/${route}?${qs ? `${qs}&` : ''}${auth()}`;
  for (let attempt = 1; ; attempt += 1) {
    const r = await fetch(url, { method });
    if (r.status === 429 && attempt < 4) { await new Promise((ok) => setTimeout(ok, 2000 * attempt)); continue; }
    if (!r.ok) throw new Error(`Trello ${method} ${route}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
    return r.json();
  }
}

export const get = (route, params) => api('GET', route, params);

export async function comment(card, text) {
  assertNoBanned(text, 'the Trello comment'); // W6 hard rule: never the banned name on Trello
  return api('POST', `cards/${card}/actions/comments`, { text });
}

export async function moveToList(card, listName) {
  const c = await get(`cards/${card}`, { fields: 'idBoard,idList' });
  const lists = await get(`boards/${c.idBoard}/lists`, { filter: 'open', fields: 'name' });
  const want = listName.trim().toLowerCase();
  const list = lists.find((l) => l.name.trim().toLowerCase() === want);
  if (!list) throw new Error(`no list "${listName}" on the card's board (lists: ${lists.map((l) => l.name).join(', ')})`);
  if (list.id === c.idList) return { moved: false, list: list.name };
  await api('PUT', `cards/${card}`, { idList: list.id, pos: 'top' });
  return { moved: true, list: list.name };
}

// A FILE ON A CARD (1 Dec 2026: the delivery videos; before, the message said "attached" but nothing was attached).
// Trello takes up to 10 MB per file on a free Workspace (250 MB on paid ones): the caller tries smaller copies.
export async function attachFile(card, file, name = path.basename(file)) {
  const form = new FormData();
  form.append('file', new Blob([fs.readFileSync(file)]), name);
  form.append('name', name);
  const r = await fetch(`https://api.trello.com/1/cards/${card}/attachments?${auth()}`, { method: 'POST', body: form });
  if (!r.ok) throw new Error(`Trello attach ${name}: HTTP ${r.status} ${(await r.text()).slice(0, 200)}`);
  return r.json();
}

/** The video files to attach, best first per device: the good copy, then the smaller -web copy (record-site.mjs). */
export function videoCandidates(dir, name, exists = fs.existsSync) {
  return ['desktop', 'phone'].map((device) => [`${name}-${device}.mp4`, `${name}-${device}-web.mp4`]
    .map((f) => path.join(dir, f)).filter((f) => exists(f)));
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, card, text] = process.argv.slice(2);
  if (cmd === 'comment') { await comment(card, text); console.log(`comment added to Trello card ${card}`); }
  else if (cmd === 'move') console.log(JSON.stringify(await moveToList(card, text)));
  else if (cmd === 'card') console.log(JSON.stringify(await get(`cards/${card}`, { fields: 'name,idList,due,desc' }), null, 1));
  else throw new Error('usage: trello.mjs comment|move|card <cardShortLink> [text|list]');
}
