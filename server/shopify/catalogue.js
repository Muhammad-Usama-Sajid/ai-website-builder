// Horizon theme catalogue: what sections, blocks and settings the theme offers,
// read straight from the theme files (no model). Used to tell Claude what it can
// build with, and to check the JSON templates it writes before anything is pushed.
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Paths are relative to the project root, not to wherever node was started.
const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), '../..');
export const DEFAULT_THEME_DIR = path.join(ROOT, 'data/shopify/base/horizon');
export const DEFAULT_CATALOGUE_FILE = path.join(ROOT, 'data/shopify/base/horizon-catalogue.json');

// Shopify's documented limits.
const MAX_SECTIONS = 25;      // per template or section group
const MAX_BLOCKS = 50;        // per section (static blocks don't count)
const MAX_BLOCK_DEPTH = 8;    // theme blocks nest up to 8 levels below the section

// ---------- JSON with comments ----------

// Theme JSON files may start with a /* auto-generated */ header and schemas may
// carry comments or trailing commas, which JSON.parse rejects. Strip them while
// leaving string contents alone.
export function parseJsonc(text) {
  let out = '';
  let inString = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (inString) {
      out += c;
      if (c === '\\') { out += text[++i] ?? ''; continue; }
      if (c === '"') inString = false;
      continue;
    }
    if (c === '"') { inString = true; out += c; continue; }
    if (c === '/' && text[i + 1] === '*') {
      const end = text.indexOf('*/', i + 2);
      i = end === -1 ? text.length : end + 1;
      continue;
    }
    if (c === '/' && text[i + 1] === '/') {
      const end = text.indexOf('\n', i);
      i = end === -1 ? text.length : end - 1;
      continue;
    }
    if (c === ',') {
      // Drop a trailing comma before } or ].
      let j = i + 1;
      while (j < text.length && /\s/.test(text[j])) j++;
      if (text[j] === '}' || text[j] === ']') continue;
    }
    out += c;
  }
  return JSON.parse(out.replace(/^﻿/, ''));
}

function readJsoncFile(file) {
  return parseJsonc(fs.readFileSync(file, 'utf8'));
}

// The JSON between {% schema %} and {% endschema %} (whitespace-control dashes allowed).
export function extractSchemaText(liquid) {
  const m = liquid.match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/);
  return m ? m[1] : null;
}

// ---------- translations ----------

// "t:names.hero" -> "Hero", using the English editor and storefront locale files.
function loadTranslator(themeDir) {
  const tables = [];
  for (const name of ['en.default.schema.json', 'en.default.json']) {
    const file = path.join(themeDir, 'locales', name);
    try { if (fs.existsSync(file)) tables.push(readJsoncFile(file)); } catch { /* ignore a broken locale */ }
  }
  return (value) => {
    if (typeof value !== 'string' || !value.startsWith('t:')) return value;
    const keys = value.slice(2).split('.');
    for (const table of tables) {
      let node = table;
      for (const k of keys) node = node && typeof node === 'object' ? node[k] : undefined;
      if (typeof node === 'string') return node;
    }
    // No translation found: the last key part is still readable.
    return keys[keys.length - 1].replace(/_/g, ' ');
  };
}

// ---------- catalogue building ----------

// Keep only what the prompt and the checker need from a setting.
function normaliseSetting(s, tr) {
  const out = { id: s.id, type: s.type };
  if (s.label !== undefined) out.label = tr(s.label);
  if (s.default !== undefined) out.default = tr(s.default);
  for (const k of ['min', 'max', 'step']) if (s[k] !== undefined) out[k] = s[k];
  if (Array.isArray(s.options)) out.options = s.options.map((o) => (typeof o === 'object' ? o.value : o));
  return out;
}

function settingsList(list, tr) {
  return (Array.isArray(list) ? list : []).filter((s) => s && s.id).map((s) => normaliseSetting(s, tr));
}

