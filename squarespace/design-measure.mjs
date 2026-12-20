// READ-ONLY: measure the APPROVED DESIGN in its own page (checklist 38: never read positions off side-by-side pictures).
// Opens design/free-design-<page>.html at a real width and prints the boxes of the elements inside one section
// (n-th <section>), relative to that section's top: y, height, x, width, and the text.
//   node squarespace/design-measure.mjs <design.html> <width> <section 1-based> [css selector inside the section]
import path from 'node:path';
import { pathToFileURL } from 'node:url';
import { chromium } from 'playwright-core';

const [file, wArg, secArg, sel = 'h1,h2,h3,p,.eyebrow,.btn,a.btn,.n,.pillar,.hero-meta,img,li,dt,dd,figcaption,.chip'] = process.argv.slice(2);
const width = Number(wArg);
const b = await chromium.launch({ channel: 'chrome', headless: true });
try {
  const tab = await (await b.newContext({ viewport: { width, height: 900 } })).newPage();
  await tab.goto(pathToFileURL(path.resolve(file)).href, { waitUntil: 'load' });
  await tab.waitForTimeout(1200);
  const out = await tab.evaluate(({ n, sel }) => {
    const s = document.querySelectorAll('body > section, main > section, section')[n - 1];
    if (!s) return null;
    const top = s.getBoundingClientRect().top;
    const rows = [...s.querySelectorAll(sel)].map((e) => { const r = e.getBoundingClientRect(); return { tag: e.tagName.toLowerCase() + (e.className ? '.' + String(e.className).split(' ')[0] : ''), y: Math.round(r.top - top), h: Math.round(r.height), x: Math.round(r.left), w: Math.round(r.width), t: (e.innerText || e.alt || '').replace(/\s+/g, ' ').trim().slice(0, 40) }; });
    return { h: Math.round(s.getBoundingClientRect().height), rows };
  }, { n: Number(secArg), sel });
  if (!out) throw new Error(`no section ${secArg}`);
  console.log(`design section ${secArg} at ${width}px: height ${out.h}`);
  for (const r of out.rows) console.log(`  y ${String(r.y).padStart(5)} h ${String(r.h).padStart(4)}  x ${String(r.x).padStart(5)} w ${String(r.w).padStart(5)}  ${r.tag.padEnd(16)} ${r.t}`);
} finally { await b.close(); }
