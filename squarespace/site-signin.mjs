// SIGN-IN REFRESH FOR ONE SITE (27 Nov 2026). The shared browser sometimes loses a site's sign-in: its data calls
// answer 401 while the account is still signed in. Opening the site's editor once (/config/pages) is the per-site
// sign-in handshake. Before this, tools waited 30 s at a time for up to 5 minutes; now the tool fixes it in seconds.
// Safe: the handshake tab blocks every non-GET request (nothing can be saved) and is closed again at once, so no
// editor tab stays open (an open editor can save its old copy over a write).
// W3b G4 (owner 3 Dec 2026: "lost sign-in: stop at once and tell me on the board; no retry loops"): ONE handshake per
// site per run. If the sign-in is not back after it, or the run loses the sign-in a second time: STOP (stop-tell.mjs:
// a hold, one board comment). While a hold is on, this refuses at once.
import { assertNoHold, stopAndTell, writeCardComment } from './stop-tell.mjs';
import { pacedEval } from './site-pace.mjs';
import { cardComments } from './approvals.mjs';
const handshaken = new Set();
/** The site's handshake counts as not yet spent again: ONLY the build pre-flight calls it, once, after the sign-in it
 *  brought back stayed steady and before anything was made (= a fresh run, as a restart would be). */
export function forgetHandshake(origin) { handshaken.delete(origin); }
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

/** Status of a signed-in data call made from `tab` (a tab on the site's own origin). */
export async function signInStatus(tab) {
  // in the site's pace (site-pace.mjs, owner 9 Dec 2026): spaced calls, a back-off after 503 / slow answers
  return pacedEval(tab, async () => (await fetch('/api/website-styles', { credentials: 'include', cache: 'no-store' })).status).catch(() => 0);
}

/**
 * Makes sure `tab` (on the site's origin) is signed in. On 401: one handshake (editor opened read-only, then
 * closed), then polls every 2 s for up to `waitMs`. Returns { ok, status, refreshed, ms }.
 */
export async function ensureSignedIn(ctx, tab, origin, { log = () => {}, waitMs = 60000, clientId = null, tell = stopAndTell, noHold = assertNoHold } = {}) {
  noHold();
  const T0 = Date.now();
  let status = await signInStatus(tab);
  if (status === 200) return { ok: true, status, refreshed: false, ms: Date.now() - T0 };
  // only 401 / 403 is a sign-in answer; no answer (0: the tab did not load) or a server error is a plain failure
  if (status !== 401 && status !== 403) throw new Error(`${origin} did not answer the sign-in check (HTTP ${status}); nothing was done${status === 0 || status >= 500 ? ` (an open editor tab of the site slows every call: node squarespace/close-editor-tabs.mjs ${origin})` : ''}`);
  if (handshaken.has(origin)) throw tell('sign-in lost', `${origin} answered HTTP ${status} again after its sign-in handshake in this run`, { site: origin, clientId, log });
  handshaken.add(origin);
  log(`  (the site answered ${status}: signing in again through the editor, read-only)`);
  const h = await ctx.newPage();
  try {
    await h.route('**/*', (r) => (['GET', 'HEAD', 'OPTIONS'].includes(r.request().method()) ? r.continue() : r.abort()));
    await h.goto(`${origin}/config/pages`, { waitUntil: 'domcontentloaded', timeout: 90000 }).catch((e) => log(`  (editor load: ${String(e.message).split('\n')[0]})`));
    for (let t = 0; t < waitMs; t += 2000) {
      await sleep(2000);
      status = await signInStatus(tab);
      if (status === 200) break;
    }
  } finally { await h.close().catch(() => {}); }
  log(`  (sign-in ${status === 200 ? 'back' : `NOT back (HTTP ${status})`} after ${Math.round((Date.now() - T0) / 1000)} s)`);
  if (status !== 200) throw tell('sign-in lost', `${origin} answered HTTP ${status}; the one sign-in handshake did not bring it back`, { site: origin, clientId, log });
  return { ok: true, status, refreshed: true, ms: Date.now() - T0 };
}

