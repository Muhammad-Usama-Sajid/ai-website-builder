// THE LATEST METHOD ON THE BOARD (owner, 28 Nov 2026 night). Plain functions, no page access, so the tests can load
// them too (test/latest-method.test.js). The card's KIND decides its panel:
//   new-site  -> free design (Home first) -> your approval -> page-data build in the shared browser
//   revision  -> checklist of every client point -> backups -> quick edits
//   shopify   -> the Shopify panel (shopify.js), unchanged
// The old slow method (Generate, grid design, the old revision planner) has no button any more.

export const KINDS = ['new-site', 'revision', 'shopify'];

const escape = (v) => String(v ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);

/** Same rule as server/latest-method.js kindOf. */
export function kindOf(job) {
  if (KINDS.includes(job?.kind)) return job.kind;
  if (job?.shopify?.platform === 'shopify') return 'shopify';
  if (job?.shopify?.kind === 'revision' || (job?.labels ?? []).includes('revision')) return 'revision';
  return 'new-site';
}

/** NEW PAGES ON A REVISION CARD (owner 15 Dec 2026, Northwind Delta: the client wants new pages on her running site; the
 *  card is a revision card): while its free design is OPEN (pages designed and either waiting for the owner, or approved
 *  with its build asked for), and the site is not delivered, the card shows the design panel and Start follows the
 *  design steps (approve / build). A delivered site, or an old approved design with no build asked, keeps the revision
 *  flow (Start never builds a delivered site again). Same rule in server/latest-method.js and extension/js/latest.js. */
export const designOpen = (job) => Boolean(job?.design?.free && job.design.freePages?.length
  && !(job.deliveryReview?.deliveredAt || job.delivery?.deliveredAt)
  && (!job.design.approved || job.work?.step === 'build'));

/** Which panel the card's Website section shows (a revision card whose new-page design waits: the design panel). */
export const panelFor = (job) => (kindOf(job) === 'revision' && designOpen(job) ? 'new-site' : kindOf(job));

/** The card's kind and method in one line. */
/** A NEW Shopify store: the free-design flow first (same rule as server/latest-method.js isShopifyNew). */
export const isShopifyNew = (job) => kindOf(job) === 'shopify' && job?.shopify?.kind === 'new';

export function kindLine(job) {
  switch (kindOf(job)) {
    case 'revision': return 'Revision - latest method: checklist -> quick edits';
    case 'shopify': return isShopifyNew(job) ? 'New Shopify store - latest method: free design (Home first) -> your approval -> build in a hidden Shopify theme' : 'Shopify - the Shopify panel below';
    default: return 'New website - latest method: free design -> page-data build';
  }
}

/** Short words for the card front: where the card is in the latest method. */
export function stepLine(job) {
  const kind = kindOf(job);
  if (kind === 'shopify' && !isShopifyNew(job)) return '';
  const finished = job.listId === 'done' || job.status === 'done';
  if (kind === 'revision') {
    if (job.work?.step === 'revision' && !finished) return 'Revision started: checklist -> quick edits';
    return finished ? 'Revision done' : 'Revision: press Start revision';
  }
  const d = job.design;
  if (finished) return d?.approved ? 'Built' : 'Delivered';
  if (d?.approved) return isShopifyNew(job) ? 'Design approved: building in Shopify' : 'Design approved: building (page data)';
  if (d?.free && ((d.freePages?.length ?? 0) > 1 || (d.onePage && d.freePages?.length))) return 'Design ready: waiting for your approval';
  if (d?.free && d.freePages?.length) return d.homeApprovedAt ? 'Home approved: other pages next' : 'Home designed: waiting for you';
  return job.work?.step === 'design-home' ? 'Started: Home design next' : 'New website: press Start';
}

const when = (iso) => (iso ? new Date(iso).toLocaleString('en-GB', { day: 'numeric', month: 'short', hour: '2-digit', minute: '2-digit' }) : '');

