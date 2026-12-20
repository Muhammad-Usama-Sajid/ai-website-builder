// Selects one component ON THE CANVAS (scroll to it + click, up to 8 clicks to drill into containers (a gallery inside Tabs is 6 levels deep)), the way a
// person does, so its floating buttons (Manage Media, Settings ...) show. Returns true when it is the selection.
//   import { selectOnCanvas } from './select.mjs'   or   node wix/studio-run.mjs <this> <compId>
export async function selectOnCanvas(page, id) {
  const frame = page.frames().find((f) => /render\/document/.test(f.url()));
  const el = frame.locator('#' + id).first();
  await el.scrollIntoViewIfNeeded().catch(() => {});
  await page.waitForTimeout(1500);
  for (let i = 0; i < 8; i++) {
    const b = await el.boundingBox(); if (!b) return false;
    const x = b.x + Math.min(b.width / 2, 200), y = b.y + Math.min(b.height / 2, 200);
    await page.mouse.click(x, y); await page.waitForTimeout(1200);
    const sel = await page.evaluate(() => window.YV.api('Editor Selection Namespace API').getSelectedComponents().map((p) => p.id));
    if (sel.includes(id)) return true;
  }
  return false;
}
export default async ({ page, shot, args }) => { console.log('selected', await selectOnCanvas(page, args[0])); await shot('select'); };
