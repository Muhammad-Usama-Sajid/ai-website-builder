// The card's platform choice (Squarespace / Shopify), job kind (new / revision) and the Shopify panel:
// store address, "Connect store", and a REVISION: the owner's comments -> change list -> work copy ->
// before/after pictures -> "Approve and publish" / "Undo". Server side: server/shopify/ (owner, 2026-11-23).
import { API, api, esc } from './core.js';

const STAGE_TEXT = {
  queued: 'Starting',
  connect: 'Connecting to the store',
  backup: 'Backing up the live theme (a copy in the store + a copy on this PC)',
  pull: 'Downloading the theme files',
  before: 'Taking "before" pictures',
  plan: 'Claude is reading your comments and the theme (1 call)',
  push: 'Uploading the changed files to the work copy (never the live theme)',
  after: 'Taking "after" pictures',
};

/** Platform and job kind, shown at the top of the Website section of every card. */
export function platformBlock(job) {
  const s = job.shopify ?? {};
  const platform = s.platform ?? 'squarespace';
  const kind = s.kind ?? 'new';
  const opt = (name, value, now, label) => `<label class="seg"><input type="radio" name="${name}" value="${value}" data-shop-set="${name}"${now === value ? ' checked' : ''}>${label}</label>`;
  return `<div class="platform-row" role="group" aria-label="Platform and job">
    <span class="hint">Platform</span>${opt('platform', 'squarespace', platform, 'Squarespace')}${opt('platform', 'shopify', platform, 'Shopify')}
    <span class="hint">Job</span>${opt('kind', 'new', kind, 'New website')}${opt('kind', 'revision', kind, 'Change existing website')}
  </div>`;
}

export const isShopify = (job) => job.shopify?.platform === 'shopify';

const shot = (job, name) => `${API}/api/jobs/${esc(job.id)}/shopify/shots/${esc(name)}`;

function picturesRow(job, r) {
  const pick = (list, view) => (list ?? []).find((x) => x.view === view && x.path === '/');
  const pairs = ['desktop', 'phone'].map((view) => [pick(r.before, view), pick(r.after, view), view]).filter(([b, a]) => b || a);
  if (!pairs.length) return '';
  return `<div class="shop-shots">${pairs.map(([b, a, view]) => `<figure><figcaption>${view === 'desktop' ? 'Desktop' : 'Phone'}: before → after</figcaption>
    <div class="pair">${b ? `<a href="${shot(job, b.file)}" target="_blank" rel="noopener"><img src="${shot(job, b.file)}" alt="Before, ${view}" loading="lazy"></a>` : '<span class="hint">no picture</span>'}
    ${a ? `<a href="${shot(job, a.file)}" target="_blank" rel="noopener"><img src="${shot(job, a.file)}" alt="After, ${view}" loading="lazy"></a>` : '<span class="hint">no picture yet</span>'}</div></figure>`).join('')}</div>`;
}

function changeList(r) {
  const changes = r.plan?.changes ?? [];
  if (!changes.length) return '';
  return `<p>${esc(r.plan.summary ?? '')}</p><ol class="shop-changes">${changes.map((c) => `<li><strong>${esc(c.explain)}</strong>
    <span class="hint">“${esc(c.request)}” · ${esc(c.where)}${c.edits?.length ? ` · ${c.edits.map((e) => esc(e.file)).filter((v, i, a) => a.indexOf(v) === i).join(', ')}` : ''}</span>
    ${c.manual ? `<span class="notice warn">For you: ${esc(c.manual)}</span>` : ''}</li>`).join('')}</ol>
    ${(r.plan.questions ?? []).length ? `<p class="notice warn">Questions: ${r.plan.questions.map(esc).join(' · ')}</p>` : ''}`;
}

