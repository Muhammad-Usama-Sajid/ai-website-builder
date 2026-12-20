import path from 'node:path';
import { ROOT, readJson } from './util.js';

export const ALLOWED_LINKS = ['/', '/about', '/services', '/contact'];
const BUTTON_MAX = 26;

/** "atelier" -> templates/atelier.json; "job:<id>" -> that client's own page set (written by the card step). */
export function loadTemplate(id) {
  const own = /^job:([a-z0-9]+)$/.exec(String(id ?? ''));
  const tpl = own ? readJson(path.join(ROOT, 'data', 'clients', own[1], 'template.json')) : readJson(path.join(ROOT, 'templates', `${id}.json`));
  if (!tpl) throw new Error(`Template "${id}" not found in templates/`);
  return tpl;
}

const str = { type: 'string' };
const obj = (properties) => ({
  type: 'object',
  properties,
  required: Object.keys(properties),
  additionalProperties: false,
});

function slotSchema(slot) {
  switch (slot.type) {
    case 'text':
    case 'longtext':
      return str;
    case 'button':
      return obj({ text: str, link: str });
    case 'image':
      return obj({ keywords: str, alt: str });
    case 'bullets':
      return { type: 'array', items: str };
    case 'list':
      return { type: 'array', items: obj(mapSlots(slot.fields, slotSchema)) };
    default:
      throw new Error(`Unknown slot type "${slot.type}"`);
  }
}

function mapSlots(slots, fn) {
  return Object.fromEntries(Object.entries(slots).map(([k, v]) => [k, fn(v, k)]));
}

/** JSON Schema for `{ pages: { <page>: { <section>: { <slot>: ... } } } }`. */
export function pagesSchema(tpl) {
  const pages = {};
  for (const page of tpl.pages) {
    const sections = {};
    for (const section of page.sections) sections[section.id] = obj(mapSlots(section.slots, slotSchema));
    pages[page.id] = obj(sections);
  }
  return obj(pages);
}

function slotLine(name, slot, indent) {
  const pad = ' '.repeat(indent);
  const hint = slot.hint ? ` ${slot.hint}` : '';
  switch (slot.type) {
    case 'text':
      return `${pad}${name}: text, max ${slot.max} characters.${hint}`;
    case 'longtext':
      return `${pad}${name}: paragraph text, max ${slot.max} characters, paragraphs separated by a blank line.${hint}`;
    case 'button':
      return `${pad}${name}: button {text (max ${BUTTON_MAX} characters), link}.${hint}`;
    case 'image':
      return `${pad}${name}: image {keywords (4-8 word stock-photo search phrase), alt (max 120 characters)}.${hint}`;
    case 'bullets':
      return `${pad}${name}: array of ${countText(slot)} short strings, each max ${slot.maxEach} characters.${hint}`;
    case 'list': {
      const fields = Object.entries(slot.fields).map(([k, v]) => slotLine(k, v, indent + 4));
      return `${pad}${name}: array of ${countText(slot)} objects.${hint}\n${fields.join('\n')}`;
    }
    default:
      return '';
  }
}

const countText = (slot) => (slot.min === slot.max ? `exactly ${slot.min}` : `${slot.min} to ${slot.max}`);

/** Plain-text description of every slot, for prompts. */
export function slotGuide(tpl) {
  const out = [];
  for (const page of tpl.pages) {
    out.push(`PAGE "${page.id}" (${page.title}, URL ${page.path})`);
    for (const section of page.sections) {
      out.push(`  SECTION "${section.id}" (${section.label})`);
      for (const [name, slot] of Object.entries(section.slots)) out.push(slotLine(name, slot, 4));
    }
    out.push('');
  }
  return out.join('\n');
}

function skeletonSlot(slot) {
  switch (slot.type) {
    case 'button':
      return { text: '', link: '' };
    case 'image':
      return { keywords: '', alt: '' };
    case 'bullets':
      return Array.from({ length: slot.min }, () => '');
    case 'list':
      return Array.from({ length: slot.min }, () => mapSlots(slot.fields, skeletonSlot));
    default:
      return '';
  }
}

/** Empty JSON with the right shape, for models without schema enforcement. */
export function skeleton(tpl) {
  const pages = {};
  for (const page of tpl.pages) {
    pages[page.id] = {};
    for (const section of page.sections) pages[page.id][section.id] = mapSlots(section.slots, skeletonSlot);
  }
  return { pages };
}

function cleanText(value, multiline) {
  if (typeof value !== 'string') return '';
  const text = value.replace(/\r/g, '');
  if (!multiline) return text.replace(/\s+/g, ' ').trim();
  return text
    .split(/\n\s*\n/)
    .map((p) => p.replace(/\s+/g, ' ').trim())
    .filter(Boolean)
    .join('\n\n');
}

/** The page addresses buttons may link to: the template's own pages. */
export const tplLinks = (tpl) => (tpl?.pages?.length ? tpl.pages.map((p) => p.path) : ALLOWED_LINKS);

