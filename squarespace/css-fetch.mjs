// READ-ONLY: save the site's live custom CSS to a dated backup file and print its path (27 Nov 2026).
//   node squarespace/css-fetch.mjs <siteUrl>
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';
import { getCustomCss, withSite, hostOf } from './site-styles-data.mjs';

const site = process.argv[2];
if (!site) { console.log('usage: css-fetch.mjs <siteUrl>'); process.exit(2); }
await withSite(site, async ({ api }) => {
  const { css } = await getCustomCss(api);
  const dir = path.join(DATA, 'copies', 'site-backups', hostOf(site), 'custom-css');
  fs.mkdirSync(dir, { recursive: true });
  const f = path.join(dir, `live-${new Date().toISOString().replace(/[:.]/g, '-')}.css`);
  fs.writeFileSync(f, css);
  console.log(`saved ${css.length} chars, ${css.split('\n').length} lines -> ${f}`);
});
