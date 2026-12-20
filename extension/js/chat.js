// THE CHAT SCREEN of the phone app (owner, 30 Nov 2026: "a chat inside my board: I ask what is running, whether the
// PC switched off or restarted, whether work stopped; I give commands"). Opened by the Chat button in the bottom bar
// (or the address #chat).
// The chat = the comments of the card "Claude chat" (server/phone-app.js). A message = a board comment with
// from: 'board', exactly like the card window; the reply worker answers it on that card (server/owner-comments.js,
// scripts/auto-work.mjs --owner-comments). The board's 2.5 s refresh brings the answers in.
// Top strip: GET /api/pc-status (facts, no AI). "Status" button: the full facts as a message (no AI).
import { $, api, byId, esc, hooks, icon, onRender, refresh, toast } from './core.js';
import { QUICK, chatKey, chatMessages, pkt, statusLine, waitingFor } from './chat-model.js';
import { inlineMarkdown } from './text-format.js';

const dialog = () => $('chat-dialog');
let cardId = null;
let drawnKey = null;
let sending = false;
let status = null;
let statusError = '';
let statusTimer = null;

/** The chat card's id from the server (it makes the card once, the first time). */
async function chatCardId() {
  const r = await api('/api/chat');
  cardId = r.cardId;
  return cardId;
}

const textHtml = (text) => String(text ?? '').split('\n').map((line) => inlineMarkdown(line)).join('<br>');

function build() {
  const d = dialog();
  d.innerHTML = `
    <header class="ch-head">
      <button type="button" class="icon-btn ch-close" data-chat-close aria-label="Close the chat">${icon('left', 18)}</button>
      <div class="ch-title"><h2 tabindex="-1" autofocus>Claude chat</h2><p class="ch-strip" id="chat-strip">Reading the PC status...</p></div>
      <button type="button" class="ch-status-btn" id="chat-status" title="Show the PC facts now (no AI)">${icon('activity', 16)}<span>Status</span></button>
    </header>
    <div class="ch-scroll" id="chat-scroll"><ol class="ch-list" id="chat-list" aria-live="polite"></ol>
      <p class="ch-wait" id="chat-wait" hidden><span class="ch-dots" aria-hidden="true"><i></i><i></i><i></i></span><span id="chat-wait-text">Claude is reading...</span></p></div>
    <div class="ch-quick" id="chat-quick">${QUICK.map((q) => `<button type="button" data-quick="${esc(q)}">${esc(q)}</button>`).join('')}</div>
    <form class="ch-form" id="chat-form">
      <textarea id="chat-input" rows="1" maxlength="4000" placeholder="Write to Claude..." aria-label="Message to Claude" autocomplete="off"></textarea>
      <button type="submit" class="primary" id="chat-send">Send</button>
    </form>`;
  d.querySelector('[data-chat-close]').addEventListener('click', () => d.close());
  d.addEventListener('close', () => {
    clearInterval(statusTimer);
    if (location.hash === '#chat') history.replaceState(null, '', location.pathname + location.search);
  });
  $('chat-form').addEventListener('submit', (event) => {
    event.preventDefault();
    send($('chat-input').value);
  });
  $('chat-input').addEventListener('keydown', (event) => {
    if (event.key === 'Enter' && (event.ctrlKey || event.metaKey)) {
      event.preventDefault();
      send($('chat-input').value);
    }
  });
  $('chat-input').addEventListener('input', grow);
  $('chat-quick').addEventListener('click', (event) => {
    const b = event.target.closest('[data-quick]');
    if (b) send(b.dataset.quick);
  });
  $('chat-status').addEventListener('click', postStatus);
}

function grow() {
  const box = $('chat-input');
  box.style.height = 'auto';
  box.style.height = `${Math.min(box.scrollHeight, 140)}px`;
}

async function send(raw) {
  const text = String(raw ?? '').trim();
  if (!text || sending) return;
  sending = true;
  $('chat-send').disabled = true;
  const box = $('chat-input');
  const typed = box.value;
  box.value = '';
  grow();
  showWait(true);
  try {
    const id = await chatCardId(); // the server starts a fresh card when the old one is full
    await api(`/api/jobs/${id}/comments`, { method: 'POST', body: { text, from: 'board' } });
  } catch (err) {
    box.value = typed || text;
    grow();
    toast(`Not sent: ${err.message}`, 'alert');
  } finally {
    sending = false;
    $('chat-send').disabled = false;
  }
  await refresh(true);
}

