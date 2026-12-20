// THE EMBED WRITER (owner 14 Dec 2026, alexmorgan: "videos on the website are never playable"; the builder had no way to
// write Squarespace's native Embed block, put flat pictures instead and no check counted it). A video link becomes the
// value of a native Embed block (website.components.embed, page data { url, html, providerName, resolvedBy, width,
// height }: the shape Squarespace stores, seen in saved page documents). The html is ONE player <iframe> of the
// provider's own player page: no <script> (a script on a live site needs the owner's "OK CODE"), nothing else.
//   node squarespace/embed-value.mjs <video link or TikTok id>     prints the value (JSON) for a layout-changes "add"
//     -> { "type": "embed", "value": <that>, "d": [...], "m": [...] }
const PLAYERS = [
  // TikTok: https://www.tiktok.com/@user/video/<id>, or the bare id; the official player page (no script)
  { name: 'TikTok', by: 'tiktok', w: 325, h: 575,
    id: (u) => /^\d{15,22}$/.test(u) ? u : /tiktok\.com\/(?:@[\w.-]+\/video|v|embed(?:\/v2)?|player\/v1)\/(\d{15,22})/.exec(u)?.[1],
    url: (id, u) => (/^https?:/.test(u) ? u : `https://www.tiktok.com/video/${id}`),
    src: (id) => `https://www.tiktok.com/player/v1/${id}?description=0&music_info=0&rel=0` },
  { name: 'YouTube', by: 'youtube', w: 854, h: 480,
    id: (u) => /(?:youtube\.com\/(?:watch\?(?:.*&)?v=|embed\/|shorts\/)|youtu\.be\/)([\w-]{11})/.exec(u)?.[1],
    url: (id) => `https://www.youtube.com/watch?v=${id}`,
    src: (id) => `https://www.youtube-nocookie.com/embed/${id}` },
  { name: 'Vimeo', by: 'vimeo', w: 854, h: 480,
    id: (u) => /vimeo\.com\/(?:video\/)?(\d{6,12})/.exec(u)?.[1],
    url: (id) => `https://vimeo.com/${id}`,
    src: (id) => `https://player.vimeo.com/video/${id}` },
];
/** The player hosts an embed html may point at (pure check of a whole value). */
export const PLAYER_HOSTS = ['www.tiktok.com', 'www.youtube-nocookie.com', 'www.youtube.com', 'player.vimeo.com'];
const esc = (s) => String(s).replace(/&/g, '&amp;').replace(/"/g, '&quot;').replace(/</g, '&lt;');

/** A video link (or a TikTok id) -> the Embed block value, or null when no known player takes it (pure). */
export function embedValue(link, { title = '' } = {}) {
  const u = String(link ?? '').trim();
  for (const p of PLAYERS) {
    const id = p.id(u); if (!id) continue;
    const src = p.src(id); const t = title || `${p.name} video`;
    const html = `<iframe src="${esc(src)}" title="${esc(t)}" width="${p.w}" height="${p.h}" style="width:100%;height:100%;border:0" allow="autoplay; fullscreen; encrypted-media; picture-in-picture" allowfullscreen loading="lazy"></iframe>`;
    return { url: p.url(id, u), html, providerName: p.name, resolvedBy: p.by, width: String(p.w), height: String(p.h) };
  }
  return null;
}

/** Why an Embed value may NOT be saved, or null (pure): exactly one <iframe> of a known player, https, no script,
 *  no other tag, no inline event handler. */
export function embedRefusal(v) {
  const h = String(v?.html ?? '');
  if (!h.trim()) return 'an Embed block needs its html (embed-value.mjs makes it from the video link)';
  if (/<script\b|javascript:|\son\w+\s*=/i.test(h)) return 'an Embed html may not hold a script or an event handler (a script needs the owner\'s "OK CODE")';
  const tags = [...h.matchAll(/<\s*([a-z][\w-]*)/gi)].map((m) => m[1].toLowerCase());
  if (tags.length !== 1 || tags[0] !== 'iframe') return `an Embed html is exactly one <iframe> (found: ${tags.join(', ') || 'no tag'})`;
  const src = /\ssrc="([^"]+)"/i.exec(h)?.[1] ?? '';
  let host = ''; try { const x = new URL(src.replace(/&amp;/g, '&')); if (x.protocol !== 'https:') return 'the player address must be https'; host = x.hostname; } catch { return 'the player address is not a full https address'; }
  if (!PLAYER_HOSTS.includes(host)) return `the player host ${host} is not a known video player (${PLAYER_HOSTS.join(', ')})`;
  return null;
}

if (process.argv[1] && /embed-value\.mjs$/.test(process.argv[1])) {
  const v = embedValue(process.argv[2]);
  if (!v) { console.error('not a TikTok / YouTube / Vimeo link or TikTok id'); process.exit(1); }
  console.log(JSON.stringify(v, null, 1));
}
