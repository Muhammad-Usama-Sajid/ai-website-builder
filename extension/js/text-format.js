// One line of card text (descriptions, comments) -> safe HTML: links, `code`, **bold**, ~~strike~~, *italic*.
// 30 Nov 2026: links and code are taken out FIRST and put back at the end, so bold / italic marks can never land
// inside a link's address. Before, "[**https://x**](https://x)" (Lumo's card, from Trello) opened a <strong> inside
// an href that never closed; the browser then wrapped the whole comments column in it (no scrolling, bold text).
// No browser parts here, so test/text-format.test.js can check it in node.

/** The same escaping as core.js esc(). */
export function escHtml(value) {
  return String(value ?? '').replace(/[&<>"']/g, (c) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' })[c]);
}

const URL_RE = /https?:\/\/[^\s<>"]+[^\s<>"'.,;:!?)\]*_~`]/g;
// [text](url) or [text](url "title"); the title is dropped
const MD_LINK_RE = /\[([^\]\n]+)\]\((https?:\/\/[^)\s]+)(?:\s+"[^"]*")?\)/g;

/** Bold, strike and italic on text that has NO tags in it (already escaped). */
function emphasis(text) {
  return text
    .replace(/\*\*([^*]+)\*\*/g, '<strong>$1</strong>')
    .replace(/~~([^~]+)~~/g, '<s>$1</s>')
    .replace(/(^|[^*])\*([^*\s][^*]*)\*/g, '$1<em>$2</em>');
}

const link = (url, inner) => `<a href="${escHtml(url)}" target="_blank" rel="noopener">${inner}</a>`;

/** One line of text -> HTML. Every tag it makes is closed. */
export function inlineMarkdown(line) {
  const kept = [];
  const hold = (html) => `\u0000${kept.push(html) - 1}\u0000`;
  let s = String(line ?? '').replace(/\u0000/g, '');
  s = s.replace(/`([^`]+)`/g, (m, code) => hold(`<code>${escHtml(code)}</code>`));
  s = s.replace(MD_LINK_RE, (m, text, url) => hold(link(url, emphasis(escHtml(text)))));
  s = s.replace(URL_RE, (url) => hold(link(url, escHtml(url))));
  s = emphasis(escHtml(s));
  // a kept part can hold another (`code` inside a link's text): put back until none is left
  for (let k = 0; k < 4 && s.includes('\u0000'); k++) s = s.replace(/\u0000(\d+)\u0000/g, (m, i) => kept[Number(i)] ?? '');
  return s;
}
