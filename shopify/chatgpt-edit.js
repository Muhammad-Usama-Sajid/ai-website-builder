// Edits one product picture in the owner's own ChatGPT (signed in inside the tool's Shopify Chrome
// window), at a human pace: new chat, attach the picture, ask, wait for the image, save it.
// Owner, 2026-11-23: "use the ChatGPT browser, I am signed in there" (faces -> white mannequin heads).
//   node shopify/chatgpt-edit.js <input.jpg[,ref2.png,...]> <output.png> "<instruction>"
// FALLBACK (1 Dec 2026, Wellness blurry photos): when the whole-window connect times out or the prompt box never
// appears (other tabs of the window hang, e.g. ChatGPT tabs left by jobs killed by `timeout`) and NOTHING was sent
// yet, the same steps run through ONE chatgpt.com tab that still answers, by that tab's own debugging socket
// (chatgptEditByTab). No other tab is touched or closed.
import fs from 'node:fs';
import path from 'node:path';
import { adminBrowser } from './admin-browser.js';

const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

// 14 Dec 2026 (Kestrel BURN photo): when the owner's ChatGPT file storage is full, every upload opens a popup "File added
// to chat only / You don't have enough storage space left". It covered the prompt box (click timeout) and the send
// button, so nothing was sent and the job waited 7 minutes. The file still works in that chat: the popup is only closed
// (nothing in the owner's account is deleted). Runs inside the page; `doc` is a parameter so the test can give a fake one.
export function closeChatPopups(doc = document) {
  let n = 0;
  for (const d of doc.querySelectorAll('[role="dialog"], [role="alertdialog"]')) {
    if (!/added to chat only|storage space/i.test(d.textContent || '')) continue;
    // 15 Dec 2026: the real close button has no aria-label, only the hidden text "Close dialog".
    const b = d.querySelector('button[aria-label*="lose" i], button[data-testid*="close" i]')
      || [...d.querySelectorAll('button')].find((x) => /^close( dialog)?$/i.test((x.textContent || '').trim()))
      || [...d.querySelectorAll('button')].find((x) => !(x.textContent || '').trim());
    if (b) { b.click(); n++; }
  }
  return n;
}
const CLOSE_POPUPS_JS = `(${closeChatPopups.toString()})(document)`;
// The message really went out: one more user message in the chat, or the page moved to a chat address (/c/...).
export function wasSent(before, now) { return now.users > before.users || (!before.chat && now.chat); }
const SENT_STATE_JS = `({ users: document.querySelectorAll('[data-message-author-role="user"]').length, chat: location.pathname.startsWith('/c/') })`;

export async function chatgptEdit(input, output, instruction, { log = console.log, timeoutMs = 6 * 60 * 1000 } = {}) {
  let sent = false;
  const { browser, ctx } = await adminBrowser();
  try {
    let page = ctx.pages().find((p) => /chatgpt\.com/.test(p.url())) ?? (await ctx.newPage());
    await page.goto('https://chatgpt.com/', { waitUntil: 'domcontentloaded' });
    await page.bringToFront();
    const BOX = '#prompt-textarea, div.ProseMirror[contenteditable="true"]';
    await page.waitForSelector(BOX, { timeout: 60000 });
    await sleep(2000);
    const before = await page.$$eval('img', (imgs) => imgs.map((i) => i.src));
    // Attach the picture through the page's own file input, then type like a person.
    // ChatGPT has several file inputs; the one for pictures accepts images.
    // One picture or several (e.g. the product photo plus style references). An input that takes several
    // files is used when there is one; otherwise the pictures go one by one (the page can replace the
    // input after an upload, so it is looked up again each time).
    const pickInput = async (wantMultiple) => {
      let best = null;
      for (const i of await page.$$('input[type="file"]')) {
        const accept = (await i.getAttribute('accept')) ?? '';
        const multi = (await i.getAttribute('multiple')) !== null;
        if (wantMultiple && !multi) continue;
        if (!best || /image/.test(accept)) best = i;
        if (/image/.test(accept)) break;
      }
      return best;
    };
    const files = [].concat(input);
    const multi = files.length > 1 ? await pickInput(true) : null;
    if (multi) { await multi.setInputFiles(files); await sleep(3000 + files.length * 2500); }
    else {
      for (const f of files) {
        const one = await pickInput(false);
        if (!one) throw new Error('ChatGPT\'s attach button was not found');
        await one.setInputFiles(f);
        await sleep(4500);
        if (await page.evaluate(CLOSE_POPUPS_JS)) log('closed the ChatGPT "file added to chat only" popup (storage full)');
      }
    }
    if (await page.evaluate(CLOSE_POPUPS_JS)) log('closed the ChatGPT "file added to chat only" popup (storage full)');
    const state0 = await page.evaluate(SENT_STATE_JS);
    await page.click(BOX);
    await page.keyboard.type(instruction, { delay: 8 });
    await sleep(1200);
    await page.evaluate(CLOSE_POPUPS_JS);
    await page.keyboard.press('Enter');
    let went = false;
    for (let i = 0; i < 10 && !went; i++) { await sleep(2000); went = wasSent(state0, await page.evaluate(SENT_STATE_JS)); }
    if (!went) throw new Error('the message was not sent (a ChatGPT popup or limit blocks the send button)');
    sent = true;
    log('Sent to ChatGPT; waiting for the edited picture');
    const start = Date.now();
    let src = null;
    while (Date.now() - start < timeoutMs) {
      await sleep(5000);
      src = await page.evaluate((old) => {
        const imgs = [...document.querySelectorAll('[data-message-author-role="assistant"] img, img[alt*="enerated"]')]
          .filter((i) => !old.includes(i.src) && i.naturalWidth >= 512 && i.complete);
        return imgs.length ? imgs.at(-1).src : null;
      }, before);
      const busy = await page.$('[data-testid="stop-button"]');
      if (src && !busy) break;
    }
    if (!src) { // say what ChatGPT wrote instead (a question, a refusal, a limit), so the next try can be changed
      const said = await page.evaluate(() => [...document.querySelectorAll('[data-message-author-role="assistant"]')].map((m) => m.innerText).join(' / ').replace(/\s+/g, ' ').slice(0, 300)).catch(() => '');
      throw new Error(`ChatGPT did not return a picture in time${said ? ` (ChatGPT wrote: ${said})` : ''}`);
    }
    await sleep(3000); // let the final full-quality picture replace the preview
    const data = await page.evaluate(async (u) => {
      const r = await fetch(u, { credentials: 'include' });
      const b = new Uint8Array(await r.arrayBuffer());
      let s = '';
      for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000));
      return btoa(s);
    }, src);
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, Buffer.from(data, 'base64'));
    log(`Saved ${output}`);
    return output;
  } catch (e) {
    e.sent = sent; // after Enter, a second try would ask ChatGPT twice
    throw e;
  } finally {
    await browser.close(); // disconnects; the window stays open for the owner
  }
}

