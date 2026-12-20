// The DESIGN's form, read from the approved design html (data/clients/<id>/design/free-design-<page>.html): its fields in
// order (label, type, required, placeholder, select options), the consent checkbox text and the submit button text.
// Used by form-fields.mjs (to build the page's form) and finish-section.js (the FORM fields check).
import fs from 'node:fs';
import path from 'node:path';
import { DATA } from '../server/util.js';

const clean = (h) => String(h ?? '').replace(/<svg[\s\S]*?<\/svg>/gi, ' ').replace(/<[^>]+>/g, ' ').replace(/&amp;/g, '&').replace(/&nbsp;/g, ' ').replace(/&#39;|&rsquo;/g, "'").replace(/\s+/g, ' ').trim();
const attr = (tag, name) => (String(tag).match(new RegExp(`\\b${name}\\s*=\\s*"([^"]*)"`, 'i')) ?? [])[1] ?? null;
const has = (tag, name) => new RegExp(`\\b${name}(\\s|=|>|/)`, 'i').test(String(tag));

/** Returns { fields: [{ title, type, required, placeholder, options }], consent, submit } or null when the design has no form. */
export function designForm(clientId, page, nth = 0) {
  const f = path.join(DATA, 'clients', clientId, 'design', `free-design-${page}.html`);
  if (!fs.existsSync(f)) return null;
  const html = fs.readFileSync(f, 'utf8');
  const forms = [...html.matchAll(/<form\b[^>]*>([\s\S]*?)<\/form>/gi)].map((m) => m[1]);
  // A SKETCH FORM (12 Dec 2026, first new site after the free design came back): the free design draws a form as boxes in
  // <div ... data-native="css:form"> (no <form>); read after the real forms, in page order
  const sketches = sketchForms(html);
  if (!forms[nth] && sketches[nth - forms.length]) return { ...sketches[nth - forms.length], layout: { twoCol: false, rowGap: null, colGap: null, padding: null } };
  const body = forms[nth]; if (!body) return null;
  const fields = [];
  // each field: a <label> followed by its control (input / select / textarea), inside one wrapper
  // 2 Dec 2026 (TEST SITE Quillmoor: "the design of home has no form"): a control may also sit INSIDE its label
  // (<label>Name<input></label>): the label's own words are the title
  const CTL = /<input\b[^>]*>|<select\b[^>]*>[\s\S]*?<\/select>|<textarea\b[^>]*>[\s\S]*?<\/textarea>/i;
  for (const m of body.matchAll(/<label\b(?![^>]*class="[^"]*consent)[^>]*>([\s\S]*?)<\/label>(\s*(?:<input\b[^>]*>|<select\b[^>]*>[\s\S]*?<\/select>|<textarea\b[^>]*>[\s\S]*?<\/textarea>))?/gi)) {
    const inner = CTL.exec(m[1]);
    if (!inner && !m[2]) continue;
    const title = clean(inner ? m[1].replace(inner[0], ' ') : m[1]); const ctl = inner ? inner[0] : m[2].trim();
    let type = 'text'; let options = null;
    if (/^<select/i.test(ctl)) { type = 'select'; options = [...ctl.matchAll(/<option\b[^>]*>([\s\S]*?)<\/option>/gi)].map((o) => clean(o[1])).filter(Boolean); }
    else if (/^<textarea/i.test(ctl)) type = 'textarea';
    else { const t = (attr(ctl, 'type') ?? 'text').toLowerCase(); type = { email: 'email', tel: 'phone', date: 'date', number: 'number', url: 'website', checkbox: 'checkbox', time: 'time' }[t] ?? 'text'; }
    // a first option that only asks to choose ("Select", "Choose...") is the dropdown's prompt, not an option
    let prompt = null; if (options?.length && /^(select|choose|please select|--)/i.test(options[0])) prompt = options.shift();
    fields.push({ title, type, required: has(ctl.split('>')[0], 'required'), placeholder: attr(ctl, 'placeholder') ?? prompt ?? '', options });
  }
  // a <form> drawn as LABELLED BOXES (15 Dec 2026, Collaboration page: no <label> / <input>, each field a wrapper with a
  // label line and a box div): read like a sketch box (boxFields); before, such a design "had no form"
  if (!fields.length) fields.push(...boxFields(body));
  const consentM = body.match(/<label\b[^>]*class="[^"]*consent[^"]*"[^>]*>([\s\S]*?)<\/label>/i);
  const consent = consentM ? { text: clean(consentM[1]), required: /<input\b[^>]*\brequired\b/i.test(consentM[1]) } : null;
  const btn = body.match(/<button\b[^>]*>([\s\S]*?)<\/button>/i) ?? body.match(/<a\b[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*>([\s\S]*?)<\/a>/i);
  // LAYOUT (26 Nov): fields two per row when the design's field list is a two-column grid; a "wide" field takes the row
  const wides = [...body.matchAll(/<div\s+class="field((?:\s[^"]*)?)"/gi)].map((m) => /\bwide\b/.test(m[1]));
  if (wides.length === fields.length) fields.forEach((f, i) => { f.wide = wides[i]; });
  const css = html.match(/\.fields\s*\{([^}]*)\}/)?.[1] ?? '';
  const twoCol = /grid-template-columns\s*:\s*1fr\s+1fr/.test(css);
  const gap = css.match(/gap\s*:\s*(\d+)px(?:\s+(\d+)px)?/);
  const card = html.match(/\.form-card\s*\{[^}]*padding\s*:\s*([\d.]+)px\s+([\d.]+)px(?:\s+([\d.]+)px)?/);
  return { fields, consent, submit: btn ? clean(btn[1]) : null, layout: { twoCol, rowGap: gap ? Number(gap[1]) : null, colGap: gap ? Number(gap[2] ?? gap[1]) : null, padding: card ? { top: Number(card[1]), side: Number(card[2]), bottom: Number(card[3] ?? card[1]) } : null } };
}