async function postStatus() {
  const b = $('chat-status');
  b.disabled = true;
  b.querySelector('span').textContent = 'Reading...';
  try {
    await chatCardId();
    await api('/api/chat/status', { method: 'POST', timeout: 120000 });
    loadStatus();
  } catch (err) {
    toast(err.message, 'alert');
  } finally {
    b.disabled = false;
    b.querySelector('span').textContent = 'Status';
  }
  await refresh(true);
}

async function loadStatus() {
  try {
    status = await api('/api/pc-status', { timeout: 120000 });
    statusError = '';
  } catch (err) {
    statusError = err.message;
  }
  drawStrip();
}

function drawStrip() {
  const el = $('chat-strip');
  if (!el) return;
  el.textContent = statusError ? `PC status: ${statusError}` : statusLine(status);
  el.classList.toggle('alert', Boolean(statusError) || Boolean(status?.cutByRestart?.length));
}

function showWait(on, since = null) {
  const el = $('chat-wait');
  if (!el) return;
  el.hidden = !on;
  const late = since && Date.now() - Date.parse(since) > 10 * 60000;
  $('chat-wait-text').textContent = late
    ? 'No answer yet after 10 minutes. The reply worker may be busy with another answer; it answers here when it can.'
    : 'Claude is reading...';
  if (on) scrollDown(false);
}

function atBottom() {
  const el = $('chat-scroll');
  return !el || el.scrollHeight - el.scrollTop - el.clientHeight < 80;
}
function scrollDown(force) {
  const el = $('chat-scroll');
  if (el && (force || atBottom())) el.scrollTop = el.scrollHeight;
}

function draw(force = false) {
  const d = dialog();
  if (!d?.open || !cardId) return;
  const job = byId(cardId);
  const key = job ? chatKey(job) : 'none';
  const messages = chatMessages(job);
  const waiting = waitingFor(messages);
  showWait(sending || Boolean(waiting), waiting?.at);
  if (key === drawnKey && !force) return;
  const stick = drawnKey === null || atBottom();
  drawnKey = key;
  $('chat-list').innerHTML = messages.length
    ? messages.map((m) => {
      if (m.kind === 'ack') return `<li class="ch-note">${esc(m.text)} <time datetime="${esc(m.at)}">${esc(pkt(m.at, { date: false }))}</time></li>`;
      const body = m.kind === 'status' ? `<pre class="ch-facts">${esc(m.text)}</pre>` : textHtml(m.text);
      return `<li class="ch-msg ${m.side}${m.kind === 'status' ? ' facts' : ''}">
        <div class="ch-bubble">${body}</div>
        <span class="ch-meta">${m.side === 'right' ? 'You' : m.kind === 'status' ? 'PC facts (no AI)' : 'Claude'} · <time datetime="${esc(m.at)}">${esc(pkt(m.at))}</time></span></li>`;
    }).join('')
    : '<li class="ch-empty">Ask Claude anything about the work or this PC. The answers come from real facts on the PC.</li>';
  if (stick) scrollDown(true);
}

export async function openChat() {
  const d = dialog();
  if (!d.firstElementChild) build();
  if (!d.open) d.showModal();
  drawnKey = null;
  drawStrip();
  try {
    await chatCardId();
    if (!byId(cardId)) await refresh(true);
  } catch (err) {
    $('chat-list').innerHTML = `<li class="ch-empty alert">The chat could not open: ${esc(err.message)}</li>`;
    return;
  }
  draw(true);
  loadStatus();
  clearInterval(statusTimer);
  statusTimer = setInterval(loadStatus, 60000);
  if (window.matchMedia('(hover: hover)').matches) $('chat-input').focus();
}

export function init() {
  hooks.openChat = openChat;
  onRender(() => draw());
  if (location.hash === '#chat') setTimeout(openChat, 0);
  window.addEventListener('hashchange', () => { if (location.hash === '#chat') openChat(); });
}

