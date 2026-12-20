// Two site kit rules from the orla The Book build (14 Dec 2026), made by hand there as look parts:
// (1) an UNDERLINED text button (Underline shape, 1px outline in the words' colour) turned into a solid box of that
//     colour on hover (Squarespace fills outline buttons): look/text-link-hover.css. Now the kit adds the hover part.
// (2) a form part that hides the field titles ("words inside") left span.form-input-effects on grid row 2 = a 0px box:
//     look/form-words-inside.css put it on row 1. Now the kit adds that for every such form part.
// Old code: lookKitText had neither part.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import os from 'node:os';
import path from 'node:path';
import { underlinedHoverPart, wordsInsideBoxPart, lookKitText, UNDERLINE_HOVER_HEADING, WORDS_INSIDE_HEADING } from '../scripts/site-kit.mjs';
import { siteWidePart, gridSlashRules } from '../squarespace/code-rules.mjs';
import { cssParts } from '../squarespace/css-parts.mjs';

// a real kit plan's buttons (copied in as made-up data; tests never read a client folder, BAD-HABITS 18)
const ORLA = { primary: { kind: 'fill', colour: '#C1081B', text: '#F7F5F1', radius: 4, h: 50, count: 15 }, secondary: { kind: 'outline', text: '#C1081B', radius: 4, h: 52, strokeW: 0.8, oneColour: true, count: 8 }, tertiary: { kind: 'text', text: '#C1081B', radius: 0, h: 26, underline: true, count: 6 } };
// orla's hand-made form part, without its box-row rule (the state that had no white boxes live)
const FORM_HIDDEN_TITLES = `/* form: site-wide - the words inside the field boxes */
.sqs-block-form .form-item.field.text > label.title, .sqs-block-form .form-item.field.email > label.title, .sqs-block-form .form-item.field.textarea > label.title, .sqs-block-newsletter .form-item.field > label.title { position: absolute !important; width: 1px !important; height: 1px !important; overflow: hidden !important; clip: rect(0 0 0 0) !important; white-space: nowrap !important; margin: 0 !important; padding: 0 !important; }
.sqs-block-form .form-item input::placeholder { font-style: italic; color: hsla(var(--black-hsl), 0.62); opacity: 1; }
/* end form: site-wide - the words inside the field boxes */`;

test('an underlined text button gets the hover part (only its own style); the part is an owner-allowed site-wide part', () => {
  const part = underlinedHoverPart(ORLA, '');
  assert.match(part, /\.sqs-button-element--tertiary:hover, \.sqs-button-element--tertiary:focus-visible \{ background-color: transparent !important; color: var\(--tertiaryButtonTextColor\) !important; opacity: 0\.7 !important; \}/);
  assert.doesNotMatch(part, /--primary|--secondary/);
  // 14 Dec 2026 (alexmorgan: the words vanished on hover, contrast 5.2 -> 1.0): the words keep their own colour
  assert.match(underlinedHoverPart({ ...ORLA, secondary: { kind: 'text', text: '#0070B8', underline: true } }, ''), /--secondary:hover[^{]*\{[^}]*color: var\(--secondaryButtonTextColor\) !important/);
  const p = cssParts(part); assert.equal(p.length, 1); assert.ok(p[0].heading.startsWith(UNDERLINE_HOVER_HEADING));
  assert.equal(siteWidePart(p[0].heading, p[0].text), true);
  // no underlined text button, or the look files have their own hover rule for it (orla's hand-made part): none
  assert.equal(underlinedHoverPart({ ...ORLA, tertiary: { kind: 'text', text: '#C1081B' } }, ''), '');
  assert.equal(underlinedHoverPart(ORLA, '.sqs-button-element--tertiary:hover, .x { background-color: transparent !important; }'), '');
});

test('a form part that hides the field titles gets the box layer on row 1 for the same fields', () => {
  const part = wordsInsideBoxPart(FORM_HIDDEN_TITLES);
  assert.match(part, /\.sqs-block-form \.form-item\.field\.text > \.form-input-effects/);
  assert.match(part, /\.sqs-block-form \.form-item\.field\.email > \.form-input-effects/);
  assert.match(part, /\.sqs-block-form \.form-item\.field\.textarea > \.form-input-effects/);
  assert.match(part, /\.sqs-block-newsletter \.form-item\.field > \.form-input-effects/);
  assert.match(part, /\{ grid-row-start: 1 !important; grid-row-end: span 1 !important; \}/);
  const p = cssParts(part); assert.equal(p.length, 1); assert.ok(p[0].heading.startsWith(WORDS_INSIDE_HEADING));
  assert.equal(siteWidePart(p[0].heading, p[0].text), true);
  assert.deepEqual(gridSlashRules(part), []); // no "/" in a grid shorthand (the compiler drops it)
  // titles shown (a normal form part) or the fix there already (orla's final look part): none
  assert.equal(wordsInsideBoxPart('/* form: site-wide */\n.sqs-block-form .form-item .title { font-weight: 400; }'), '');
  const orla = `${FORM_HIDDEN_TITLES}\n.sqs-block-form .form-item.field.text > .form-input-effects { grid-row-start: 1 !important; }`;
  assert.equal(wordsInsideBoxPart(orla), '');
});

test('the kit text (lookKitText, the same text the site kit saves and the drawings use) carries both parts', () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'kit-'));
  try {
    fs.mkdirSync(path.join(dir, 'look'));
    fs.writeFileSync(path.join(dir, 'look', 'form.css'), FORM_HIDDEN_TITLES);
    fs.writeFileSync(path.join(dir, 'site-kit.json'), JSON.stringify({ buttons: ORLA }));
    const t = lookKitText({ look: { css: ['look/form.css'] } }, dir);
    assert.ok(t.includes(`/* ${UNDERLINE_HOVER_HEADING}`));
    assert.ok(t.includes(`/* ${WORDS_INSIDE_HEADING}`));
  } finally { fs.rmSync(dir, { recursive: true, force: true }); }
});
