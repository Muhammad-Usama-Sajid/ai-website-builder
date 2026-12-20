import path from 'node:path';
import { AttentionError, DATA, HttpError, config, extractJson, readJson, writeJson } from '../util.js';

// Gemini is optional. Google ended the free "Login with Google" route for its
// command-line tool for personal accounts (checked 2026-11-17: the server answers
// UNSUPPORTED_CLIENT), so the only no-cost route left is a free Google AI Studio key.
// Without a key the pipeline skips the draft and Claude writes the copy directly.

const SECRETS = path.join(DATA, 'secrets.json');
const ENDPOINT = 'https://generativelanguage.googleapis.com/v1beta';
const DRAFT_ACTIONS = ['retry', 'skip-draft'];

let lastFailure = null;

export const geminiKey = () => readJson(SECRETS, {})?.geminiApiKey ?? '';
export const geminiReady = () => Boolean(geminiKey());
const modelName = () => config.models?.draft?.model || 'gemini-flash-latest';

async function generate(key, body, timeoutMs) {
  let res;
  try {
    res = await fetch(`${ENDPOINT}/models/${encodeURIComponent(modelName())}:generateContent`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json', 'x-goog-api-key': key },
      body: JSON.stringify(body),
      signal: AbortSignal.timeout(timeoutMs),
    });
  } catch (err) {
    throw Object.assign(new Error(err.name === 'TimeoutError' ? 'Gemini did not answer in time.' : `Could not reach Gemini (${err.message}).`), { reason: 'network' });
  }
  const data = await res.json().catch(() => ({}));
  if (!res.ok) {
    const message = String(data?.error?.message ?? `HTTP ${res.status}`).slice(0, 300);
    const reason = res.status === 429 ? 'quota' : res.status === 404 ? 'model' : res.status === 400 || res.status === 401 || res.status === 403 ? 'key' : 'other';
    throw Object.assign(new Error(message), { reason });
  }
  const text = (data.candidates?.[0]?.content?.parts ?? []).map((part) => part.text ?? '').join('');
  if (!text) throw Object.assign(new Error('Gemini returned no text.'), { reason: 'other' });
  return text;
}

function explain(err) {
  switch (err.reason) {
    case 'quota':
      return 'The free Gemini quota is used up for now.';
    case 'key':
      return `Google rejected the Gemini key (${err.message}).`;
    case 'model':
      return `The Gemini model "${modelName()}" is not available to this key. Change models.draft.model in config.json.`;
    default:
      return err.message;
  }
}

/** One Gemini call. There is no schema enforcement here, so the caller validates the JSON. */
export async function geminiJson({ system, prompt, timeoutMs = 300000 }) {
  const key = geminiKey();
  if (!key) throw new AttentionError('No Gemini key is set up.', { kind: 'gemini-off', actions: DRAFT_ACTIONS });
  let text;
  try {
    text = await generate(
      key,
      {
        systemInstruction: { parts: [{ text: system }] },
        contents: [{ role: 'user', parts: [{ text: prompt }] }],
        generationConfig: { responseMimeType: 'application/json', temperature: 0.7 },
      },
      timeoutMs,
    );
  } catch (err) {
    lastFailure = explain(err);
    throw new AttentionError(`${lastFailure} Try again later, or let Claude write the copy without a draft.`, { kind: `gemini-${err.reason}`, actions: DRAFT_ACTIONS });
  }
  lastFailure = null;
  try {
    return { data: extractJson(text) };
  } catch {
    throw Object.assign(new Error('Gemini answered, but not with valid JSON'), { badJson: true });
  }
}

/** Save a key after proving it works with one tiny request. An empty key turns Gemini off. */
export async function saveGeminiKey(input) {
  const key = String(input ?? '').trim();
  const secrets = readJson(SECRETS, {}) ?? {};
  if (!key) {
    delete secrets.geminiApiKey;
    writeJson(SECRETS, secrets);
    lastFailure = null;
    return geminiStatus();
  }
  if (!/^[\w-]{20,120}$/.test(key)) throw new HttpError(400, 'That does not look like a Gemini key. Paste the key exactly as Google AI Studio shows it.');
  try {
    await generate(key, { contents: [{ role: 'user', parts: [{ text: 'Reply with the single word OK.' }] }] }, 30000);
  } catch (err) {
    throw new HttpError(400, `The key was not saved. ${explain(err)}`);
  }
  writeJson(SECRETS, { ...secrets, geminiApiKey: key });
  lastFailure = null;
  return geminiStatus();
}

/** `state` is "off" when no key is set: that is a normal way to run, not a fault. */
export function geminiStatus() {
  if (!geminiReady()) {
    return { ok: false, state: 'off', detail: 'Not set up, and not needed. Claude writes the copy on its own, still in two calls per site.' };
  }
  if (lastFailure) return { ok: false, state: 'error', detail: `Last draft failed: ${lastFailure}` };
  return { ok: true, state: 'ready', detail: `Ready (${modelName()}). Gemini writes the first draft, Claude edits it.` };
}