/** The fields of a <form> drawn as LABELLED BOXES (pure; 15 Dec 2026): each wrapper div holds a label line (<p> / <span>
 *  / <div> with words) and then a box div with no form control. The box's class names the type: "sel" / "select" =
 *  dropdown (choices from data-options="a|b"; its words = the prompt), "area" / "tall" / "textarea" = text area; "email"
 *  in the label = email; else text. "(optional)" in the label = not required. */
export function boxFields(body) {
  const out = [];
  const re = /<div\b[^>]*>\s*<(p|span|div)\b[^>]*>((?:(?!<\/\1>)[\s\S])*)<\/\1>\s*<div\b([^>]*)class="([^"]*)"([^>]*)>((?:(?!<div\b)[\s\S])*?)<\/div>\s*<\/div>/gi;
  for (const m of String(body ?? '').matchAll(re)) {
    const title = clean(m[2]); const cls = m[4]; if (!title) continue;
    const type = /\b(sel|select)\b/.test(cls) ? 'select' : /\b(area|tall|textarea)\b/.test(cls) ? 'textarea' : /e-?mail/i.test(title) ? 'email' : 'text';
    const given = `${m[3]} ${m[5]}`.match(/\bdata-options="([^"]*)"/i)?.[1];
    const words = clean(m[6]);
    out.push({ title, type, required: !/\(optional\)/i.test(title), placeholder: words, options: type === 'select' ? (given ? given.split('|').map(clean).filter(Boolean) : []) : null });
  }
  return out;
}

/** The inner html of every <div ... data-native="css:form"> (nested divs matched by depth) (pure). */
export function sketchFormBodies(html) {
  const out = []; const h = String(html ?? '');
  const open = /<div\b[^>]*\bdata-native="css:form"[^>]*>/gi; let m;
  while ((m = open.exec(h))) {
    const tag = /<\/?div\b[^>]*>/gi; tag.lastIndex = m.index + m[0].length; let depth = 1; let t;
    while (depth && (t = tag.exec(h))) depth += t[0][1] === '/' ? -1 : 1;
    if (!depth) out.push(h.slice(m.index + m[0].length, t.index));
  }
  return out;
}

/** A sketch form's fields (pure): each .field box = a field (its words = the title; "tall" = textarea, "sel" = dropdown,
 *  "email" in the words = email; a "sel" box's choices in data-options="a|b|c"); a .flabel line + the .opts after it = one
 *  radio field with those options; a .flabel line + the .checks after it = ONE checkbox field with that title and those
 *  options (13 Dec 2026, alexmorgan Contact: "Which platforms?" + 4 ticks); each .opt in a .checks with no .flabel above =
 *  one checkbox; the button (a.btn / button) = the submit words. "(optional)" in the words = not required. */
