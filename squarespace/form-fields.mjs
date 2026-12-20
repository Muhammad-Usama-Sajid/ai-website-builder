// Sets a page's FORM to exactly the design's fields (owner, 26 Nov: "build the forms exactly with the design's fields").
// Where Squarespace keeps a form (measured read-only, 26 Nov): the page document's form block holds only a formId
// (website.components.form, value.formId); the form itself is GET /api/rest/forms/<formId>: { name, fields: [JSON strings],
// parsedFields: [objects], submitButtonText, submissionMessage, disclaimerMessage, connectedBackends, captcha... }. Field
// objects seen on this site: { id: "<type>-<uuid>", type, title, name, required, description, placeholder, locked } with
// type name / email (email: true) / text (text: true) / textarea (textarea: true).
// The write: PUT /api/rest/forms/<formId> with the same object (fields as JSON strings), X-CSRF-Token = crumb, inside the
// shared save queue; backup file first (data/copies/<key>/form-backups/), GET back: every design field (title, type,
// options, required) and the submit text must read back, the form's other settings (storage, messages, captcha) must be
// unchanged; then the PUBLIC page must show every field's label: on any difference the backup is PUT back.
// NOT PROVEN YET (no write was allowed while measuring): the PUT address and the JSON of field types this site has no
// example of (date, select, phone, checkbox). The read-back and the public-page check catch a wrong shape and restore.
// If the save call is refused, the form is left as it was and the run says so: the editor's form panel is then the way
// (Edit form > Fields), done by hand or by a later editor step.
//   SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/form-fields.mjs <clientId> <page> [--real-page] [--dry]
import fs from 'node:fs';
import path from 'node:path';
import crypto from 'node:crypto';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';
import { designForm } from './form-design.mjs';
import { stopAndTell } from './stop-tell.mjs';
const HERE = path.dirname(fileURLToPath(import.meta.url));
const ROOT = path.join(HERE, '..');
const require = createRequire(path.join(ROOT, 'package.json'));
const readJson = (f, d = null) => { try { return JSON.parse(fs.readFileSync(f, 'utf8')); } catch { return d; } };
const canon = (v) => (Array.isArray(v) ? v.map(canon) : v && typeof v === 'object' ? Object.fromEntries(Object.keys(v).sort().map((k) => [k, canon(v[k])])) : v);
const low = (s) => String(s ?? '').replace(/\s+/g, ' ').trim().toLowerCase();
const args = process.argv.slice(2).filter((a, i, all) => !a.startsWith('--') && all[i - 1] !== '--url');
const DRY = process.argv.includes('--dry'); const REAL = process.argv.includes('--real-page');
const [clientId, pageName] = args;
const SITE = String(process.env.SQSP_SITE_URL ?? '').replace(/\/+$/, '');

/** A Squarespace field object for a design field (keeps the existing field's id when one has the same title). */
/** --options "<title>=a|b|c": fills the choices of the ONE dropdown with that title and no choices (pure; changes the
 *  field in place). -> the field, or null (no such empty dropdown). */
export function fillOptions(fields, spec) {
  const m = /^([^=]+)=(.+)$/.exec(String(spec ?? '')); if (!m) return null;
  const want = low(m[1]); const opts = m[2].split('|').map((s) => s.trim()).filter(Boolean);
  const f = (fields ?? []).find((x) => x.type === 'select' && !x.options?.length && low(x.title) === want);
  if (!f || !opts.length) return null;
  f.options = opts; return f;
}
export function fieldFor(f, old) {
  const id = old?.type === f.type && old?.id ? old.id : `${f.type}-${crypto.randomUUID()}`;
  const base = { description: '', id, locked: false, required: !!f.required, title: f.title, type: f.type, name: old?.name ?? `${f.title} 1` };
  if (f.type === 'email') return { ...base, email: true, placeholder: f.placeholder ?? '' };
  if (f.type === 'text') return { ...base, text: true, placeholder: f.placeholder ?? '' };
  if (f.type === 'textarea') return { ...base, textarea: true, maxLength: '', placeholder: f.placeholder ?? '' };
  if (f.type === 'phone') return { ...base, phone: true, placeholder: f.placeholder ?? '' };
  if (f.type === 'date') return { ...base, date: true };
  if (f.type === 'select') return { ...base, select: true, options: [...(f.options ?? [])], placeholder: f.placeholder ?? '' };
  if (f.type === 'checkbox') return { ...base, checkbox: true, options: [...(f.options ?? [])] };
  // radio (12 Dec 2026, a sketch form's choice line): the shape as checkbox / select; NOT PROVEN until a site read it back
  if (f.type === 'radio') return { ...base, radio: true, options: [...(f.options ?? [])] };
  return { ...base, type: 'text', text: true, placeholder: f.placeholder ?? '' };
}

