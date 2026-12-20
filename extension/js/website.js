// The website builder's parts of the board: the client details form, the Website
// section of a card, and the model status dots in the top bar.
// THE LATEST METHOD ONLY (owner, 28 Nov 2026 night): a new-site card has ONE main button that starts the free design
// (Home first), then the approval, then the page-data build; a revision card has "Start revision" (latest.js). The old
// slow method's buttons (Generate site, Read the copy, Approve for build, Rewrite the copy, Read the whole card again,
// Design the Home page as a grid ...) are gone; the old file is in archive/old-slow-method/backup-2026-11-28/.
import { $, API, S, api, esc, goTo, hooks, onRender, plural, refresh, toast } from './core.js';
import { buildAskedNote, isShopifyNew, kindOf, newSiteStart, panelFor, stepLine } from './latest.js';

export const BRIEF_LABELS = [
  ['niche', 'Industry'], ['location', 'Location'], ['goal', 'Goal'], ['services', 'Services'], ['audience', 'Customers'],
  ['tone', 'Tone'], ['brandColors', 'Colours'], ['facts', 'True facts'], ['testimonials', 'Testimonials'],
  ['referenceSites', 'Reference sites'], ['phone', 'Phone'], ['email', 'Email'], ['address', 'Address'], ['hours', 'Hours'], ['notes', 'Notes'],
];
const PROVIDERS = {
  gemini: { name: 'Gemini', role: 'Optional. Not used by the latest method.' },
  claude: { name: 'Claude', role: 'Designs the pages freely and does the builds and revisions. Uses your Claude plan.' },
};
/** What a drop does to the card's website. Same rules as dropEffect on the server (no drop starts the old method). */
export const DROP_HINT = {
  rebuild: 'Drop to put the site back in build',
  finish: 'Drop to mark the site as delivered',
  reopen: 'Drop to send the site back to review',
};

export function dropEffect(job, list) {
  switch (list.role) {
    case 'building':
      return job.status === 'done' ? 'rebuild' : null;
    case 'done':
      return job.status === 'building' ? 'finish' : null;
    case 'review':
      return job.status === 'building' || job.status === 'done' ? 'reopen' : null;
    default:
      return null;
  }
}

/** One line about the card's website for the card front: its kind and where it is in the latest method. */
export function siteLine(job) {
  const line = stepLine(job);
  if (!line) return '';
  const ok = /^(Built|Delivered|Revision done|Design approved)/.test(line);
  const waiting = /waiting for you/.test(line);
  return `<p class="status${ok ? ' ok' : waiting ? ' warn' : ''}">${esc(line)}</p>`;
}

/** The Website section of a NEW-SITE card: start button, site address, old-method note. Buttons carry data-site. */
export function siteBlock(job) {
  const old = ['review', 'building', 'done', 'attention'].includes(job.status) && !job.design?.free
    ? '<p class="hint">This card has words from the old copy method, which is switched off. They stay on the card; the new design starts with Start.</p>'
    : '';
  const address = `<label class="stack-label">Squarespace site address
      <input id="site-url" value="${esc(job.build?.siteUrl ?? '')}" placeholder="https://example.squarespace.com" autocomplete="off">
    </label>
    <div class="actions"><button type="button" data-site="save-url">Save address</button>
      ${job.status === 'building' ? '<button type="button" data-site="done">Mark as delivered</button>' : ''}</div>`;
  return `${newSiteStart(job)}${old}${address}`;
}

