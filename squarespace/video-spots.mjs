// VIDEO SPOTS (owner, 14 Dec 2026, alexmorgan: "few videos are still not actual videos"): 4 places that the build
// plans name as native Embed players (Home s7, Case Studies s4 x3) were built as PICTURES with a "TikTok" label under
// them; no check saw it (the missing play icon was read as checker noise). A video spot = a picture with a video label
// directly UNDER it (same columns, the next rows: "TikTok 1", "YouTube", "Video", "Reel") in a section that has no
// Embed / Video block. A label NEXT TO a picture (a case-study card "TikTok . one year") is not a spot.
//
// One pure test on plain blocks { kind: 'image'|'text'|'embed'|'video'|..., d: [c1, c2, r1, r2], text }, used by
// the list check before a build (scripts/layout-check.mjs: a list fault) and after every page build
// (build-from-layout.mjs reads the saved page: a NEEDS A LOOK line).
//   node squarespace/video-spots.mjs <clientId> <page>     the list's video spots (exit 1 when there are any)

export const VIDEO_LABEL = /^\s*(tiktok|youtube|vimeo|video|reel|instagram reel)\b/i;
const PICTURE = new Set(['image', 'imageFluid', 'picture']);
const PLAYER = new Set(['embed', 'video', 'videoFluid']);

/** The video spots of one section (pure). blocks = [{ kind, d, text, key? }] -> [{ picture, label }] */
export function videoSpots(blocks = [], { near = 1 } = {}) {
  if (blocks.some((b) => PLAYER.has(b.kind))) return [];
  const out = [];
  for (const p of blocks.filter((b) => PICTURE.has(b.kind) && Array.isArray(b.d))) {
    const [c1, c2, , r2] = p.d; const w = c2 - c1;
    const label = blocks.find((t) => t.kind === 'text' && Array.isArray(t.d) && VIDEO_LABEL.test(String(t.text ?? ''))
      && Math.abs(t.d[2] - r2) <= near && Math.min(c2, t.d[1]) - Math.max(c1, t.d[0]) >= w / 2);
    if (label) out.push({ picture: p, label });
  }
  return out;
}

/** The fault / item text of a spot (the same words in the list check and after a build). */
export const spotText = (n, s) => `VIDEO SPOT IS A PICTURE s${n} [${s.picture.key ?? s.picture.id ?? ''}]: a picture with the label "${String(s.label.text).replace(/\s+/g, ' ').trim().slice(0, 40)}" under it and no player in the section -> a native Embed block by the video's link (CURRENT-METHODS "Video / carousel / popup", embed-value.mjs), in the picture's place`;

/** List blocks of one section -> plain blocks (a text's words = its first part's words). */
export const fromList = (sec) => (sec?.blocks ?? []).map((b) => ({ key: b.key, kind: b.type === 'image' ? 'image' : b.type === 'embed' ? 'embed' : b.type === 'video' ? 'video' : b.type, d: b.d, text: b.words ?? b.parts?.[0]?.words ?? '' }));

/** A saved page document -> one array of plain blocks per grid section. */
export function fromDoc(doc) {
  const secs = []; const walk = (o) => { if (!o || typeof o !== 'object') return; if (o.fluidEngineContext?.gridContents) { secs.push(o); return; } for (const k of Object.keys(o)) walk(o[k]); };
  walk(doc);
  const plain = (h) => String(h ?? '').replace(/<[^>]+>/g, ' ').replace(/&[a-z#0-9]+;/gi, ' ').replace(/\s+/g, ' ').trim();
  return secs.map((s) => s.fluidEngineContext.gridContents.map((g) => {
    const def = String(g.content?.value?.definitionName ?? '').replace('website.components.', '');
    const L = g.layout?.desktop; const d = L?.start && L?.end ? [L.start.x + 1, L.end.x + 2, L.start.y + 1, L.end.y + 2] : null;
    return { id: String(g.content?.value?.id ?? '').split('_').pop(), kind: def === 'html' ? 'text' : def, d, text: def === 'html' ? plain(g.content?.value?.value?.html) : '' };
  }));
}

/** Every video spot of a list page / a saved page -> item texts. */
export const listSpotItems = (list) => (list?.sections ?? []).flatMap((sec, i) => videoSpots(fromList(sec)).map((s) => spotText(i + 1, s)));
export const docSpotItems = (doc) => fromDoc(doc).flatMap((blocks, i) => videoSpots(blocks).map((s) => spotText(i + 1, s)));

// THE LIVE PAGE (check v11 finish gate, owner 14 Dec 2026): the gate reads the built page in the browser; each section's
// blocks with their box in px. In-page function (no outer names): passed to page.evaluate / frame.evaluate.
export function spotBlocksInPage() {
  const kindOf = (el) => { const c = String(el.className); return /sqs-block-embed|embed-block/.test(c) ? 'embed' : /sqs-block-video|video-block/.test(c) ? 'video' : /sqs-block-image|image-block/.test(c) ? 'image' : /sqs-block-html|html-block/.test(c) ? 'text' : 'other'; };
  return [...document.querySelectorAll('section.page-section, section[data-section-id]')].filter((s) => !s.closest('header, footer, #footer-sections')).map((sec) => [...sec.querySelectorAll('.sqs-block')].filter((b) => b.offsetWidth > 0 && b.offsetHeight > 0).map((b) => {
    const r = b.getBoundingClientRect(); const y = r.top + window.scrollY;
    return { id: String(b.id || b.closest('[id^="block-"]')?.id || '').replace(/^block-/, '').slice(-8), kind: kindOf(b), d: [Math.round(r.left), Math.round(r.right), Math.round(y), Math.round(y + r.height)], text: kindOf(b) === 'text' ? b.textContent.replace(/\s+/g, ' ').trim().slice(0, 80) : '' };
  }));
}
/** The live page's sections (spotBlocksInPage) -> gate items; a label counts when its top is within 64px of the
 *  picture's bottom (px, not grid rows). */
export const pageSpotItems = (sections) => (sections ?? []).flatMap((blocks, i) => videoSpots(blocks, { near: 64 }).map((s) => spotText(i + 1, s)));

if (process.argv[1] && /video-spots\.mjs$/.test(process.argv[1])) {
  const [client, page] = process.argv.slice(2);
  if (!client || !page) { console.log('usage: node squarespace/video-spots.mjs <clientId> <page>'); process.exit(2); }
  const fs = await import('node:fs'); const path = await import('node:path'); const { DATA } = await import('../server/util.js');
  const list = JSON.parse(fs.readFileSync(path.join(DATA, 'clients', client, 'design', 'layout', `${page}.json`), 'utf8'));
  const items = listSpotItems(list);
  console.log(items.length ? items.join('\n') : 'no video spot built as a picture');
  process.exit(items.length ? 1 : 0);
}
