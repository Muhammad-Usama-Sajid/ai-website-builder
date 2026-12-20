// One-off (owner, 26 Nov 2026): set the ONE heading line height in Site Styles (heading-font, all headings H1-H4).
//   SQSP_SITE_URL=<site> node squarespace/set-heading-lineheight.mjs <site> <em value> [--dry]
import { withSite, writeDoc, writeGuard } from './site-styles-data.mjs';
const [site, val, flag] = process.argv.slice(2); const dry = flag === '--dry';
if (!site || !val) { console.log('usage: set-heading-lineheight.mjs <site> <em> [--dry]'); process.exit(1); }
if (!dry) await writeGuard(site);
await withSite(site, async ({ api }) => {
  const r = await writeDoc(api, site, 'fonts', (doc) => {
    const mf = doc.masterFonts.find((x) => x.name === 'heading-font'); if (!mf) throw new Error('no heading-font');
    const lh = mf.fontValue.lineHeight; console.log('heading-font lineHeight now:', JSON.stringify(lh));
    if (lh && typeof lh === 'object') lh.value = Number(val); else mf.fontValue.lineHeight = typeof lh === 'string' ? `${val}em` : Number(val);
    return doc;
  }, { dry });
  console.log(dry ? 'DRY' : 'SAVED', 'differences:', JSON.stringify(r.diffs).slice(0, 300), 'backup:', r.backup ?? '-');
});