/** The free design of a new-site card: every page with its pictures, the approval, then the build panel. */
export function designBlock(job) {
  const d = job.design;
  if (!d?.free || !d.freePages?.length) return '';
  const base = `${API}/design/mockup/${esc(job.id)}`;
  const shotUrl = (s) => `${API}/design/shots/${esc(job.id)}/${esc(s.file)}`;
  // Every designed page (design.freePages, Home first), each with its pictures and a link that opens the page.
  const slugs = d.freePages;
  const rows = slugs.map((slug) => {
    const page = slug === 'home' ? '/' : `/${slug}`;
    const name = slug === 'home' ? 'Home' : slug.replace(/-/g, ' ').replace(/\b\w/g, (c) => c.toUpperCase());
    const desk = (d.shots ?? []).find((s) => s.page === page && s.view === 'desktop');
    const phone = (d.shots ?? []).find((s) => s.page === page && s.view === 'phone');
    const open = `${base}?page=${encodeURIComponent(page)}`;
    return `<li>${desk ? `<a href="${open}" target="_blank" rel="noopener"><img class="design-thumb" src="${shotUrl(desk)}" alt="${esc(name)} page design, desktop" loading="lazy"></a>` : ''}
      <a href="${open}" target="_blank" rel="noopener"><strong>${esc(name)}</strong></a>
      ${desk ? ` · <a href="${shotUrl(desk)}" target="_blank" rel="noopener">desktop picture</a>` : ''}${phone ? ` · <a href="${shotUrl(phone)}" target="_blank" rel="noopener">phone picture</a>` : ''}</li>`;
  }).join('');
  const when = d.approvedAt ? ` on ${new Date(d.approvedAt).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' })}` : '';
  const delivered = job.listId === 'done';
  const shop = isShopifyNew(job);
  const builds = shop
    ? (delivered ? 'Built in Shopify.' : 'Claude builds it in a hidden Shopify theme and posts desktop and phone pictures in the comments. You publish.')
    : (delivered ? 'Built in Squarespace.' : 'Claude builds it in Squarespace (page data, shared browser, one page at a time) and posts each finished page in the comments.');
  const state = d.approved
    ? `<p class="notice ok">Approved by you${esc(when)}. ${builds}</p>`
    : slugs.length > 1 || d.onePage // a one-page site (landing page): its one page is the whole design
      ? `<p class="notice">Look at every page below. Happy with all of them? Approve, and the build starts. Want changes? Write them in the box below.</p>
        <div class="actions"><button type="button" class="primary" data-site="design-approve">Approve design and start the build</button></div>`
      : '';
  // Ask for design changes (owner, 29 Nov 2026): the text goes on the card AND into Claude's inbox (auto worker).
  const asked = (d.changeRequests ?? []).slice(-3).reverse().map((r) => `<li><span class="hint">${esc(new Date(r.at).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }))}${r.done ? ' · done' : ' · sent to Claude'}</span><br>${esc(r.text)}</li>`).join('');
  const changes = d.approved ? '' : `<div class="design-changes"><h4>Want changes?</h4>
    <p class="hint">Write what should change (any page, colours, photos, text). It goes straight to Claude, who changes the design and puts new pictures here.</p>
    <textarea data-design-changes rows="4" placeholder="Example: make the logo bigger, use a lighter background, another hero photo..." aria-label="Design changes"></textarea>
    <div class="actions"><button type="button" data-site="design-changes">Send changes to Claude</button></div>
    ${asked ? `<ul class="design-change-list">${asked}</ul>` : ''}</div>`;
  return `<div class="design-block"><h4>Design</h4>
    <p class="notice ok">Free design by Claude: ${plural(slugs.length, 'page')}.</p>
    ${state}
    <ul class="design-pages design-thumbs">${rows}</ul>${changes}</div>
    ${d.approved && !delivered && !shop ? `<div class="design-block"><h4>Build in Squarespace</h4><div data-build-job="${esc(job.id)}"><p class="hint">Reading the build status…</p></div></div>` : ''}`;
}

// ------------------------------------------------------------------ Squarespace build status

const STAGE_LABEL = { waiting: 'waiting', build: 'building the desktop layout', phone: 'laying out the phone view', settings: 'final desktop repair', done: 'built', failed: 'failed', stopped: 'stopped' };

/** The build panel's content from data/clients/<id>/build.json (written by squarespace/build-design.js). */
function buildPanel(b) {
  const running = b.running;
  const pages = Object.values(b.pages ?? {});
  const rows = pages.map((p) => {
    const pic = p.picture ? ` · <a href="${API}/built/${esc(p.key)}/copy-desktop.jpg" target="_blank" rel="noopener">picture</a>` : '';
    const notes = (p.notes ?? []).filter((n) => /stock photo/.test(n)).length;
    return `<li><strong>${esc(String(p.title ?? '').replace(/^ZZ /, ''))}</strong>: ${esc(STAGE_LABEL[p.stage] ?? p.stage ?? '')}${p.stage === 'done' && p.differences ? ` (${plural(p.differences, 'difference')} from the design)` : ''}${pic}
      ${p.error ? `<br><span class="hint">${esc(p.error)}</span>` : ''}${notes ? `<br><span class="hint">${plural(notes, 'stock photo')} still to choose (labelled stand-ins for now)</span>` : ''}
      ${running && p.now && !['done', 'failed', 'waiting'].includes(p.stage) ? `<br><span class="hint">${esc(p.now)}</span>` : ''}</li>`;
  }).join('');
  const head = running
    ? `<p class="status busy"><span class="spinner" aria-hidden="true"></span>Building ${pages.length} page(s) in the shared browser (page data), one after another. You can close this window; it keeps going.</p>`
    : b.status === 'done' ? '<p class="notice ok">Every page is built.</p>'
      : b.status === 'stopped' ? '<p class="notice warn">Stopped. Ask for the build again to carry on where it stopped.</p>'
        : b.status ? `<p class="notice alert">${esc((b.log ?? []).slice(-1)[0] ?? 'The build stopped.')}</p>`
          : b.asked ? buildAskedNote(b.asked)
            : '<p class="hint">Claude builds every page in Squarespace with the latest method: the page data in the shared browser, one page at a time.</p>';
  const start = running ? '<button type="button" data-site="sqsp-stop">Stop</button>'
    : `<button type="button" class="primary" data-site="sqsp-build">${b.status || b.asked ? 'Ask for the build again' : 'Build in Squarespace'}</button>`;
  return `${head}${rows ? `<ul class="design-pages">${rows}</ul>` : ''}<div class="actions">${start}</div>
    <p class="hint">One page at a time per site: Squarespace refuses two saves on the same site at once. The build never falls back to the slow editor method; it stops and says why.</p>`;
}