/** The form object the page should have: the design's fields (and consent as a checkbox), its submit text. */
/** Do the form's fields already match the design's (pure)? title, type, options, required AND the placeholder (14 Dec
 *  2026: a sketch box's words inside the box are its placeholder; the old check said "nothing to do" with empty boxes). */
export function fieldsSame(parsed, olds) {
  const key = (p) => ({ t: low(p.title), y: p.type, o: p.options ?? null, r: !!p.required, ph: low(p.placeholder ?? '') });
  return JSON.stringify(canon((parsed ?? []).map(key))) === JSON.stringify(canon((olds ?? []).map(key)));
}
/** The form ids of a page document's form blocks, in page order (pure). */
export function formIdsOf(doc) {
  return (doc?.regions ?? []).flatMap((r) => r.sections ?? []).flatMap((s) => Object.values(s.fluidEngineContext?.gridContents ?? {})).map((g) => g?.content?.value?.value?.formId).filter(Boolean);
}
/**
 * THE form of a page (pure). FORMS LIVE ON THE SAMPLES PAGE (owner, 8 Dec 2026; proven on the practice site the same day:
 * removing the block a form was MADE in deletes the form, and every page whose form block points at it loses its form;
 * removing a block that only points at a form keeps it). So the form a site uses is made on its empty samples page
 * (zz-layout-samples), where nothing removes it, and real pages point at it by page data. A page with several forms
 * (the samples page) names the one to set: --form <formId>.
 */
export function pickFormId(doc, want = null) {
  const ids = formIdsOf(doc);
  if (want) { if (!ids.includes(want)) throw new Error(`form ${want} is not on this page (its forms: ${ids.join(', ') || 'none'})`); return want; }
  if (ids.length !== 1) throw new Error(`the page has ${ids.length} form block(s); name the one to set with --form <formId>`);
  return ids[0];
}

export function planForm(cur, design) {
  const olds = cur.parsedFields ?? (cur.fields ?? []).map((s) => { try { return JSON.parse(s); } catch { return null; } }).filter(Boolean);
  const wanted = [...design.fields];
  if (design.consent?.text) wanted.push({ title: '', type: 'checkbox', required: !!design.consent.required, options: [design.consent.text], placeholder: '' });
  const taken = new Set();
  const parsed = wanted.map((f) => { const old = olds.find((o) => !taken.has(o) && low(o.title) === low(f.title) && o.type === f.type); if (old) taken.add(old); return fieldFor(f, old); });
  const next = { ...cur, fields: parsed.map((p) => JSON.stringify(p)), parsedFields: parsed };
  if (design.submit) next.submitButtonText = design.submit;
  return { next, parsed, olds };
}

/**
 * The body the EDITOR sends (read from its form model, squarespace-models-form-base, 26 Nov: a plain PUT of the GET object
 * answered HTTP 500): PUT /api/rest/forms/<id> with { form, backendConnectionConfigs, removedBackends }. In form: the fields
 * as JSON strings, submissionMessage and disclaimerMessage as JSON strings, no connectedBackends / backendConnectionConfigs
 * / parsed* copies. The form's storage goes as backendConnectionConfigs built from its connected backends (an email
 * backend: { _type: 'emailConnect', connectionState, email }), so a save never disconnects where submissions go.
 */
