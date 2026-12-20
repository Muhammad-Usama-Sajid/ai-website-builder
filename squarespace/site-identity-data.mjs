// THE SITE TITLE AND LOGO THROUGH THE EDITOR'S OWN SAVE CALL (owner 8 Dec 2026, site kit: "the header shows Your Site
// Title"). Found on the practice site (8 Dec 2026, header editor > Site Title & Logo, the save stopped before it left
// the browser): the editor GETs and PUTs the WHOLE website document at /api/rest/websites/mine; siteTitle = the title,
// logoImageId = a library image item (squarespace/upload-image-data.mjs uploadImage -> imageId), mobileLogoImageId.
// Every write: inside the save queue: GET -> backup (data/copies/site-backups/<host>/website-*.json) -> change -> PUT ->
// GET -> compare (sorted keys); a difference that was not asked for (other than the server's own clock fields) puts the
// backup back.
//   node squarespace/site-identity-data.mjs read <siteUrl>
//   node squarespace/site-identity-data.mjs set  <siteUrl> [--title "..."] [--logo <imageId>] [--mobile-logo <imageId|none>] [--dry]
//   node squarespace/site-identity-data.mjs restore <siteUrl> <backup.json>
// Writes only when SQSP_SITE_URL names the same site and no editor tab of that site is open.
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { DATA } from '../server/util.js';
import { withSite, writeDoc, getDoc, writeGuard, diffLines, restoreDoc, ENDPOINTS } from './site-styles-data.mjs';

ENDPOINTS.website = '/api/rest/websites/mine';
const KIND = 'website';
/** Fields the server sets on its own at a save (never a reason to put the backup back). */
// (+ the logo items the server derives from logoImageId / mobileLogoImageId: logoImage.*, logoImageUrl)
// (+ imageMetadataProcessingEnabled: a new site's GET has none, the editor's body sends null, the server stores its
//  default false; seen on a new client site 12 Dec 2026, the logo save was put back over it)
export const SERVER_FIELDS = /^(contentModifiedOn|revalidateBefore|updatedOn|lastModified|fieldErrors|siteStatus|logoImage|logoImageUrl|mobileLogoImage|mobileLogoImageUrl|imageMetadataProcessingEnabled)\b/;

/** What the editor SENDS (its PUT body, recorded 8 Dec 2026): the GET's read-only fields (logoImage, logoImageUrl,
 * faviconItem, internalUrl, ...) left out, the password masked (the server keeps it), and its own defaults added. A PUT
 * of the whole GET is refused (HTTP 400). (pure) */
export const EDITOR_FIELDS = ['authenticUrl', 'baseUrl', 'cloneable', 'contentModifiedOn', 'createdOn', 'developerMode', 'faviconItemId', 'captchaSettings', 'hasPassword', 'id', 'identifier', 'language', 'location', 'logoImageId', 'imageMetadataProcessingEnabled', 'machineTimeZoneOffset', 'metaDescription', 'mobileLogoImageId', 'password', 'primaryDomain', 'revalidateBefore', 'shareButtonOptions', 'showOwnerLogin', 'siteDescription', 'siteStatus', 'siteTitle', 'socialLogoImageId', 'sslSetting', 'isHstsEnabled', 'statsMigrated', 'templateId', 'timeZone', 'timeZoneAbbr', 'timeZoneOffset', 'websiteType', 'fieldErrors'];
const DEFAULTS = { developerMode: false, location: {}, mobileLogoImageId: null, password: '__MASKED_FIELD__', primaryDomain: '', fieldErrors: {} };
export const editorBody = (w) => Object.fromEntries(EDITOR_FIELDS.map((k) => [k, w[k] !== undefined ? w[k] : DEFAULTS[k] ?? null]));

/** { siteTitle, logoImageId, mobileLogoImageId } of the site (read only). */
export async function readIdentity(siteUrl, { log = console.log } = {}) {
  return withSite(siteUrl, async ({ api }) => { const w = (await getDoc(api, KIND)).obj; return { siteTitle: w.siteTitle ?? null, logoImageId: w.logoImageId ?? null, mobileLogoImageId: w.mobileLogoImageId ?? null }; }, { log });
}

/** The change for these options (pure): only the options given. */
export function identityPatch({ siteTitle, logoImageId, mobileLogoImageId } = {}) {
  const p = {};
  if (siteTitle != null) p.siteTitle = String(siteTitle);
  if (logoImageId != null) p.logoImageId = logoImageId;
  if (mobileLogoImageId !== undefined) p.mobileLogoImageId = mobileLogoImageId;
  return p;
}

/** Sets the title / logo: one verified save of the website document. Returns { diffs, sent, backup }. */
export async function setIdentity(siteUrl, opts = {}) {
  const { dry = false, log = console.log } = opts;
  const p = identityPatch(opts); if (!Object.keys(p).length) throw new Error('nothing to set (--title / --logo / --mobile-logo)');
  if (!dry) await writeGuard(siteUrl);
  return withSite(siteUrl, async ({ api }) => {
    const r = await writeDoc(api, siteUrl, KIND, (d) => Object.assign(d, p), { dry, log, expect: (pth) => SERVER_FIELDS.test(String(pth)), body: editorBody });
    log(`site title / logo: ${r.diffs.length} change(s)${dry ? ' (dry run: nothing saved)' : r.sent ? ` saved and read back (${r.ms}ms; backup ${path.relative(DATA, r.backup)})` : ' (already right)'}`);
    for (const l of diffLines(r.diffs)) log(`    ${l}`);
    return r;
  }, { log });
}

export async function restoreIdentity(siteUrl, file, { log = console.log } = {}) {
  await writeGuard(siteUrl);
  return withSite(siteUrl, async ({ api }) => restoreDoc(api, siteUrl, KIND, file, { log, body: editorBody }), { log });
}

// ---------------------------------------------------------------- CLI
if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const [cmd, siteUrl, ...rest] = process.argv.slice(2);
  const opt = (n) => { const i = rest.indexOf(n); return i >= 0 ? rest[i + 1] : undefined; };
  try {
    if (cmd === 'read' && siteUrl) console.log(JSON.stringify(await readIdentity(siteUrl), null, 1));
    else if (cmd === 'set' && siteUrl) { const m = opt('--mobile-logo'); await setIdentity(siteUrl, { siteTitle: opt('--title'), logoImageId: opt('--logo'), mobileLogoImageId: m === undefined ? undefined : m === 'none' ? null : m, dry: rest.includes('--dry') }); }
    else if (cmd === 'restore' && siteUrl && rest[0]) await restoreIdentity(siteUrl, rest[0]);
    else { console.log('Usage: node squarespace/site-identity-data.mjs read|set|restore <siteUrl> [--title T] [--logo <imageId>] [--mobile-logo <imageId|none>] [--dry] | restore <siteUrl> <backup.json>'); process.exitCode = 1; }
  } catch (e) { console.error(String(e?.message ?? e)); process.exitCode = 1; }
}