// Shape shared by sections and theme blocks.
function describeSchema(schema, tr) {
  const entry = {
    name: tr(schema.name ?? ''),
    tag: schema.tag ?? null,
    class: schema.class ?? null,
    settings: settingsList(schema.settings, tr),
    blocks: [],
    max_blocks: schema.max_blocks ?? null,
    presets: (schema.presets || []).map((p) => tr(p.name)),
    enabled_on: schema.enabled_on ?? null,
    disabled_on: schema.disabled_on ?? null,
  };
  if (schema.limit !== undefined) entry.limit = schema.limit;
  // Blocks defined inside the section itself (older OS 2.0 style) carry their own settings.
  const local = {};
  for (const b of schema.blocks || []) {
    if (!b || !b.type) continue;
    entry.blocks.push(b.type);
    if (b.name !== undefined || b.settings !== undefined) {
      local[b.type] = { name: tr(b.name ?? b.type), settings: settingsList(b.settings, tr), limit: b.limit ?? null };
    }
  }
  if (Object.keys(local).length) entry.local_blocks = local;
  return entry;
}

function readSchemas(themeDir, folder, tr, errors) {
  const dir = path.join(themeDir, folder);
  const result = {};
  if (!fs.existsSync(dir)) return result;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.liquid')).sort()) {
    const type = file.replace(/\.liquid$/, '');
    const where = `${folder}/${file}`;
    const text = extractSchemaText(fs.readFileSync(path.join(dir, file), 'utf8'));
    if (text === null) { errors.push({ file: where, message: 'no {% schema %} tag' }); continue; }
    try {
      result[type] = describeSchema(parseJsonc(text), tr);
    } catch (e) {
      errors.push({ file: where, message: `schema JSON did not parse: ${e.message}` });
    }
  }
  return result;
}

function readSettingsSchema(themeDir, tr, errors) {
  const file = path.join(themeDir, 'config', 'settings_schema.json');
  if (!fs.existsSync(file)) return { themeInfo: null, groups: [] };
  try {
    const raw = readJsoncFile(file);
    const info = raw.find((g) => g.name === 'theme_info') || null;
    const groups = raw.filter((g) => g.name !== 'theme_info').map((g) => ({
      name: tr(g.name),
      settings: settingsList(g.settings, tr),
    }));
    return { themeInfo: info, groups };
  } catch (e) {
    errors.push({ file: 'config/settings_schema.json', message: e.message });
    return { themeInfo: null, groups: [] };
  }
}

// Section types in the order they appear on the page.
function orderedSectionTypes(json) {
  const sections = json.sections || {};
  const order = Array.isArray(json.order) ? json.order : Object.keys(sections);
  return order.map((k) => sections[k]?.type).filter(Boolean);
}

function readTemplates(themeDir, errors) {
  const root = path.join(themeDir, 'templates');
  const list = [];
  if (!fs.existsSync(root)) return list;
  // templates/ may contain customers/ and metaobject/ subfolders.
  const walk = (dir) => {
    for (const ent of fs.readdirSync(dir, { withFileTypes: true }).sort((a, b) => a.name.localeCompare(b.name))) {
      const full = path.join(dir, ent.name);
      if (ent.isDirectory()) { walk(full); continue; }
      const rel = path.relative(root, full).replace(/\\/g, '/');
      if (rel.endsWith('.liquid')) { list.push({ file: rel, kind: 'liquid', sections: [] }); continue; }
      if (!rel.endsWith('.json')) continue;
      try {
        const json = readJsoncFile(full);
        list.push({ file: rel, kind: 'json', layout: json.layout ?? 'theme', sections: orderedSectionTypes(json) });
      } catch (e) {
        errors.push({ file: `templates/${rel}`, message: e.message });
      }
    }
  };
  walk(root);
  return list;
}