export function sketchForms(html) {
  return sketchFormBodies(html).map((body) => {
    const items = [];
    // the label's words stop at ITS </p> (13 Dec 2026: a lazy [\s\S]*? ran over the next labels up to the first .opts)
    // (19 Dec 2026, Northwind Contact + Collaboration: a LABELLED BOX <label class="fld"><span>Name *</span><i class="sel|area">
    // </i></label>: the words ABOVE the box = the title (empty placeholder); "*" marks the required fields when any has
    // one; the box's class names the type; a "sel" box's choices in data-options="a|b" on the label or the box)
    const re = /<div\b([^>]*)class="([^"]*\bfield\b[^"]*)"([^>]*)>([\s\S]*?)<\/div>|<p\b[^>]*class="[^"]*\bflabel\b[^"]*"[^>]*>((?:(?!<\/p>)[\s\S])*)<\/p>\s*<div\b[^>]*class="[^"]*\b(opts|checks)\b[^"]*"[^>]*>([\s\S]*?)<\/div>|<div\b[^>]*class="[^"]*\bchecks\b[^"]*"[^>]*>([\s\S]*?)<\/div>|<label\b([^>]*\bclass="[^"]*\bfld\b[^"]*"[^>]*)>\s*<(span|p)\b[^>]*>((?:(?!<\/\10>)[\s\S])*)<\/\10>\s*<(?:i|div|span)\b([^>]*)>[\s\S]*?<\/label>/gi;
    const opts = (x) => [...String(x).matchAll(/<span\b[^>]*class="[^"]*\bopt\b[^"]*"[^>]*>([\s\S]*?)<\/span>/gi)].map((o) => clean(o[1])).filter(Boolean);
    const stars = /<label\b[^>]*\bclass="[^"]*\bfld\b[^>]*>\s*<(?:span|p)\b[^>]*>[^<]*\*\s*</i.test(body);
    const req = (title) => !/\(optional\)/i.test(title);
    for (const m of body.matchAll(re)) {
      if (m[11] != null) {
        const raw = clean(m[11]); const title = raw.replace(/\s*\*\s*$/, ''); const cls = m[12].match(/\bclass="([^"]*)"/i)?.[1] ?? '';
        const type = /\b(sel|select)\b/.test(cls) ? 'select' : /\b(area|tall|textarea)\b/.test(cls) ? 'textarea' : /e-?mail/i.test(title) ? 'email' : 'text';
        const given = `${m[9]} ${m[12]}`.match(/\bdata-options="([^"]*)"/i)?.[1];
        items.push({ title, type, required: stars ? /\*\s*$/.test(raw) : req(title), placeholder: '', options: type === 'select' ? (given ? given.split('|').map(clean).filter(Boolean) : []) : null });
      } else if (m[2] != null) {
        const title = clean(m[4]); const cls = m[2];
        // (19 Dec 2026, samleedesign Contact: a "field area" box is a text area too, as the labelled box's "area"; before: a one-line field)
        const type = /\b(tall|area)\b/.test(cls) ? 'textarea' : /\bsel\b/.test(cls) ? 'select' : /e-?mail/i.test(title) ? 'email' : 'text';
        const given = `${m[1]} ${m[3]}`.match(/\bdata-options="([^"]*)"/i)?.[1];
        // (14 Dec 2026: a sketch box draws its words INSIDE the box, so they are the field's placeholder too; before, the
        // live box was empty with the words only as the title above it)
        items.push({ title, type, required: req(title), placeholder: title, options: type === 'select' ? (given ? given.split('|').map(clean).filter(Boolean) : []) : null });
      } else if (m[5] != null) items.push({ title: clean(m[5]), type: m[6].toLowerCase() === 'checks' ? 'checkbox' : 'radio', required: req(clean(m[5])), placeholder: '', options: opts(m[7]) });
      // a ticked line = a checkbox with no title and the line as its one option (as a consent line, planForm)
      else for (const o of opts(m[8])) items.push({ title: '', type: 'checkbox', required: req(o), placeholder: '', options: [o] });
    }
    const btn = body.match(/<a\b[^>]*class="[^"]*\bbtn\b[^"]*"[^>]*>([\s\S]*?)<\/a>|<button\b[^>]*>([\s\S]*?)<\/button>/i);
    return { fields: items, consent: null, submit: btn ? clean(btn[1] ?? btn[2]) : null, sketch: true };
  });
}
