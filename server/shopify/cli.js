// Shopify CLI from Node, with the safety rules built in (no model, no Claude).
// The tool's own pinned CLI (node_modules/@shopify/cli, 5.x JSON output) is used, never the global one.
//   themes(store)                        -> [{ id, name, role }]
//   liveTheme(store)                     -> { id, name }
//   duplicate(store, themeId, name)      -> { id, name }
//   pull(store, themeId, dir, { only })  -> pulls files into dir
//   push(store, themeId, dir, files)     -> { previewUrl, editorUrl, issues } (only those files, never deletes)
//   publish(store, themeId)              -> only through publishApproved() in revision.js
// Safety (owner, 2026-11-23): the LIVE theme is never pushed to, renamed or deleted; --allow-live is never
// passed; a store marked "test" (Avanti) can never be published to; passwords go in the environment,
// never on a command line or in a card.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { DATA, ROOT } from '../util.js';

// The CLI's own Node entry, run with this Node: no shell, so names and paths with spaces stay whole.
const BIN = path.join(ROOT, 'node_modules', '@shopify', 'cli', 'bin', 'run.js');
const SECRETS = path.join(DATA, 'secrets', 'shopify.json');
const TIMEOUT = 10 * 60 * 1000;

export class ShopifyError extends Error {
  constructor(message, { kind = 'error', link = null, output = '' } = {}) {
    super(message);
    this.kind = kind; // 'login' | 'verify' | 'limit' | 'refused' | 'error'
    this.link = link;
    this.output = output;
  }
}