// Fills every build panel on screen, and keeps it current while a build runs.
setInterval(async () => {
  for (const el of document.querySelectorAll('[data-build-job]')) {
    if (el.contains(document.activeElement) && document.activeElement.tagName === 'SELECT') continue; // the owner is choosing
    try {
      const b = await api(`/api/jobs/${el.dataset.buildJob}/sqsp-build`);
      const html = buildPanel(b);
      if (el.dataset.html !== html) { el.innerHTML = html; el.dataset.html = html; }
    } catch { /* the server may be restarting */ }
  }
}, 4000);

/** The client's brief, folded, for the card window. */
export function briefBlock(job) {
  const rows = BRIEF_LABELS.filter(([key]) => job.brief[key]).map(([key, label]) => `<div><dt>${label}</dt><dd>${esc(job.brief[key])}</dd></div>`);
  return `<details class="brief"><summary>Client details</summary>${rows.length ? `<dl>${rows.join('')}</dl>` : '<p class="hint">No client details yet.</p>'}
    <div class="actions"><button type="button" data-site="edit">Edit client details</button></div></details>`;
}

/** Run a Website button for `job`. `root` is where its fields are. Returns after the change. */
export async function siteAction(action, job, root) {
  const base = `/api/jobs/${job.id}`;
  const post = (path, body = {}) => api(`${base}${path}`, { method: 'POST', body });
  switch (action) {
    case 'edit':
      return openBriefForm(job);
    case 'start': {
      const r = await post('/start');
      const step = r?.started?.step;
      toast(panelFor(job) === 'revision'
        ? 'Revision started. Claude makes the checklist, the backups, then the quick edits.'
        : step === 'design-rest' ? 'Home approved. Claude designs the other pages next.'
          : step === 'build' ? 'Build asked for again. Claude runs it in the shared browser.'
            : 'Started. Claude designs the Home page first and puts it on this card.');
      return null;
    }
    case 'design-changes': {
      const box = root?.querySelector?.('[data-design-changes]') ?? document.querySelector('[data-design-changes]');
      const text = box?.value?.trim() ?? '';
      if (!text) { toast('Write what should change first.'); box?.focus(); return null; }
      await post('/design-changes', { text });
      if (box) box.value = '';
      toast('Sent to Claude. The design is changed and new pictures come on this card.');
      return null;
    }
    case 'design-approve':
      if (!confirm(`Approve every page of this design and start building it in ${isShopifyNew(job) ? 'Shopify (hidden theme)' : 'Squarespace'}?`)) return null;
      await post('/design-approve');
      toast('Approved. The card moves to Building; Claude builds it and posts each finished page here.');
      return null;
    case 'done':
      return post('/done');
    case 'sqsp-build': {
      const r = await post('/sqsp-build', { parallel: 1 });
      toast(r?.message ?? 'Building in Squarespace. Progress shows here; it keeps going if you close the card.');
      return null;
    }
    case 'sqsp-stop':
      await post('/sqsp-stop');
      toast('Stopping at the next safe step.');
      return null;
    case 'save-url':
      await api(base, { method: 'PATCH', body: { siteUrl: root.querySelector('#site-url').value } });
      toast('Address saved.');
      return null;
    default:
      return null;
  }
}

// ------------------------------------------------------------------ client details form

let editingJobId = null;
const form = $('brief-form');

export function openBriefForm(job = null) {
  editingJobId = job?.id ?? null;
  form.reset();
  $('form-error').hidden = true;
  $('form-title').textContent = job ? `Client details: ${job.brief.businessName}` : 'New client';
  if (job) {
    for (const [key, value] of Object.entries(job.brief)) {
      if (form.elements[key]) form.elements[key].value = value;
    }
  }
  // The kind is chosen for a NEW card only; on a card it is changed in the card's Website section.
  const kindField = $('form-kind-row');
  if (kindField) kindField.hidden = Boolean(job);
  $('form-save').textContent = job ? 'Save changes' : 'Save to New';
  $('form-dialog').showModal();
}