// SIGN-IN PRE-FLIGHT (owner 8 Dec 2026, after the Stacy Services build: the site answered 401, the sign-in came back
// after 144 s and the page list then timed out; a later try stopped half way). Before a build makes ANYTHING: the site
// must answer a signed-in data call (200), quickly, and its sign-in (the site's member-session cookie) must last well
// past the build. Else: stop before the first write.
/** Build time to plan for: 20 min + 4 min per section, at least 1 hour (pure). */
export const buildNeedMs = (sections = 8) => Math.max(60, 20 + 4 * Number(sections || 0)) * 60000;
/** The pre-flight problem in plain words, or null (pure). cookies = [{ domain, name, expires (s, -1 = browser session) }]. */
export function preflightProblem({ status, ms = 0, cookies = [], site, now = Date.now(), needMs = buildNeedMs(), slowMs = 30000 }) {
  const host = String(site ?? '').replace(/^https?:\/\//, '').replace(/\/+$/, '');
  if (status !== 200) return `SIGN-IN PRE-FLIGHT: ${host} answered HTTP ${status || 'nothing'} to a signed-in data call: sign in to the site in the tool browser, then start the build again (nothing was made)`;
  if (ms > slowMs) return `SIGN-IN PRE-FLIGHT: ${host} took ${Math.round(ms / 1000)} s to answer signed in (more than ${Math.round(slowMs / 1000)} s): the sign-in is not steady; open the site's editor once in the tool browser, then start again (nothing was made)`;
  const own = cookies.filter((c) => c.name === 'member-session' && String(c.domain ?? '').replace(/^\./, '') === host);
  if (!own.length) return `SIGN-IN PRE-FLIGHT: no sign-in of ${host} in the tool browser (no member-session): open the site's editor once, then start again (nothing was made)`;
  const ends = Math.min(...own.map((c) => (Number(c.expires) < 0 ? Infinity : Number(c.expires) * 1000)));
  if (ends - now < needMs) return `SIGN-IN PRE-FLIGHT: the sign-in of ${host} ends in ${Math.max(0, Math.round((ends - now) / 60000))} min, the build needs about ${Math.round(needMs / 60000)} min: sign in again first (nothing was made)`;
  return null;
}
/** The pre-flight on a tab of the site (its origin): one sign-in check (with the one handshake), timed, plus the cookie.
 *  Throws the problem; returns { ok, ms, minutesLeft }. */
/** The card line when the owner's browser has the site open at /config (pure text). */
export const editorOpenText = (host, origin) => `FOR YOU: the work on ${host} is WAITING: the site is open at ${host}/config in your Chrome. Opening the site there loads the Squarespace editor, even if you only look and never press Edit, and a second editor session makes the tool lose its sign-in. Please close that tab; the work goes on by itself within a few minutes. To look at the site without stopping the work, open ${origin}/ (the normal address, signed in) instead of /config.`;
const lastTold = new Map();
/** Writes editorOpenText on the card at most once an hour per card (the build retries every few minutes). */
export function tellEditorOpen(card, host, origin, tell = writeCardComment, now = Date.now(), comments = null) {
  if (now - (lastTold.get(card) ?? 0) < 3600e3) return false;
  let cs = comments; if (!cs) { try { cs = cardComments(card); } catch { cs = []; } }
  if ((cs ?? []).some((c) => /^FOR YOU: the work on .* is WAITING: the site is open at/.test(c.text ?? '') && now - Date.parse(c.at) < 3600e3)) return false;
  lastTold.set(card, now); tell(card, editorOpenText(host, origin)); return true;
}
export async function signInPreflight(ctx, tab, site, { sections = 8, log = () => {}, clientId = null, cdp = null, fetchFn = fetch, tries = 3, waitMs = 60000, fastMs = 5000, checks = 3, steadyMs = 20000, statusFn = signInStatus, signIn = ensureSignedIn, sleepFn = sleep, toolCdp = process.env.NODE_TEST_CONTEXT ? null : TOOL_CDP, tellCard = writeCardComment } = {}) {
  const origin = new URL(site).origin; const host = new URL(origin).host;
  // THE SITE'S EDITOR OPEN IN THE TOOL BROWSER (Stacy Services try 8, 9 Dec 2026: the build lost its sign-in twice in
  // 7 min while mayflower.../config/pages was open in the tool browser, port 9333; the shared browser's sign-in is a
  // copy of that browser's): a second editor session on the site. Never closed by the tool (the owner's browser, it
  // may hold his work): the build stops BEFORE making anything and says which tab to close.
  // 14 Dec 2026 (owner, alexmorgan: "why it stuck again" / "it was just view only, I never clicked Edit"): the wait was
  // SILENT (only in the worker's log), and a site opened at /config only to look at it IS the editor. Now the card says it
  // (once an hour): what to close, and how to look at the site without blocking the work.
  if (toolCdp && toolCdp !== cdp) { const n = await siteEditorTabsIn(toolCdp, origin, { fetchFn }); if (n && clientId) tellEditorOpen(clientId, host, origin, tellCard); if (n) throw new Error(`SIGN-IN PRE-FLIGHT: the editor of ${host} is open in the tool browser (${n} tab(s) ${host}/config... on ${toolCdp}): a second editor session makes the build lose its sign-in. Close that tab (the owner's browser: the tool never closes it), then start again (nothing was made)`); }
  // a left-over EDITOR tab of the same site (a killed build) makes every data call slow or 503 (Stacy Services, 9 Dec
  // 2026: 0 / 51 s / 74 s answers until it was closed): closed first (closing a tab never saves)
  if (cdp) { const n = await closeSiteEditorTabs(cdp, origin, { fetchFn }); if (n) log(`sign-in pre-flight: closed ${n} left-over editor tab(s) of ${host} (nothing saved)`); }
  // THE SITE MUST ANSWER FAST (owner 9 Dec 2026): a slow or 503 site is waited for and checked again (1, 2, 4 min),
  // never built half way; after the last try the build stops BEFORE making anything ("try later")
  let status = 0; let ms = 0; let seen = []; let refreshed = null;
  for (let round = 1; ; round++) {
    const T0 = Date.now(); let err = null;
    try { const r = await signIn(ctx, tab, origin, { log, clientId }); status = r.status; if (r.refreshed) refreshed = Math.round((r.ms ?? 0) / 1000); } catch (e) { err = e; status = 0; }
    ms = Date.now() - T0;
    if (err && !/did not answer the sign-in check/.test(String(err.message))) throw new Error(`SIGN-IN PRE-FLIGHT: ${String(err.message).split(String.fromCharCode(10))[0]} (nothing was made)`);
    seen = [];
    if (!err) for (let k = 0; k < checks; k++) { const t0 = Date.now(); const s = await statusFn(tab); seen.push({ status: s, ms: Date.now() - t0 }); if (s !== 200 || Date.now() - t0 > fastMs) break; }
    const slow = err || ms > 30000 || seen.some((x) => x.status !== 200 || x.ms > fastMs);
    if (!slow) break;
    const what = err ? String(err.message).split(String.fromCharCode(10))[0] : `answers ${[{ status, ms }, ...seen].map((x) => `${x.status} in ${Math.round(x.ms / 100) / 10} s`).join(', ')}`;
    if (round >= tries) throw new Error(`SITE SLOW: ${host} ${what} after ${tries} tries: the build did not start (nothing was made); try later (fewer chats on the site, or the browser restart: node squarespace/browser-restart.mjs)`);
    const wait = waitMs * 2 ** (round - 1);
    log(`sign-in pre-flight: ${host} is slow (${what}); waiting ${Math.round(wait / 60000)} min, then checking again (try ${round + 1} of ${tries}; nothing made yet)`);
    await sleepFn(wait);
  }
  // THE ONE HANDSHAKE IS SPENT (Stacy Services try 8, 9 Dec 2026: the pre-flight got 401, the handshake brought the
  // sign-in back in 10 s, the build saved, and the next 401 seven minutes later was a hold, W3b G4 one handshake per run).
  // Until 12 Dec 2026 such a pre-flight stopped and the owner started the build again by hand (Root & Rise build 4,
  // owner: "its not signed out, its working"). A restart is only a fresh run with its own handshake, so now the
  // pre-flight does that restart itself, ONCE: it waits steadyMs, checks the sign-in again (every check 200 and fast),
  // and then the build's run starts here with its own handshake. Not steady = stop before making anything, as before.
  if (refreshed != null) {
    log(`sign-in pre-flight: ${host} answered 401 once; the sign-in handshake brought it back in ${refreshed} s. Checking it stays signed in (${Math.round(steadyMs / 1000)} s), nothing made yet`);
    await sleepFn(steadyMs);
    const again = [];
    for (let k = 0; k < checks; k++) { const t0 = Date.now(); const s = await statusFn(tab); again.push({ status: s, ms: Date.now() - t0 }); if (s !== 200 || Date.now() - t0 > fastMs) break; }
    if (again.length < checks || again.some((x) => x.status !== 200 || x.ms > fastMs)) throw new Error(`SIGN-IN PRE-FLIGHT: ${host} had lost its sign-in; the handshake brought it back (${refreshed} s) but it is not steady (then ${again.map((x) => `${x.status} in ${Math.round(x.ms / 100) / 10} s`).join(', ')}): sign in to the site in the tool browser, then start the build again (nothing was made)`);
    forgetHandshake(origin);
    log(`sign-in pre-flight: ${host} stays signed in: a one-off 401, not a lost sign-in. The build goes on with its own sign-in handshake (the same as starting it again; nothing was made before this)`);
    seen = again;
  }
  const cookies = await ctx.cookies([origin]).catch(() => []);
  const needMs = buildNeedMs(sections);
  const why = preflightProblem({ status, ms: Math.min(ms, 30000), cookies, site: origin, needMs });
  if (why) throw new Error(why);
  const own = cookies.filter((c) => c.name === 'member-session'); const ends = Math.min(...own.map((c) => (c.expires < 0 ? Infinity : c.expires * 1000)));
  const minutesLeft = Number.isFinite(ends) ? Math.round((ends - Date.now()) / 60000) : null;
  log(`sign-in pre-flight: ${host} signed in and fast (${[{ status, ms }, ...seen].map((x) => `${Math.round(x.ms / 100) / 10} s`).join(', ')}; ${minutesLeft == null ? 'a browser-session sign-in' : `${Math.round(minutesLeft / 60)} h left`}; the build needs about ${Math.round(needMs / 60000)} min)`);
  return { ok: true, ms, minutesLeft, checks: seen };
}

/** The tool browser (squarespace/browser.js PORT): the owner's signed-in browser, the source of the shared browser's sign-in. */
export const TOOL_CDP = 'http://127.0.0.1:9333';
/** How many editor tabs (/config) of the site a browser has open (read only; 0 when the browser does not answer). */
export async function siteEditorTabsIn(cdpUrl, site, { fetchFn = fetch } = {}) {
  const { editorTabs } = await import('./close-editor-tabs.mjs');
  try { return editorTabs(await (await fetchFn(`${cdpUrl}/json/list`, { signal: AbortSignal.timeout(3000) })).json(), new URL(site).host).length; } catch { return 0; }
}
/** Closes the editor tabs (/config) of the site in the shared browser (close-editor-tabs.mjs editorTabs) -> how many. */
export async function closeSiteEditorTabs(cdp, site, { fetchFn = fetch } = {}) {
  const { editorTabs } = await import('./close-editor-tabs.mjs');
  try {
    const ids = editorTabs(await (await fetchFn(`${cdp}/json/list`)).json(), new URL(site).host);
    for (const id of ids) await fetchFn(`${cdp}/json/close/${id}`);
    return ids.length;
  } catch { return 0; }
}