/** "avanti", "avanti-demo.myshopify.com" or "https://avanti-demo.myshopify.com/admin" -> "avanti-demo.myshopify.com". */
export function storeDomain(store) {
  const s = String(store ?? '').trim().toLowerCase().replace(/^https?:\/\//, '').replace(/\/.*$/, '');
  const m = /^admin\.shopify\.com$/.test(s) ? null : s;
  if (!m || !/^[a-z0-9][a-z0-9-]*(\.myshopify\.com)?$/.test(m)) throw new ShopifyError(`"${store}" is not a Shopify store address (use the part before .myshopify.com)`, { kind: 'refused' });
  return m.endsWith('.myshopify.com') ? m : `${m}.myshopify.com`;
}

// ---------------------------------------------------------------- per-store settings (local only)

function readSecrets() {
  try { return JSON.parse(fs.readFileSync(SECRETS, 'utf8')); } catch { return { stores: {} }; }
}

/** A store's local settings: { password?, test?, note? }. Kept in data/secrets, never on a card. */
export function storeSettings(store) {
  return readSecrets().stores?.[storeDomain(store)] ?? {};
}

export function saveStoreSettings(store, patch) {
  const all = readSecrets();
  const key = storeDomain(store);
  all.stores = { ...(all.stores ?? {}), [key]: { ...(all.stores?.[key] ?? {}), ...patch, updatedAt: new Date().toISOString() } };
  fs.mkdirSync(path.dirname(SECRETS), { recursive: true });
  fs.writeFileSync(SECRETS, JSON.stringify(all, null, 2));
  return all.stores[key];
}

/** Test stores (the owner's own shop used for trying the tool): no publish, ever. */
export const isTestStore = (store) => Boolean(storeSettings(store).test);

// ---------------------------------------------------------------- running the CLI

/** Finds a link the CLI wants a person to open (login code page or identity check). */
const linkIn = (text) => /(https:\/\/accounts\.shopify\.com\/[^\s"']+|https:\/\/[^\s"']*verif[^\s"']*)/i.exec(text)?.[1] ?? null;

/** Runs one CLI command for one store; returns { json, stdout, stderr }. Never interactive. */
export function run(store, args, { json = true, timeout = TIMEOUT, cwd = ROOT } = {}) {
  const domain = storeDomain(store);
  if (args.some((a) => /^--allow-live$|^-a$/.test(a))) throw new ShopifyError('The tool never uses --allow-live', { kind: 'refused' });
  const { password } = storeSettings(domain);
  const env = {
    ...process.env,
    SHOPIFY_FLAG_STORE: domain,
    SHOPIFY_FLAG_NO_INPUT: '1', // stop with a message instead of waiting for a key press
    SHOPIFY_CLI_NO_ANALYTICS: '1',
    ...(password ? { SHOPIFY_CLI_THEME_TOKEN: password } : {}),
  };
  const full = [...args, '--store', domain, ...(json && !args.includes('--json') ? ['--json'] : [])];
  return new Promise((resolve, reject) => {
    const child = spawn(process.execPath, [BIN, ...full], { cwd, env, windowsHide: true, stdio: ['ignore', 'pipe', 'pipe'] });
    let stdout = '';
    let stderr = '';
    const timer = setTimeout(() => { child.kill(); reject(new ShopifyError(`Shopify CLI took longer than ${Math.round(timeout / 60000)} minutes (${args.slice(0, 2).join(' ')})`)); }, timeout);
    child.stdout.on('data', (d) => { stdout += d; });
    child.stderr.on('data', (d) => { stderr += d; });
    child.on('error', (err) => { clearTimeout(timer); reject(new ShopifyError(`Shopify CLI could not start: ${err.message}`)); });
    child.on('close', (code) => {
      clearTimeout(timer);
      const all = `${stdout}\n${stderr}`;
      const parsed = json ? parseJson(stdout) : null;
      if (code === 0 || (parsed && parsed.status === 'partial')) return resolve({ json: parsed, stdout, stderr, code });
      const link = linkIn(all);
      if (/log ?in|logged in|authenticat|session/i.test(all) && !/verif/i.test(all)) return reject(new ShopifyError(`Not signed in to ${domain}. Run sign-in-shopify.cmd ${domain.replace('.myshopify.com', '')} (or add the store's Theme Access password).`, { kind: 'login', link, output: tail(all) }));
      if (/verif/i.test(all)) return reject(new ShopifyError('Shopify asks for an identity check: open the link, confirm, then try again.', { kind: 'verify', link, output: tail(all) }));
      if (/maximum number of themes/i.test(all)) return reject(new ShopifyError('The store has the maximum of 20 themes: delete an old unpublished copy first.', { kind: 'limit', output: tail(all) }));
      reject(new ShopifyError(`Shopify CLI failed (${args.slice(0, 2).join(' ')}): ${tail(all, 400)}`, { output: tail(all) }));
    });
  });
}

const tail = (s, n = 2000) => String(s).replace(/\u001b\[[0-9;]*m/g, '').trim().slice(-n);

/** The last JSON object or array printed (5.x prints only the result on stdout). */
export function parseJson(text) {
  const s = String(text ?? '').trim();
  if (!s) return null;
  try { return JSON.parse(s); } catch { /* some lines before it */ }
  for (let i = s.lastIndexOf('\n{'); i >= 0; i = s.lastIndexOf('\n{', i - 1)) {
    try { return JSON.parse(s.slice(i + 1)); } catch { /* keep looking */ }
  }
  try { return JSON.parse(s.slice(s.indexOf('{'))); } catch { return null; }
}

// ---------------------------------------------------------------- theme commands

const toTheme = (t) => (t ? { id: String(t.id), name: t.name, role: t.role, previewUrl: t.previewUrl ?? t.preview_url ?? null, editorUrl: t.editorUrl ?? t.editor_url ?? null } : null);

export async function themes(store) {
  const { json } = await run(store, ['theme', 'list']);
  const list = Array.isArray(json) ? json : json?.themes ?? [];
  return list.map(toTheme);
}

export async function liveTheme(store) {
  const live = (await themes(store)).find((t) => t.role === 'live' || t.role === 'main');
  if (!live) throw new ShopifyError('The store has no live theme');
  return live;
}

/** Refuses any write to the live theme (checked against the store, not trusted from the caller). */
async function notLive(store, themeId) {
  const live = await liveTheme(store);
  if (String(themeId) === live.id) throw new ShopifyError(`Refused: theme ${themeId} is the LIVE theme. The tool only changes copies.`, { kind: 'refused' });
  return live;
}

export async function duplicate(store, themeId, name) {
  const { json } = await run(store, ['theme', 'duplicate', '--theme', String(themeId), '--name', String(name).slice(0, 50), '--force']);
  const t = toTheme(json?.theme ?? json);
  if (!t?.id) throw new ShopifyError('Shopify did not return the new copy');
  return t;
}

export async function pull(store, themeId, dir, { only = [] } = {}) {
  fs.mkdirSync(dir, { recursive: true });
  await run(store, ['theme', 'pull', '--theme', String(themeId), '--path', dir, ...only.flatMap((o) => ['--only', o])], { json: false });
  return dir;
}

/** Uploads ONLY the given files to a copy, never deleting anything; the live theme is refused. */
export async function push(store, themeId, dir, files) {
  if (!files?.length) throw new ShopifyError('Nothing to push', { kind: 'refused' });
  await notLive(store, themeId);
  const { json } = await run(store, ['theme', 'push', '--theme', String(themeId), '--path', dir, '--nodelete', ...files.flatMap((f) => ['--only', f.replace(/\\/g, '/')])]);
  return { theme: toTheme(json?.theme), status: json?.status ?? 'ok', issues: json?.issues ?? [], previewUrl: json?.theme?.previewUrl ?? json?.theme?.preview_url ?? null, editorUrl: json?.theme?.editorUrl ?? json?.theme?.editor_url ?? null };
}

export async function rename(store, themeId, name) {
  await notLive(store, themeId);
  await run(store, ['theme', 'rename', '--theme', String(themeId), '--name', String(name).slice(0, 50)], { json: false });
}

export async function remove(store, themeId) {
  await notLive(store, themeId);
  await run(store, ['theme', 'delete', '--theme', String(themeId), '--force'], { json: false });
}

/** Publishing makes a copy live. Only revision.js calls this, after the owner's click and a drift check. */
export async function publish(store, themeId, { approvedBy = null } = {}) {
  if (!approvedBy) throw new ShopifyError('Publishing needs the owner\'s approval click', { kind: 'refused' });
  if (isTestStore(store)) throw new ShopifyError(`${storeDomain(store)} is a TEST store: the tool never publishes there (owner's rule).`, { kind: 'refused' });
  await run(store, ['theme', 'publish', '--theme', String(themeId), '--force'], { json: false });
}

export const INLINE_LIMIT = 8000;

/** Arguments for `store execute`; query / variables longer than INLINE_LIMIT are written to temp files. */
export function executeArgs(query, variables, isMut, { dir = path.join(DATA, 'tmp', 'shopify-execute'), version = null } = {}) {
  const made = [];
  const toFile = (ext, text) => {
    fs.mkdirSync(dir, { recursive: true });
    const f = path.join(dir, `${Date.now()}-${process.pid}-${made.length}.${ext}`);
    fs.writeFileSync(f, text);
    made.push(f);
    return f;
  };
  const vars = variables ? JSON.stringify(variables) : null;
  const args = ['store', 'execute',
    ...(query.length > INLINE_LIMIT ? ['--query-file', toFile('graphql', query)] : ['--query', query]),
    ...(vars ? (vars.length > INLINE_LIMIT ? ['--variable-file', toFile('json', vars)] : ['--variables', vars]) : []),
    ...(version ? ['--version', version] : []),
    ...(isMut ? ['--allow-mutations'] : [])];
  return { args, cleanup: () => made.forEach((f) => fs.rmSync(f, { force: true })) };
}

/**
 * Admin GraphQL through the CLI's own store login (`shopify store auth`, approved once by the owner in
 * the browser; shopify-store-access.cmd). No app, no token on this PC beyond the CLI's own store.
 * Mutations run only with { mutations: true } and never on a store marked test.
 */
export async function storeExecute(store, query, variables = null, { mutations = false, version = null } = {}) {
  const domain = storeDomain(store);
  const isMut = /^\s*mutation\b/.test(String(query).replace(/#[^\n]*/g, ''));
  if (isMut && !mutations) throw new ShopifyError('This is a change (mutation): call with { mutations: true }', { kind: 'refused' });
  // A test store gets content writes only when the owner switched them on for it (Avanti, 2026-11-23:
  // "make all of its changes" in the admin); publishing a theme there stays refused either way.
  if (isMut && isTestStore(domain) && !storeSettings(domain).contentWrites) throw new ShopifyError(`${domain} is marked as a TEST store: no content writes.`, { kind: 'refused' });
  // Big queries / variables (a whole theme file) go through files: a Windows command line stops at ~32 KB
  // (ENAMETOOLONG, Kestrel settings_data.json, 29 Nov 2026).
  // version: e.g. '2026-01' for collectionAddProducts, which 2026-10 refuses on collections with "multiple sources".
  const { args, cleanup } = executeArgs(query, variables, isMut, { version });
  let json;
  try { ({ json } = await run(store, args)); } finally { cleanup(); }
  const body = json?.data !== undefined ? json : { data: json };
  if (body.errors?.length) throw new ShopifyError(`Shopify Admin API: ${body.errors.map((e) => e.message).join(' | ')}`);
  const userErrors = Object.values(body.data ?? {}).flatMap((v) => (v && Array.isArray(v.userErrors) ? v.userErrors : []));
  if (userErrors.length) throw new ShopifyError(`Shopify refused the change: ${userErrors.map((e) => `${(e.field ?? []).join('.')} ${e.message}`.trim()).join(' | ')}`, { kind: 'checks' });
  return body.data;
}

/** "Connect store": can the tool see the store's themes? { ok, themes, live, error } */
export async function connectCheck(store) {
  try {
    const list = await themes(store);
    return { ok: true, store: storeDomain(store), themes: list.length, live: list.find((t) => t.role === 'live' || t.role === 'main') ?? null, roomForCopies: Math.max(0, 20 - list.length) };
  } catch (err) {
    return { ok: false, store: (() => { try { return storeDomain(store); } catch { return String(store); } })(), error: err.message, kind: err.kind ?? 'error', link: err.link ?? null };
  }
}