form.addEventListener('submit', async (event) => {
  event.preventDefault();
  const { kind, ...brief } = Object.fromEntries(new FormData(form).entries());
  const error = $('form-error');
  error.hidden = true;
  if (!String(brief.businessName).trim()) {
    error.textContent = 'Business name is needed before saving.';
    error.hidden = false;
    form.elements.businessName.focus();
    return;
  }
  try {
    if (editingJobId) {
      await api(`/api/jobs/${editingJobId}`, { method: 'PATCH', body: { brief } });
    } else {
      await api('/api/jobs', { method: 'POST', body: { brief, kind: kind || 'new-site' } });
      if (S.view !== 'board' || S.boardId !== S.meta.builder) goTo('board', S.meta.builder);
    }
    $('form-dialog').close();
    await refresh(true);
  } catch (err) {
    error.textContent = err.message;
    error.hidden = false;
  }
});

// ------------------------------------------------------------------ model status

let openProvider = null;

function renderHealth() {
  $('health').innerHTML = Object.entries(PROVIDERS)
    .map(([key, info]) => {
      const p = S.providers?.[key];
      const state = p?.ok ? 'ok' : p?.state === 'off' ? 'off' : 'bad';
      const spoken = { ok: 'ready', off: 'not set up (optional)', bad: 'needs attention' }[state];
      return `<li><button type="button" class="health-item ${state}" data-provider="${key}" title="${esc(info.name)}: ${spoken}">
        <span aria-hidden="true"></span>${info.name}<span class="sr">: ${spoken}</span></button></li>`;
    })
    .join('');
  if (openProvider) renderHealthDialog();
}

function renderHealthDialog() {
  const info = PROVIDERS[openProvider];
  const p = S.providers?.[openProvider];
  $('health-title').textContent = info.name;
  const gemini =
    openProvider !== 'gemini'
      ? '<div class="actions"><button type="button" data-health="check">Check again</button></div>'
      : p?.state === 'off'
        ? `<p>Google has ended the free "Login with Google" route for its command-line tool, so Gemini now needs a key. The latest method does not use Gemini.</p>
          <ol class="steps">
            <li>Open <a href="https://aistudio.google.com/apikey" target="_blank" rel="noopener">aistudio.google.com/apikey</a> and sign in with Google.</li>
            <li>Create an API key. The free tier needs no card.</li>
            <li>Paste it below. It is tested once, then kept only on this PC.</li>
          </ol>
          <label class="field">Gemini key<input type="password" id="gemini-key" autocomplete="off" spellcheck="false"></label>
          <div class="actions"><button type="button" class="primary" data-health="save-key">Save and test</button></div>
          <p class="hint">On Google's free tier, what is sent may be used by Google to improve its products. Client briefs would be sent there.</p>`
        : `<div class="actions"><button type="button" data-health="check">Check again</button><button type="button" data-health="remove-key">Remove the key</button></div>`;
  $('health-body').innerHTML = `<p>${esc(info.role)}</p>
    <p class="notice ${p?.ok ? 'ok' : p?.state === 'off' ? '' : 'alert'}">${esc(p?.detail ?? 'Status unknown. Is the local tool running?')}</p>${gemini}`;
}

async function refreshHealth(fresh = false) {
  try {
    S.providers = (await api(`/api/health${fresh ? '?fresh=1' : ''}`)).providers;
  } catch {
    S.providers = null;
  }
  renderHealth();
}

$('health').addEventListener('click', (event) => {
  const button = event.target.closest('[data-provider]');
  if (!button) return;
  openProvider = button.dataset.provider;
  renderHealthDialog();
  $('health-dialog').showModal();
});
$('health-dialog').addEventListener('close', () => { openProvider = null; });
$('health-body').addEventListener('click', async (event) => {
  const button = event.target.closest('[data-health]');
  if (!button) return;
  button.disabled = true;
  try {
    if (button.dataset.health === 'save-key' || button.dataset.health === 'remove-key') {
      const key = button.dataset.health === 'save-key' ? $('gemini-key').value.trim() : '';
      if (button.dataset.health === 'save-key' && !key) throw new Error('Paste the key first.');
      await api('/api/providers/gemini/key', { method: 'POST', body: { key } });
      await refreshHealth(true);
      toast(key ? 'Gemini key saved and working.' : 'Gemini key removed.');
    } else {
      await refreshHealth(true);
      toast(S.providers?.[openProvider]?.ok ? `${PROVIDERS[openProvider].name} is ready.` : `${PROVIDERS[openProvider].name} is still not ready.`);
    }
  } catch (err) {
    toast(err.message, 'alert');
  } finally {
    button.disabled = false;
  }
});

export function init() {
  hooks.openBriefForm = openBriefForm;
  onRender(() => { if (S.providers) renderHealth(); });
  refreshHealth();
  setInterval(() => refreshHealth(), 30000);
}