// ------------------------------------------------------------------ fallback: ONE responsive ChatGPT tab
/** The first chatgpt.com page tab whose probe answers true (a hung tab never answers and is skipped). */
export async function pickTab(tabs, probe) {
  for (const t of tabs.filter((x) => x.type === 'page' && /chatgpt\.com/.test(x.url ?? ''))) if (await probe(t).catch(() => false)) return t;
  return null;
}

/** The normal way first; the one-tab way only when the normal way failed BEFORE anything was sent. */
export async function runEdit(input, output, instruction, { primary = chatgptEdit, fallback = chatgptEditByTab, log = console.log } = {}) {
  try { return await primary(input, output, instruction, { log }); } catch (e) {
    if (e.sent) throw e;
    log(`ChatGPT window not usable (${String(e.message).split('\n')[0]}): FALLBACK to one responsive ChatGPT tab`);
    return fallback(input, output, instruction, { log });
  }
}

async function tabSocket(t) {
  const ws = new WebSocket(t.webSocketDebuggerUrl);
  const ok = await Promise.race([new Promise((r) => { ws.onopen = () => r(true); ws.onerror = () => r(false); }), sleep(5000).then(() => false)]);
  if (!ok) { try { ws.close(); } catch { /* already closed */ } return null; }
  let n = 0;
  const call = (method, params = {}, ms = 20000) => Promise.race([new Promise((res) => { const id = ++n; ws.addEventListener('message', function h(e) { const m = JSON.parse(e.data); if (m.id === id) { ws.removeEventListener('message', h); res(m); } }); ws.send(JSON.stringify({ id, method, params })); }), sleep(ms).then(() => ({ timeout: true }))]);
  const ev = async (expression, ms = 20000) => { const r = await call('Runtime.evaluate', { expression, returnByValue: true, awaitPromise: true }, ms); return r.timeout ? undefined : r.result?.result?.value; };
  return { ws, call, ev };
}

