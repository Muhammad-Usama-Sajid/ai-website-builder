import fs from 'node:fs';
import path from 'node:path';
import { createHash } from 'node:crypto';

export function pixelTranslation(value) {
  if (!value || value === 'none') return { x: 0, y: 0 };
  const [x, y = '0px'] = value.trim().split(/\s+/);
  const isPixel = (axis) => /^-?(?:\d+(?:\.\d+)?|\.\d+)px$/.test(axis);
  return isPixel(x) && isPixel(y) ? { x: parseFloat(x), y: parseFloat(y) } : null;
}

export function phoneHeadingRule({ section, blockId, label, selector, rendered, designPx }) {
  const heading = /^(h[1-4]):nth-child\(\d+\)$/i.exec(selector);
  if (!heading || rendered?.tag?.toLowerCase() !== heading[1].toLowerCase() || !Number.isFinite(rendered.px) || !Number.isFinite(designPx) || designPx <= rendered.px + 2) return null;
  const viewportSize = (designPx / 3.9).toFixed(3);
  return {
    s: section,
    what: `${label} (block ${blockId}): phone heading ${rendered.px}px, design ${designPx}px. Check native sizing first.`,
    l: `@media (max-width: 767px) { .fe-block-${blockId} .sqs-html-content > ${selector} { font-size: ~"min(${designPx}px, ${viewportSize}vw)" !important; } }`
  };
}

export function reviewRule(page, device, section, label, css) {
  const id = createHash('sha256').update(JSON.stringify([page, device, section, css])).digest('hex').slice(0, 12);
  const layout = /(?:^|[;{])\s*(?:translate|transform|(?:min-|max-)?(?:width|height)|(?:margin|padding|grid|inset)(?:-[\w-]+)?|top|right|bottom|left|font-size|line-height|letter-spacing|white-space|overflow-wrap|word-break)\s*:/.test(css);
  return { id, page, device, section, label, layout, css };
}

export function writeCssProposal(clientDir, page, device, entries, sections = [], variant = '') {
  const selected = [...sections].sort((a, b) => a - b);
  const suffix = selected.length ? `-sections-${selected.join('-')}` : '';
  const dir = path.join(clientDir, 'pages', 'css-review');
  fs.mkdirSync(dir, { recursive: true });
  const file = path.join(dir, `${page}-${device}${variant}${suffix}.json`);
  const rules = new Map();
  for (const entry of entries) {
    const rule = reviewRule(page, device, entry.s, entry.what, entry.l);
    if (!rules.has(rule.id)) rules.set(rule.id, rule);
  }
  const tmp = `${file}.${process.pid}.tmp`;
  fs.writeFileSync(tmp, JSON.stringify({ page, device, status: 'pending-review', rules: [...rules.values()] }, null, 2) + '\n');
  fs.renameSync(tmp, file);
  return { file, count: rules.size };
}

/** Inventory only the generated page parts. Global styles have separate markers. */
export function inventoryPageCss(stylesheet) {
  const groups = [];
  for (const match of stylesheet.matchAll(/^\/\* blocks of ([\w-]+)( PHONE)? \(start\) \*\/\r?\n([\s\S]*?)^\/\* blocks of \1\2 \(end\) \*\//gm)) {
    const [, page, phone, body] = match;
    const device = phone ? 'phone' : 'desktop';
    let section = null;
    let label = '';
    const rules = [];
    for (const line of body.split(/\r?\n/)) {
      const heading = line.match(/^\/\* .+ \. section (\d+)(?:\s|$)/);
      if (heading) { section = Number(heading[1]); label = ''; continue; }
      const comment = line.match(/^\/\*\s+(.*?)\s*\*\/$/);
      if (comment) { label = comment[1]; continue; }
      if (line.trim()) rules.push(reviewRule(page, device, section, label, line));
    }
    groups.push({ page, device, rules });
  }
  return groups;
}
