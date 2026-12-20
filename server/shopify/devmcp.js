// Small MCP client for Shopify's Dev MCP server (@shopify/dev-mcp), run
// locally over stdio. It lets the tool check theme files and GraphQL
// operations against Shopify's own validators without asking Claude.
//
// Protocol: JSON-RPC 2.0, one JSON message per line on stdin/stdout.
// One server process is started on first use and reused for every call.
import { spawn } from 'node:child_process';
import fs from 'node:fs';
import { createRequire } from 'node:module';
import path from 'node:path';
import { offlineDocsEnv } from './themecheck.js';

const require = createRequire(import.meta.url);
const PROTOCOL_VERSION = '2025-06-18';
const DEFAULT_TIMEOUT_MS = 60_000;

/**
 * Absolute path of the dev-mcp entry script, read from its package.json bin.
 * The package's "exports" hide package.json from require.resolve, so walk up
 * the node_modules folders the way Node would.
 */
function serverBin() {
  const pkgPath = require.resolve.paths('@shopify/dev-mcp')
    .map((dir) => path.join(dir, '@shopify', 'dev-mcp', 'package.json'))
    .find((p) => fs.existsSync(p));
  if (!pkgPath) throw new Error('@shopify/dev-mcp is not installed (npm install @shopify/dev-mcp@1.19.0)');
  const pkg = JSON.parse(fs.readFileSync(pkgPath, 'utf8'));
  const bin = typeof pkg.bin === 'string' ? pkg.bin : Object.values(pkg.bin)[0];
  return path.join(path.dirname(pkgPath), bin);
}

export class DevMcpClient {
  constructor({ timeoutMs = DEFAULT_TIMEOUT_MS } = {}) {
    this.timeoutMs = timeoutMs;
    this.proc = null;
    this.ready = null; // promise for the initialize handshake
    this.nextId = 1;
    this.pending = new Map();
    this.stderrTail = [];
    this.conversations = new Map(); // api -> conversationId
  }

  /** Start the server once and run the MCP handshake. Safe to call often. */
  start() {
    if (!this.ready) this.ready = this.#spawnAndInit();
    return this.ready;
  }

  async #spawnAndInit() {
    const proc = spawn(process.execPath, [serverBin()], {
      windowsHide: true,
      stdio: ['pipe', 'pipe', 'pipe'],
      // Telemetry would send the validated code to Shopify; keep it off.
      env: { ...process.env, OPT_OUT_INSTRUMENTATION: 'true', ...offlineDocsEnv() },
    });
    this.proc = proc;
    // Do not let an idle server keep the Node process alive; pending calls
    // hold their own timers, which keep the process up while we wait.
    proc.unref();
    for (const s of [proc.stdin, proc.stdout, proc.stderr]) s.unref?.();

