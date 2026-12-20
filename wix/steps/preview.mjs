// Editor PREVIEW (never publish) picture of the whole Home page at a given canvas width:
//   node wix/studio-run.mjs <this> <width> [name]   (1440, 1920, 390 ...)
// Preview mode has a W box in its top bar; the window is made as tall as the page so one picture shows all.
import fs from 'node:fs';
export default async ({ page, args }) => {
  const W = Number(args[0] || 1440); const name = args[1] || 'preview-' + W;
  const dir = 'data/clients/mz81b7a72162/files/wix-preview'; fs.mkdirSync(dir, { recursive: true });
  await page.keyboard.press('Escape');
  await page.setViewportSize({ width: Math.max(W + 200, 1400), height: 1080 });
  // eye button = preview (found by its hook, never by position: the Publish button sits next to it)
  await page.locator('[data-hook="main-bar-chevron-button-symbol"]').first().click(); await page.waitForTimeout(6000);
  if (!(await page.getByText('Edit Site', { exact: true }).count())) throw new Error('not in preview mode');
  // the 'Publish this site' pop-up covers the header: close it ONLY by its X (data-hook sidePanel-header-close-button inside the box that holds the text); never the Publish button
  await page.evaluate(() => { const t = [...document.querySelectorAll('*')].find((e) => e.children.length === 0 && e.textContent.trim() === 'Publish this site'); let b = t; for (let i = 0; i < 6 && b; i++) { if (b.querySelector('[data-hook="sidePanel-header-close-button"]')) break; b = b.parentElement; } b?.querySelector('[data-hook="sidePanel-header-close-button"]')?.click(); }); await page.waitForTimeout(1000);
  const idx = await page.evaluate(() => [...document.querySelectorAll('input')].findIndex((i) => i.offsetParent && /^\d{3,4}$/.test(i.value) && i.getBoundingClientRect().top < 40));
  if (idx < 0) throw new Error('no W box in preview bar');
  const inp = page.locator('input').nth(idx); await inp.click(); await inp.press('Control+a'); await inp.type(String(W)); await inp.press('Enter'); await page.waitForTimeout(5000);
  const frame = page.frames().find((f) => /render\/document/.test(f.url()));
  let H = await frame.evaluate(() => document.documentElement.scrollHeight).catch(() => 9000);
  await page.setViewportSize({ width: Math.max(W + 200, 1400), height: Math.min(H + 140, 16000) }); await page.waitForTimeout(6000);
  H = await frame.evaluate(() => document.documentElement.scrollHeight).catch(() => H);
  await page.setViewportSize({ width: Math.max(W + 200, 1400), height: Math.min(H + 140, 16000) }); await page.waitForTimeout(4000);
  // the preview keeps the editor's scroll position (run 3: header top cut off): back to the top first
  await frame.evaluate(() => { window.scrollTo(0, 0); document.scrollingElement && (document.scrollingElement.scrollTop = 0); }).catch(() => {}); await page.waitForTimeout(2500);
  // crop to the preview frame
  // the PREVIEW frame is the one as wide as W (run 3: a hidden 1448 px editor frame at y=130 was taken before, the top 60 px were cut)
  const box = await page.evaluate((W) => { const rs = [...document.querySelectorAll('iframe')].map((x) => x.getBoundingClientRect()).filter((r) => r.width > 300);
    const f = rs.filter((r) => Math.abs(r.width - W) <= 24).sort((a, b) => a.y - b.y)[0] || rs.sort((a, b) => b.height - a.height)[0];
    return f && { x: f.x, y: f.y, width: f.width, height: f.height }; }, W);
  const out = `${dir}/${name}.png`;
  await page.screenshot({ path: out, clip: box || undefined });
  console.log('shot', out, 'page height', H, JSON.stringify(box));
  await page.setViewportSize({ width: 1920, height: 1080 }); await page.waitForTimeout(1500);
  await page.getByText('Edit Site', { exact: true }).first().click(); await page.waitForTimeout(3000); // back to the editor (never Publish)
  await page.evaluate(() => window.YV.desktop()); // the editor keeps the preview width: back to DESKTOP editing
};
