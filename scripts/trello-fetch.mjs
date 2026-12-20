// READ-ONLY (28 Nov 2026): download Trello card attachments through the signed-in shared browser (its cookies).
//   node scripts/trello-fetch.mjs <outDir> <url> [<url> ...]
import fs from 'node:fs';
import path from 'node:path';
import { chromium } from 'playwright-core';

const [outDir, ...urls] = process.argv.slice(2);
fs.mkdirSync(outDir, { recursive: true });
const b = await chromium.connectOverCDP(process.env.SQSP_SHARED_CDP ?? 'http://127.0.0.1:9555', { timeout: 60000 });
const ctx = b.contexts()[0];
const t = await ctx.newPage();
try {
  await t.goto('https://trello.com/', { waitUntil: 'domcontentloaded', timeout: 60000 });
  const me = await t.evaluate(async () => { const r = await fetch('/1/members/me?fields=username'); return `${r.status} ${r.status === 200 ? (await r.json()).username : ''}`; });
  console.log('trello sign-in:', me);
  for (const u of urls) {
    const r = await ctx.request.get(u, { timeout: 120000 });
    const name = decodeURIComponent(u.split('/').pop());
    const body = await r.body();
    console.log(r.status(), r.headers()['content-type'], body.length, name);
    if (r.ok()) fs.writeFileSync(path.join(outDir, name), body);
  }
} finally { await t.close().catch(() => {}); await b.close().catch(() => {}); }
