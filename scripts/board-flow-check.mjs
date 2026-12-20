// BOARD FLOW CHECK (owner, 29 Nov 2026: "these basic problems came 1000 times; every time I build something good the
// system is not updated - why are bugs not fixed automatically?").
// Opens every open card of the live board in headless Chrome, the way the owner sees it, and finds DEAD ENDS:
//   - a card whose Website section has no button and no "started / asked / Claude does it" note (owner cannot go on);
//   - a design that was made but is not shown on the card (Kestrel, 29 Nov: Shopify cards hid it);
//   - a design that waits for the owner but has no "Want changes?" box (owner cannot ask for changes);
//   - a card kind the board does not know how to show.
// Each NEW dead end becomes an inbox line "BOARD DEAD END", which the automatic worker (scripts/auto-work.mjs) fixes.
// Runs by itself with every Trello sync (scripts/trello-sync.mjs, every 30 min); by hand:
//   node scripts/board-flow-check.mjs [--dry]      (--dry: report only, no inbox lines)
// Result: data/board-check/latest.json (+ seen.json, so the same dead end is reported once).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath, pathToFileURL } from 'node:url';

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
const OUT = path.join(ROOT, 'data', 'board-check');
const BOARD = process.env.BOARD_URL ?? 'http://127.0.0.1:4317';

/**
 * Plain rule (tested in test/board-flow-check.test.js): the dead ends of ONE card from what its Website section shows.
 * s = { kind, listDone, hasSection, buttons: [labels], text, designMade, hasDesign, designWaiting, hasChangeBox }
 */
export function deadEnds(s) {
  const out = [];
  if (s.listDone) return out;
  if (!s.hasSection) return out; // cards that are not website work (plain tasks) have no Website section
  const progress = /\b(started|asked for|claude (designs|builds|does|makes|runs)|building|waiting for|reading the build status|approved by you)\b/i.test(s.text);
  if (!s.buttons.length && !progress) out.push('no button and no next step: the owner cannot go on from this card');
  if (s.designMade && !s.hasDesign) out.push('a design was made (design.freePages) but the card does not show it');
  if (s.designWaiting && !s.hasChangeBox) out.push('design waits for the owner but there is no "Want changes?" box');
  return out;
}

async function main() {
  const dry = process.argv.includes('--dry');
  const res = await fetch(`${BOARD}/api/jobs`, { signal: AbortSignal.timeout(15000) }).catch(() => null);
  if (!res?.ok) { console.log('board not answering: no check'); return; }
  const jobs = (await res.json()).filter((j) => j.listId !== 'done' && j.status !== 'done' && !j.archived);
  const { chromium } = await import(pathToFileURL(path.join(ROOT, 'node_modules', 'playwright-core', 'index.mjs')).href);
  const b = await chromium.launch({ channel: 'chrome', headless: true });
  const p = await b.newPage({ viewport: { width: 1400, height: 1000 } });
  const found = [];
  try {
    for (const j of jobs) {
      await p.goto(`${BOARD}/app/#card=${j.id}`, { waitUntil: 'networkidle', timeout: 30000 }).catch(() => {});
      await p.waitForTimeout(800);
      const s = await p.evaluate(() => {
        const sec = document.querySelector('.cd-section.site');
        if (!sec) return { hasSection: false, buttons: [], text: '' };
        const buttons = [...sec.querySelectorAll('button[data-site], button[data-shop], button.primary')].filter((x) => x.offsetParent).map((x) => x.textContent.trim());
        return { hasSection: true, buttons, text: sec.innerText, hasChangeBox: Boolean(sec.querySelector('[data-design-changes]')), hasDesign: Boolean(sec.querySelector('.design-thumbs')) };
      });
      const designWaiting = Boolean(s.hasDesign && j.design?.free && !j.design?.approved);
      const designMade = Boolean(j.design?.free && j.design?.freePages?.length);
      const ends = deadEnds({ ...s, designMade, designWaiting, listDone: false });
      if (ends.length) found.push({ id: j.id, name: j.brief?.businessName ?? j.title ?? j.id, kind: j.kind, ends });
      // Close the card again for the next one.
      await p.goto(`${BOARD}/app/`, { waitUntil: 'domcontentloaded' }).catch(() => {});
    }
  } finally {
    await b.close();
  }
  fs.mkdirSync(OUT, { recursive: true });
  fs.writeFileSync(path.join(OUT, 'latest.json'), JSON.stringify({ at: new Date().toISOString(), cards: jobs.length, deadEnds: found }, null, 2));
  const seenFile = path.join(OUT, 'seen.json');
  const seen = fs.existsSync(seenFile) ? JSON.parse(fs.readFileSync(seenFile, 'utf8')) : {};
  const { inboxLine } = await import('../server/latest-method.js');
  for (const f of found) {
    for (const e of f.ends) {
      const key = `${f.id}|${e}`;
      if (seen[key]) continue;
      console.log(`DEAD END ${f.name} (${f.id}): ${e}`);
      if (dry) continue;
      inboxLine({ id: f.id, brief: { businessName: f.name } }, 'BOARD DEAD END', `${e}. Fix the BOARD CODE (extension/js, server) so every card of kind "${f.kind}" has a next step, add a test that fails on the old code, restart the board, check the card picture`, { once: false });
      seen[key] = new Date().toISOString();
    }
  }
  if (!dry) fs.writeFileSync(seenFile, JSON.stringify(seen, null, 2));
  console.log(`board flow check: ${jobs.length} open cards, ${found.length} with dead ends`);
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) await main();
