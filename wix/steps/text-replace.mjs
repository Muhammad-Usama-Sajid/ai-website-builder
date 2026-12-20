// CHANGE-ONLY text edit: in every rich text on Home + header/footer, and in the Pro Gallery "Load more" text,
// replaces <from> with <to>. Prints each change. Nothing else moves.
//   node wix/studio-run.mjs <this> "<from>" "<to>" [--dry] [--in <compId>]
// --in = only that one component (run 5: a phrase can sit in more texts than the one to change; dry first, then --in)
export default async ({ page, args }) => {
  const [from, to] = args; const dry = args.includes('--dry'); const only = args.includes('--in') ? args[args.indexOf('--in') + 1] : null;
  const r = await page.evaluate(({ from, to, dry, only }) => { const { ds } = window.YV; const out = [];
    for (const p of ds.components.getAllComponents()) { if (only && p.id !== only) continue;
      const t = ds.components.getType(p); const pg = ds.components.getPage(p)?.id; if (pg !== 'c1dmp' && pg !== 'masterPage') continue;
      if (t === 'wysiwyg.viewer.components.WRichText') { const d = ds.components.data.get(p); if (d?.text?.includes(from)) { out.push(p.id + ' text: ' + d.text.replace(/<[^>]+>/g, '').slice(0, 90)); if (!dry) ds.components.data.update(p, { text: d.text.split(from).join(to) }); } }
      if (t === 'wysiwyg.viewer.components.tpapps.TPAWidget') { const s = ds.components.style.get(p); const props = s?.style?.properties || {};
        const ks = Object.keys(props).filter((k) => typeof props[k] === 'string' && props[k].includes(from));
        if (ks.length) { out.push(p.id + ' style: ' + ks.map((k) => k + '=' + props[k]).join('; ')); if (!dry) { ks.forEach((k) => { props[k] = props[k].split(from).join(to); }); ds.components.style.update(p, s); } } }
      if (t === 'wysiwyg.viewer.components.SiteButton') { const d = ds.components.data.get(p); if (d?.label?.includes(from)) { out.push(p.id + ' button: ' + d.label); if (!dry) ds.components.data.update(p, { label: d.label.split(from).join(to) }); } }
    }
    return out; }, { from, to, dry, only });
  console.log((dry ? 'DRY ' : '') + (r.join('\n') || 'nothing found')); await page.waitForTimeout(2000);
};
