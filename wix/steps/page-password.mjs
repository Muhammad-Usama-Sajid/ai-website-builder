// Sets a page password through the editor's own panel (TESTED 16 Dec 2026, the client site run 4):
//   node wix/studio-run.mjs <this file> <pageId> <password>     e.g. c1dmp 123
// Pages > page "..." > Settings > Access > Password holders > type > Enter. Read-back:
// ds.pages.permissions.hasPassword('<pageId>') (a plain id STRING; a {id,type} pointer always answers false).
// The digest is kept on the Wix server (pageSecurity shows no passwordDigest). Shows only after a publish.
export default async ({ page, args }) => {
  const [pageId, pw] = args;
  if (!pageId || !pw) { console.log('usage: <pageId> <password>'); return; }
  await page.evaluate(() => window.YV.desktop());
  await page.click('[data-hook="secondary-bar-command-button-pages-panel/toggle"]');
  await page.waitForTimeout(2500);
  const row = page.locator(`[data-hook="tree-list-row-${pageId}"]`);
  await row.hover(); await page.waitForTimeout(500);
  await row.locator('[data-hook="context-menu-button"]').first().click({ force: true });
  await page.waitForTimeout(1500);
  await page.locator('[data-hook="context-menu-items"]').getByText('Settings', { exact: true }).first().click();
  await page.waitForTimeout(2500);
  await page.getByText('Access', { exact: true }).first().click();
  await page.waitForTimeout(2000);
  await page.getByText('Password holders', { exact: true }).first().click();
  await page.waitForTimeout(2000);
  const inp = page.locator('input[placeholder="Set a password"]').first(); // its type flips text/password: never select by type
  await inp.click(); await inp.fill(''); await inp.type(pw, { delay: 120 }); await page.keyboard.press('Enter');
  await page.waitForTimeout(3000);
  const has = await page.evaluate((id) => window.YV.ds.pages.permissions.hasPassword(id), pageId);
  console.log(JSON.stringify({ pageId, hasPassword: has }));
};
