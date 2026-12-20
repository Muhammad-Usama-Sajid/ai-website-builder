// Shopify refuses a section file on upload when its schema breaks these limits, and a theme ZIP upload drops such files
// SILENTLY (seen 30 Nov 2026, Kestrel build: 9 of 70 files missing after themeCreate, no error). Check before uploading.
//   import { schemaLimitErrors, sectionFileErrors } from './schema-limits.js'
//   sectionFileErrors(liquidText) -> ['name > 25: ...', ...]   (empty list = fine)

/** Errors for one parsed section schema object. */
export function schemaLimitErrors(schema) {
  const out = [];
  if ((schema.name ?? '').length > 25) out.push(`name > 25 characters: "${schema.name}"`);
  for (const b of schema.blocks ?? []) if ((b.name ?? '').length > 25) out.push(`block name > 25 characters: "${b.name}"`);
  const all = [...(schema.settings ?? []).map((o) => ['', o]), ...(schema.blocks ?? []).flatMap((b) => (b.settings ?? []).map((o) => [`${b.type}.`, o]))];
  const ids = new Map();
  for (const [where, o] of all) {
    if (typeof o !== 'object' || !o) { out.push(`setting is not an object: ${JSON.stringify(o)}`); continue; }
    if ((o.label ?? '').length > 70) out.push(`label > 70 characters: ${where}${o.id}`);
    if (o.id) { const k = where + o.id; if (ids.has(k)) out.push(`duplicate id: ${k}`); ids.set(k, true); }
    if (o.type === 'range') {
      const steps = (o.max - o.min) / o.step;
      if (!Number.isInteger(steps) || steps > 101) out.push(`range ${where}${o.id}: (max - min) / step must be a whole number <= 101`);
      if (o.default !== undefined && ((o.default - o.min) / o.step) % 1 !== 0) out.push(`range ${where}${o.id}: default ${o.default} is not on a step`);
    }
    if (o.type === 'select' && o.default !== undefined && !(o.options ?? []).some((x) => x.value === o.default)) out.push(`select ${where}${o.id}: default not in options`);
  }
  return out;
}

/** Errors for a section .liquid file's text (schema missing or not JSON included). */
export function sectionFileErrors(text) {
  const m = String(text).match(/{%-?\s*schema\s*-?%}([\s\S]*?){%-?\s*endschema\s*-?%}/);
  if (!m) return ['no {% schema %}'];
  let schema;
  try { schema = JSON.parse(m[1]); } catch (e) { return [`schema is not valid JSON: ${e.message}`]; }
  return schemaLimitErrors(schema);
}

/** Template / section-group values must sit on a range step too (Shopify: "Setting 'pb' must be a step in the range"). */
export function valueOnStep(setting, value) {
  if (setting?.type !== 'range') return true;
  return ((value - setting.min) / setting.step) % 1 === 0 && value >= setting.min && value <= setting.max;
}
