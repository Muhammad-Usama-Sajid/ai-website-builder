// PUBLISH (only with the owner's OK PUBLISH; the client site: his OK of 16 Dec covers updating the check link).
// Reads the Home password BEFORE and AFTER (must stay true), saves, presses the editor's Publish button (by its
// data-hook), then closes the result box only with "Done" (never Get Domain / Upgrade / Connect). Picture after.
//   node wix/studio-run.mjs <this>
export default async ({ page, shot }) => {
  await page.setViewportSize({ width: 1920, height: 1080 });
  const pw = () => page.evaluate(() => window.YV.ds.pages.permissions.hasPassword('c1dmp'));
  const before = await pw(); console.log('password before', before); if (!before) throw new Error('Home has NO password: not publishing');
  const s = await page.evaluate(() => new Promise((res) => { const t = setTimeout(() => res('save timeout'), 60000); window.YV.ds.save(() => { clearTimeout(t); res('saved'); }, (e) => { clearTimeout(t); res('save error ' + JSON.stringify(e).slice(0, 200)); }); }));
  console.log(s);
  await page.locator('[data-hook="publish-button"]').first().click(); console.log('publish pressed');
  let done = false;
  for (let i = 0; i < 40 && !done; i++) {
    await page.waitForTimeout(3000);
    const txt = await page.evaluate(() => document.body.innerText.replace(/\s+/g, ' ').match(/(published|Congratulations|is live|Publishing)[^.]{0,80}/i)?.[0] || '');
    if (txt) console.log('seen:', txt);
    const d = page.getByRole('button', { name: 'Done', exact: true });
    if (await d.count()) { await shot('published'); await d.first().click(); done = true; console.log('closed with Done'); }
  }
  await page.waitForTimeout(3000);
  console.log('password after', await pw());
  await shot('after-publish');
};
