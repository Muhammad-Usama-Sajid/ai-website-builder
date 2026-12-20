import { AttentionError, extractJson } from '../util.js';
import fs from 'node:fs';
import path from 'node:path';
import { resolveGlobalBin, runProcess, sandboxDir } from './run.js';

const INSTALL_HINT = 'Claude Code command-line tool not found. Install it with: npm install -g @anthropic-ai/claude-code';

/**
 * One headless Claude Code call on the signed-in subscription, returning JSON
 * that matches `schema`. Tools, plugins, MCP servers and user settings are all
 * switched off so the call carries only our prompt.
 */
// readDir: let Claude READ files in that folder itself (Read, Grep, Glob only: it can never write or run
// anything). Used for a Shopify revision, where the theme is too big to paste into one prompt.
export async function claudeJson({ system, prompt, schema, model = 'sonnet', timeoutMs = 900000, images = [], readDir = null }) {
  const bin = resolveGlobalBin('@anthropic-ai/claude-code', 'claude');
  if (!bin) throw new AttentionError(INSTALL_HINT, { kind: 'claude-missing' });
  // Images (JPEG/PNG buffers) go in through the stream-json input, so no file tools are needed.
  const streaming = images.length > 0;
  // Windows refuses a command line over about 32,767 characters (spawn ENAMETOOLONG). The system prompt
  // therefore goes in a file, and a schema too big for the command line is trimmed (descriptions out) or,
  // if still too big, left off; the full schema with its field notes then goes into the prompt (stdin).
  const sysFile = path.join(sandboxDir(), `system-${process.pid}-${Date.now()}-${Math.random().toString(36).slice(2)}.txt`);
  fs.writeFileSync(sysFile, system, 'utf8');
  const fullSchema = JSON.stringify(schema);
  const cmdLen = (s) => s.length + (s.match(/"/g)?.length ?? 0); // each " is escaped on the command line
  const BUDGET = 28000; // room left for the other arguments and the program path
  let schemaArg = fullSchema;
  if (cmdLen(schemaArg) > BUDGET) schemaArg = JSON.stringify(withoutNotes(schema));
  if (cmdLen(schemaArg) > BUDGET) schemaArg = null;
  const text = schemaArg === fullSchema ? prompt
    : `${prompt}\n\nOUTPUT FORMAT: answer with one JSON object that matches this JSON Schema exactly (its "description" fields are instructions):\n${fullSchema}`;
  const args = [
    ...bin.prefix,
    '-p',
    ...(streaming ? ['--input-format', 'stream-json', '--output-format', 'stream-json', '--verbose'] : ['--output-format', 'json']),
    '--model', model,
    ...(readDir ? ['--tools', 'Read,Grep,Glob', '--allowedTools', 'Read,Grep,Glob', '--permission-mode', 'dontAsk'] : ['--tools', '']),
    '--strict-mcp-config',
    '--setting-sources', '',
    '--no-session-persistence',
    '--disable-slash-commands',
    '--system-prompt-file', sysFile,
    ...(schemaArg ? ['--json-schema', schemaArg] : []),
  ];
  const input = streaming
    ? `${JSON.stringify({
      type: 'user',
      message: {
        role: 'user',
        content: [
          ...images.map((img) => ({ type: 'image', source: { type: 'base64', media_type: img.type ?? 'image/jpeg', data: Buffer.from(img.data).toString('base64') } })),
          { type: 'text', text },
        ],
      },
    })}\n`
    : text;
  let run;
  try {
    // Up to 12 pages of copy or design in one answer: allow long answers (Sonnet supports 64k output tokens).
    run = await runProcess(bin.command, args, { input, cwd: readDir ?? sandboxDir(), timeoutMs, env: { CLAUDE_CODE_MAX_OUTPUT_TOKENS: '64000' } });
  } finally {
    fs.rmSync(sysFile, { force: true });
  }
  const { code, stdout, stderr, timedOut } = run;
  if (timedOut) throw new AttentionError('Claude did not answer in time. Try again.', { kind: 'claude-timeout' });

  let envelope;
  try {
    if (streaming) {
      // The last "result" line of the stream carries the same envelope as the plain JSON output.
      const line = stdout.split('\n').map((l) => l.trim()).filter(Boolean).reverse().find((l) => l.includes('"type":"result"'));
      if (!line) throw new Error('no result');
      envelope = JSON.parse(line);
    } else {
      envelope = extractJson(stdout);
    }
  } catch {
    throw classify(`${stdout}\n${stderr}`.trim() || `Claude exited with code ${code}`);
  }
  if (envelope.is_error || envelope.subtype !== 'success') {
    throw classify(String(envelope.result ?? envelope.subtype ?? 'Claude returned an error'));
  }
  let data = envelope.structured_output;
  if (!data) {
    try {
      data = extractJson(envelope.result);
    } catch {
      throw new Error('Claude answered, but not with the JSON that was asked for');
    }
  }
  return {
    data,
    usage: {
      inputTokens: (envelope.usage?.input_tokens ?? 0) + (envelope.usage?.cache_creation_input_tokens ?? 0) + (envelope.usage?.cache_read_input_tokens ?? 0),
      outputTokens: envelope.usage?.output_tokens ?? 0,
    },
  };
}

/** The schema without its description and title notes: the same rules in far fewer characters. */
function withoutNotes(node) {
  if (Array.isArray(node)) return node.map(withoutNotes);
  if (!node || typeof node !== 'object') return node;
  return Object.fromEntries(Object.entries(node).filter(([k, v]) => !((k === 'description' || k === 'title') && typeof v === 'string')).map(([k, v]) => [k, withoutNotes(v)]));
}

function classify(message) {
  const text = message.slice(0, 500);
  if (/log ?in|authenticat|credential|oauth|unauthorized|401/i.test(text)) {
    return new AttentionError(`Claude is not signed in on this PC. Open a terminal, run "claude" and sign in. (${text})`, { kind: 'claude-auth' });
  }
  if (/usage limit|rate limit|limit reached|quota|overloaded|\b429\b|\b529\b/i.test(text)) {
    return new AttentionError(`Claude usage limit or rate limit reached. Try again later. (${text})`, { kind: 'claude-limit' });
  }
  return new Error(`Claude failed: ${text}`);
}

export async function claudeStatus() {
  const bin = resolveGlobalBin('@anthropic-ai/claude-code', 'claude');
  if (!bin) return { ok: false, detail: INSTALL_HINT };
  try {
    const { stdout } = await runProcess(bin.command, [...bin.prefix, 'auth', 'status'], { timeoutMs: 20000 });
    const status = extractJson(stdout);
    return status.loggedIn
      ? { ok: true, detail: 'Signed in' }
      : { ok: false, detail: 'Not signed in. Open a terminal, run "claude" and sign in.' };
  } catch {
    return { ok: false, detail: 'Could not read the sign-in status' };
  }
}