function readSectionGroups(themeDir, errors) {
  const dir = path.join(themeDir, 'sections');
  const groups = {};
  if (!fs.existsSync(dir)) return groups;
  for (const file of fs.readdirSync(dir).filter((f) => f.endsWith('.json')).sort()) {
    try {
      const json = readJsoncFile(path.join(dir, file));
      groups[file.replace(/\.json$/, '')] = { type: json.type, name: json.name, sections: orderedSectionTypes(json) };
    } catch (e) {
      errors.push({ file: `sections/${file}`, message: e.message });
    }
  }
  return groups;
}

export function buildCatalogue(themeDir) {
  const tr = loadTranslator(themeDir);
  const errors = [];
  const { themeInfo, groups } = readSettingsSchema(themeDir, tr, errors);
  return {
    theme: themeInfo ? { name: themeInfo.theme_name, version: themeInfo.theme_version } : null,
    builtAt: new Date().toISOString(),
    sections: readSchemas(themeDir, 'sections', tr, errors),
    blocks: readSchemas(themeDir, 'blocks', tr, errors),
    settingsSchema: groups,
    templates: readTemplates(themeDir, errors),
    sectionGroups: readSectionGroups(themeDir, errors),
    errors,
  };
}

export function saveCatalogue(themeDir, outFile = DEFAULT_CATALOGUE_FILE) {
  const catalogue = buildCatalogue(themeDir);
  fs.mkdirSync(path.dirname(outFile), { recursive: true });
  fs.writeFileSync(outFile, JSON.stringify(catalogue, null, 2));
  return catalogue;
}

// ---------- prompt listing ----------

// Sections a home page is built from, most useful first. Names cover Horizon and
// Dawn-style themes; types that don't exist are skipped.
const PRIORITY = [
  'hero', 'slideshow', 'layered-slideshow', 'media-with-content', 'image-with-text', 'multicolumn',
  'product-list', 'featured-collection', 'rich-text', 'section', 'collection-list', 'collection-links',
  'featured-product', 'carousel', 'marquee', 'product-hotspots', 'featured-blog-posts', 'divider',
  'footer', 'header', 'header-announcements', 'footer-utilities',
];

// Sections only used by a single page type or by Shopify internally: list them last.
const isSystemSection = (type) => /^(main-|predictive-search|section-rendering-|password|cart-drawer|search-)/.test(type);

// Theme blocks a page is mostly built from, listed before the rest.
const BLOCK_PRIORITY = ['text', 'button', 'image', 'group', 'spacer', 'video', 'jumbo-text', 'icon', 'accordion', 'product-card', 'collection-card', 'email-signup', 'logo', 'menu'];

// "type[options]=default" part of a setting, without its id.
function settingShape(s) {
  let t = s.type;
  if (s.options) t += `[${s.options.join('|')}]`;
  else if (s.type === 'range') t += `[${s.min}-${s.max}${s.step && s.step !== 1 ? '/' + s.step : ''}]`;
  if (s.default !== undefined && typeof s.default !== 'object' && String(s.default).length <= 30) t += `=${s.default}`;
  return t;
}

// Neighbouring settings with the same shape (the four paddings, for example) share
// one entry, which keeps the listing short enough to cover the whole theme.
function formatSettings(settings) {
  const parts = [];
  for (const s of settings) {
    const shape = settingShape(s);
    const last = parts[parts.length - 1];
    if (last && last.shape === shape) last.ids.push(s.id);
    else parts.push({ ids: [s.id], shape });
  }
  return parts.map((p) => `${p.ids.join(',')}:${p.shape}`).join('; ');
}

function formatEntry(kind, type, e) {
  const lines = [`${kind} ${type} "${e.name}"`];
  if (e.blocks.length) lines.push(`  blocks: ${e.blocks.join(', ')}${e.max_blocks ? ` (max ${e.max_blocks})` : ''}`);
  if (e.settings.length) lines.push(`  settings: ${formatSettings(e.settings)}`);
  return lines.join('\n');
}