export function envelope(obj) {
  const form = {};
  for (const [k, v] of Object.entries(obj)) { if (/^parsed/.test(k) || k === 'connectedBackends' || k === 'backendConnectionConfigs') continue; form[k] = v; }
  form.fields = (obj.parsedFields ?? (obj.fields ?? []).map((f) => (typeof f === 'string' ? JSON.parse(f) : f))).map((f) => JSON.stringify(f));
  const msg = (v, p) => (typeof v === 'string' ? v : JSON.stringify(v ?? p ?? { html: '' }));
  form.submissionMessage = msg(obj.submissionMessage, obj.parsedSubmissionMessage);
  form.disclaimerMessage = msg(obj.disclaimerMessage, obj.parsedDisclaimerMessage);
  form.removedConnectedBackends = [];
  const EMAIL = 3; const CONNECTED = 1; const PENDING = 2;
  const configs = (obj.connectedBackends ?? []).filter((b) => b && b.backendType === EMAIL && b.backendId && (b.connectionState === CONNECTED || b.connectionState === PENDING)).map((b) => ({ _type: 'emailConnect', connectionState: b.connectionState, email: b.backendId }));
  const other = (obj.connectedBackends ?? []).filter((b) => b && b.backendType !== EMAIL);
  if (other.length) throw new Error(`the form stores submissions in ${other.length} other place(s) (not email): a save could disconnect them; use the editor's form panel`);
  return JSON.stringify({ form, backendConnectionConfigs: configs, removedBackends: [] });
}

async function call({ url, body }) {
  const crumb = (document.cookie.match(/(?:^|; )crumb=([^;]+)/) || [])[1] || '';
  const r = await fetch(url, body == null ? { credentials: 'include', cache: 'no-store' } : { method: 'PUT', credentials: 'include', headers: { 'Content-Type': 'application/json', 'X-CSRF-Token': decodeURIComponent(crumb) }, body });
  return { status: r.status, text: await r.text(), crumb: !!crumb };
}

if (process.argv[1] && path.basename(process.argv[1]).startsWith('form-fields')) {
  if (!clientId || !pageName || !SITE) { console.log('Usage: SQSP_SITE_URL=<site> SQSP_SHARED_CDP=http://127.0.0.1:9555 node squarespace/form-fields.mjs <clientId> <page> [--real-page] [--dry]'); process.exitCode = 1; }
  else await main().catch((e) => { console.log(`FAILED: ${String(e.message).split('\n')[0]}`); process.exitCode = 1; });
}

