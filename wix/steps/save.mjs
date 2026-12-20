// Saves the editor draft through the document API (ds.save). Never publishes.
export default async ({ page }) => {
  const r = await page.evaluate(() => new Promise((res) => {
    const { ds } = window.YV; const t = setTimeout(() => res({ timeout: true, last: ds.getLastSaveInfo() }), 60000);
    try { ds.save((x) => { clearTimeout(t); res({ ok: true, x: JSON.stringify(x || null).slice(0, 300), last: ds.getLastSaveInfo() }); }, (e) => { clearTimeout(t); res({ ok: false, e: JSON.stringify(e || null).slice(0, 600) }); }); } catch (e) { res({ threw: e.message }); }
  }));
  console.log(JSON.stringify(r));
};