export function promptCatalogue(catalogue, { maxChars = 30000 } = {}) {
  const sectionTypes = Object.keys(catalogue.sections);
  const ranked = [
    ...PRIORITY.filter((t) => catalogue.sections[t]),
    ...sectionTypes.filter((t) => !PRIORITY.includes(t) && !isSystemSection(t)),
  ];
  const blockTypes = [
    ...BLOCK_PRIORITY.filter((t) => catalogue.blocks[t]),
    ...Object.keys(catalogue.blocks).filter((t) => !BLOCK_PRIORITY.includes(t)),
  ];
  const entries = [
    ...ranked.map((t) => formatEntry('SECTION', t, catalogue.sections[t])),
    // Public theme blocks can go in any section that allows "@theme".
    ...blockTypes.filter((t) => !t.startsWith('_')).map((t) => formatEntry('BLOCK', t, catalogue.blocks[t])),
    // Private blocks (leading "_") are only used where a section names them.
    ...blockTypes.filter((t) => t.startsWith('_')).map((t) => formatEntry('BLOCK', t, catalogue.blocks[t])),
    ...sectionTypes.filter((t) => isSystemSection(t)).map((t) => formatEntry('SECTION', t, catalogue.sections[t])),
  ];
  const head = [
    `Theme: ${catalogue.theme?.name ?? '?'} ${catalogue.theme?.version ?? ''}`.trim(),
    'Format: TYPE "Name" / blocks allowed ("@theme" = any public theme block, "@app" = app blocks) / settings id:type[options or min-max/step]=default.',
    `Limits: ${MAX_SECTIONS} sections per template, ${MAX_BLOCKS} blocks per section.`,
    '',
  ].join('\n');
  let text = head;
  let used = 0;
  for (const e of entries) {
    if (text.length + e.length + 1 > maxChars - 80) break;
    text += e + '\n';
    used++;
  }
  if (used < entries.length) text += `... ${entries.length - used} more sections/blocks left out to fit the size limit.\n`;
  return text;
}

// ---------- template checking ----------

