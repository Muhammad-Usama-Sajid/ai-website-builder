// WIX STUDIO PAGE BUILDER, browser side (BEING TRIED 16 Dec 2026, Yap Vista Home).
// Runs INSIDE the Wix Studio editor tab (injected by wix/studio-run.mjs). It uses the editor's own document API
// (repluggable "Document Services API", the same one the editor's buttons call), so every section, box, text, image,
// button and icon is a NATIVE Studio element the client can edit later. No custom code, no embed, never published.
// A page is described as plain objects (see data/clients/<id>/wix-home-spec.mjs); YV.build(spec) adds them.
// Units are px (not Studio "spx", which scale with the screen). Tablet (<=1000) and mobile (<=750) changes go into
// breakpoint-scoped layouts; tablet changes cascade to mobile.
(() => {
  if (window.YV && window.YV.version === 12) return; // bump BOTH numbers on every lib change (else the old copy stays)
  const findHost = () => {
    for (const el of document.querySelectorAll('*')) {
      const fk = Object.keys(el).find((k) => k.startsWith('__reactFiber'));
      if (!fk) continue;
      let f = el[fk], d = 0;
      while (f && d < 80) { const p = f.memoizedProps; if (p && p.host && typeof p.host.getAPI === 'function') return p.host; f = f.return; d++; }
    }
    return null;
  };
  const host = findHost();
  const api = (name) => { const k = host.getAllSlotKeys().find((x) => x.name === name); return k ? host.getAPI(k) : null; };
  const ds = api('Document Services API');
  const P = (id) => ({ id, type: 'DESKTOP' });
  const SPX = { refWidth: 1280, resolverType: 'scale' };
  const px = (v) => ({ type: 'px', value: v });
  const pct = (v) => ({ type: 'percentage', value: v });
  const AUTO = { type: 'auto' };
  const size = (v) => (v == null ? AUTO : typeof v === 'object' ? v : typeof v === 'string' && v.endsWith('%') ? pct(parseFloat(v)) : v === 'auto' ? AUTO : px(v));
  const mv = (v) => (typeof v === 'string' && v.endsWith('%') ? pct(parseFloat(v)) : typeof v === 'object' ? v : px(v));
  const M = (m) => { const [t = 0, r = t, b = t, l = r] = Array.isArray(m) ? m : [m]; return { top: mv(t), right: mv(r), bottom: mv(b), left: mv(l) }; };

  const FONTS = {
    PF: 'playfair-display-v2,serif',
    J: 'wfont_ba2cd3_9b84d218895e4e93935e542d05610e1a,wf_9b84d218895e4e93935e542d0,orig_jost_regular',
    JM: 'wfont_9be9e6_e6b567e258e940d3bbef1e5dba33f4e9,wf_e6b567e258e940d3bbef1e5db,orig_jost_medium',
    JS: 'wfont_fdea9f_08d9eb049eaf4aa18117c833e0757b81,wf_08d9eb049eaf4aa18117c833e,orig_jost_semibold',
  };

  // Studio's schema takes camelCase values (a wrong value drops the WHOLE element silently, only a console schema error).
  const JUST = { 'space-between': 'spaceBetween', 'space-around': 'spaceAround', 'space-evenly': 'spaceEvenly' };
  // ---------- layouts ----------
  function containerLayout(n) {
    if (n.grid) {
      const g = n.grid;
      return { type: 'GridContainerLayout',
        rows: (g.rows || ['auto']).map((r) => (r === 'auto' ? { type: 'auto' } : typeof r === 'string' && r.endsWith('fr') ? { type: 'fr', value: parseFloat(r) } : { type: 'MinMaxSize', min: px(r), max: { type: 'auto' } })),
        columns: (g.cols || ['1fr']).map((c) => (typeof c === 'string' && c.endsWith('fr') ? { type: 'fr', value: parseFloat(c) } : px(c))),
        ...(g.rowGap != null ? { rowGap: px(g.rowGap) } : {}), ...(g.colGap != null ? { columnGap: px(g.colGap) } : {}),
        ...(n.pad != null ? { padding: M(n.pad) } : {}) };
    }
    const f = n.flex || {};
    return { type: 'FlexContainerLayout', direction: f.dir || 'column', wrap: f.wrap ? 'wrap' : 'nowrap',
      rowGap: px(f.rowGap ?? f.gap ?? 0), columnGap: px(f.colGap ?? f.gap ?? 0),
      justifyContent: JUST[f.justify] || f.justify || 'start', alignItems: f.align || 'start',
      ...(n.pad != null ? { padding: M(n.pad) } : {}) };
  }
  function componentLayout(n) {
    const c = { type: 'ComponentLayout', width: size(n.w), height: size(n.h), hidden: !!n.hidden };
    if (n.minH != null) c.minHeight = px(n.minH);
    if (n.maxW != null) c.maxWidth = px(n.maxW);
    if (n.minW != null) c.minWidth = px(n.minW);
    if (n.aspect != null) c.height = { type: 'aspectRatio', value: n.aspect };
    return c;
  }
  function itemLayout(n, parentKind) {
    if (parentKind === 'flex') {
      return { type: 'FlexItemLayout', ...(n.alignSelf ? { alignSelf: n.alignSelf } : {}), margins: M(n.margin || 0),
        ...(n.grow != null ? { flexGrow: n.grow } : {}), ...(n.order != null ? { order: n.order } : {}) };
    }
    const a = n.area || [1, 1, 2, 2];
    return { type: 'GridItemLayout', gridArea: { rowStart: a[0], columnStart: a[1], rowEnd: a[2], columnEnd: a[3] },
      justifySelf: n.justify || 'stretch', alignSelf: n.alignSelf || 'start', margins: M(n.margin || 0) };
  }
  const isContainer = (n) => n.kind === 'box' || n.kind === 'section';
  const kindOf = (n) => (n.grid || n.kind === 'section' ? 'grid' : 'flex');
  function layouts(n, parentKind) {
    return { type: 'SingleLayoutData', spx: SPX, containerLayout: isContainer(n) ? containerLayout(n) : {},
      componentLayout: componentLayout(n), itemLayout: parentKind ? itemLayout(n, parentKind) : {} };
  }

  // ---------- styles ----------
  const style = (cls, skin, props) => ({ type: 'ComponentStyle', styleType: 'custom', componentClassName: cls, skin,
    style: { properties: props, propertiesSource: Object.fromEntries(Object.keys(props).map((k) => [k, 'value'])), groups: {} } });
  const hexA = (c) => { if (!c) return ['#FFFFFF', '0']; const m = /^rgba\((\d+),\s*(\d+),\s*(\d+),\s*([\d.]+)\)$/.exec(c);
    if (m) return ['#' + [m[1], m[2], m[3]].map((x) => (+x).toString(16).padStart(2, '0')).join('').toUpperCase(), m[4]]; return [c, '1']; };
  const SH = { soft: '0px 18px 40px -22px rgba(23,63,39,0.35)', card: '0px 30px 60px -30px rgba(23,63,39,0.45)', deep: '0px 30px 60px -20px rgba(0,0,0,0.5)', float: '0px 24px 50px -18px rgba(0,0,0,0.5)' };

  // ---------- components ----------
  function build(n, parentKind) {
    let s;
    if (n.kind === 'section') {
      s = { type: 'Container', componentType: 'responsive.components.Section', skin: 'wysiwyg.viewer.skins.area.RectangleArea',
        design: { type: 'MediaContainerWithDividers', background: sectionBg(n.bg || {}) },
        anchor: { type: 'AnchorInfo', name: n.anchor || n.name || 'Section' },
        style: style('responsive.components.Section', 'wysiwyg.viewer.skins.area.RectangleArea', { bg: '#FFFFFF', 'alpha-bg': '0' }) };
      s.layouts = { type: 'SingleLayoutData', spx: SPX,
        containerLayout: { ...containerLayout({ grid: n.grid || { rows: [n.minH || 'auto'], cols: ['1fr'] } }), padding: M(n.pad || 0) },
        componentLayout: { type: 'ComponentLayout', height: AUTO, minHeight: px(0), hidden: false },
        itemLayout: { type: 'GridItemLayout', gridArea: { rowStart: 1, columnStart: 1, rowEnd: 2, columnEnd: 2 }, alignSelf: 'stretch', justifySelf: 'stretch', margins: M(n.margin || 0) } };
    } else if (n.kind === 'box') {
      const [bg, a] = hexA(n.bg); const [bc, ba] = hexA(n.border?.[1]);
      s = { type: 'Container', componentType: 'mobile.core.components.Container', skin: 'wysiwyg.viewer.skins.area.DefaultAreaSkin',
        style: style('mobile.core.components.Container', 'wysiwyg.viewer.skins.area.DefaultAreaSkin', {
          bg, 'alpha-bg': n.bg ? a : '0', rd: (n.radius || 0) + 'px', brw: (n.border ? n.border[0] : 0) + 'px', brd: bc, 'alpha-brd': n.border ? ba : '0',
          shd: SH[n.shadow] || n.shadow || '0px 0px 0px 0px rgba(0,0,0,0)', 'boxShadowToggleOn-shd': n.shadow ? 'true' : 'false' }) };
    } else if (n.kind === 'text') {
      s = { type: 'Component', componentType: 'wysiwyg.viewer.components.WRichText', skin: 'wysiwyg.viewer.skins.WRichTextThemeSkin',
        data: { type: 'StyledText', text: n.html, stylesMapId: 'CK_EDITOR_PARAGRAPH_STYLES', linkList: n.links || [] },
        props: { type: 'WRichTextProperties', packed: true, brightness: 1, verticalText: false },
        style: style('wysiwyg.viewer.components.WRichText', 'wysiwyg.viewer.skins.WRichTextThemeSkin', { textAlign: n.align || 'left', textDecoration: 'none', blendMode: 'normal' }) };
    } else if (n.kind === 'image') {
      const m = n.media;
      s = { type: 'Component', componentType: 'wixui.ImageX', skin: 'wixui.skins.ImageX',
        data: { type: 'ImageX', hasAnimation: false, image: { type: 'Image', uri: m.id, width: m.w, height: m.h, alt: n.alt || '', name: m.name || '', ...(n.focal ? { focalPoint: { x: n.focal[0], y: n.focal[1] } } : {}) },
          scopedData: [{ displayMode: 'fill', crop: { x: 0, y: 0, width: m.w, height: m.h, svgId: '', flip: 'none' } }] },
        style: style('wixui.ImageX', 'wixui.skins.ImageX', { cornerRadius: (n.radius || 0) + 'px', borderWidth: (n.border ? n.border[0] : 0) + 'px', borderColor: n.border ? n.border[1] : '#FFFFFF', 'alpha-borderColor': n.border ? 1 : 0,
          boxShadow: SH[n.shadow] || '0px 0px 0px 0px rgba(0,0,0,0)', 'boxShadowToggleOn-boxShadow': n.shadow ? 'true' : 'false', backgroundColor: '#000000', 'alpha-backgroundColor': '0.0', mediaOpacity: 1 }) };
    } else if (n.kind === 'button') {
      const v = n.variant === 'text' ? { bg: '#FFFFFF', bga: '0', txt: n.color || '#173F27' } : BTN[n.variant || 'gold'];
      s = { type: 'Component', componentType: 'wysiwyg.viewer.components.SiteButton', skin: 'wysiwyg.viewer.skins.button.WrappingButton',
        data: { type: 'LinkableButton', label: n.label, ...(n.link ? { link: n.link } : {}) },
        props: { type: 'ButtonProperties', align: 'center', margin: 0 },
        style: style('wysiwyg.viewer.components.SiteButton', 'wysiwyg.viewer.skins.button.WrappingButton', {
          bg: v.bg, 'alpha-bg': v.bga, bgh: v.bgh || v.bg, 'alpha-bgh': v.bga, txt: v.txt, 'alpha-txt': '1', txth: v.txt, 'alpha-txth': '1',
          brd: v.brd || v.bg, 'alpha-brd': v.brda || '0', brdh: v.brd || v.bg, 'alpha-brdh': v.brda || '0', brw: (v.brw || 0) + 'px', rd: '999px',
          shd: '0px 12px 26px -10px rgba(0,0,0,0.35)', 'boxShadowToggleOn-shd': 'false',
          fnt: `normal normal normal ${n.fs || 15.5}px/1.2em ${FONTS.JS}`, horizontalPadding: (n.padX ?? 30) + 'px', verticalPadding: (n.padY ?? 17) + 'px', align: 'center', margin: '0px' }) };
    } else if (n.kind === 'vector') {
      s = { type: 'Component', componentType: 'wysiwyg.viewer.components.VectorImage', skin: 'skins.viewer.VectorImageSkin',
        data: { type: 'VectorImage', svgId: n.svg, title: n.title || '', alt: '' },
        props: { type: 'VectorImageProperties', displayMode: n.stretch ? 'stretch' : 'fit', flip: 'none' },
        design: { type: 'VectorImageDesignData', overrideColors: n.colors && Object.keys(n.colors).length ? n.colors : null, shapeStyle: { opacity: n.opacity ?? 1, enableStroke: false, stroke: '#757575', strokeWidth: 1, strokeOpacity: 1 } },
        style: style('wysiwyg.viewer.components.VectorImage', 'skins.viewer.VectorImageSkin', {}) };
    } else if (n.kind === 'line') {
      s = { type: 'Component', componentType: 'wysiwyg.viewer.components.FiveGridLine', skin: 'wysiwyg.viewer.skins.line.SolidLineStudio',
        props: { type: 'FiveGridLineProperties', fullScreenModeOn: false },
        style: style('wysiwyg.viewer.components.FiveGridLine', 'wysiwyg.viewer.skins.line.SolidLineStudio', { brd: n.color || '#EDB51C', 'alpha-brd': n.alpha || '1', lnw: n.weight || 2 }) };
      n = { h: n.weight || 2, ...n };
    } else throw new Error('unknown kind ' + n.kind);
    s.layout = { x: 0, y: 0, width: 100, height: 50, scale: 1, rotationInDegrees: 0, fixedPosition: false };
    if (n.kind !== 'section') s.layouts = layouts(n, parentKind);
    if (isContainer(n)) s.components = (n.children || []).map((c) => build(c, kindOf(n)));
    return s;
  }
  const BTN = {
    gold: { bg: '#F3C84B', bga: '1', txt: '#0E2A19', bgh: '#EDB51C' },
    green: { bg: '#173F27', bga: '1', txt: '#FFFFFF', bgh: '#22573A' },
    line: { bg: '#FFFFFF', bga: '0.08', txt: '#FFFFFF', brd: '#FFFFFF', brda: '0.7', brw: 1.5 },
  };
  function sectionBg(b) {
    const bg = { type: 'BackgroundMedia', color: b.color || '#FBF6EA', colorOpacity: 1, alignType: 'center', fittingType: 'fill', scrollType: b.scroll || 'none',
      colorOverlay: b.overlay ? b.overlay[0] : '', colorOverlayOpacity: b.overlay ? b.overlay[1] : 0, showOverlayForMediaType: 'all', colorLayers: b.layers || [] };
    if (b.media) bg.mediaRef = { type: 'Image', uri: b.media.id, width: b.media.w, height: b.media.h, alt: '', name: b.media.name || '', ...(b.focal ? { focalPoint: { x: b.focal[0], y: b.focal[1] } } : {}) };
    return bg;
  }
  const radial = (color, opacity, at) => ({ type: 'GradientCircleLayer', opacity: 1, fill: { type: 'GradientCircle', ...(at ? { centerX: pct(at[0]), centerY: pct(at[1]) } : {}),
    colorStops: [{ size: pct(0), color, opacity }, { size: pct(65), color, opacity: 0 }] } });

  // ---------- breakpoint overrides ----------
  const BP = {};
  function loadBps() { const b = ds.breakpoints.get(P('c1dmp')); b.values.forEach((v, i) => { if (v.max === 1000) BP.tablet = b.pointers[i]; if (v.max === 750) BP.mobile = b.pointers[i]; }); }
  /** Tablet/mobile breakpoint pointers of the page that holds ptr. The header and footer live on the MASTER page, whose
   *  breakpoints differ from Home's: with Home's pointers their tablet/phone changes were silently not stored (run 3). */
  function bpsOf(ptr) { let b = null; for (let c = ptr, i = 0; c && i < 30 && !b?.values; c = ds.components.getContainer(c), i++) { try { b = ds.breakpoints.get(c); } catch (e) { b = null; } } // nearest owner: header/footer section or the page
    if (!b?.values) b = ds.breakpoints.get(P('c1dmp')); const o = {};
    b.values.forEach((v, i) => { if (v.max === 1000) o.tablet = b.pointers[i]; if (v.max === 750) o.mobile = b.pointers[i]; }); return o; }
  function applyOverrides(ptr, n, parentKind) {
    for (const bp of ['tablet', 'mobile']) {
      const o = n[bp]; if (!o) continue;
      const pv = ds.variants.getPointerWithVariants(ptr, [bpsOf(ptr)[bp]]); // the breakpoint pointer as given (of the element's OWN page: header/footer = masterPage, run 3) (type 'variants'); {type:'DESKTOP'} is NOT stored (tested 16 Dec)
      const cur = ds.components.responsiveLayout.get(pv) || ds.components.responsiveLayout.get(ptr);
      const merged = { ...n, ...o };
      const next = { ...cur };
      if (['w', 'h', 'minH', 'maxW', 'hidden', 'aspect', 'minW'].some((k) => k in o)) next.componentLayout = { ...cur.componentLayout, ...componentLayout(merged) };
      if (parentKind && ['margin', 'alignSelf', 'justify', 'area', 'order', 'grow'].some((k) => k in o)) next.itemLayout = itemLayout(merged, parentKind);
      if (isContainer(n) && ['flex', 'grid', 'pad'].some((k) => k in o)) next.containerLayout = n.kind === 'section' && !('grid' in o) ? { ...cur.containerLayout, padding: M(merged.pad || 0) } : containerLayout(merged);
      ds.components.responsiveLayout.update(pv, next);
    }
    if (isContainer(n)) {
      const kids = ds.components.getChildren(ptr).filter((k) => !/tpapps.TPAWidget|GoogleMap/.test(ds.components.getType(k))); // app widgets moved in later are not in the spec
      (n.children || []).forEach((c, i) => { if (kids[i]) { applyOverrides(kids[i], c, kindOf(n)); if (c.id) ids[c.id] = kids[i]; } });
    }
  }
  const ids = {};
  const wait = (ms) => new Promise((r) => setTimeout(r, ms));

  async function addSection(n, index) {
    loadBps();
    const s = build(n);
    const ptr = index != null ? ds.components.add(P('c1dmp'), s, undefined, index) : ds.components.add(P('c1dmp'), s);
    await wait(600);
    if (n.id) ids[n.id] = ptr;
    applyOverrides(ptr, n, null);
    await wait(600);
    return ptr;
  }
  /** Adds one element (any kind) into a container (header, footer, a box); parentKind 'grid' or 'flex'. */
  async function addInto(parent, n, parentKind = 'grid') {
    loadBps();
    const ptr = ds.components.add(parent, build(n, parentKind));
    await wait(500);
    if (n.id) ids[n.id] = ptr;
    applyOverrides(ptr, n, parentKind);
    await wait(400);
    return ptr;
  }
  /** Each section its own row of the page grid, in the given anchor order; header row 1, footer last. */
  function fixPageGrid(order, overHeader = false) { // overHeader: 1st section shares row 1 with the header (header over the photo)
    const page = P('c1dmp');
    const kids = ds.components.getChildren(page);
    const rl = (p) => ds.components.responsiveLayout.get(p);
    const secs = kids.filter((p) => ds.components.getType(p) === 'responsive.components.Section');
    const pos = (p) => { const i = order.indexOf(ds.components.anchor.get(p)?.name); return i < 0 ? 999 : i; };
    secs.sort((a, b) => pos(a) - pos(b));
    const refs = kids.filter((p) => ds.components.getType(p) === 'wysiwyg.viewer.components.RefComponent' && rl(p)?.itemLayout?.gridArea);
    const footer = refs.find((p) => ds.components.data.get(p)?.rootCompType === 'responsive.components.FooterSection') || refs.find((p) => rl(p).itemLayout.gridArea.rowStart > 1);
    const cur = rl(page);
    ds.components.responsiveLayout.update(page, { ...cur, containerLayout: { ...cur.containerLayout, rows: Array.from({ length: secs.length + (overHeader ? 1 : 2) }, () => ({ type: 'auto' })) } });
    const setRow = (p, r) => { const l = rl(p); ds.components.responsiveLayout.update(p, { ...l, itemLayout: { ...l.itemLayout, gridArea: { rowStart: r, columnStart: 1, rowEnd: r + 1, columnEnd: 2 } } }); };
    secs.forEach((p, i) => setRow(p, i + (overHeader ? 1 : 2)));
    if (footer) setRow(footer, secs.length + (overHeader ? 1 : 2));
    return secs.map((p) => ds.components.anchor.get(p)?.name);
  }
  /** Back to the DESKTOP breakpoint (run 3: after a preview at 390 the editor stayed on phone, edits would go to the phone only). */
  async function desktop() { const f = api('Breakpoints Selection Flows API'); await f.selectMaxBreakpoint(); await wait(1500); return ds.breakpoints ? 'desktop' : ''; }
  function sections() { return ds.components.getChildren(P('c1dmp')).filter((p) => ds.components.getType(p) === 'responsive.components.Section'); }
  function sectionByAnchor(name) { return sections().find((p) => ds.components.anchor.get(p)?.name === name); }

  window.YV = { version: 12, bpsOf, desktop, applyOverrides, addInto, fixPageGrid, ds, api, P, px, pct, M, FONTS, build, addSection, sections, sectionByAnchor, ids, radial, BP, loadBps, wait, SH };
})();
