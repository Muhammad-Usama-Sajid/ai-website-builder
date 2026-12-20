// Gallery category TABS on Home (run 3, 16 Dec 2026): ONE native Studio Tabs element (added first by the Add panel:
// Layout Tools > Tabs > the pill preset), made into 8 tabs (All + 7 categories) with the design's pill look, moved into
// the gallery section's holder box; the existing Pro Gallery goes into "All". Tabs found by type (wixui.Tabs on Home).
// A duplicated SingleTab keeps the SAME tabId: each tab gets its own id here and Tabs.data.tabIds lists them in order.
//   node wix/studio-run.mjs <this>
import { CATS } from './gal-fill.mjs';
const C = { green: '#173F27', yellow: '#EDB51C', line: '#E3D8BC' };
const JM = 'wfont_9be9e6_e6b567e258e940d3bbef1e5dba33f4e9,wf_e6b567e258e940d3bbef1e5db,orig_jost_medium';
export const TABS = [['all', 'All', CATS.reduce((a, c) => a + c[2], 0)], ...CATS].map(([k, n, c]) => ({ tabId: 'yv-' + k, label: `${n} · ${c}` }));
const CSS = `:import{-st-from: 'wix-ui-santa/index.st.css';-st-named: Tabs}.root{-st-extends: Tabs}`
  + `.root::tabsList::tab {font-family: ${JM};font-size: 15px;font-style: normal;font-weight: 500;letter-spacing: 0em;line-height: 1em;color: ${C.green};background-color: #FFFFFF;border: 1px solid ${C.line};border-radius: 999px;}`
  + `.root::tabsList::tab:current {border-color: ${C.green};color: #FFFFFF;background-color: ${C.green};}`
  + `.root::tabsList::tab:hover {border-color: ${C.yellow};}`
  + `.root::multiStateBoxWrapper {background-color: rgba(0,0,0,0);border: 0px solid #000000;border-radius: 0px;}`
  + `.root::tabsList {border: 0px solid #000000;}`;
export default async ({ page, shot }) => {
  const r = await page.evaluate(async ({ TABS, CSS }) => {
    const { ds, sectionByAnchor, wait } = window.YV; const out = [];
    const tabs = ds.components.getAllComponents().find((p) => ds.components.getType(p) === 'wixui.Tabs' && ds.components.getPage(p)?.id === 'c1dmp');
    if (!tabs) return ['NO TABS ELEMENT: add it first (Add > Layout Tools > Tabs > pill preset)'];
    // 1. eight tabs
    let kids = ds.components.getChildren(tabs);
    while (kids.length < TABS.length) { ds.components.duplicate(kids[0], tabs); await wait(900); kids = ds.components.getChildren(tabs); }
    while (kids.length > TABS.length) { ds.components.remove(kids[kids.length - 1]); await wait(700); kids = ds.components.getChildren(tabs); }
    kids.forEach((k, i) => ds.components.data.update(k, { tabId: TABS[i].tabId, label: TABS[i].label }));
    ds.components.data.update(tabs, { tabIds: TABS.map((t) => t.tabId), defaultTabId: TABS[0].tabId });
    await wait(800);
    // 2. sample content out; each tab = an empty full-width cell
    for (const k of kids) { for (const c of ds.components.getChildren(k)) { if (ds.components.getType(c) !== 'wysiwyg.viewer.components.tpapps.TPAWidget') ds.components.remove(c); } }
    await wait(800);
    for (const k of kids) { const l = ds.components.responsiveLayout.get(k); l.containerLayout = { ...l.containerLayout, padding: { top: { type: 'px', value: 0 }, bottom: { type: 'px', value: 0 }, left: { type: 'px', value: 0 }, right: { type: 'px', value: 0 } } }; ds.components.responsiveLayout.update(k, l); }
    // 3. look: pills as in the design (12px 20px, gap 10, 34 px to the photos), centred like the section title
    const st = ds.components.style.get(tabs);
    Object.assign(st.style.properties, { '$st-css': CSS, horizontalTabPadding: '20', verticalTabPadding: '12', itemSpacing: '10', itemRowSpacing: '10', containerSpacing: '34', menuMode: 'wrap' });
    ['horizontalTabPadding', 'verticalTabPadding', 'itemSpacing', 'itemRowSpacing', 'containerSpacing', 'menuMode', '$st-css'].forEach((k) => { st.style.propertiesSource[k] = 'value'; });
    ds.components.style.update(tabs, st);
    ds.components.properties.update(tabs, { horizontalTabPadding: 20, verticalTabPadding: 12, itemSpacing: 10, itemRowSpacing: 10, containerSpacing: 34, itemsAlignment: 'center', itemsLogicalAlign: 'center', menuMode: 'wrap' });
    // 4. into the gallery holder (where the Pro Gallery is), full width, before the gallery
    const sec = sectionByAnchor('gallery'); const wrapBox = ds.components.getChildren(sec)[0];
    const holder = ds.components.getChildren(wrapBox).slice(-1)[0];
    if (ds.components.getContainer(tabs)?.id !== holder.id) { ds.components.setContainer(tabs, holder); await wait(1200); }
    const l = ds.components.responsiveLayout.get(tabs);
    l.componentLayout = { ...l.componentLayout, width: { type: 'percentage', value: 100 }, height: { type: 'auto' } };
    l.itemLayout = { type: 'FlexItemLayout', alignSelf: 'stretch', margins: {}, order: 0 };
    ds.components.responsiveLayout.update(tabs, l);
    // 5. the existing Pro Gallery into "All"
    const PG = '14271d6f-ba62-d045-549b-ab972ae1f70e';
    const gals = ds.components.getAllComponents().filter((p) => ds.components.getType(p) === 'wysiwyg.viewer.components.tpapps.TPAWidget' && ds.components.getPage(p)?.id === 'c1dmp' && ds.components.data.get(p)?.appDefinitionId === PG);
    const allTab = ds.components.getChildren(tabs)[0];
    const inTabs = gals.filter((g) => ds.components.getContainer(g)?.id && ds.components.getType(ds.components.getContainer(g)) === 'wixui.SingleTab');
    const loose = gals.filter((g) => !inTabs.includes(g));
    if (loose[0] && !ds.components.getChildren(allTab).length) {
      ds.components.setContainer(loose[0], allTab); await wait(1200);
      const gl = ds.components.responsiveLayout.get(loose[0]);
      gl.componentLayout = { ...gl.componentLayout, width: { type: 'percentage', value: 100 } };
      gl.itemLayout = { type: 'GridItemLayout', gridArea: { rowStart: 1, columnStart: 1, rowEnd: 2, columnEnd: 2 }, justifySelf: 'stretch', alignSelf: 'start', margins: {} };
      ds.components.responsiveLayout.update(loose[0], gl);
    }
    out.push('tabs ' + tabs.id + ' in ' + ds.components.getContainer(tabs)?.id + ' (holder ' + holder.id + ')');
    out.push(ds.components.getChildren(tabs).map((k) => ds.components.data.get(k).label + ' [' + ds.components.getChildren(k).map((c) => c.id).join(',') + ']').join(' | '));
    out.push('tabIds ' + ds.components.data.get(tabs).tabIds.join(','));
    return out;
  }, { TABS, CSS });
  console.log(r.join('\n'));
  await page.waitForTimeout(4000); await shot('gal-tabs');
};