    let buf = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      buf += chunk;
      let nl;
      while ((nl = buf.indexOf('\n')) >= 0) {
        const line = buf.slice(0, nl).trim();
        buf = buf.slice(nl + 1);
        if (line) this.#onLine(line);
      }
    });
    // The server logs a lot to stderr. Drain it (a full pipe would stall the
    // server) and keep the last lines for error messages.
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => {
      this.stderrTail.push(...chunk.split(/\r?\n/).filter(Boolean));
      this.stderrTail = this.stderrTail.slice(-20);
    });
    // Only react if this is still the current process (not one closed earlier).
    proc.on('error', (err) => {
      if (this.proc === proc) this.#failAll(new Error(`Dev MCP server could not start: ${err.message}`));
    });
    proc.on('exit', (code) => {
      if (this.proc !== proc) return;
      this.#failAll(new Error(`Dev MCP server exited (code ${code}). ${this.stderrTail.slice(-3).join(' | ')}`));
      this.#reset();
    });
    proc.stdin.on('error', () => {}); // writing after exit; reported via 'exit'

    const init = await this.request('initialize', {
      protocolVersion: PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'sqsp-builder', version: '0.1.0' },
    }, 30_000);
    this.#send({ jsonrpc: '2.0', method: 'notifications/initialized' });
    this.serverInfo = init.serverInfo;
    return init;
  }

  #onLine(line) {
    let msg;
    try {
      msg = JSON.parse(line);
    } catch {
      return; // not a protocol message; ignore
    }
    if (msg.id !== undefined && this.pending.has(msg.id) && !msg.method) {
      const { resolve, reject, timer } = this.pending.get(msg.id);
      this.pending.delete(msg.id);
      clearTimeout(timer);
      if (msg.error) reject(new Error(`Dev MCP error ${msg.error.code}: ${msg.error.message}`));
      else resolve(msg.result);
      return;
    }
    // A request from the server to us. Answer ping; refuse anything else so
    // the server is never left waiting.
    if (msg.method && msg.id !== undefined) {
      if (msg.method === 'ping') this.#send({ jsonrpc: '2.0', id: msg.id, result: {} });
      else this.#send({ jsonrpc: '2.0', id: msg.id, error: { code: -32601, message: 'Method not found' } });
    }
  }

  #send(msg) {
    this.proc?.stdin.write(`${JSON.stringify(msg)}\n`);
  }

  /** Send a JSON-RPC request and wait for its answer, up to timeoutMs. */
  request(method, params, timeoutMs = this.timeoutMs) {
    if (!this.proc) return Promise.reject(new Error('Dev MCP server is not running'));
    const id = this.nextId++;
    return new Promise((resolve, reject) => {
      const timer = setTimeout(() => {
        this.pending.delete(id);
        reject(new Error(`Dev MCP ${method} timed out after ${timeoutMs} ms`));
      }, timeoutMs);
      this.pending.set(id, { resolve, reject, timer });
      this.#send({ jsonrpc: '2.0', id, method, params });
    });
  }

  #failAll(err) {
    for (const { reject, timer } of this.pending.values()) {
      clearTimeout(timer);
      reject(err);
    }
    this.pending.clear();
  }

  // After a crash, forget the process so the next call starts a fresh one.
  #reset() {
    this.proc = null;
    this.ready = null;
    this.conversations.clear();
  }

  async listTools() {
    await this.start();
    const { tools } = await this.request('tools/list', {});
    return tools;
  }

  /** Call a tool; returns its joined text output. Throws on tool errors. */
  async callTool(name, args, timeoutMs) {
    await this.start();
    const result = await this.request('tools/call', { name, arguments: args }, timeoutMs);
    const text = (result.content ?? []).filter((c) => c.type === 'text').map((c) => c.text).join('\n');
    if (result.isError) throw new Error(`Dev MCP ${name} failed: ${text.trim() || 'no details'}`);
    return text;
  }

  /**
   * Every validator needs a conversationId from learn_shopify_api first.
   * The id is cached per API so later checks skip this step.
   */
  async learn(api, { version } = {}) {
    const cacheKey = `${api}@${version ?? ''}`;
    if (this.conversations.has(cacheKey)) return this.conversations.get(cacheKey);
    let text;
    try {
      text = await this.callTool('learn_shopify_api', { api, model: 'none', ...(version ? { version } : {}) });
    } catch (err) {
      throw new Error(`Could not get a conversationId from learn_shopify_api (${api}): ${err.message}`);
    }
    const id = text.match(/CONVERSATION ID:\**\s*([0-9a-f-]{36})/i)?.[1]
      ?? text.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)?.[0];
    if (!id) throw new Error(`learn_shopify_api (${api}) returned no conversationId: ${text.slice(0, 200)}`);
    this.conversations.set(cacheKey, id);
    return id;
  }

  /**
   * Validate theme files on disk with the server's validate_theme tool
   * (Shopify Theme Check). `files` are theme-relative paths or
   * {path, artifactId, revision}.
   */
  async validateTheme(themeDir, files, { timeoutMs } = {}) {
    const root = path.resolve(themeDir);
    const list = files.map((f) => (typeof f === 'string' ? { path: f } : { ...f }))
      .map((f) => ({ ...f, path: f.path.replace(/\\/g, '/') }));
    // The server reports a file it cannot find as "passed", so catch that here.
    const missing = list.filter((f) => !fs.existsSync(path.join(root, f.path)))
      .map((f) => ({ file: f.path, message: 'File not found in theme folder', severity: 'error' }));
    const conversationId = await this.learn('liquid');
    const raw = await this.callTool('validate_theme', {
      conversationId,
      absoluteThemePath: root,
      filesCreatedOrUpdated: list,
    }, timeoutMs);
    const problems = [...missing, ...parseThemeResult(raw)];
    return { ok: !problems.some((p) => p.severity === 'error'), problems, raw };
  }

  /**
   * Validate GraphQL operations (string or array of strings) with the
   * server's `validate` tool, offline against its bundled schemas.
   */
  async validateGraphql(code, { api = 'admin', version, timeoutMs } = {}) {
    const blocks = Array.isArray(code) ? code : [code];
    const conversationId = await this.learn(learnApiFor(api));
    const raw = await this.callTool('validate', {
      conversationId,
      api,
      ...(version ? { version } : {}),
      code: blocks.map((content) => ({ content })),
    }, timeoutMs);
    const { problems, scopes, version: checkedVersion } = parseCodeResult(raw);
    // The server names the version only on success; otherwise echo the one asked for.
    return { ok: problems.length === 0, problems, scopes, version: checkedVersion ?? version ?? null, raw };
  }

  /** Stop the server process. A later call starts a new one. */
  close() {
    const proc = this.proc;
    this.#failAll(new Error('Dev MCP client closed'));
    this.#reset();
    if (proc && proc.exitCode === null) {
      proc.stdin.end();
      proc.kill();
    }
  }
}

