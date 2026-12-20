// CHANGE-ONLY photo swap (run 3, 16 Dec): every image (ImageX) that shows media <old> gets media <new>; its place,
// size, shape and style stay. Optional: --size <px> (square, desktop) --phone <px> --noborder, only for images on
// the master page (header/footer) or everywhere with --all.
//   node wix/studio-run.mjs <this> <oldName> <newName> [--size 84] [--phone 56] [--noborder] [--alt "..."]
import fs from 'node:fs';
const media = JSON.parse(fs.readFileSync('data/clients/mz81b7a72162/wix-media.json', 'utf8')).files;
export default async ({ page, args }) => {
  const [oldN, newN] = args; const opt = (k) => { const i = args.indexOf(k); return i < 0 ? null : (args[i + 1] && !args[i + 1].startsWith('--') ? args[i + 1] : true); };
  const o = media[oldN], n = media[newN]; if (!o || !n) throw new Error('unknown media name');
  const r = await page.evaluate(async ({ o, n, newN, size, phone, noborder, alt, all }) => { const { ds, applyOverrides, loadBps, wait } = window.YV; loadBps();
    const out = [];
    for (const p of ds.components.getAllComponents().filter((p) => ds.components.getType(p) === 'wixui.ImageX' && ds.components.data.get(p)?.image?.uri === o.id)) {
      const d = ds.components.data.get(p);
      const name = newN + (/\.png$/.test(n.id) ? '.png' : '.jpg');
      ds.components.data.update(p, { image: { ...d.image, uri: n.id, width: n.w, height: n.h, name, ...(alt ? { alt } : {}) },
        scopedData: (d.scopedData || [{ displayMode: 'fill' }]).map((s) => ({ ...s, crop: { x: 0, y: 0, width: n.w, height: n.h, svgId: '', flip: 'none' } })) });
      const master = ds.components.getPage(p)?.id === 'masterPage';
      if (master || all) {
        if (noborder) { const s = ds.components.style.get(p); Object.assign(s.style.properties, { borderWidth: '0px', 'alpha-borderColor': '0' }); ds.components.style.update(p, s); }
        if (size) { const l = ds.components.responsiveLayout.get(p); l.componentLayout = { ...l.componentLayout, width: { type: 'px', value: +size }, height: { type: 'px', value: +size } }; ds.components.responsiveLayout.update(p, l); }
        if (phone && master && ds.components.getContainer(ds.components.getContainer(p))?.id === 'comp-kbgajy18') { await wait(300); applyOverrides(p, { kind: 'image', w: +size, h: +size, mobile: { w: +phone, h: +phone } }, 'flex'); }
      }
      await wait(400);
      out.push(p.id + (master ? ' (master)' : ' (page)') + ' -> ' + ds.components.data.get(p).image.uri);
    }
    return out; }, { o, n, newN, size: opt('--size'), phone: opt('--phone'), noborder: !!opt('--noborder'), alt: opt('--alt'), all: !!opt('--all') });
  console.log(r.join('\n') || 'nothing found');
  await page.waitForTimeout(2500);
};