/** The Shopify panel (replaces the Squarespace site and design blocks on a Shopify card). */
export function shopifyBlock(job) {
  const s = job.shopify ?? {};
  const c = s.connection;
  const r = s.revision ?? {};
  const connected = c?.ok && c.store === s.store;
  const store = `<label class="stack-label">Store address (the part before .myshopify.com)
      <input id="shop-store" value="${esc((s.store ?? '').replace(/\.myshopify\.com$/, ''))}" placeholder="e.g. ruf28d-v0" autocomplete="off" spellcheck="false">
    </label>
    <div class="actions"><button type="button" data-shop="save-store">Save</button>
      <button type="button" class="${connected ? '' : 'primary'}" data-shop="connect"${s.store ? '' : ' disabled'}>Connect store</button>
      ${s.testStore ? '<span class="pill warn">Test store: never published</span>' : ''}</div>
    ${c ? `<p class="notice ${c.ok ? 'ok' : 'alert'}">${c.ok ? `Connected: ${c.themes} themes, live theme “${esc(c.live?.name ?? '?')}”, room for ${c.roomForCopies} more copies.` : esc(c.error)}${c.link ? ` <a href="${esc(c.link)}" target="_blank" rel="noopener">Open the link</a>` : ''}</p>` : ''}
    ${!connected && c?.kind === 'login' ? '<p class="hint">Run sign-in-shopify.cmd in the tool folder (or add the store\'s Theme Access password below), then Connect again.</p>' : ''}
    <details class="shop-pass"><summary>Client store: Theme Access password</summary>
      <p class="hint">From the client's free Theme Access app (starts with shptka_). Kept only on this PC, never on the card.${s.hasPassword ? ' A password is saved.' : ''}</p>
      <input id="shop-password" type="password" autocomplete="off" placeholder="shptka_…"><div class="actions"><button type="button" data-shop="save-password">Save password</button></div>
    </details>
    <details class="shop-pass"><summary>Store is password-protected (coming soon page)</summary>
      <p class="hint">The storefront password (Online Store > Preferences), so the tool can take before/after pictures. Kept only on this PC.</p>
      <input id="shop-store-password" type="password" autocomplete="off"><div class="actions"><button type="button" data-shop="save-store-password">Save</button></div>
    </details>`;

  // Shopify job: a new store or a change to an existing one (the Squarespace kinds are chosen in the kind row).
  const k = s.kind ?? 'new';
  const opt = (value, label) => `<label class="seg"><input type="radio" name="kind" value="${value}" data-shop-set="kind"${k === value ? ' checked' : ''}>${label}</label>`;
  const jobRow = `<div class="platform-row" role="group" aria-label="Shopify job"><span class="hint">Job</span>${opt('new', 'New store')}${opt('revision', 'Change existing store')}</div>`;
  if (k !== 'revision') {
    return `${jobRow}${store}<p class="notice">New Shopify store: the Home page is designed first from the card (Horizon theme), then the other pages after you approve it. This part of the tool is being built; use "Change existing store" for revisions now.</p>`;
  }

  let body;
  if (r.status === 'running') {
    body = `<p class="status busy"><span class="spinner" aria-hidden="true"></span>${esc(STAGE_TEXT[r.stage] ?? 'Working')}…</p>`;
  } else if (r.status === 'attention') {
    body = `<p class="notice alert">${esc(r.error?.message ?? 'Stopped')}${r.error?.link ? ` <a href="${esc(r.error.link)}" target="_blank" rel="noopener">Open the link</a>` : ''}</p>
      ${changeList(r)}
      <div class="actions"><button type="button" class="primary" data-shop="start">Try again</button>
      ${r.error?.kind === 'drift' ? '<button type="button" data-shop="publish-force">Publish anyway</button>' : ''}</div>`;
  } else if (r.status === 'review') {
    body = `${changeList(r)}${picturesRow(job, r)}
      <div class="actions">${r.previewUrl ? `<a class="button" href="${esc(r.previewUrl)}" target="_blank" rel="noopener">Open the preview</a>` : ''}
        ${r.editorUrl ? `<a class="button" href="${esc(r.editorUrl)}" target="_blank" rel="noopener">Open in the theme editor</a>` : ''}
        ${s.testStore ? '<span class="hint">Test store: the work copy stays unpublished.</span><button type="button" data-shop="discard">Delete the test copy</button>' : '<button type="button" class="primary" data-shop="publish">Approve and publish</button><button type="button" data-shop="discard">Throw away the work copy</button>'}</div>
      <label class="stack-label">Not right? Write what should change (added as a comment, then redone on the same work copy)
        <textarea id="shop-extra" rows="2" placeholder="e.g. The heading should be bigger, and keep the old banner picture"></textarea></label>
      <div class="actions"><button type="button" data-shop="redo">Redo with these changes</button></div>`;
  } else if (r.status === 'published') {
    body = `<p class="notice ok">Published ${esc(new Date(r.publishedAt).toLocaleString())}. The old theme is kept as the way back.</p>
      <div class="actions"><button type="button" data-shop="undo">Undo (put the old theme back)</button>
      <button type="button" data-shop="start-fresh">Start a new revision</button></div>`;
  } else {
    body = `<p class="hint">Write the changes you want in the card's description or comments (one request per line is easiest). The tool backs up the live theme, makes a work copy, applies the changes there, checks them, and shows you before/after pictures. Nothing goes live until you approve.</p>
      <div class="actions"><button type="button" class="primary" data-shop="start"${connected ? '' : ' disabled title="Connect the store first"'}>Start revision</button></div>`;
  }
  return `${jobRow}${store}<h4 class="shop-h">Revision</h4>${body}`;
}