// validate takes e.g. "functions_discount"; learn_shopify_api only knows "functions".
function learnApiFor(api) {
  return api.startsWith('functions_') ? 'functions' : api;
}

/** Split the server's markdown report into one chunk per checked item. */
function resultSections(text) {
  return text.split(/^### /m).slice(1).map((s) => ({
    status: s.match(/\*\*Status:\*\*\s*\S+\s+(\w+)/)?.[1]?.toUpperCase() ?? '',
    details: s.split(/\*\*Details:\*\*\s*/)[1]?.trim() ?? '',
  }));
}

/**
 * validate_theme details look like:
 *   "Theme file sections/x.liquid failed to validate:\n\nERROR: msg\nWARNING: msg"
 *   "Theme file sections/x.liquid passed all checks ... (with 1 non-error finding(s)):\n\nINFO: msg"
 *   "Validation error: Could not validate sections/x.liquid. Details: ..."
 */
export function parseThemeResult(text) {
  const problems = [];
  for (const { status, details } of resultSections(text)) {
    const file = details.match(/^Theme file (\S+)/)?.[1]
      ?? details.match(/Could not validate (\S+?)\.?\s+Details/)?.[1] ?? null;
    const found = [...details.matchAll(/^(ERROR|WARNING|INFO): (.+)$/gm)];
    for (const [, sev, message] of found) problems.push({ file, message: message.trim(), severity: sev.toLowerCase() });
    if (!found.length && status === 'FAILED') problems.push({ file, message: details, severity: 'error' });
  }
  // A report we could not parse at all still must not pass silently.
  if (!problems.length && /INVALID/.test(text) && !resultSections(text).length) {
    problems.push({ file: null, message: text.trim(), severity: 'error' });
  }
  return problems;
}

/**
 * validate details look like:
 *   "GraphQL validation errors: Cannot query field ... ; Another error"
 *   "GraphQL syntax error: Syntax Error: Expected Name, found <EOF>."
 *   "Successfully validated GraphQL mutation against schema.\nRequired scopes: a, b"
 */
export function parseCodeResult(text) {
  const problems = [];
  const scopes = new Set();
  resultSections(text).forEach(({ status, details }, i) => {
    const block = i + 1;
    for (const m of details.matchAll(/Required scopes:\s*(.+)/g)) {
      m[1].split(/\s*,\s*/).filter(Boolean).forEach((s) => scopes.add(s.trim()));
    }
    if (status !== 'FAILED') return;
    const body = details.replace(/^GraphQL validation errors:\s*/, '');
    const messages = body === details ? [details] : body.split(/;\s+(?=[A-Z])/);
    for (const message of messages) problems.push({ file: null, block, message: message.trim(), severity: 'error' });
  });
  if (!problems.length && /INVALID/.test(text) && !resultSections(text).length) {
    problems.push({ file: null, block: null, message: text.trim(), severity: 'error' });
  }
  const version = text.match(/Version validated against is ([\w-]+)/)?.[1] ?? null;
  return { problems, scopes: [...scopes], version };
}

let shared;
/** The one shared client for this Node process. */
export function devMcp(options) {
  if (!shared) shared = new DevMcpClient(options);
  return shared;
}

export const listTools = () => devMcp().listTools();
export const learn = (api, opts) => devMcp().learn(api, opts);
export const validateTheme = (themeDir, files, opts) => devMcp().validateTheme(themeDir, files, opts);
export const validateGraphql = (code, opts) => devMcp().validateGraphql(code, opts);
export const closeDevMcp = () => shared?.close();
