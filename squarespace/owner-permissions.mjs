// THE OWNER'S STANDING PERMISSIONS (owner 8 Dec 2026, tool consolidation item 17b): "The CSS guard (and every other check
// that asks for an owner OK) must READ knowledge/OWNER-PERMISSIONS.md. CSS kinds already allowed there (native sections
// and blocks: accordions, lists/bullets, number circles, forms, slideshows, list sections; site-wide + section/page-
// specific; link style; pills) pass WITHOUT a board comment."
//
// The file's ```permissions block: one line per kind "css | <kind> | <heading words> | <selector roots>".
// ownerCssPermission(heading, text) -> { ok, kind, why }: ok when
//   - the part's heading names an allowed kind (its words, whole words, in the heading), AND
//   - every selector, after an optional scope (#page, body#collection-<id>, #collection-<id>,
//     section[data-section-id="<id>"], [data-section-theme="..."]), starts with one of that kind's roots, AND
//   - no block id (#block-, .fe-block-), no hidden styling, no @import, no mixed-unit calc().
// Used by: the CSS guard (recipes/native-component-css.mjs cssAddCheck), the save (code-rules.mjs cssFaultKeys) and
// the gate (code-rules.mjs pageCssItems, scripts/code-audit.mjs): via siteWidePart(heading, text).
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const TOOL = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '..');
export const PERMISSIONS_FILE = path.join(TOOL, 'knowledge', 'OWNER-PERMISSIONS.md');

/** The permissions of the file text (pure): { css: [{ kind, words, roots, props, blockId, hover, siteWide, noColourCodes }] }.
 *  The 5th cell (owner's final list, 8 Dec 2026) holds options: "block-id; props: a, b; hover; site-wide; no-colour-codes". */
export function parsePermissions(md) {
  const block = /```permissions\s*\n([\s\S]*?)```/.exec(String(md ?? ''))?.[1] ?? '';
  const css = [];
  for (const line of block.split(/\r?\n/)) {
    const cells = line.split('|').map((c) => c.trim());
    if (cells.length < 4 || cells[0].toLowerCase() !== 'css') continue;
    const list = (s) => s.split(',').map((x) => x.trim()).filter(Boolean);
    const opts = (cells[4] ?? '').split(';').map((x) => x.trim().toLowerCase()).filter(Boolean);
    const props = opts.find((o) => o.startsWith('props:'));
    css.push({ kind: cells[1], words: list(cells[2]).map((w) => w.toLowerCase()), roots: list(cells[3]),
      props: props ? list(props.slice(6)) : null, blockId: opts.includes('block-id'), hover: opts.includes('hover'),
      siteWide: opts.includes('site-wide'), noColourCodes: opts.includes('no-colour-codes'), ownText: opts.includes('own-text'),
      // or-block-id (owner 15 Dec 2026, lists: "Only one place uses the style: target that block's id. A whole page: page-wide
      // CSS. The whole site: site-wide CSS"): the kind's roots at any scope OR one block by its id
      orBlockId: opts.includes('or-block-id') });
  }
  return { css };
}

let cache = null;
/** The permissions of knowledge/OWNER-PERMISSIONS.md (read once per process; file = another file for tests). */
export function readPermissions(file = PERMISSIONS_FILE) {
  if (file === PERMISSIONS_FILE && cache) return cache;
  let md = ''; try { md = fs.readFileSync(file, 'utf8'); } catch { /* no file: nothing is allowed */ }
  const p = parsePermissions(md);
  if (file === PERMISSIONS_FILE) cache = p;
  return p;
}

const esc = (s) => s.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
const SCOPE = /^(?:#page\s+|body#collection-[0-9a-f]+\s+|#collection-[0-9a-f]+\s+|body\.collection-[0-9a-f]+\s+|section\[data-section-id=["']?[0-9a-f]+["']?\]\s+|\[data-section-theme=["']?[\w-]+["']?\]\s+)+/i;
const HIDDEN = /(?:^|[;{\s])(?:display\s*:\s*none|visibility\s*:\s*hidden|opacity\s*:\s*0(?:\.0+)?\s*(?:[;}!]|$)|font-size\s*:\s*0(?:px)?\s*(?:[;}!]|$))/i;

/** Top-level selectors of a CSS text (comments, @media wrappers and @keyframes skipped). */
function selectorsOf(css) {
  const clean = String(css).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, '');
  const out = [];
  for (const m of clean.matchAll(/([^{}]+)\{[^{}]*\}/g)) {
    const list = m[1].trim(); if (!list || list.startsWith('@')) continue;
    let depth = 0, cur = '';
    for (const ch of list) { if (ch === '(' || ch === '[') depth++; else if (ch === ')' || ch === ']') depth--; if (ch === ',' && !depth) { out.push(cur.trim()); cur = ''; } else cur += ch; }
    if (cur.trim()) out.push(cur.trim());
  }
  return out.filter(Boolean);
}

/** The kinds a part heading names that the owner allows (pure): [kind entries]. */
export function permittedKindsOf(heading, perms = readPermissions()) {
  const h = ` ${String(heading ?? '').toLowerCase().replace(/[^a-z0-9]+/g, ' ')} `;
  return perms.css.filter((k) => k.words.some((w) => h.includes(` ${w.replace(/[^a-z0-9]+/g, ' ').trim()} `)));
}

/** May this CSS part be saved / kept without a board comment, because the owner's file allows its kind? A heading may
 * name two kinds ("list section: bullets"): it passes when the CSS fits one of them. */