// The old Squarespace revision planner ("Read the changes", siteRevisionBlock) was removed on 28 Nov 2026 (owner:
// the old slow method is switched off). A Squarespace revision card now shows latest.js revisionPanel: checklist +
// backups + quick edits. The old code is in archive/old-slow-method/backup-2026-11-28/extension/js/shopify.js.

/** Clicks and changes in the platform row and the Shopify panel. */
export async function shopifyAction(action, job, root, el = null) {
  const base = `/api/jobs/${job.id}/shopify`;
  const patch = (body) => api(base, { method: 'PATCH', body });
  switch (action) {
    case 'set':
      return patch({ [el.name]: el.value });
    case 'save-store':
      return patch({ store: root.querySelector('#shop-store')?.value ?? '' });
    case 'save-password': {
      const pw = root.querySelector('#shop-password')?.value.trim();
      if (!pw) throw new Error('Paste the Theme Access password first.');
      return patch({ password: pw });
    }
    case 'save-store-password': {
      const pw = root.querySelector('#shop-store-password')?.value.trim();
      if (!pw) throw new Error('Type the storefront password first.');
      return patch({ storePassword: pw });
    }
    case 'connect':
      return api(`${base}/connect`, { method: 'POST', timeout: 180000 });
    case 'start':
      return api(`${base}/revision`, { method: 'POST', body: { action: 'start' } });
    case 'start-fresh':
      return api(`${base}/revision`, { method: 'POST', body: { action: 'start', fresh: true } });
    case 'redo': {
      const extra = root.querySelector('#shop-extra')?.value.trim();
      if (!extra) throw new Error('Write what should change first.');
      await api(`/api/jobs/${job.id}/comments`, { method: 'POST', body: { text: `Revision feedback: ${extra}` } }).catch(() => {});
      return api(`${base}/revision`, { method: 'POST', body: { action: 'start' } });
    }
    case 'publish':
      if (!confirm('Publish the work copy? It becomes the live theme; the old one is kept as the way back.')) return null;
      return api(`${base}/revision`, { method: 'POST', body: { action: 'publish' }, timeout: 300000 });
    case 'publish-force':
      if (!confirm('Someone edited the live theme after the copy was made. Publishing anyway undoes those edits. Continue?')) return null;
      return api(`${base}/revision`, { method: 'POST', body: { action: 'publish', force: true }, timeout: 300000 });
    case 'discard':
      if (!confirm('Delete the work copy from the store? The live theme is not touched.')) return null;
      return api(`${base}/revision`, { method: 'POST', body: { action: 'discard' }, timeout: 180000 });
    case 'undo':
      if (!confirm('Put the previous live theme back?')) return null;
      return api(`${base}/revision`, { method: 'POST', body: { action: 'undo' }, timeout: 300000 });
    default:
      throw new Error(`Unknown action ${action}`);
  }
}