export async function chatgptEditByTab(input, output, instruction, { log = console.log, timeoutMs = 7 * 60 * 1000, port = 9334 } = {}) {
  const tabs = await (await fetch(`http://127.0.0.1:${port}/json`)).json();
  let s = null;
  const t = await pickTab(tabs, async (x) => { const c = await tabSocket(x); if (!c) return false; if ((await c.ev('1+1', 15000)) === 2) { s = c; return true; } c.ws.close(); return false; });
  if (!t) throw new Error('no ChatGPT tab answers (open chatgpt.com in the Shopify Chrome window)');
  log(`using the ChatGPT tab ${t.id}`);
  const BOX = '#prompt-textarea, div.ProseMirror[contenteditable="true"]';
  try {
    await s.call('Page.navigate', { url: 'https://chatgpt.com/' });
    let ready = false;
    // a busy PC can freeze the ChatGPT page for many seconds (1 Dec 2026): wait up to ~2 minutes
    for (let i = 0; i < 60 && !ready; i++) { await sleep(2000); ready = (await s.ev(`!!document.querySelector('${BOX}') && document.readyState === 'complete'`, 10000)) === true; }
    if (!ready) throw new Error('the prompt box did not appear');
    await sleep(2500);
    const before = await s.ev(`JSON.stringify([...document.querySelectorAll('img')].map((i) => i.src))`);
    for (const f of [].concat(input)) { // one by one: the page can replace its input after an upload
      let objectId = null;
      for (let i = 0; i < 10 && !objectId; i++) { // the input appears when the page has finished starting
        const r0 = await s.call('Runtime.evaluate', { expression: `[...document.querySelectorAll('input[type="file"]')].sort((a, b) => (/image/.test(b.accept) ? 1 : 0) - (/image/.test(a.accept) ? 1 : 0))[0] ?? null` });
        objectId = r0.result?.result?.objectId ?? null;
        if (!objectId) await sleep(3000);
      }
      if (!objectId) throw new Error("ChatGPT's attach input was not found");
      const r = await s.call('DOM.setFileInputFiles', { files: [path.resolve(f)], objectId });
      if (r.error) throw new Error(`attach: ${r.error.message}`);
      await sleep(4500);
      if (await s.ev(CLOSE_POPUPS_JS)) log('closed the ChatGPT "file added to chat only" popup (storage full)');
    }
    let attached = false; // the picture is really attached: a preview image in the composer
    for (let i = 0; i < 20 && !attached; i++) { attached = (await s.ev(`(() => { const f = document.querySelector('${BOX}')?.closest('form'); return !!f && [...f.querySelectorAll('img')].some((i) => i.naturalWidth > 0); })()`, 5000)) === true; if (!attached) await sleep(1500); }
    if (!attached) throw new Error('the picture did not attach');
    await sleep(2000);
    await s.ev(CLOSE_POPUPS_JS);
    const state0 = await s.ev(SENT_STATE_JS);
    await s.ev(`(document.querySelector('${BOX}').focus(), true)`);
    await s.call('Input.insertText', { text: instruction });
    await sleep(1500);
    await s.ev(CLOSE_POPUPS_JS);
    const clicked = await s.ev(`(() => { const b = document.querySelector('[data-testid="send-button"]'); if (b && !b.disabled) { b.click(); return true; } return false; })()`);
    if (!clicked) for (const type of ['keyDown', 'keyUp']) await s.call('Input.dispatchKeyEvent', { type, key: 'Enter', code: 'Enter', windowsVirtualKeyCode: 13, nativeVirtualKeyCode: 13 });
    let went = false;
    for (let i = 0; i < 10 && !went; i++) { await sleep(2000); const st = await s.ev(SENT_STATE_JS); went = !!st && !!state0 && wasSent(state0, st); }
    if (!went) throw new Error('the message was not sent (a ChatGPT popup or limit blocks the send button)');
    log('Sent to ChatGPT (one tab); waiting for the edited picture');
    const T0 = Date.now(); let src = null;
    while (Date.now() - T0 < timeoutMs) {
      await sleep(5000);
      const v = await s.ev(`(() => { const old = ${before}; const imgs = [...document.querySelectorAll('[data-message-author-role="assistant"] img, img[alt*="enerated"]')].filter((i) => !old.includes(i.src) && i.naturalWidth >= 512 && i.complete); return JSON.stringify({ src: imgs.length ? imgs.at(-1).src : null, busy: !!document.querySelector('[data-testid="stop-button"]') }); })()`, 8000);
      if (typeof v !== 'string') continue;
      const o = JSON.parse(v); src = o.src;
      if (src && !o.busy) break;
    }
    if (!src) throw Object.assign(new Error('ChatGPT did not return a picture in time'), { sent: true });
    await sleep(4000); // let the final full-quality picture replace the preview
    const data = await s.ev(`(async () => { const r = await fetch(${JSON.stringify(src)}, { credentials: 'include' }); const b = new Uint8Array(await r.arrayBuffer()); let s = ''; for (let i = 0; i < b.length; i += 0x8000) s += String.fromCharCode(...b.subarray(i, i + 0x8000)); return btoa(s); })()`, 60000);
    if (typeof data !== 'string') throw Object.assign(new Error('the picture could not be read'), { sent: true });
    fs.mkdirSync(path.dirname(output), { recursive: true });
    fs.writeFileSync(output, Buffer.from(data, 'base64'));
    log(`Saved ${output}`);
    return output;
  } finally { s.ws.close(); }
}

if (process.argv[1] && path.basename(process.argv[1]) === 'chatgpt-edit.js') {
  const [input, output, instruction] = process.argv.slice(2);
  runEdit(input.split(','), output, instruction).catch((e) => { console.error('ChatGPT edit stopped:', e.message); process.exitCode = 1; });
}