/** The kind row at the top of the Website section: the line, and a small menu to correct the kind. */
export function kindRow(job) {
  const kind = kindOf(job);
  const opt = (value, label) => `<option value="${value}"${kind === value ? ' selected' : ''}>${label}</option>`;
  return `<div class="kind-row"><p class="notice kind-line"><strong>${escape(kindLine(job))}</strong></p>
    <label class="hint kind-pick">Wrong kind? <select data-kind-set aria-label="Kind of card">${opt('new-site', 'New website')}${opt('revision', 'Revision of a live site')}${opt('shopify', 'Shopify')}</select></label></div>`;
}

/** The site address of the card (the site field, else the first Squarespace address in the description). */
export function siteOf(job) {
  if (job?.build?.siteUrl && /squarespace\.com/i.test(job.build.siteUrl)) return job.build.siteUrl;
  const host = /\b([a-z0-9]+(?:-[a-z0-9]+)*\.squarespace\.com)\b/i.exec(String(job?.description ?? ''))?.[1];
  return host ? `https://${host.toLowerCase()}` : '';
}

/** The revision panel: checklist + backups + quick edits, ONE main button. */
export function revisionPanel(job) {
  const site = siteOf(job);
  const started = job.work?.step === 'revision';
  const head = `<h4 class="shop-h">Revision (checklist + backups + quick edits)</h4>
    <p class="hint">Site: ${site ? `<strong>${escape(site.replace(/^https?:\/\//, ''))}</strong>` : 'put the Squarespace address in the description or the site field'}.</p>
    <ol class="steps"><li>Claude makes a checklist of every point the client asked for. None is skipped.</li>
      <li>Backup copies of the pages first (hidden).</li>
      <li>Each change with quick edits: try, one save, check, desktop and phone pictures.</li></ol>`;
  if (started) {
    return `${head}<p class="notice ok">Started ${escape(when(job.work.requestedAt))}. Claude does it next and posts each finished point here.</p>
      <div class="actions"><button type="button" data-site="start">Ask again</button></div>`;
  }
  return `${head}<div class="actions"><button type="button" class="primary" data-site="start">Start revision</button></div>`;
}

/**
 * The build panel's line when a free design's build was asked for but has not started yet (owner, 29 Nov 2026:
 * pressing "Build in Squarespace" showed the same button again, so it looked as if nothing happened).
 * asked = { at, claim } from the server (server/latest-method.js openBuildLine); '' when nothing was asked.
 */
export function buildAskedNote(asked) {
  if (!asked) return '';
  const who = asked.claim
    ? `A Claude chat has it: ${escape(asked.claim)}`
    : 'The next free Claude session starts it by itself (the automatic worker).';
  return `<p class="notice ok">Build asked for${asked.at ? ` ${escape(asked.at.replace('T', ' '))} (UTC)` : ''}. ${who}</p>`;
}

/** The start part of a new-site card (before and between the design steps). '' when the design block has it. */
export function newSiteStart(job) {
  const d = job.design;
  const pages = d?.free ? d.freePages?.length ?? 0 : 0;
  if (!pages) {
    if (job.work?.step === 'design-home') {
      return `<p class="notice ok">Started ${escape(when(job.work.requestedAt))}. Claude designs the Home page first and puts it here with desktop and phone pictures.</p>
        <div class="actions"><button type="button" data-site="start">Ask again</button></div>`;
    }
    return `<p class="hint">Claude designs the Home page freely first. You approve it here, then the other pages are designed, then the site is built ${isShopifyNew(job) ? 'in a hidden Shopify theme (you publish)' : 'in Squarespace (page data, shared browser)'}.</p>
      <div class="actions"><button type="button" class="primary" data-site="start">Start: free design (Home first)</button></div>`;
  }
  // A one-page site (design.onePage): the design block below has the Approve button; there are no other pages.
  if (pages === 1 && !d.approved && !d.onePage) {
    if (d.homeApprovedAt) {
      return `<p class="notice ok">Home approved ${escape(when(d.homeApprovedAt))}. Claude designs the other pages next, in the same style.</p>
        <div class="actions"><button type="button" data-site="start">Ask again</button></div>`;
    }
    return `<p class="notice">Look at the Home design below. Happy with it? Then the other pages are designed in the same style. Want changes? Use the box "Want changes?" under the design.</p>
      <div class="actions"><button type="button" class="primary" data-site="start">Approve Home, design the other pages</button></div>`;
  }
  return '';
}