function normaliseLink(link, links = ALLOWED_LINKS) {
  const value = String(link ?? '').trim();
  if (/^(tel:|mailto:)\S+$/.test(value)) return value;
  const bare = value.replace(/^https?:\/\/[^/]+/i, '').replace(/[#?].*$/, '').replace(/\/+$/, '') || '/';
  return links.includes(bare) ? bare : null;
}

function checkSlot(slot, value, where, issues) {
  const tooLong = (text, max) => {
    if (text.length > Math.round(max * 1.15)) {
      issues.warnings.push({ where, message: `${text.length} characters, the layout allows about ${max}` });
    }
  };
  switch (slot.type) {
    case 'text':
    case 'longtext': {
      const text = cleanText(value, slot.type === 'longtext');
      if (!text) issues.errors.push({ where, message: 'is empty' });
      else tooLong(text, slot.max);
      return text;
    }
    case 'button': {
      const text = cleanText(value?.text, false);
      let link = normaliseLink(value?.link, issues.links);
      if (!text) issues.errors.push({ where: `${where}.text`, message: 'is empty' });
      else tooLong(text, BUTTON_MAX);
      if (!link) {
        issues.warnings.push({ where: `${where}.link`, message: `link "${value?.link ?? ''}" is not a page on this site, changed to /contact` });
        link = '/contact';
      }
      return { text, link };
    }
    case 'image': {
      const keywords = cleanText(value?.keywords, false);
      const alt = cleanText(value?.alt, false);
      if (!keywords) issues.errors.push({ where: `${where}.keywords`, message: 'is empty' });
      return { keywords, alt };
    }
    case 'bullets': {
      let items = Array.isArray(value) ? value.map((v) => cleanText(v, false)).filter(Boolean) : [];
      if (items.length > slot.max) items = items.slice(0, slot.max);
      if (items.length < slot.min) issues.errors.push({ where, message: `has ${items.length} items, needs ${slot.min}` });
      items.forEach((text, i) => {
        if (text.length > Math.round(slot.maxEach * 1.15)) {
          issues.warnings.push({ where: `${where}.${i + 1}`, message: `${text.length} characters, the layout allows about ${slot.maxEach}` });
        }
      });
      return items;
    }
    case 'list': {
      let items = Array.isArray(value) ? value : [];
      if (items.length > slot.max) {
        issues.warnings.push({ where, message: `had ${items.length} items, trimmed to ${slot.max}` });
        items = items.slice(0, slot.max);
      }
      if (items.length < slot.min) issues.errors.push({ where, message: `has ${items.length} items, needs at least ${slot.min}` });
      return items.map((item, i) =>
        mapSlots(slot.fields, (field, key) => checkSlot(field, item?.[key], `${where}.${i + 1}.${key}`, issues)),
      );
    }
    default:
      return value;
  }
}

/**
 * Clean model output against the template. Returns the normalised pages plus
 * errors (content unusable as-is) and warnings (usable, worth a look).
 */
export function validatePages(tpl, pages) {
  const issues = { errors: [], warnings: [], links: tplLinks(tpl) };
  const clean = {};
  for (const page of tpl.pages) {
    clean[page.id] = {};
    for (const section of page.sections) {
      const source = pages?.[page.id]?.[section.id];
      clean[page.id][section.id] = mapSlots(section.slots, (slot, key) =>
        checkSlot(slot, source?.[key], `${page.id}.${section.id}.${key}`, issues),
      );
    }
  }
  return { pages: clean, errors: issues.errors, warnings: issues.warnings };
}

function flattenSlot(slot, value, token, label, out, meta) {
  switch (slot.type) {
    case 'text':
    case 'longtext':
      out.push({ ...meta, token, label, kind: 'text', value: value ?? '' });
      break;
    case 'button':
      out.push({ ...meta, token: `${token}.text`, label: `${label} (button text)`, kind: 'button-text', value: value?.text ?? '' });
      out.push({ ...meta, token: `${token}.link`, label: `${label} (button link)`, kind: 'button-link', value: value?.link ?? '' });
      break;
    case 'image':
      out.push({ ...meta, token: `${token}.keywords`, label: `${label} (image search)`, kind: 'image-keywords', value: value?.keywords ?? '' });
      out.push({ ...meta, token: `${token}.alt`, label: `${label} (alt text)`, kind: 'image-alt', value: value?.alt ?? '' });
      break;
    case 'bullets': {
      const count = value ? value.length : slot.max;
      for (let i = 0; i < count; i++) {
        out.push({ ...meta, token: `${token}.${i + 1}`, label: `${label} ${i + 1}`, kind: 'text', value: value?.[i] ?? '' });
      }
      break;
    }
    case 'list': {
      const count = value ? value.length : slot.max;
      for (let i = 0; i < count; i++) {
        for (const [key, field] of Object.entries(slot.fields)) {
          flattenSlot(field, value?.[i]?.[key], `${token}.${i + 1}.${key}`, `${label} ${i + 1} ${key}`, out, meta);
        }
      }
      break;
    }
  }
}

/**
 * One row per editable value, keyed by the `{{token}}` that marks its place in
 * the Squarespace master template. With no pages given, lists every token the
 * template can hold (used for the template guide).
 */
export function flatten(tpl, pages = null) {
  const out = [];
  for (const page of tpl.pages) {
    for (const section of page.sections) {
      const meta = { page: page.id, pageTitle: page.title, section: section.id, sectionLabel: section.label };
      for (const [key, slot] of Object.entries(section.slots)) {
        const value = pages ? pages?.[page.id]?.[section.id]?.[key] : null;
        flattenSlot(slot, value, `${page.id}.${section.id}.${key}`, key.replace(/_/g, ' '), out, meta);
      }
    }
  }
  return out;
}
