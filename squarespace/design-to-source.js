// The design converter: turns one page of a design plan (data/clients/<id>/design.json, made by the
// design step on the board) into the builder's page format (the same source.json that copy-page.js
// builds from), including a PHONE layout worked out here, so the build -> phone -> repair -> check
// pipeline runs on a design exactly as it ran on a copied page. No model calls.
//
//   import { pageToSource, footerToSource } from './design-to-source.js'
//   pageToSource(plan, pageIndex, { photoFile, stockFile, linkFor }) -> { sections, notes }
//   footerToSource(plan, { linkFor }) -> { section, notes } | null
import { componentTheme, componentStyle } from '../server/design/themes.js';
import { renderComponent } from '../server/design/components.js';
import { textHeight, componentHeight, PHONE } from '../server/design/grid.js';

/** The design's palette roles and the Squarespace palette names (data-color-id) they are stored as. */
export const PALETTE_NAME = { lightest: 'white', light: 'lightAccent', accent: 'accent', dark: 'darkAccent', darkest: 'black' };

/** The builder's block types (as Squarespace names them) for each design block type. */
const TYPE = { text: 'html', code: 'code', button: 'button', image: 'imageFluid', shape: 'shape', line: 'horizontalrule', accordion: 'accordion', form: 'form' };

// Phone grid (measured on real pages): lines 1..11; full content width is lines 2..10 (343px on a
// 390px phone), inside a card lines 3..9; rows 24px with 11px gaps.
const FULL = [2, 10];
const CARD_INNER = [3, 9];
const PHONE_WIDTH = 343;
const PHONE_PITCH = 35;
const rowsForPx = (px) => Math.max(1, Math.ceil((px + 11) / PHONE_PITCH));

const inside = (b, s) => {
  const cx = (b.col[0] + b.col[1]) / 2;
  const cy = (b.row[0] + b.row[1]) / 2;
  return cx > s.col[0] && cx < s.col[1] && cy > s.row[0] && cy < s.row[1];
};

/** Estimated phone height (rows) of one block. */
function phoneRows(b, plan) {
  if (b.type === 'text') return rowsForPx(textHeight(b.html, PHONE_WIDTH - 8, { vw: PHONE, uppercase: plan.styles?.headingTransform === 'uppercase', headingFont: plan.styles?.fonts?.heading })) + 1; // one spare row: estimates can run short
  if (b.type === 'button') return 2;
  if (b.type === 'line') return 1;
  if (b.type === 'accordion') return 2 * Math.max(1, (b.items ?? []).length) + 1;
  if (b.type === 'form') return Math.ceil(2.6 * Math.max(1, (b.fields ?? []).length) + ((b.fields ?? []).includes('message') ? 3 : 0) + 3);
  if (b.type === 'image') {
    // Same shape as on the desktop, kept between wide (3:2) and portrait (3:4).
    const ratio = Math.min(4 / 3, Math.max(2 / 3, (b.row[1] - b.row[0]) * 39.5 / Math.max(1, (b.col[1] - b.col[0]) * 55.7)));
    return rowsForPx(PHONE_WIDTH * ratio);
  }
  if (b.type === 'code') {
    if (b.overlap) return 1; // a scrim layered over a photo (from-free.js): it hides itself on phones
    const h = b.component && b.component !== 'html' ? componentHeight(b.component, b.props ?? {}, PHONE_WIDTH) : null;
    return h ? rowsForPx(h * 1.15) : Math.max(2, Math.round((b.row[1] - b.row[0]) * 1.3));
  }
  return 2;
}

/**
 * Phone layout of one section: shapes with the blocks on them stay together as a card (the shape
 * behind, its blocks inside with a one-column margin); everything is stacked full width in reading
 * order, and a picture that sits beside text comes first (the owner's rule: image on top on phones).
 * Stacked cards share a grid line (the next card starts where the previous one ends), as the owner
 * lays them out; other blocks keep one empty row between them.
 */