export function ownerCssPermission(heading, text, perms = readPermissions()) {
  const kinds = permittedKindsOf(heading, perms);
  if (!kinds.length) return { ok: false, kind: null, why: 'its heading names no kind in knowledge/OWNER-PERMISSIONS.md (native first: knowledge/NATIVE-PLAYBOOK.md names the native setting for the problem)' };
  const rows = kinds.map((k) => kindCheck(k, text));
  return rows.find((r) => r.ok) ?? rows[0];
}

function kindCheck(kind, text) {
  const t = String(text ?? '');
  if (/@import|<script|javascript:/i.test(t)) return { ok: false, kind: kind.kind, why: 'an @import / script is never allowed by the file' };
  if (HIDDEN.test(t.replace(/\/\*[\s\S]*?\*\//g, ''))) return { ok: false, kind: kind.kind, why: 'hidden styling is never allowed by the file' };
  const mixed = [...t.replace(/~"[^"]*"|~'[^']*'/g, '').matchAll(/calc\(([^;{}]*?)\)/gi)].some((m) => new Set([...m[1].matchAll(/\d(px|vw|vh|%|em|rem)\b/gi)].map((u) => u[1].toLowerCase())).size > 1);
  if (mixed) return { ok: false, kind: kind.kind, why: 'calc() with mixed units' };
  const sels = selectorsOf(t);
  if (!sels.length) return { ok: false, kind: kind.kind, why: 'no CSS rule' };
  // 1. TEXT (owner's final list, 8 Dec 2026): sizes and fonts are native only, in every kind
  const decls = declarationsOf(t);
  const never = decls.filter((d) => /^font-size$|^font-family$|^font$/.test(d.prop));
  if (never.length && !kind.ownText) return { ok: false, kind: kind.kind, why: `a text size or font in CSS (${[...new Set(never.map((d) => d.prop))].join(', ')}): sizes are native only (text styles, Scale text; no phone CSS for text), a new font needs his "OK CSS font"` };
  const BLOCK = /^(?:#block-[\w-]+|\.fe-block-[\w-]+)(?![\w-])/;
  const bad = kind.blockId
    ? sels.filter((s) => !BLOCK.test(s.replace(SCOPE, '')))
    : sels.filter((s) => !(kind.orBlockId && BLOCK.test(s.replace(SCOPE, '')) && !/#item-/.test(s)) && (/#block-|\.fe-block-|#item-/.test(s) || !kind.roots.some((r) => { const rest = s.replace(SCOPE, ''); return rest === r || new RegExp(`^${esc(r)}(?![\\w-])`).test(rest); })));
  if (bad.length) return { ok: false, kind: kind.kind, why: kind.blockId ? `the ${kind.kind} kind points at ONE block by its id (#block-<id> / .fe-block-<id>): ${bad.slice(0, 3).join(' | ')}` : `selector(s) outside the ${kind.kind} kind (site-wide, one page or one section only): ${bad.slice(0, 3).join(' | ')}` };
  if (kind.siteWide && sels.some((s) => SCOPE.test(s))) return { ok: false, kind: kind.kind, why: `the ${kind.kind} kind is changed SITE-WIDE only (no page or section scope)` };
  if (kind.props) { const off = [...new Set(decls.map((d) => d.prop).filter((p) => !kind.props.includes(p)))]; if (off.length) return { ok: false, kind: kind.kind, why: `the ${kind.kind} kind may set only ${kind.props.join(', ')} (not ${off.join(', ')})` }; }
  if (kind.hover) { const plain = rulesOf(t).filter((r) => !/:hover|:focus/.test(r.sel) && r.decls.some((d) => !/^transition/.test(d.prop))); if (plain.length) return { ok: false, kind: kind.kind, why: `the ${kind.kind} kind is for :hover / :focus rules only (${plain.slice(0, 2).map((r) => r.sel).join(' | ')})` }; }
  if (kind.noColourCodes) { const codes = decls.filter((d) => colourCode(d.value)); if (codes.length) return { ok: false, kind: kind.kind, why: `a colour code (${codes.slice(0, 2).map((d) => `${d.prop}: ${d.value}`).join('; ')}): site colours only (var(--...), hsla(var(--accent-hsl), 1)); never CSS colour codes (owner 8 Dec 2026)` }; }
  const pages = new Set(sels.map((s) => /collection-([0-9a-f]+)/i.exec(s)?.[1]).filter(Boolean));
  if (pages.size > 1) return { ok: false, kind: kind.kind, why: `one part, one page: it names ${pages.size} pages (write a part per page)` };
  return { ok: true, kind: kind.kind, why: `allowed by knowledge/OWNER-PERMISSIONS.md (${kind.kind}): no board comment needed` };
}

/** The rules of a CSS text, @media opened (pure): [{ sel, decls: [{ prop, value }] }]. */
export function rulesOf(css) {
  const clean = String(css).replace(/\/\*[\s\S]*?\*\//g, '').replace(/@keyframes[^{]*\{(?:[^{}]*\{[^{}]*\})*[^{}]*\}/gi, '');
  return [...clean.matchAll(/([^{}]+)\{([^{}]*)\}/g)].filter((m) => !m[1].trim().startsWith('@')).map((m) => ({ sel: m[1].trim(),
    decls: m[2].split(';').map((d) => { const i = d.indexOf(':'); return i > 0 ? { prop: d.slice(0, i).trim().toLowerCase(), value: d.slice(i + 1).replace(/!important/i, '').trim() } : null; }).filter((d) => d && d.prop) }));
}
export const declarationsOf = (css) => rulesOf(css).flatMap((r) => r.decls);
/** A colour written as a code (#hex, rgb()/rgba(), hsl()/hsla() with numbers), not a site colour variable (pure). */
export const colourCode = (v) => /#[0-9a-f]{3,8}\b/i.test(String(v)) || /\brgba?\(\s*\d/i.test(String(v)) || /\bhsla?\(\s*\d/i.test(String(v));
