// A PAGE CLAIM ACROSS CHATS (tool faults inbox, 10 Dec 2026: two chats saved the same Stacy page within seconds; the
// second stopped only because the block was already gone). Before a page save (quick.mjs --write, build-from-layout.mjs)
// the chat claims the page; another chat's save of the same page is refused while the claim is younger than CLAIM_TTL_MS.
// The chat = SQSP_CHAT, else Claude Code's session id (one per chat), else the parent process. The same chat may save
// again at once (its claim is renewed). Files: data/claims/<host>/<page>.json { by, what, at }.
//   node squarespace/page-claim.mjs show <siteUrl> <page>       who holds the page
//   node squarespace/page-claim.mjs release <siteUrl> <page>    give it free (only the chat that holds it, or after the time)
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';

export const CLAIM_TTL_MS = 15 * 60 * 1000;
/** Who this chat is (the same value for every command of one chat). */
export const chatId = (env = process.env) => env.SQSP_CHAT || env.CLAUDE_CODE_SESSION_ID || `process-${process.ppid}`;
/**
 * ONE RUN = ONE CHAT (13 Dec 2026: the worker's own quick full test failed twice with "PAGE CLAIMED ... by another
 * chat (build-from-layout zz-full-test, 34 s ago; chat process-)": run outside a Claude chat, the build claimed the page
 * as process-<its parent> and its save queue, a child further down, as process-<another parent>, so the run blocked
 * itself). A run started outside a chat names itself once; every child process inherits the name. -> the id.
 */
export function nameThisRun(prefix = 'run', env = process.env) {
  if (!env.SQSP_CHAT && !env.CLAUDE_CODE_SESSION_ID) env.SQSP_CHAT = `${prefix}-${process.pid}`;
  return chatId(env);
}
const hostOf = (siteUrl) => { try { return new URL(siteUrl).host.replace(/^www\./, ''); } catch { return String(siteUrl).replace(/[^\w.-]+/g, '_'); } };
export const claimFile = (siteUrl, page, dir = path.join(DATA, 'claims')) => path.join(dir, hostOf(siteUrl), `${String(page).replace(/[^\w.-]+/g, '_')}.json`);

/** The live claim of a page by ANOTHER chat (null = free or this chat's own). */
export function otherClaim(siteUrl, page, { by = chatId(), now = Date.now(), dir, ttlMs = CLAIM_TTL_MS } = {}) {
  let c = null; try { c = JSON.parse(fs.readFileSync(claimFile(siteUrl, page, dir), 'utf8')); } catch { return null; }
  if (!c || c.by === by || !(now - Date.parse(c.at) < ttlMs)) return null;
  return c;
}

/** Claims the page for this chat, or throws when another chat holds it. -> the claim. */
export function claimPage(siteUrl, page, { by = chatId(), what = 'a save', now = Date.now(), dir, ttlMs = CLAIM_TTL_MS } = {}) {
  const o = otherClaim(siteUrl, page, { by, now, dir, ttlMs });
  if (o) {
    const age = Math.round((now - Date.parse(o.at)) / 1000); const free = new Date(Date.parse(o.at) + ttlMs).toISOString().slice(11, 16);
    throw new Error(`PAGE CLAIMED: /${page} on ${hostOf(siteUrl)} is being changed by another chat (${o.what}, ${age} s ago; chat ${String(o.by).slice(0, 8)}). Nothing saved. Wait until ${free} UTC or ask that chat; it releases with: node squarespace/page-claim.mjs release ${siteUrl} ${page}`);
  }
  const c = { by, what, at: new Date(now).toISOString() };
  const f = claimFile(siteUrl, page, dir); fs.mkdirSync(path.dirname(f), { recursive: true }); fs.writeFileSync(f, `${JSON.stringify(c)}\n`);
  return c;
}

/** Gives the page free (this chat's claim, or one past its time). -> true when a claim was removed. */
export function releasePage(siteUrl, page, { by = chatId(), now = Date.now(), dir, ttlMs = CLAIM_TTL_MS } = {}) {
  const f = claimFile(siteUrl, page, dir);
  if (!fs.existsSync(f)) return false;
  if (otherClaim(siteUrl, page, { by, now, dir, ttlMs })) throw new Error(`/${page} is claimed by another chat: only that chat releases it (or wait ${Math.round(ttlMs / 60000)} min)`);
  fs.rmSync(f); return true;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, site, page] = process.argv.slice(2);
  if (!site || !page || !['show', 'release'].includes(cmd)) { console.log('usage: node squarespace/page-claim.mjs show|release <siteUrl> <page>'); process.exit(2); }
  if (cmd === 'release') console.log(releasePage(site, page) ? `released: /${page}` : `no claim on /${page}`);
  else { let c = null; try { c = JSON.parse(fs.readFileSync(claimFile(site, page), 'utf8')); } catch { /* none */ } console.log(c ? `/${page}: ${c.what} by chat ${String(c.by).slice(0, 8)} at ${c.at}${c.by === chatId() ? ' (this chat)' : ''}` : `/${page}: free`); }
}