export function phoneLayout(sec, plan) {
  const blocks = sec.blocks.map((b, i) => ({ b, i }));
  const shapes = blocks.filter((x) => x.b.type === 'shape');
  const owner = new Map(); // block index -> shape index it sits on
  for (const x of blocks) {
    if (x.b.type === 'shape') continue;
    const s = shapes.filter((sh) => sh.i < x.i && inside(x.b, sh.b)).pop(); // the top-most shape under it
    if (s) owner.set(x.i, s.i);
  }
  // Units: a shape with its blocks, or a single block.
  const units = [];
  for (const x of blocks) {
    if (owner.has(x.i)) continue;
    const members = x.b.type === 'shape' ? blocks.filter((y) => owner.get(y.i) === x.i) : [];
    units.push({ lead: x, members, row: x.b.row, col: x.b.col, image: x.b.type === 'image' });
  }
  // Reading order by row bands: units whose rows overlap form a band; in a band pictures go first,
  // then left to right.
  units.sort((a, b) => a.row[0] - b.row[0] || a.col[0] - b.col[0]);
  const bands = [];
  for (const u of units) {
    const band = bands.find((bd) => bd.some((v) => u.row[0] < v.row[1] && v.row[0] < u.row[1]));
    if (band) band.push(u); else bands.push([u]);
  }
  const ordered = bands.flatMap((bd) => bd.sort((a, b) => (b.image - a.image) || a.col[0] - b.col[0]));
  const place = new Map();
  const top = 2;
  let row = 1 + top;
  let prevCard = false;
  for (const u of ordered) {
    if (u.lead.b.type === 'shape' && u.members.length) {
      const start = row;
      let r = start + 1; // a row of padding inside the card
      const inner = [...u.members].sort((a, b) => a.b.row[0] - b.b.row[0] || a.b.col[0] - b.b.col[0]);
      for (const m of inner) {
        const n = phoneRows(m.b, plan);
        place.set(m.i, { col: m.b.type === 'button' ? [CARD_INNER[0], CARD_INNER[0] + 5] : CARD_INNER, row: [r, r + n] });
        r += n;
      }
      place.set(u.lead.i, { col: FULL, row: [start, r + 1] });
      row = r + 1; // the next card starts on this card's last line
      prevCard = true;
    } else {
      if (prevCard) row += 1; // one empty row after the last card
      const n = u.lead.b.type === 'shape' ? Math.max(2, Math.round((u.row[1] - u.row[0]) * 0.8)) : phoneRows(u.lead.b, plan);
      const col = u.lead.b.type === 'button' ? [FULL[0], FULL[0] + 6] : FULL;
      place.set(u.lead.i, { col, row: [row, row + n] });
      row += n + 1;
      prevCard = false;
    }
  }
  if (prevCard) row += 1;
  const rows = row - 1 + top - 1; // the same space below as above
  return { place, rows, spaceRows: { top, bottom: top } };
}