const isLiquidValue = (v) => typeof v === 'string' && /{{|{%/.test(v);
const isAppType = (t) => t === '@app' || /^shopify:\/\/apps\//.test(t);
const COLOR_RE = /^(#([0-9a-f]{3}|[0-9a-f]{4}|[0-9a-f]{6}|[0-9a-f]{8})|rgba?\([^)]*\)|hsla?\([^)]*\)|transparent)$/i;
const STRING_TYPES = new Set([
  'text', 'textarea', 'richtext', 'inline_richtext', 'html', 'liquid', 'url', 'image_picker', 'video',
  'video_url', 'product', 'collection', 'blog', 'page', 'article', 'link_list', 'font_picker',
  'color_scheme', 'color_background', 'metaobject', 'text_alignment',
]);

// One setting value against its definition; returns an error message or null.
function settingProblem(def, value) {
  if (value === null || isLiquidValue(value)) return null; // empty or a dynamic source
  switch (def.type) {
    case 'checkbox':
      return typeof value === 'boolean' ? null : `must be true or false, got ${JSON.stringify(value)}`;
    case 'number':
      return value === '' || typeof value === 'number' ? null : `must be a number, got ${JSON.stringify(value)}`;
    case 'range': {
      if (typeof value !== 'number') return `must be a number, got ${JSON.stringify(value)}`;
      if (def.min !== undefined && value < def.min) return `${value} is below the minimum ${def.min}`;
      if (def.max !== undefined && value > def.max) return `${value} is above the maximum ${def.max}`;
      const step = def.step ?? 1;
      const steps = (value - (def.min ?? 0)) / step;
      if (Math.abs(steps - Math.round(steps)) > 1e-6) return `${value} is not on a step of ${step} from ${def.min ?? 0}`;
      return null;
    }
    case 'select':
    case 'radio':
      if (!def.options) return null;
      return def.options.includes(value) ? null : `${JSON.stringify(value)} is not one of ${def.options.join(', ')}`;
    case 'color':
      if (value === '') return null;
      return typeof value === 'string' && COLOR_RE.test(value.trim()) ? null : `${JSON.stringify(value)} is not a colour`;
    case 'product_list':
    case 'collection_list':
    case 'metaobject_list':
      return Array.isArray(value) || typeof value === 'string' ? null : 'must be a list';
    default:
      if (STRING_TYPES.has(def.type)) return typeof value === 'string' ? null : `must be text, got ${JSON.stringify(value)}`;
      return null; // types we don't know enough about are not judged
  }
}

function checkSettings(values, defs, where, out) {
  if (values === undefined) return;
  if (!values || typeof values !== 'object' || Array.isArray(values)) {
    out.errors.push({ where, message: '"settings" must be an object' });
    return;
  }
  const byId = new Map(defs.map((d) => [d.id, d]));
  for (const [id, value] of Object.entries(values)) {
    const def = byId.get(id);
    if (!def) { out.errors.push({ where: `${where}.settings.${id}`, message: `unknown setting "${id}"` }); continue; }
    const problem = settingProblem(def, value);
    if (problem) out.errors.push({ where: `${where}.settings.${id}`, message: `${def.type}: ${problem}` });
  }
}

// "order" / "block_order" must list exactly the keys that exist, once each.
function checkOrder(order, keys, label, where, out) {
  if (!Array.isArray(order)) {
    out.errors.push({ where, message: `"${label}" is missing or not a list` });
    return;
  }
  const seen = new Set();
  for (const k of order) {
    if (seen.has(k)) out.errors.push({ where, message: `"${label}" lists "${k}" twice` });
    seen.add(k);
    if (!keys.includes(k)) out.errors.push({ where, message: `"${label}" lists "${k}" which does not exist` });
  }
  for (const k of keys) if (!seen.has(k)) out.errors.push({ where, message: `"${k}" is missing from "${label}"` });
}

// Which definition a child block of type `type` uses inside `parent`, or an error.
function resolveBlock(type, isStatic, parent, catalogue) {
  if (parent.local_blocks?.[type]) return { def: parent.local_blocks[type] };
  const themeBlock = catalogue.blocks[type];
  if (!themeBlock) return { error: `unknown block type "${type}"` };
  // Static blocks are placed by the parent's Liquid, so its allowed list doesn't apply.
  if (isStatic) return { def: themeBlock };
  const allowed = parent.blocks || [];
  if (allowed.includes(type)) return { def: themeBlock };
  if (allowed.includes('@theme') && !type.startsWith('_')) return { def: themeBlock };
  return { error: `block type "${type}" is not allowed here (allowed: ${allowed.join(', ') || 'none'})` };
}

function checkBlocks(holder, parent, where, depth, catalogue, out) {
  const blocks = holder.blocks;
  if (blocks === undefined) {
    if (holder.block_order?.length) out.errors.push({ where, message: '"block_order" given but there are no blocks' });
    return;
  }
  if (!blocks || typeof blocks !== 'object' || Array.isArray(blocks)) {
    out.errors.push({ where, message: '"blocks" must be an object' });
    return;
  }
  const keys = Object.keys(blocks);
  const dynamicKeys = keys.filter((k) => !blocks[k]?.static);
  if (dynamicKeys.length || holder.block_order !== undefined) checkOrder(holder.block_order, dynamicKeys, 'block_order', where, out);
  if (depth === 1) {
    const max = Math.min(parent.max_blocks ?? MAX_BLOCKS, MAX_BLOCKS);
    if (dynamicKeys.length > max) out.errors.push({ where, message: `${dynamicKeys.length} blocks, the limit here is ${max}` });
  }
  for (const key of keys) {
    const block = blocks[key];
    const bWhere = `${where}.blocks.${key}`;
    if (!block || typeof block !== 'object' || typeof block.type !== 'string') {
      out.errors.push({ where: bWhere, message: 'block needs a "type"' });
      continue;
    }
    if (depth > MAX_BLOCK_DEPTH) {
      out.errors.push({ where: bWhere, message: `blocks nest deeper than ${MAX_BLOCK_DEPTH} levels` });
      continue;
    }
    if (isAppType(block.type)) {
      if (!(parent.blocks || []).includes('@app')) out.errors.push({ where: bWhere, message: 'app blocks are not allowed here' });
      continue; // app block settings come from the app, not the theme
    }
    const { def, error } = resolveBlock(block.type, block.static === true, parent, catalogue);
    if (error) { out.errors.push({ where: bWhere, message: error }); continue; }
    checkSettings(block.settings, def.settings, bWhere, out);
    // Theme blocks can hold their own blocks; local section blocks cannot.
    if (def.blocks) checkBlocks(block, def, bWhere, depth + 1, catalogue, out);
    else if (block.blocks && Object.keys(block.blocks).length) out.errors.push({ where: bWhere, message: 'this block cannot contain blocks' });
  }
}

const GROUP_TYPES = /^(header|footer|aside|custom\..+)$/;

// Checks a JSON template (or a section group file) against the catalogue.
// Accepts the parsed object or the raw file text (comments allowed).
export function checkTemplate(templateJson, catalogue) {
  const out = { errors: [], warnings: [] };
  let tpl = templateJson;
  if (typeof tpl === 'string') {
    try { tpl = parseJsonc(tpl); } catch (e) { out.errors.push({ where: 'file', message: `not valid JSON: ${e.message}` }); return out; }
  }
  if (!tpl || typeof tpl !== 'object' || !tpl.sections || typeof tpl.sections !== 'object') {
    out.errors.push({ where: 'file', message: 'needs a "sections" object' });
    return out;
  }
  const groupType = typeof tpl.type === 'string' && GROUP_TYPES.test(tpl.type) ? tpl.type : null;
  const keys = Object.keys(tpl.sections);
  if (keys.length > MAX_SECTIONS) out.errors.push({ where: 'sections', message: `${keys.length} sections, the limit is ${MAX_SECTIONS}` });
  checkOrder(tpl.order, keys, 'order', 'order', out);

  const typeCount = {};
  for (const key of keys) {
    const sec = tpl.sections[key];
    const where = `sections.${key}`;
    if (!sec || typeof sec.type !== 'string') { out.errors.push({ where, message: 'section needs a "type"' }); continue; }
    if (isAppType(sec.type) || sec.type === 'apps') continue; // app sections are wrapped by the platform
    const def = catalogue.sections[sec.type];
    if (!def) { out.errors.push({ where, message: `unknown section type "${sec.type}"` }); continue; }
    typeCount[sec.type] = (typeCount[sec.type] || 0) + 1;
    if (def.limit && typeCount[sec.type] === def.limit + 1) {
      out.errors.push({ where, message: `section "${sec.type}" may be used at most ${def.limit} time(s)` });
    }
    if (sec.custom_css !== undefined) out.warnings.push({ where, message: 'custom_css belongs to the merchant; do not write it' });
    if (groupType) checkGroupPlacement(sec.type, def, groupType, where, out);
    checkSettings(sec.settings, def.settings, where, out);
    checkBlocks(sec, def, where, 1, catalogue, out);
  }
  return out;
}

// enabled_on / disabled_on say which section groups a section may sit in.
function checkGroupPlacement(type, def, group, where, out) {
  const base = group.startsWith('custom.') ? 'custom' : group;
  const matches = (list) => (list || []).some((g) => g === '*' || g === base || g === group);
  if (def.enabled_on && !matches(def.enabled_on.groups)) out.warnings.push({ where, message: `"${type}" is not enabled for the ${group} group` });
  if (def.disabled_on && matches(def.disabled_on.groups)) out.warnings.push({ where, message: `"${type}" is disabled for the ${group} group` });
}
