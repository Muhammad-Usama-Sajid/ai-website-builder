// ChatGPT pictures when the owner's ChatGPT file storage is full (14 Dec 2026, Kestrel BURN photo): every upload opened
// a popup "File added to chat only / not enough storage space" that covered the prompt box and the send button; nothing
// was sent and the job waited 7 minutes for a picture. shopify/chatgpt-edit.js now closes ONLY that popup (deletes
// nothing in the account) and stops at once when the message did not go out. The old file had neither
// (closeChatPopups / wasSent did not exist), so these tests fail on it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { closeChatPopups, wasSent } from '../shopify/chatgpt-edit.js';

const button = (text, attrs = {}) => ({ textContent: text, attrs, clicked: 0, click() { this.clicked++; } });
const dialog = (text, buttons) => ({
  textContent: text,
  querySelector: (sel) => buttons.find((b) => (/aria-label/.test(sel) && /lose/i.test(b.attrs['aria-label'] || '')) || (/data-testid/.test(sel) && /close/i.test(b.attrs['data-testid'] || ''))) || null,
  querySelectorAll: () => buttons,
});
const docOf = (dialogs) => ({ querySelectorAll: () => dialogs });

test('the storage popup is closed by its close button; other dialogs are left alone', () => {
  const x = button('', { 'aria-label': 'Close' }); const manage = button('Manage storage');
  const storage = dialog("File added to chat only You don't have enough storage space left to save this file.", [x, manage]);
  const keep = button('', { 'aria-label': 'Close' });
  const other = dialog('Upgrade your plan', [keep]);
  assert.equal(closeChatPopups(docOf([storage, other])), 1);
  assert.equal(x.clicked, 1);
  assert.equal(manage.clicked, 0); // never "Manage storage" (would go to deleting files)
  assert.equal(keep.clicked, 0);
});

test('a storage popup without a labelled close button: the empty (icon) button is used', () => {
  const icon = button(''); const manage = button('Manage storage');
  assert.equal(closeChatPopups(docOf([dialog('File added to chat only', [manage, icon])])), 1);
  assert.equal(icon.clicked, 1);
  assert.equal(manage.clicked, 0);
  assert.equal(closeChatPopups(docOf([])), 0);
});

test('the REAL popup (15 Dec): Manage storage first, then a close button with only the hidden text "Close dialog"', () => {
  const manage = button('Manage storage'); const close = button('Close dialog');
  const real = dialog("File added to chat only You don't have enough storage space left to save this file. Remove files to create space. hero-desktop.webp 82 KB", [manage, close]);
  assert.equal(closeChatPopups(docOf([real])), 1);
  assert.equal(close.clicked, 1); // the 14 Dec closer found no button here: the send was blocked
  assert.equal(manage.clicked, 0);
});

test('sent = one more user message or a new chat address; otherwise NOT sent (no 7-minute wait)', () => {
  assert.equal(wasSent({ users: 0, chat: false }, { users: 1, chat: false }), true);
  assert.equal(wasSent({ users: 0, chat: false }, { users: 0, chat: true }), true);
  assert.equal(wasSent({ users: 0, chat: false }, { users: 0, chat: false }), false); // the popup blocked the send button
  assert.equal(wasSent({ users: 2, chat: true }, { users: 2, chat: true }), false);
});