/** One design section (a page section or the footer) as a builder section. */
function sectionToSource(plan, sec, si, { photoFile = () => null, stockFile = () => null, linkFor = (s) => s, notes, stockSeen }) {
  const fixLinks = (html) => String(html ?? '').replace(/href="([^"]+)"/g, (m, h) => `href="${linkFor(h)}"`);
  const used = sec.blocks.filter((b) => Array.isArray(b.col) && Array.isArray(b.row));
  const firstRow = Math.min(...used.map((b) => b.row[0]));
  const lastLine = Math.max(...used.map((b) => b.row[1]));
  // Equal empty rows above and below the content (the owner's spacing rule).
  // A measured plan gives the section's rows itself (the design section's height); else from its blocks.
  const rowCount = sec.rows ?? (lastLine - 1 + (firstRow - 1));
  const phone = phoneLayout({ ...sec, blocks: used }, plan);
  const blocks = used.map((b, bi) => {
    const id = `d${si}b${bi}`;
    const out = { id, type: TYPE[b.type], col: b.col, row: b.row, z: String(bi + 1), design: b.type };
    // Measured plans (exact-place.js): vertical alignment, exact row end, label without the eyebrow dot, Scale text.
    for (const k of ['valign', 'exact', 'noDot', 'scaleText', 'alignRight', 'nudgeY']) if (b[k] !== undefined) out[k] = b[k];
    if (!out.type) { notes.push(`section ${si + 1}: block type "${b.type}" is not supported yet; left out`); return null; }
    if (b.type === 'text') out.html = fixLinks(b.html);
    if (b.type === 'button') out.button = { text: b.text, href: linkFor(b.link), kind: b.style ?? 'primary' };
    if (b.type === 'accordion') out.accordion = (b.items ?? []).map((it) => ({ title: it.title, text: it.text }));
    if (b.type === 'form') out.form = { fields: b.fields ?? ['name', 'email', 'message'], services: b.services ?? [], button: b.button || 'Send', thanks: b.thanks || '' };
    if (b.type === 'code') {
      let html = b.html ?? '';
      if (b.component && b.component !== 'html') {
        const { theme, tone } = componentStyle(plan.styles, sec.theme);
        // The block's own id goes into the component's class name; the builder swaps it for the
        // real Squarespace block id, so every code block stays scoped to itself.
        html = renderComponent(b.component, b.props ?? {}, theme ?? componentTheme(plan.styles), { tone, key: `kx-${id}` });
      }
      out.code = { html: fixLinks(html) };
    }
    if (b.type === 'image') {
      const file = (b.source !== 'stock' && b.file && photoFile(b.file)) || null;
      const local = file ?? stockFile(b.query || b.alt || 'photo');
      if (!file && b.source === 'client') notes.push(`section ${si + 1}: client photo "${b.file}" not found on the card; a stand-in is used`);
      // No client photo: a FREE stock photo from Squarespace's own stock search (the labelled
      // stand-in only if none is found). A repeated search phrase takes the next result.
      const stock = file ? null : (b.query || b.alt || 'photo');
      const nth = stock ? (stockSeen.set(stock, (stockSeen.get(stock) ?? -1) + 1), stockSeen.get(stock)) : 0;
      if (stock) notes.push(`section ${si + 1}: stock photo "${stock}"`);
      // `src` ends in the file name: that is how the builder finds the picture in the site library.
      out.image = { file: local, src: local ? `local://${encodeURIComponent(local.split(/[\\/]/).pop())}` : null, stock, nth, fit: b.fit === 'fit' ? 'contain' : 'cover', alt: b.alt ?? '', query: b.query ?? '' };
    }
    if (b.type === 'shape') {
      const role = b.colour ?? 'light';
      // The shape style the DESIGN chose (older plans without one meant a plain panel: rectangle).
      out.shape = { name: b.style || 'rectangle', palette: PALETTE_NAME[role] ?? 'lightAccent', fill: plan.styles?.palette?.[role] ?? null, radius: b.radius ?? 0 };
    }
    // The MEASURED phone place (exact-phone.js, from the design at 390 wide) wins over the estimate (25 Nov).
    const ph = b.phoneExact ?? phone.place.get(bi);
    if (ph) out.phone = { col: ph.col, row: ph.row };
    return out;
  }).filter(Boolean);
  // The section's grid gap (cards edge to edge get their gutters from it); 11 / 11 is the default.
  const gapCol = sec.gap?.column ?? 11;
  const gapRow = sec.gap?.row ?? 11;
  const customGap = gapCol !== 11 || gapRow !== 11;
  return {
    index: si, theme: sec.theme, purpose: sec.purpose ?? '',
    editor: { rowCount, fillScreen: false, columnGap: customGap ? gapCol : null, rowGap: customGap ? gapRow : null },
    grid: { columns: 26, rows: rowCount, ...(customGap ? { colGap: gapCol, rowGap: gapRow } : {}) },
    phone: { grid: { columns: 10, rows: sec.phoneRows ?? phone.rows }, spaceRows: sec.phoneRows ? 0 : phone.spaceRows },
    blocks,
  };
}

/**
 * One design page in the builder's format. `photoFile(name)` gives the local file of a client photo
 * (or null), `stockFile(query)` a local stand-in for a stock photo, `linkFor(slug)` the address a
 * button or link should open.
 */
export function pageToSource(plan, pageIndex, { photoFile = () => null, stockFile = () => null, linkFor = (s) => s } = {}) {
  const pg = plan.pages[pageIndex];
  const notes = [];
  const stockSeen = new Map();
  const sections = pg.sections.map((sec, si) => sectionToSource(plan, sec, si, { photoFile, stockFile, linkFor, notes, stockSeen }));
  return { title: pg.title, slug: pg.slug, sections, notes };
}

/** The site footer of a design plan as one builder section, or null when the plan has none. */
export function footerToSource(plan, { linkFor = (s) => s, photoFile = () => null } = {}) {
  if (!plan.footer?.blocks?.length) return null;
  const notes = [];
  // photoFile (25 Nov): without it the footer's client logo had no file, its image block stayed EMPTY on the site.
  return { section: sectionToSource(plan, { ...plan.footer, purpose: 'footer' }, 0, { linkFor, photoFile, notes, stockSeen: new Map() }), notes };
}
