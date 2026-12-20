// SITE STYLES: the small Monospace labels (they use the site's meta text style) bigger and in capitals, natively in
// Site Styles > Fonts (owner, 27 Nov 2026: "this small text is too small in the whole website"). Backup, save, read back.
//   SQSP_SITE_URL=<site> node squarespace/meta-labels-style.mjs <siteUrl> <size rem> [--weight 500] [--write]
import { withSite, writeDoc, writeGuard, diffLines } from './site-styles-data.mjs';

const [site, sizeArg] = process.argv.slice(2);
const write = process.argv.includes('--write');
const size = Number(sizeArg);
// 1 Dec 2026 (Wellness: design and site labels are 600): the weight changes only when asked (--weight 500); before, 500 was forced
const wi = process.argv.indexOf('--weight'); const weight = wi > 0 ? Number(process.argv[wi + 1]) : null;
if (!site || !(size > 0.5 && size < 1.2)) { console.log('usage: meta-labels-style.mjs <siteUrl> <size rem 0.5-1.2> [--write]'); process.exit(2); }
if (write) await writeGuard(site);
await withSite(site, async ({ api }) => {
  const r = await writeDoc(api, site, 'fonts', (d) => {
    const meta = d.masterFonts.find((f) => f.name === 'meta-font');
    const ms = d.masterSizes.find((s) => s.name === 'normal-meta-size');
    if (!meta || !ms) throw new Error('no meta-font / normal-meta-size in the fonts document');
    Object.assign(meta.fontValue, { textTransform: 'uppercase', ...(weight ? { fontWeight: weight } : {}) });
    ms.value = { value: size, unit: 'rem' };
    return d;
  }, { dry: !write });
  console.log(diffLines(r.diffs).join('\n'));
  console.log(write ? (r.sent ? `SAVED and read back; backup ${r.backup}` : 'nothing to save') : 'DRY RUN');
});