async function main() {
  const design = designForm(clientId, pageName);
  if (!design?.fields?.length) throw new Error(`the design of "${pageName}" has no form (design/free-design-${pageName}.html)`);
  // --options "<field title>=a|b|c" (15 Dec 2026): the choices of a dropdown the design draws WITHOUT its choices (the
  // build plan names them); only an empty dropdown is filled, never a design's own choices changed
  const oa = process.argv.indexOf('--options');
  if (oa > 0) {
    const done = fillOptions(design.fields, process.argv[oa + 1]);
    if (!done) throw new Error(`--options: no dropdown without choices has that title (${process.argv[oa + 1]})`);
    console.log(`choices of "${done.title}" from --options: ${done.options.join(' | ')}`);
  }
  for (const f of design.fields) if (f.type === 'select' && !f.options?.length) throw new Error(`the dropdown "${f.title}" has no choices in the design: pass --options "${f.title}=a|b|c" (from the build plan)`);
  // --url <urlId>: a page being built (not in build.json yet; the build calls this after its form block exists)
  const ua = process.argv.indexOf('--url'); const urlOver = ua > 0 ? process.argv[ua + 1] : null;
  const bp = urlOver ? { urlId: urlOver, key: `d-${clientId}-${pageName}` } : readJson(path.join(ROOT, 'data', 'clients', clientId, 'build.json'))?.pages?.[pageName];
  if (!bp?.urlId) throw new Error(`no urlId for "${pageName}" in build.json`);
  if (!DRY && !REAL && !/(test|copy)/i.test(bp.urlId)) throw new Error(`/${bp.urlId} is not a test copy (pass --real-page for a real page)`);
  const { chromium } = require('playwright-core');
  const { withSaveLock } = await import('./runtime.js');
  const browser = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 120000 });
  const tab = await browser.contexts()[0].newPage();
  try {
    await tab.goto(`${SITE}/robots.txt`, { timeout: 90000 });
    let cid = null;
    // W3b G4: a lost sign-in (401 / 403) STOPS at once and is told on the board (no waiting it out)
    for (let t = 0; t < 8 && !cid; t++) { cid = await tab.evaluate(async (u) => { const r = await fetch(`/${u}?format=json`, { credentials: 'include' }); if (r.status === 401 || r.status === 403) return 'SIGN-IN ' + r.status; try { return (await r.json()).collection?.id ?? null; } catch { return null; } }, bp.urlId); if (String(cid).startsWith('SIGN-IN')) throw stopAndTell('sign-in lost', `/${bp.urlId} answered HTTP ${String(cid).slice(8)}`, { site: SITE }); if (!cid) await tab.waitForTimeout(20000); }
    if (!cid) throw new Error(`no collection id for /${bp.urlId}`);
    const pageDoc = await tab.evaluate(call, { url: `/api/pages/by-collection-id/${cid}` });
    if (pageDoc.status !== 200) throw new Error(`page read failed (HTTP ${pageDoc.status})`);
    const doc = JSON.parse(pageDoc.text);
    const fa = process.argv.indexOf('--form');
    const formId = pickFormId(doc, fa > 0 ? process.argv[fa + 1] : null); const url = `/api/rest/forms/${formId}`;
    const got = await tab.evaluate(call, { url });
    if (got.status !== 200) throw new Error(`form read failed (HTTP ${got.status})`);
    const cur = JSON.parse(got.text);
    const { next, parsed, olds } = planForm(cur, design);
    const show = (f) => `${f.type}${f.title ? ` "${f.title}"` : ''}${f.options ? ` [${f.options.join(' | ').slice(0, 80)}]` : ''}${f.required ? ' required' : ''}`;
    console.log(`form ${formId} on /${bp.urlId}: ${olds.length} field(s) now: ${olds.map(show).join(', ')}; submit "${cur.submitButtonText ?? ''}"`);
    console.log(`the design's form: ${parsed.length} field(s): ${parsed.map(show).join(', ')}; submit "${next.submitButtonText ?? ''}"`);
    const same = fieldsSame(parsed, olds) && (cur.submitButtonText ?? '') === (next.submitButtonText ?? '');
    if (same) { console.log('NOTHING TO DO: the form already has the design\'s fields'); return; }
    if (DRY) { const env = JSON.parse(envelope(next)); console.log(`DRY body (PUT ${url}): { form: { ${Object.keys(env.form).join(", ")} } (fields: ${env.form.fields.length} JSON strings), backendConnectionConfigs: ${env.backendConnectionConfigs.length} (${env.backendConnectionConfigs.map((c) => c._type).join(", ") || "none"}), removedBackends: [] }`); }
    if (DRY) { console.log(`DRY: would set the form to the ${parsed.length} design field(s) above (kept ${parsed.filter((p) => olds.some((o) => o.id === p.id)).length} existing field id(s)); nothing saved`); return; }
    const bdir = path.join(ROOT, 'data', 'copies', bp.key ?? `d-${clientId}-${pageName}`, 'form-backups'); fs.mkdirSync(bdir, { recursive: true });
    const bf = path.join(bdir, `${formId}-${new Date().toISOString().replace(/[:.]/g, '-')}.json`); fs.writeFileSync(bf, got.text);
    const out = await withSaveLock(async () => {
      const put = await tab.evaluate(call, { url, body: envelope(next) });
      if (put.status < 200 || put.status >= 300) return { refused: put.status, text: put.text.slice(0, 200) };
      // The editor takes the saved form's id from the answer and points the block at it when it changed (cover-page form
      // editor: onSaved(id) -> formId). A changed id is reported (the block is NOT repointed here: the chain decides).
      let savedId = null; try { savedId = JSON.parse(put.text)?.id ?? null; } catch { /* no body */ }
      if (savedId && savedId !== formId) return { newId: savedId };
      const back = await tab.evaluate(call, { url });
      const after = JSON.parse(back.text);
      const ap = after.parsedFields ?? (after.fields ?? []).map((s) => JSON.parse(s));
      const fieldsOk = JSON.stringify(canon(ap.map((p) => ({ t: low(p.title), y: p.type, o: p.options ?? null, r: !!p.required })))) === JSON.stringify(canon(parsed.map((p) => ({ t: low(p.title), y: p.type, o: p.options ?? null, r: p.required }))));
      const keep = (o) => JSON.stringify(canon({ b: o.connectedBackends, s: o.submissionMessage, d: o.disclaimerMessage, c: o.captchaEnabled, r: o.successRedirect }));
      const ok = fieldsOk && (after.submitButtonText ?? '') === (next.submitButtonText ?? '') && keep(after) === keep(cur);
      if (!ok) { const r = await tab.evaluate(call, { url, body: envelope(cur) }); return { restored: r.status, why: fieldsOk ? 'the form\'s other settings changed' : 'the fields did not read back as sent' }; }
      return { ok: true };
    });
    if (out.refused) { console.log(`REFUSED: the form save address answered HTTP ${out.refused} (${out.text}); the form is unchanged. FALLBACK: the editor's form panel (Edit form > Fields).`); process.exitCode = 1; return; }
    if (out.newId) { console.log(`SAVED AS A NEW FORM ${out.newId} (the block still points at ${formId}): the page's form block must be pointed at the new id (page data); nothing else was changed. Backup of the old form: ${bf}`); process.exitCode = 1; return; }
    if (out.restored) { console.log(`RESTORED: ${out.why}; the backup was put back (HTTP ${out.restored}; ${bf})`); process.exitCode = 1; return; }
    // the PUBLIC page must show every design field's label (a field shape Squarespace does not draw is a failure)
    await tab.evaluate(({ src }) => { document.body.innerHTML = ''; const f = document.createElement('iframe'); f.id = 'v'; f.src = src; f.style.cssText = 'width:1440px;height:1200px;border:0'; document.body.appendChild(f); }, { src: `${SITE}/${bp.urlId}?x=${Date.now()}` });
    const fr = await (await tab.waitForSelector('#v')).contentFrame();
    await fr.waitForLoadState('load', { timeout: 90000 }).catch(() => {}); await tab.waitForTimeout(5000);
    const labels = await fr.evaluate(() => [...document.querySelectorAll('form label, form legend, form .title')].map((e) => e.textContent.replace(/\s+/g, ' ').trim().toLowerCase()));
    const missing = parsed.filter((p) => p.title && !labels.some((l) => l.includes(low(p.title))));
    if (missing.length) {
      await withSaveLock(() => tab.evaluate(call, { url, body: envelope(cur) }));
      console.log(`RESTORED: the page does not show ${missing.map((p) => `"${p.title}"`).join(', ')} (a field shape Squarespace did not take); the backup was put back (${bf})`); process.exitCode = 1; return;
    }
    // the plan follows: a design text drawn INSIDE the form (its consent line) leaves the plan once the form has it (exact-place)
    fs.writeFileSync(path.join(ROOT, 'data', 'clients', clientId, 'design', `form-set-${pageName}.json`), JSON.stringify({ formId, at: new Date().toISOString(), fields: parsed.map((p) => p.title || p.type) }, null, 1));
    console.log(`FORM SET: ${parsed.length} field(s) as the design, submit "${next.submitButtonText}"; read back and shown on the page; backup ${bf}`);
  } finally { await tab.close().catch(() => {}); await browser.close().catch(() => {}); }
}
