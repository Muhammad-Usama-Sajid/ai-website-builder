// The card window, and the card pickers (labels, dates, members, cover, attachment, move, copy)
// that the board's quick edit and shortcuts use too.
import {
  $, S, COLOR_NAMES, REMINDER_NAMES, REPEAT_NAMES, act, api, attachmentUrl, avatar, boardById, boardOfJob, boardPeople, byId, cardsIn,
  dueInfo, esc, hooks, icon, labelText, labelsOf, listById, memberById, onLoad, onRender, openBoards, plural, refresh, setCardOpener,
  stamp, toast, uploadAttachment, todayISO,
} from './core.js';
import { closePopover, menuItems, openPopover, popoverOpen } from './popover.js';
import { isTyping } from './typing.js';
import { briefBlock, designBlock, siteAction, siteBlock } from './website.js';
import { shopifyAction, shopifyBlock } from './shopify.js';
import { isShopifyNew, kindRow, newSiteStart, panelFor, revisionPanel } from './latest.js';
import { inlineMarkdown } from './text-format.js';

const dialog = $('card-dialog');
let openId = null;
let cardHistory = [];
let showDetails = true;
let editingDescription = false;
let descriptionExpanded = false;
let editingComment = null;
let lastKey = '';

// ------------------------------------------------------------------ text formatting

/** Escaped text with links made clickable. */
function linkify(text) {
  return esc(text).replace(/(https?:\/\/[^\s<]+[^\s<.,;:!?)\]'"])/g, '<a href="$1" target="_blank" rel="noopener">$1</a>');
}

/** A small, safe Markdown subset: headings, bold, italic, code, links, lists and paragraphs. */
export function markdown(source) {
  const inline = inlineMarkdown; // text-format.js: links first, so bold marks never land inside a link (30 Nov)
  const out = [];
  let list = null;
  const closeList = () => {
    if (list) out.push(`</${list}>`);
    list = null;
  };
  let code = null; // lines of an open ``` block
  let quote = [];
  const closeQuote = () => {
    if (quote.length) out.push(`<blockquote>${quote.map(inline).join('<br>')}</blockquote>`);
    quote = [];
  };
  for (const raw of String(source).split('\n')) {
    const line = raw.trimEnd();
    if (line.trim().startsWith('```')) {
      if (code) {
        out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
        code = null;
      } else {
        closeList();
        closeQuote();
        code = [];
      }
      continue;
    }
    if (code) {
      code.push(raw);
      continue;
    }
    const quoted = line.match(/^>\s?(.*)/);
    if (quoted) {
      closeList();
      quote.push(quoted[1]);
      continue;
    }
    closeQuote();
    if (/^\s*(-{3,}|\*{3,})\s*$/.test(line)) {
      closeList();
      out.push('<hr>');
      continue;
    }
    const bullet = line.match(/^\s*[-*]\s+(.*)/);
    const numbered = line.match(/^\s*\d+[.)]\s+(.*)/);
    const heading = line.match(/^(#{1,3})\s+(.*)/);
    if (bullet || numbered) {
      const kind = bullet ? 'ul' : 'ol';
      if (list !== kind) {
        closeList();
        out.push(`<${kind}>`);
        list = kind;
      }
      out.push(`<li>${inline((bullet ?? numbered)[1])}</li>`);
    } else {
      closeList();
      if (heading) out.push(`<h${heading[1].length + 2}>${inline(heading[2])}</h${heading[1].length + 2}>`);
      else if (line.trim()) out.push(`<p>${inline(line)}</p>`);
    }
  }
  if (code) out.push(`<pre><code>${esc(code.join('\n'))}</code></pre>`);
  closeList();
  closeQuote();
  return out.join('');
}

// ------------------------------------------------------------------ formatting toolbar

/** A text box with a formatting toolbar above it. The toolbar edits the Markdown in the box. */
function editor(id, { rows = 3, value = '', placeholder = '', label = '', attach = true } = {}) {
  return `<div class="editor" data-editor="${id}">
    <div class="ed-bar" role="toolbar" aria-label="Formatting">
      <button type="button" data-fmt="style" title="Text style" aria-label="Text style">${icon('text', 14)}${icon('chevron', 12)}</button>
      <span class="ed-sep"></span>
      <button type="button" data-fmt="bold" title="Bold (Ctrl+B)" aria-label="Bold"><b>B</b></button>
      <button type="button" data-fmt="italic" title="Italic (Ctrl+I)" aria-label="Italic"><i>I</i></button>
      <button type="button" data-fmt="more" title="More formatting" aria-label="More formatting">${icon('chevron', 12)}</button>
      <span class="ed-sep"></span>
      <button type="button" data-fmt="lists" title="Lists" aria-label="Lists">${icon('text', 14)}${icon('chevron', 12)}</button>
      <span class="ed-sep"></span>
      <button type="button" data-fmt="insert" title="Insert" aria-label="Insert">${icon('plus', 14)}${icon('chevron', 12)}</button>
      <span class="spacer"></span>
      ${attach ? `<button type="button" data-pick="attachment" title="Attach a file" aria-label="Attach a file">${icon('clip', 14)}</button>` : ''}
      <button type="button" data-fmt="help" title="Formatting help" aria-label="Formatting help">${icon('info', 14)}</button>
    </div>
    <textarea id="${id}" rows="${rows}" placeholder="${esc(placeholder)}" aria-label="${esc(label)}">${esc(value)}</textarea>
  </div>`;
}

/** Wrap the selection in `before`/`after`, or insert them around a placeholder word. */
function wrap(box, before, after = before, placeholder = 'text') {
  const { selectionStart: a, selectionEnd: z, value } = box;
  const chosen = value.slice(a, z) || placeholder;
  box.setRangeText(`${before}${chosen}${after}`, a, z, 'end');
  box.setSelectionRange(a + before.length, a + before.length + chosen.length);
  box.focus();
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

/** Put `prefix` at the start of every selected line (numbered when prefix is '1. '). */
function prefixLines(box, prefix) {
  const { value } = box;
  const a = value.lastIndexOf('\n', box.selectionStart - 1) + 1;
  let z = value.indexOf('\n', box.selectionEnd);
  if (z === -1) z = value.length;
  const lines = value.slice(a, z).split('\n');
  const text = lines.map((l, n) => `${prefix === '1. ' ? `${n + 1}. ` : prefix}${l.replace(/^(#{1,3} |> |[-*] |\d+\. )/, '')}`).join('\n');
  box.setRangeText(text, a, z, 'end');
  box.focus();
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

function insertBlock(box, text) {
  const { selectionStart: a, value } = box;
  const lead = a > 0 && value[a - 1] !== '\n' ? '\n' : '';
  box.setRangeText(`${lead}${text}\n`, a, box.selectionEnd, 'end');
  box.focus();
  box.dispatchEvent(new Event('input', { bubbles: true }));
}

function formatAction(kind, anchor, box) {
  if (kind === 'bold') return wrap(box, '**');
  if (kind === 'italic') return wrap(box, '*');
  const menus = {
    style: ['Text style', [['p', 'Normal text'], ['h1', 'Heading 1'], ['h2', 'Heading 2'], ['h3', 'Heading 3'], ['quote', 'Quote']]],
    more: ['More formatting', [['strike', 'Strikethrough'], ['code', 'Inline code']]],
    lists: ['Lists', [['bullets', 'Bulleted list'], ['numbers', 'Numbered list']]],
    insert: ['Insert', [['link', 'Link'], ['codeblock', 'Code block'], ['divider', 'Divider'], ['date', "Today's date"]]],
  };
  if (kind === 'help') {
    return openPopover(anchor, {
      title: 'Formatting help',
      width: 300,
      render(body) {
        body.innerHTML = `<dl class="fmt-help">
          <div><dt>**bold**</dt><dd><strong>bold</strong></dd></div>
          <div><dt>*italic*</dt><dd><em>italic</em></dd></div>
          <div><dt>~~strike~~</dt><dd><s>strike</s></dd></div>
          <div><dt>\`code\`</dt><dd><code>code</code></dd></div>
          <div><dt># Heading</dt><dd>Heading</dd></div>
          <div><dt>- item</dt><dd>Bulleted list</dd></div>
          <div><dt>1. item</dt><dd>Numbered list</dd></div>
          <div><dt>&gt; quote</dt><dd>Quote</dd></div>
          <div><dt>[text](https://...)</dt><dd>Link</dd></div>
          <div><dt>---</dt><dd>Divider</dd></div></dl>
          <p class="hint">Ctrl + B bold, Ctrl + I italic, Ctrl + Enter save.</p>`;
      },
    });
  }
  const [title, items] = menus[kind];
  return openPopover(anchor, {
    title,
    width: 220,
    render(body, pop) {
      body.innerHTML = menuItems(items.map(([act, label]) => ({ act, label })));
      body.addEventListener('click', (e) => {
        const item = e.target.closest('[data-act]');
        if (!item) return;
        const a = item.dataset.act;
        if (a === 'link') {
          return pop.push('Insert link', (sub) => {
            sub.innerHTML = `<form class="pop-body"><label class="field">Link<input id="fmt-url" type="url" placeholder="https://" required></label>
              <label class="field">Text to show<input id="fmt-text" value="${esc(box.value.slice(box.selectionStart, box.selectionEnd))}"></label><button type="submit" class="primary">Insert</button></form>`;
            sub.querySelector('form').addEventListener('submit', (ev) => {
              ev.preventDefault();
              const url = $('fmt-url').value.trim();
              const text = $('fmt-text').value.trim();
              pop.close();
              box.setRangeText(text ? `[${text}](${url})` : url, box.selectionStart, box.selectionEnd, 'end');
              box.focus();
              box.dispatchEvent(new Event('input', { bubbles: true }));
            });
          });
        }
        pop.close();
        const actions = {
          p: () => prefixLines(box, ''),
          h1: () => prefixLines(box, '# '),
          h2: () => prefixLines(box, '## '),
          h3: () => prefixLines(box, '### '),
          quote: () => prefixLines(box, '> '),
          strike: () => wrap(box, '~~'),
          code: () => wrap(box, '`'),
          bullets: () => prefixLines(box, '- '),
          numbers: () => prefixLines(box, '1. '),
          codeblock: () => insertBlock(box, '```\ncode\n```'),
          divider: () => insertBlock(box, '---'),
          date: () => box.setRangeText(new Date().toLocaleDateString([], { day: 'numeric', month: 'short', year: 'numeric' }), box.selectionStart, box.selectionEnd, 'end'),
        };
        actions[a]?.();
        return null;
      });
    },
  });
}

// ------------------------------------------------------------------ pickers

const patch = (job, body) => api(`/api/jobs/${job.id}`, { method: 'PATCH', body });
const fresh = (job) => byId(job.id) ?? job;
const sizeText = (bytes) => (bytes > 1048576 ? `${(bytes / 1048576).toFixed(1)} MB` : `${Math.max(1, Math.round(bytes / 1024))} KB`);

/**
 * Open one of the card pickers next to `anchor`.
 * kind: 'labels' | 'dates' | 'members' | 'cover' | 'attachment' | 'move' | 'copy' | 'checklist' | 'actions'
 */
export function cardPopover(kind, anchor, job, { onDone = null } = {}) {
  const pickers = { labels: labelsPicker, dates: datesPicker, members: membersPicker, cover: coverPicker, attachment: attachmentPicker, move: movePicker, copy: copyPicker, checklist: checklistPicker, actions: actionsMenu };
  pickers[kind]?.(anchor, job, onDone);
}

function labelsPicker(anchor, job) {
  openPopover(anchor, {
    title: 'Labels',
    render(body, pop) {
      const b = boardOfJob(fresh(job));
      const draw = (q = '') => {
        const j = fresh(job);
        const shown = b.labels.filter((l) => labelText(l).toLowerCase().includes(q.toLowerCase()));
        body.querySelector('.label-rows').innerHTML = shown.length
          ? shown.map((l) => `<div class="label-row">
              <label class="check"><input type="checkbox" data-label="${esc(l.id)}"${j.labels.includes(l.id) ? ' checked' : ''}><span class="label big label-c-${esc(l.color)}">${esc(l.name)}<span class="sr">${esc(labelText(l))}</span></span></label>
              <button type="button" class="icon-btn" data-edit-label="${esc(l.id)}" aria-label="Edit ${esc(labelText(l))}">${icon('pencil', 14)}</button></div>`).join('')
          : '<p class="hint">No labels match.</p>';
      };
      body.innerHTML = `<input id="label-search" placeholder="Search labels..." autocomplete="off" aria-label="Search labels">
        <p class="pop-sub">Labels</p><div class="label-rows"></div>
        <button type="button" data-new-label>Create a new label</button>`;
      draw();
      body.querySelector('#label-search').addEventListener('input', (e) => draw(e.target.value));
      body.addEventListener('change', async (e) => {
        const box = e.target.closest('[data-label]');
        if (!box) return;
        const j = fresh(job);
        const labels = box.checked ? [...j.labels, box.dataset.label] : j.labels.filter((id) => id !== box.dataset.label);
        await act(() => patch(j, { labels }));
        draw(body.querySelector('#label-search').value);
      });
      body.addEventListener('click', (e) => {
        const edit = e.target.closest('[data-edit-label]');
        const create = e.target.closest('[data-new-label]');
        if (!edit && !create) return;
        const label = edit ? b.labels.find((l) => l.id === edit.dataset.editLabel) : { name: '', color: 'green' };
        pop.push(edit ? 'Edit label' : 'Create label', (sub) => labelEditor(sub, pop, b, label, Boolean(edit), job));
      });
    },
  });
}

function labelEditor(sub, pop, b, label, existing, job) {
  let color = label.color;
  const draw = () => {
    sub.innerHTML = `<div class="label-preview"><span class="label big label-c-${esc(color)}">${esc(sub.querySelector?.('#label-name')?.value ?? label.name)}</span></div>
      <label class="field">Title<input id="label-name" value="${esc(label.name)}" maxlength="40" autocomplete="off"></label>
      <p class="pop-sub">Select a colour</p>
      <div class="swatch-grid">${Object.entries(COLOR_NAMES).map(([key, name]) => `<button type="button" class="swatch label-c-${key}${key === color ? ' on' : ''}" style="background:var(--label)" data-color="${key}" aria-label="${name}" aria-pressed="${key === color}"></button>`).join('')}</div>
      <div class="pop-actions"><button type="button" class="primary" data-save>${existing ? 'Save' : 'Create'}</button>${existing ? '<span class="spacer"></span><button type="button" class="danger" data-delete>Delete</button>' : ''}</div>`;
    sub.querySelector('#label-name').addEventListener('input', (e) => { sub.querySelector('.label-preview .label').textContent = e.target.value; });
  };
  draw();
  sub.addEventListener('click', async (e) => {
    const c = e.target.closest('[data-color]');
    if (c) {
      const name = sub.querySelector('#label-name').value;
      color = c.dataset.color;
      label = { ...label, name };
      draw();
      return;
    }
    if (e.target.closest('[data-save]')) {
      const name = sub.querySelector('#label-name').value.trim();
      if (existing) await act(() => api(`/api/labels/${label.id}`, { method: 'PATCH', body: { name, color } }));
      else {
        const created = await act(() => api(`/api/boards/${b.id}/labels`, { method: 'POST', body: { name, color } }));
        // A label made from a card goes on that card.
        if (created && job) await act(() => patch(fresh(job), { labels: [...fresh(job).labels, created.id] }));
      }
      pop.close();
    }
    if (e.target.closest('[data-delete]')) {
      const used = S.jobs.filter((j) => j.labels?.includes(label.id)).length;
      if (!confirm(`Delete the label "${labelText(label)}"?${used ? ` It comes off ${plural(used, 'card')}.` : ''}`)) return;
      await act(() => api(`/api/labels/${label.id}`, { method: 'DELETE' }));
      pop.close();
    }
  });
}

function datesPicker(anchor, job) {
  openPopover(anchor, {
    title: 'Dates',
    width: 320,
    render(body, pop) {
      const j = fresh(job);
      body.innerHTML = `
        <label class="check"><input type="checkbox" id="has-start"${j.start ? ' checked' : ''}> Start date</label>
        <input type="date" id="date-start" value="${esc(j.start || todayISO())}"${j.start ? '' : ' disabled'} aria-label="Start date">
        <label class="check"><input type="checkbox" id="has-due"${j.due ? ' checked' : ''}> Due date</label>
        <div class="date-pair"><input type="date" id="date-due" value="${esc(j.due || todayISO())}"${j.due ? '' : ' disabled'} aria-label="Due date">
          <input type="time" id="date-time" value="${esc(j.dueTime)}"${j.due ? '' : ' disabled'} aria-label="Due time"></div>
        <label class="field">Repeats<select id="date-repeat">${Object.entries(REPEAT_NAMES).map(([k, v]) => `<option value="${k}"${j.recurring === k ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <label class="field">Set due date reminder<select id="date-reminder">${Object.entries(REMINDER_NAMES).sort((a, b) => Number(a[0]) - Number(b[0])).map(([k, v]) => `<option value="${k}"${Number(j.reminder) === Number(k) ? ' selected' : ''}>${v}</option>`).join('')}</select></label>
        <p class="hint">Reminders show in the bell and as a desktop pop-up while this tool is running. A repeating card moves its dates on when you mark it complete.</p>
        <button type="button" class="primary" data-save>Save</button>
        <button type="button" data-remove>Remove</button>`;
      const sync = () => {
        $('date-start').disabled = !$('has-start').checked;
        const due = $('has-due').checked;
        $('date-due').disabled = !due;
        $('date-time').disabled = !due;
      };
      body.addEventListener('change', sync);
      body.querySelector('[data-save]').addEventListener('click', async () => {
        const due = $('has-due').checked;
        await act(() => patch(j, {
          start: $('has-start').checked ? $('date-start').value : '',
          due: due ? $('date-due').value : '',
          dueTime: due ? $('date-time').value : '',
          recurring: due ? $('date-repeat').value : '',
          reminder: due ? Number($('date-reminder').value) : -1,
        }));
        pop.close();
      });
      body.querySelector('[data-remove]').addEventListener('click', async () => {
        await act(() => patch(j, { start: '', due: '', dueTime: '', recurring: '', reminder: -1 }));
        pop.close();
      });
    },
  });
}

function membersPicker(anchor, job) {
  openPopover(anchor, {
    title: 'Members',
    render(body) {
      const people = boardPeople(boardOfJob(fresh(job)));
      const draw = (q = '') => {
        const j = fresh(job);
        const shown = people.filter((m) => m.name.toLowerCase().includes(q.toLowerCase()));
        body.querySelector('.member-rows').innerHTML = shown.length
          ? shown.map((m) => `<button type="button" class="pop-item member-row" data-member="${esc(m.id)}" aria-pressed="${j.assignees.includes(m.id)}">${avatar(m)}<span>${esc(m.name)}</span>${j.assignees.includes(m.id) ? icon('tick') : ''}</button>`).join('')
          : '<p class="hint">No team members yet.</p>';
      };
      body.innerHTML = `<input id="member-search" placeholder="Search members" autocomplete="off" aria-label="Search members">
        <p class="pop-sub">Board members</p><div class="pop-menu member-rows"></div>
        <button type="button" data-manage>Manage team</button>`;
      draw();
      body.querySelector('#member-search').addEventListener('input', (e) => draw(e.target.value));
      body.addEventListener('click', async (e) => {
        if (e.target.closest('[data-manage]')) {
          closePopover();
          return hooks.openShare(false);
        }
        const row = e.target.closest('[data-member]');
        if (!row) return;
        const j = fresh(job);
        const id = row.dataset.member;
        await act(() => patch(j, { assignees: j.assignees.includes(id) ? j.assignees.filter((m) => m !== id) : [...j.assignees, id] }));
        draw(body.querySelector('#member-search').value);
      });
    },
  });
}

function coverPicker(anchor, job) {
  openPopover(anchor, {
    title: 'Cover',
    render(body, pop) {
      const draw = () => {
        const j = fresh(job);
        const images = j.attachments.filter((a) => a.kind === 'file' && /^image\//.test(a.type));
        body.innerHTML = `${j.cover ? '<button type="button" data-remove>Remove cover</button>' : ''}
          <p class="pop-sub">Colours</p>
          <div class="swatch-grid">${Object.entries(COLOR_NAMES).map(([key, name]) => `<button type="button" class="swatch cover-c-${key}${j.cover?.color === key ? ' on' : ''}" data-color="${key}" aria-label="${name}" aria-pressed="${j.cover?.color === key}"></button>`).join('')}</div>
          ${images.length ? `<p class="pop-sub">Attachments</p><div class="cover-images">${images.map((a) => `<button type="button" class="cover-thumb${j.cover?.attachmentId === a.id ? ' on' : ''}" data-image="${esc(a.id)}" aria-label="Use ${esc(a.name)}"><img src="${esc(attachmentUrl(j.id, a.id))}" alt=""></button>`).join('')}</div>` : ''}
          <label class="btn file-btn">${icon('image')}Upload a cover image<input type="file" accept="image/*" hidden data-upload></label>
          <p class="hint">Images up to 25 MB.</p>`;
      };
      draw();
      body.addEventListener('click', async (e) => {
        const c = e.target.closest('[data-color]');
        const img = e.target.closest('[data-image]');
        if (c) await act(() => patch(fresh(job), { cover: { color: c.dataset.color } }));
        else if (img) await act(() => patch(fresh(job), { cover: { attachmentId: img.dataset.image } }));
        else if (e.target.closest('[data-remove]')) await act(() => patch(fresh(job), { cover: null }));
        else return;
        draw();
      });
      body.addEventListener('change', async (e) => {
        const input = e.target.closest('[data-upload]');
        if (!input?.files[0]) return;
        const added = await act(() => uploadAttachment(job.id, input.files[0]));
        if (added) await act(() => patch(fresh(job), { cover: { attachmentId: added.id } }));
        pop.close();
      });
    },
  });
}

async function uploadFiles(job, files) {
  for (const file of files) {
    if (file.size > 25 * 1048576) {
      toast(`${file.name} is larger than 25 MB.`, 'alert');
      continue;
    }
    await act(() => uploadAttachment(job.id, file));
  }
}

function attachmentPicker(anchor, job) {
  openPopover(anchor, {
    title: 'Attach',
    width: 340,
    render(body, pop) {
      body.innerHTML = `<p class="pop-sub">Attach a file from your computer</p>
        <label class="drop-zone" id="drop-zone">${icon('clip')}<span>Choose a file or drag and drop it here</span><input type="file" multiple hidden data-files></label>
        <p class="pop-sub">Or paste a link</p>
        <form class="pop-body" id="link-form">
          <label class="field">Search or paste a link<input id="link-url" type="url" placeholder="https://" required autocomplete="off"></label>
          <label class="field">Display text (optional)<input id="link-text" maxlength="200" autocomplete="off"></label>
          <button type="submit" class="primary">Insert</button>
        </form>`;
      const zone = body.querySelector('#drop-zone');
      zone.addEventListener('dragover', (e) => { e.preventDefault(); zone.classList.add('over'); });
      zone.addEventListener('dragleave', () => zone.classList.remove('over'));
      zone.addEventListener('drop', async (e) => {
        e.preventDefault();
        pop.close();
        await uploadFiles(job, [...e.dataTransfer.files]);
      });
      body.querySelector('[data-files]').addEventListener('change', async (e) => {
        const files = [...e.target.files];
        pop.close();
        await uploadFiles(job, files);
      });
      body.querySelector('#link-form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const url = $('link-url').value.trim();
        const text = $('link-text').value.trim();
        pop.close();
        await act(() => api(`/api/jobs/${job.id}/attachments`, { method: 'POST', body: { url, text } }));
      });
    },
  });
}

function placeFields(job, { listLabel = 'List' } = {}) {
  const boards = openBoards().concat(S.boards.filter((b) => b.inbox));
  return `<label class="field">Board<select id="place-board">${boards.map((b) => `<option value="${esc(b.id)}"${b.id === boardOfJob(job)?.id ? ' selected' : ''}>${esc(b.inbox ? 'Inbox' : b.title)}</option>`).join('')}</select></label>
    <div class="date-pair"><label class="field">${listLabel}<select id="place-list"></select></label><label class="field">Position<select id="place-pos"></select></label></div>`;
}

function wirePlace(body, job) {
  const fillPos = () => {
    const listId = $('place-list').value;
    const cards = cardsIn(listId).filter((c) => c.id !== job.id);
    const here = cards.findIndex((c) => c.order > job.order);
    const current = listId === job.listId ? (here === -1 ? cards.length : here) : cards.length;
    $('place-pos').innerHTML = [...cards.map((c, i) => `<option value="${esc(c.id)}"${i === current ? ' selected' : ''}>${i + 1}</option>`), `<option value=""${current >= cards.length ? ' selected' : ''}>${cards.length + 1}</option>`].join('');
  };
  const fillLists = () => {
    const b = boardById($('place-board').value);
    const lists = b.lists.filter((l) => !l.archived);
    $('place-list').innerHTML = lists.map((l) => `<option value="${esc(l.id)}"${l.id === job.listId ? ' selected' : ''}>${esc(l.title)}${l.id === job.listId ? ' (current)' : ''}</option>`).join('');
    fillPos();
  };
  fillLists();
  body.querySelector('#place-board').addEventListener('change', fillLists);
  body.querySelector('#place-list').addEventListener('change', fillPos);
}

function movePicker(anchor, job, onDone) {
  openPopover(anchor, {
    title: 'Move card',
    render(body, pop) {
      const j = fresh(job);
      body.innerHTML = `<p class="pop-sub">Select destination</p>${placeFields(j)}<button type="button" class="primary" data-move>Move</button>`;
      wirePlace(body, j);
      body.querySelector('[data-move]').addEventListener('click', async () => {
        const to = $('place-list').value;
        const before = $('place-pos').value || null;
        pop.close();
        onDone?.();
        await act(() => api(`/api/jobs/${j.id}/move`, { method: 'POST', body: { to, before } }));
      });
    },
  });
}

function copyPicker(anchor, job, onDone) {
  openPopover(anchor, {
    title: 'Copy card',
    render(body, pop) {
      const j = fresh(job);
      const has = {
        checklists: j.checklists.filter((c) => c.kind !== 'build').length,
        labels: j.labels.length,
        members: j.assignees.length,
        attachments: j.attachments.length,
      };
      body.innerHTML = `<label class="field">Name<textarea id="copy-title" rows="2" maxlength="120">${esc(j.brief.businessName)}</textarea></label>
        <p class="pop-sub">Keep...</p>
        ${Object.entries(has).map(([k, n]) => `<label class="check"><input type="checkbox" data-keep="${k}"${n ? ' checked' : ' disabled'}> ${k[0].toUpperCase()}${k.slice(1)} (${n})</label>`).join('')}
        <p class="pop-sub">Copy to...</p>${placeFields(j)}
        <button type="button" class="primary" data-copy>Create card</button>`;
      wirePlace(body, j);
      body.querySelector('[data-copy]').addEventListener('click', async () => {
        const keep = Object.fromEntries([...body.querySelectorAll('[data-keep]')].map((b) => [b.dataset.keep, b.checked]));
        const listId = $('place-list').value;
        const before = $('place-pos').value || null;
        pop.close();
        onDone?.();
        const copy = await act(() => api(`/api/jobs/${j.id}/duplicate`, { method: 'POST', body: { title: $('copy-title').value.trim(), listId, ...keep } }));
        if (copy) {
          if (before !== null || listId !== j.listId) await act(() => api(`/api/jobs/${copy.id}/move`, { method: 'POST', body: { to: listId, before } }));
          toast(`Copied as "${copy.brief.businessName}".`);
        }
      });
    },
  });
}

function checklistPicker(anchor, job) {
  openPopover(anchor, {
    title: 'Add checklist',
    render(body, pop) {
      const others = S.jobs.filter((j) => j.id !== job.id && j.checklists?.some((c) => c.items.length) && boardOfJob(j)?.id === boardOfJob(job)?.id);
      body.innerHTML = `<form class="pop-body"><label class="field">Title<input id="checklist-title" value="Checklist" maxlength="80" autocomplete="off"></label>
        <label class="field">Copy items from...<select id="checklist-from"><option value="">(none)</option>${others.flatMap((j) => j.checklists.filter((c) => c.items.length).map((c) => `<option value="${esc(j.id)}:${esc(c.id)}">${esc(j.brief.businessName)}: ${esc(c.title)}</option>`)).join('')}</select></label>
        <button type="submit" class="primary">Add</button></form>`;
      $('checklist-title').select();
      body.querySelector('form').addEventListener('submit', async (e) => {
        e.preventDefault();
        const j = fresh(job);
        const [fromJob, fromList] = $('checklist-from').value.split(':');
        const source = fromJob ? byId(fromJob)?.checklists.find((c) => c.id === fromList) : null;
        const title = $('checklist-title').value.trim() || 'Checklist';
        const checklists = [...structuredClone(j.checklists), { title, items: source ? source.items.map((i) => ({ text: i.text, done: false })) : [] }];
        pop.close();
        await act(() => patch(j, { checklists }));
        // Put the cursor straight into the new checklist's "Add an item".
        setTimeout(() => [...dialog.querySelectorAll('.add-item-input')].at(-1)?.focus(), 50);
      });
    },
  });
}

function actionsMenu(anchor, job) {
  openPopover(anchor, {
    title: 'Card actions',
    render(body, pop) {
      const j = fresh(job);
      body.innerHTML = menuItems([
        { act: 'move', label: 'Move', icon: 'arrow' },
        { act: 'copy', label: 'Copy', icon: 'copy' },
        { act: 'template', label: j.isTemplate ? 'Stop being a template' : 'Make template', icon: 'template' },
        { act: 'watch', label: j.watching ? 'Stop watching' : 'Watch', icon: 'eye' },
        { act: 'link', label: 'Copy link', icon: 'link' },
        '-',
        // Delete is offered straight away too (owner, 2026-11-23: "there is no option to delete a card");
        // it still asks first, and Archive stays as the safe way to put a card aside.
        ...(j.archived
          ? [{ act: 'restore', label: 'Send to board', icon: 'arrow' }, { act: 'delete', label: 'Delete', icon: 'trash', danger: true }]
          : [{ act: 'archive', label: 'Archive', icon: 'archive' }, { act: 'delete', label: 'Delete', icon: 'trash', danger: true }]),
      ]);
      body.addEventListener('click', async (e) => {
        const item = e.target.closest('[data-act]');
        if (!item) return;
        const a = item.dataset.act;
        if (a === 'move') return movePicker(anchor, j);
        if (a === 'copy') return copyPicker(anchor, j);
        pop.close();
        if (a === 'template') await act(() => patch(j, { isTemplate: !j.isTemplate }));
        if (a === 'watch') await act(() => patch(j, { watching: !j.watching }));
        if (a === 'link') {
          const url = `${location.href.split('#')[0]}#card=${j.id}`;
          try {
            await navigator.clipboard.writeText(url);
            toast('Link copied.');
          } catch {
            toast(url);
          }
        }
        if (a === 'archive') {
          await act(() => patch(j, { archived: true }));
          toast(`"${j.brief.businessName}" archived.`, '', () => patch(j, { archived: false }));
        }
        if (a === 'restore') await act(() => patch(j, { archived: false }));
        if (a === 'delete') {
          if (!confirm(`Delete "${j.brief.businessName}" and everything on it? This cannot be undone.`)) return;
          await act(() => api(`/api/jobs/${j.id}`, { method: 'DELETE' }));
          dialog.close();
        }
      });
    },
  });
}

// ------------------------------------------------------------------ the card window

function coverBand(job) {
  const list = listById(job.listId);
  const b = boardOfJob(job);
  const att = job.cover?.attachmentId && job.attachments.find((a) => a.id === job.cover.attachmentId);
  const cls = job.cover?.color ? ` cover-c-${esc(job.cover.color)}` : att ? ' has-image' : ' plain';
  return `<header class="cd-band${cls}">
    ${att ? `<img class="cd-cover-img" src="${esc(attachmentUrl(job.id, att.id))}" alt="">` : ''}
    <button type="button" class="list-chip" data-pick="move" title="Move card">${esc(b?.inbox ? 'Inbox' : list?.title ?? '')}${icon('chevron', 14)}</button>
    <span class="spacer"></span>
    <button type="button" class="band-btn" data-pick="cover" aria-label="Cover" title="Cover">${icon('image')}</button>
    <button type="button" class="band-btn${job.watching ? ' on' : ''}" data-act="watch" aria-pressed="${job.watching}" aria-label="${job.watching ? 'Stop watching' : 'Watch'}" title="${job.watching ? 'Watching' : 'Watch'}">${icon('eye')}</button>
    <button type="button" class="band-btn" data-pick="actions" aria-label="Card actions" title="Actions">${icon('dots')}</button>
    <button type="button" class="band-btn" data-act="close" aria-label="Close">${icon('close')}</button>
  </header>`;
}

function factsRow(job) {
  const people = (job.assignees ?? []).map(memberById).filter(Boolean);
  const labels = labelsOf(job);
  const due = dueInfo(job);
  const parts = [];
  if (people.length) parts.push(`<div class="fact"><h3>Members</h3><div class="fact-row">${people.map((m) => avatar(m, 'large')).join('')}<button type="button" class="round-add" data-pick="members" aria-label="Change members">${icon('plus')}</button></div></div>`);
  if (labels.length) parts.push(`<div class="fact"><h3>Labels</h3><div class="fact-row">${labels.map((l) => `<button type="button" class="label big label-c-${esc(l.color)}" data-pick="labels" title="${esc(labelText(l))}">${esc(l.name) || '&nbsp;'}</button>`).join('')}<button type="button" class="round-add" data-pick="labels" aria-label="Change labels">${icon('plus')}</button></div></div>`);
  if (due || job.start) {
    const text = [job.start ? `${new Date(`${job.start}T00:00`).toLocaleDateString([], { day: 'numeric', month: 'short' })} - ` : '', due ? due.text : ''].join('');
    parts.push(`<div class="fact"><h3>${job.start && due ? 'Dates' : due ? 'Due date' : 'Start date'}</h3><div class="fact-row">
      <button type="button" class="date-chip" data-pick="dates">${esc(text)}${due && due.cls === 'alert' ? '<span class="tag alert">Overdue</span>' : due?.cls === 'ok' ? '<span class="tag ok">Complete</span>' : due?.cls === 'warn' ? '<span class="tag warn">Due soon</span>' : ''}${job.recurring ? icon('repeat', 14) : ''}${job.reminder >= 0 ? icon('bell', 14) : ''}${icon('chevron', 14)}</button></div></div>`);
  }
  return parts.length ? `<div class="facts">${parts.join('')}</div>` : '';
}

function descriptionBlock(job) {
  const long = (job.description ?? '').length > 600 || (job.description ?? '').split('\n').length > 12;
  return `<section class="cd-section">
    <div class="cd-section-head">${icon('text')}<h3>Description</h3><span class="spacer"></span>${job.description && !editingDescription ? '<button type="button" data-act="edit-description">Edit</button>' : ''}</div>
    ${
      editingDescription || !job.description
        ? editingDescription
          ? `${editor('description', { rows: 8, value: job.description ?? '', placeholder: 'Add a more detailed description...', label: 'Description' })}
             <div class="actions"><button type="button" class="primary" data-act="save-description">Save</button><button type="button" class="subtle" data-act="cancel-description">Cancel</button><span class="hint">Ctrl + Enter saves</span></div>`
          : '<button type="button" class="placeholder-box" data-act="edit-description">Add a more detailed description...</button>'
        : `<div class="md${long && !descriptionExpanded ? ' clamped' : ''}">${markdown(job.description)}</div>
           ${long ? `<button type="button" class="show-more" data-act="toggle-description">${icon('chevron', 14)}${descriptionExpanded ? 'Show less' : 'Show more'}</button>` : ''}`
    }
  </section>`;
}

function attachmentsBlock(job) {
  if (!job.attachments?.length) return '';
  const files = job.attachments.filter((a) => a.kind === 'file');
  const links = job.attachments.filter((a) => a.kind === 'link');
  const row = (a) => {
    const isImage = a.kind === 'file' && /^image\//.test(a.type);
    const ext = a.kind === 'file' ? (a.name.split('.').pop() || 'file').slice(0, 4).toUpperCase() : '';
    const href = a.kind === 'file' ? attachmentUrl(job.id, a.id) : a.url;
    return `<li class="att">
      <a class="att-thumb" href="${esc(href)}" target="_blank" rel="noopener" aria-label="Open ${esc(a.name)}">${isImage ? `<img src="${esc(href)}" alt="">` : a.kind === 'link' ? icon('link') : `<span>${esc(ext)}</span>`}</a>
      <div class="att-text"><a href="${esc(href)}" target="_blank" rel="noopener" class="att-name">${esc(a.name)}</a>
        <span class="hint">Added ${esc(stamp(a.addedAt))}${a.size ? ` · ${sizeText(a.size)}` : ''}${job.cover?.attachmentId === a.id ? ' · Cover' : ''}</span></div>
      <button type="button" class="icon-btn" data-att-menu="${esc(a.id)}" aria-label="Actions for ${esc(a.name)}">${icon('dots')}</button>
    </li>`;
  };
  return `<section class="cd-section">
    <div class="cd-section-head">${icon('clip')}<h3>Attachments</h3><span class="spacer"></span><button type="button" data-pick="attachment">Add</button></div>
    ${files.length ? `<p class="pop-sub">Files</p><ul class="att-list">${files.map(row).join('')}</ul>` : ''}
    ${links.length ? `<p class="pop-sub">Links</p><ul class="att-list">${links.map(row).join('')}</ul>` : ''}
  </section>`;
}

function checklistsBlock(job) {
  return (job.checklists ?? [])
    .map((list) => {
      const done = list.items.filter((i) => i.done).length;
      const pct = list.items.length ? Math.round((done / list.items.length) * 100) : 0;
      return `<section class="cd-section checklist" data-checklist="${esc(list.id)}">
        <div class="cd-section-head">${icon('check')}<h3>${esc(list.title)}</h3><span class="spacer"></span>
          <button type="button" data-act="hide-done" data-arg="${esc(list.id)}">${hiddenDone.has(list.id) ? `Show checked items (${done})` : 'Hide checked items'}</button>
          <button type="button" data-act="delete-checklist" data-arg="${esc(list.id)}">Delete</button></div>
        <div class="progress"><span>${pct}%</span><span class="meter${pct === 100 ? ' full' : ''}"><span style="width:${pct}%"></span></span></div>
        <ul class="items">${list.items
          .filter((i) => !(hiddenDone.has(list.id) && i.done))
          .map((i) => `<li><label class="check"><input type="checkbox" data-item="${esc(i.id)}" data-list="${esc(list.id)}"${i.done ? ' checked' : ''}><span class="${i.done ? 'done' : ''}">${linkify(i.text)}</span></label>
            <button type="button" class="icon-btn small" data-act="delete-item" data-arg="${esc(list.id)}:${esc(i.id)}" aria-label="Delete item">${icon('close', 14)}</button></li>`)
          .join('')}</ul>
        <form class="add-item" data-add-item="${esc(list.id)}"><input class="add-item-input" id="add-item-${esc(list.id)}" placeholder="Add an item" maxlength="300" autocomplete="off" aria-label="Add an item to ${esc(list.title)}"><button type="submit">Add</button></form>
      </section>`;
    })
    .join('');
}
const hiddenDone = new Set();

/** The person shown on comments and activity: the first team member, or "You". */
function youAvatar(me) {
  return me ? avatar(me) : '<span class="avatar you" aria-hidden="true">Y</span>';
}

/** The attachment an "Attached ..." activity entry is about, still on the card, with its links. */
function attachmentOf(job, note) {
  const name = note.text.replace(/^Attached /, '');
  const att = job.attachments.find((a) => a.id === note.attachmentId) ?? (/^Attached /.test(note.text) ? job.attachments.find((a) => a.name === name) : null);
  if (!att) return null;
  const isFile = att.kind === 'file';
  return {
    kind: att.kind,
    name: att.name,
    href: isFile ? attachmentUrl(job.id, att.id) : att.url,
    download: isFile ? attachmentUrl(job.id, att.id, true) : '',
    image: isFile && /^image\//.test(att.type),
    ext: isFile ? (att.name.split('.').pop() || 'file').slice(0, 4).toUpperCase() : '',
  };
}

function activityColumn(job) {
  const me = S.members[0];
  const feed = [
    ...(job.comments ?? []).map((c) => ({ at: c.at, comment: c })),
    ...(showDetails ? cardHistory.filter((n) => n.kind !== 'comment').map((n) => ({ at: n.at, note: n })) : []),
  ].sort((a, b) => b.at.localeCompare(a.at));
  return `<div class="cd-section-head">${icon('comment')}<h3>Comments and activity</h3><span class="spacer"></span>
      <button type="button" data-act="toggle-details">${showDetails ? 'Hide details' : 'Show details'}</button></div>
    <div class="comment-box">${editor('comment-draft', { rows: 1, placeholder: 'Write a comment...', label: 'Write a comment' })}
      <div class="actions comment-actions"><button type="button" class="primary" data-act="add-comment">Save</button><span class="hint">Ctrl + Enter saves</span></div></div>
    <ul class="feed">${feed
      .map((entry) => {
        if (entry.note) {
          const att = attachmentOf(job, entry.note);
          if (att) return `<li class="event att-event">${youAvatar(me)}<div>
            <p><strong>${esc(me?.name ?? 'You')}</strong> attached <a href="${esc(att.href)}" target="_blank" rel="noopener">${esc(att.name)}</a> to this card <time datetime="${esc(entry.at)}">${esc(stamp(entry.at))}</time></p>
            ${att.image ? `<a class="att-preview" href="${esc(att.href)}" target="_blank" rel="noopener" aria-label="Open ${esc(att.name)}"><img src="${esc(att.href)}" alt="" loading="lazy"></a>` : `<a class="att-chip" href="${esc(att.href)}" target="_blank" rel="noopener">${att.kind === 'link' ? icon('link', 14) : `<span class="att-ext">${esc(att.ext)}</span>`}<span>${esc(att.name)}</span></a>`}
            <p class="comment-tools"><a class="text-btn" href="${esc(att.href)}" target="_blank" rel="noopener">Open</a>${att.kind === 'file' ? ` · <a class="text-btn" href="${esc(att.download)}" download>Download</a>` : ''}</p>
          </div></li>`;
          if (/^Attached /.test(entry.note.text)) return `<li class="event">${youAvatar(me)}<div><span>${esc(entry.note.text)} <span class="hint">(since removed)</span></span><time datetime="${esc(entry.at)}">${esc(stamp(entry.at))}</time></div></li>`;
          return `<li class="event">${youAvatar(me)}<div><span>${esc(entry.note.text)}</span><time datetime="${esc(entry.at)}">${esc(stamp(entry.at))}</time></div></li>`;
        }
        const c = entry.comment;
        const editing = editingComment === c.id;
        return `<li class="comment">${c.auto ? `<span class="avatar" style="background:#596773">${icon('bolt', 12)}</span>` : youAvatar(me)}<div>
          <p class="comment-who"><strong>${esc(c.auto ? 'Automation' : me?.name ?? 'You')}</strong> <time datetime="${esc(c.at)}">${esc(stamp(c.at))}</time>${c.editedAt ? ' <span class="hint">(edited)</span>' : ''}</p>
          ${editing
            ? `${editor('comment-edit', { rows: 3, value: c.text, label: 'Edit comment', attach: false })}<div class="actions"><button type="button" class="primary" data-act="save-comment" data-arg="${esc(c.id)}">Save</button><button type="button" class="subtle" data-act="cancel-comment">Discard changes</button></div>`
            : `<div class="comment-text">${markdown(c.text)}</div>
              ${c.reactions?.length ? `<p class="reactions">${c.reactions.map((r) => `<button type="button" class="reaction" data-act="react" data-arg="${esc(c.id)}|${esc(r)}" aria-label="Remove ${esc(r)}">${esc(r)} 1</button>`).join('')}</p>` : ''}
              <p class="comment-tools"><button type="button" class="text-btn react-btn" data-act="react-menu" data-arg="${esc(c.id)}" aria-label="Add a reaction" title="Add a reaction">☺</button> · <button type="button" class="text-btn" data-act="reply-comment" data-arg="${esc(c.id)}">Reply</button>${
                /https?:\/\//.test(c.text) ? ` · <button type="button" class="text-btn" data-act="link-attach" data-arg="${esc(c.id)}">Add link as attachment</button>` : ''
              } · <button type="button" class="text-btn" data-act="edit-comment" data-arg="${esc(c.id)}">Edit</button> · <button type="button" class="text-btn" data-act="delete-comment" data-arg="${esc(c.id)}">Delete</button>${
                job.status === 'review' ? ` · <button type="button" class="text-btn" data-act="use-comment" data-arg="${esc(c.id)}">Use as rewrite feedback</button>` : ''
              }</p>`}
        </div></li>`;
      })
      .join('')}</ul>`;
}

/** True while the owner types in the open card (a text box of the card has the focus). */
function typingInCard() {
  return isTyping(document.activeElement, dialog); // (an empty box is not typing: 14 Dec 2026, typing.js)
}

function renderCard(force = false) {
  if (!openId || !dialog.open) return;
  const job = byId(openId);
  if (!job) {
    dialog.close();
    return;
  }
  // The WHOLE card is compared (30 Nov): a comment or reply written by a chat or a script straight into the card file
  // keeps the old updatedAt, and the open card did not show it until a reload.
  const key = JSON.stringify([job, cardHistory.length, showDetails, editingDescription, descriptionExpanded, editingComment, S.members.length, boardOfJob(job)?.labels, [...hiddenDone]]);
  if (!force && key === lastKey) return;
  // Never redraw under the owner's fingers (30 Nov, Moms On Duty: "while I wrote a comment it kept getting disabled":
  // the worker changed the card every few seconds and each redraw closed the comment box). lastKey stays old, so the
  // next check after he stops typing redraws.
  if (!force && typingInCard()) return;
  lastKey = key;
  // Keep typing, focus and scroll across the redraw.
  const typed = {};
  dialog.querySelectorAll('textarea[id], input[id]:not([type=checkbox])').forEach((el) => { typed[el.id] = el.value; });
  const focusId = dialog.contains(document.activeElement) ? document.activeElement.id : null;
  const scrollLeft = dialog.querySelector('.cd-left')?.scrollTop ?? 0;
  const scrollRight = dialog.querySelector('.cd-right')?.scrollTop ?? 0;
  const b = boardOfJob(job);
  // A card with a design (for example a facelift card that went straight to the Home design) always shows it.
  const showSite = b?.id === S.meta.builder || job.status !== 'new' || Boolean(job.design?.free);

  dialog.innerHTML = `${coverBand(job)}
    <div class="cd-main">
      <div class="cd-left">
        ${job.archived ? '<p class="notice warn">This card is archived. Use the ... menu to send it back to the board.</p>' : ''}
        ${job.isTemplate ? `<p class="notice">${icon('template', 14)} This card is a template. Use the template button at the bottom of a list to make cards from it.</p>` : ''}
        <div class="cd-title-row">
          <button type="button" class="complete-circle${job.complete ? ' on' : ''}" data-act="complete" aria-pressed="${job.complete}" aria-label="${job.complete ? 'Mark not complete' : 'Mark complete'}" title="${job.complete ? 'Complete' : 'Mark complete'}">${job.complete ? icon('tick', 14) : ''}</button>
          <textarea id="card-title" class="cd-title" rows="1" maxlength="120" aria-label="Card title">${esc(job.brief.businessName)}</textarea>
        </div>
        <div class="add-row">
          <button type="button" data-pick="add">${icon('plus')}Add</button>
          <button type="button" data-pick="checklist">${icon('check')}Checklist</button>
          <button type="button" data-pick="members">${icon('user')}Members</button>
          <button type="button" data-pick="attachment">${icon('clip')}Attachment</button>
        </div>
        ${factsRow(job)}
        ${descriptionBlock(job)}
        ${showSite ? `<section class="cd-section site"><div class="cd-section-head">${icon('board')}<h3>Website</h3></div>${kindRow(job)}${{ shopify: () => `${isShopifyNew(job) ? `${newSiteStart(job)}${designBlock(job)}` : ''}${shopifyBlock(job)}${briefBlock(job)}`, revision: () => `${revisionPanel(job)}${designBlock(job)}${briefBlock(job)}` }[panelFor(job)]?.() ?? `${siteBlock(job)}${designBlock(job)}${briefBlock(job)}`}</section>` : ''}
        ${attachmentsBlock(job)}
        ${checklistsBlock(job)}
        <p class="hint cd-where">In list <strong>${esc(b?.inbox ? 'Inbox' : listById(job.listId)?.title ?? '')}</strong>${b && !b.inbox ? ` on <strong>${esc(b.title)}</strong>` : ''}</p>
      </div>
      <div class="cd-right">${activityColumn(job)}</div>
    </div>`;

  for (const [id, value] of Object.entries(typed)) {
    const el = $(id);
    if (el && id !== 'card-title' && el.value !== value) el.value = value;
  }
  if (focusId === 'card-title') $('card-title').value = typed['card-title'] ?? $('card-title').value;
  // a comment being written keeps its box open across a redraw
  if ($('comment-draft')?.value.trim()) $('comment-draft').closest('.comment-box')?.classList.add('open');
  fitTitle();
  dialog.querySelector('.cd-left').scrollTop = scrollLeft;
  dialog.querySelector('.cd-right').scrollTop = scrollRight;
  if (focusId && $(focusId)) $(focusId).focus({ preventScroll: true });
}

function fitTitle() {
  const t = $('card-title');
  if (!t) return;
  t.style.height = 'auto';
  t.style.height = `${t.scrollHeight}px`;
}

async function loadHistory() {
  if (!openId) return;
  try {
    cardHistory = await api(`/api/notifications?job=${openId}`);
  } catch {
    /* keep the last one */
  }
}

export async function openCardWindow(id, focus = null) {
  if (!byId(id)) await refresh(true);
  if (!byId(id)) return toast('That card no longer exists.', 'alert');
  closePopover();
  openId = id;
  cardHistory = [];
  editingDescription = false;
  descriptionExpanded = false;
  editingComment = null;
  lastKey = '';
  if (!dialog.open) dialog.showModal();
  renderCard(true);
  dialog.querySelector('.cd-left').scrollTop = 0;
  await loadHistory();
  renderCard(true);
  if (focus) {
    const anchor = dialog.querySelector(`[data-pick="${focus}"]`);
    if (anchor) cardPopover(focus, anchor, byId(id));
  }
}

dialog.addEventListener('close', () => {
  openId = null;
  closePopover();
  if (location.hash.includes('card=')) window.history.replaceState(null, '', location.pathname);
});
// A click on the dark area around the window closes it.
dialog.addEventListener('mousedown', (e) => {
  if (e.target === dialog) {
    const box = dialog.getBoundingClientRect();
    const outside = e.clientX < box.left || e.clientX > box.right || e.clientY < box.top || e.clientY > box.bottom;
    if (outside) dialog.close();
  }
});
dialog.addEventListener('cancel', (e) => {
  // Escape closes an open editor or picker before the window itself.
  if (popoverOpen() || editingDescription || editingComment) {
    e.preventDefault();
    if (editingDescription || editingComment) {
      editingDescription = false;
      editingComment = null;
      renderCard(true);
    }
  }
});

function addMenu(anchor, job) {
  openPopover(anchor, {
    title: 'Add to card',
    render(body) {
      body.innerHTML = menuItems([
        { act: 'labels', label: 'Labels', icon: 'tag' },
        { act: 'dates', label: 'Dates', icon: 'clock' },
        { act: 'checklist', label: 'Checklist', icon: 'check' },
        { act: 'members', label: 'Members', icon: 'user' },
        { act: 'attachment', label: 'Attachment', icon: 'clip' },
        { act: 'cover', label: 'Cover', icon: 'image' },
      ]);
      body.addEventListener('click', (e) => {
        const item = e.target.closest('[data-act]');
        if (item) cardPopover(item.dataset.act, anchor, fresh(job));
      });
    },
  });
}

dialog.addEventListener('click', async (event) => {
  const job = byId(openId);
  if (!job) return;
  const pick = event.target.closest('[data-pick]');
  if (pick) {
    if (pick.dataset.pick === 'add') return addMenu(pick, job);
    return cardPopover(pick.dataset.pick, pick, job);
  }
  const fmt = event.target.closest('[data-fmt]');
  if (fmt) {
    const box = fmt.closest('.editor').querySelector('textarea');
    return formatAction(fmt.dataset.fmt, fmt, box);
  }
  const shop = event.target.closest('[data-shop]');
  if (shop) {
    shop.disabled = true;
    try {
      await shopifyAction(shop.dataset.shop, job, dialog, shop);
      await refresh(true);
    } catch (err) {
      toast(err.message, 'alert');
    } finally {
      shop.disabled = false;
    }
    return;
  }
  const site = event.target.closest('[data-site]');
  if (site) {
    site.disabled = true;
    try {
      await siteAction(site.dataset.site, job, dialog);
      await refresh(true);
    } catch (err) {
      toast(err.message, 'alert');
    } finally {
      site.disabled = false;
    }
    return;
  }
  const attMenu = event.target.closest('[data-att-menu]');
  if (attMenu) return attachmentMenu(attMenu, job, job.attachments.find((a) => a.id === attMenu.dataset.attMenu));
  const button = event.target.closest('[data-act]');
  if (!button) return;
  const arg = button.dataset.arg;
  const base = `/api/jobs/${job.id}`;
  switch (button.dataset.act) {
    case 'close':
      return dialog.close();
    case 'watch':
      return act(() => patch(job, { watching: !job.watching }));
    case 'complete':
      return act(() => patch(job, { complete: !job.complete }));
    case 'edit-description':
      editingDescription = true;
      renderCard(true);
      $('description')?.focus();
      return null;
    case 'cancel-description':
      editingDescription = false;
      return renderCard(true);
    case 'save-description':
      return saveDescription(job);
    case 'toggle-description':
      descriptionExpanded = !descriptionExpanded;
      return renderCard(true);
    case 'toggle-details':
      showDetails = !showDetails;
      return renderCard(true);
    case 'hide-done':
      if (hiddenDone.has(arg)) hiddenDone.delete(arg);
      else hiddenDone.add(arg);
      return renderCard(true);
    case 'delete-checklist': {
      const list = job.checklists.find((l) => l.id === arg);
      if (!list || !confirm(`Delete the checklist "${list.title}"?`)) return null;
      return act(() => patch(job, { checklists: job.checklists.filter((l) => l.id !== arg) }));
    }
    case 'delete-item': {
      const [listId, itemId] = arg.split(':');
      const checklists = structuredClone(job.checklists);
      const list = checklists.find((l) => l.id === listId);
      list.items = list.items.filter((i) => i.id !== itemId);
      return act(() => patch(job, { checklists }));
    }
    case 'add-comment': {
      const box = $('comment-draft');
      const text = box.value.trim();
      if (!text) return box.focus();
      box.value = '';
      await act(() => api(`${base}/comments`, { method: 'POST', body: { text, from: 'board' } }));
      await loadHistory();
      return renderCard(true);
    }
    case 'edit-comment':
      editingComment = arg;
      renderCard(true);
      $('comment-edit')?.focus();
      return null;
    case 'cancel-comment':
      editingComment = null;
      return renderCard(true);
    case 'save-comment':
      editingComment = null;
      return act(() => api(`${base}/comments/${arg}`, { method: 'PATCH', body: { text: $('comment-edit').value } }));
    case 'delete-comment':
      if (!confirm('Delete this comment?')) return null;
      return act(() => api(`${base}/comments/${arg}`, { method: 'DELETE' }));
    case 'reply-comment': {
      const comment = job.comments.find((x) => x.id === arg);
      const box = $('comment-draft');
      if (!comment || !box) return null;
      const quoted = comment.text.split('\n').slice(0, 3).map((l) => `> ${l}`).join('\n');
      box.value = `${quoted}\n\n`;
      box.closest('.comment-box').classList.add('open');
      box.focus();
      box.setSelectionRange(box.value.length, box.value.length);
      box.dispatchEvent(new Event('input', { bubbles: true }));
      return null;
    }
    case 'link-attach': {
      const comment = job.comments.find((x) => x.id === arg);
      const urls = [...new Set(comment?.text.match(/https?:\/\/[^\s<>)\]]+/g) ?? [])];
      const fresh = urls.filter((u) => !job.attachments.some((a) => a.url === u));
      if (!fresh.length) return toast('That link is already attached.');
      for (const url of fresh) await act(() => api(`${base}/attachments`, { method: 'POST', body: { url } }));
      return toast(`${plural(fresh.length, 'link')} attached.`);
    }
    case 'react':
    case 'react-menu': {
      if (button.dataset.act === 'react') {
        const [cid, emoji] = arg.split('|');
        return act(() => api(`${base}/comments/${cid}`, { method: 'PATCH', body: { react: emoji } }));
      }
      return openPopover(button, {
        title: 'Reactions',
        width: 260,
        render(body, pop) {
          body.innerHTML = `<div class="emoji-row">${['👍', '❤️', '🎉', '😄', '👀', '✅'].map((e) => `<button type="button" data-emoji="${e}" aria-label="${e}">${e}</button>`).join('')}</div>`;
          body.addEventListener('click', (e) => {
            const pick = e.target.closest('[data-emoji]');
            if (!pick) return;
            pop.close();
            act(() => api(`${base}/comments/${arg}`, { method: 'PATCH', body: { react: pick.dataset.emoji } }));
          });
        },
      });
    }
    case 'use-comment': {
      const comment = job.comments.find((c) => c.id === arg);
      const box = $('site-feedback');
      if (!comment || !box) return null;
      box.value = box.value.trim() ? `${box.value.trim()}\n${comment.text}` : comment.text;
      box.focus();
      return null;
    }
    default:
      return null;
  }
});

async function saveDescription(job) {
  const value = $('description').value;
  editingDescription = false;
  await act(() => patch(job, { description: value }));
}

function attachmentMenu(anchor, job, att) {
  openPopover(anchor, {
    title: att.name,
    render(body, pop) {
      const isImage = att.kind === 'file' && /^image\//.test(att.type);
      body.innerHTML = menuItems([
        ...(att.kind === 'file' ? [{ act: 'download', label: 'Download', icon: 'download' }] : [{ act: 'open', label: 'Open link', icon: 'link' }]),
        { act: 'rename', label: 'Edit name', icon: 'pencil' },
        ...(isImage ? [job.cover?.attachmentId === att.id ? { act: 'uncover', label: 'Remove cover', icon: 'image' } : { act: 'cover', label: 'Make cover', icon: 'image' }] : []),
        '-',
        { act: 'delete', label: 'Delete', icon: 'trash', danger: true },
      ]);
      body.addEventListener('click', async (e) => {
        const item = e.target.closest('[data-act]');
        if (!item) return;
        const a = item.dataset.act;
        if (a === 'download') window.open(attachmentUrl(job.id, att.id, true), '_blank');
        if (a === 'open') window.open(att.url, '_blank', 'noopener');
        if (a === 'rename') {
          return pop.push('Edit attachment', (sub) => {
            sub.innerHTML = `<form class="pop-body"><label class="field">Name<input id="att-name" value="${esc(att.name)}" maxlength="200"></label><button type="submit" class="primary">Update</button></form>`;
            sub.querySelector('form').addEventListener('submit', async (ev) => {
              ev.preventDefault();
              pop.close();
              await act(() => api(`/api/jobs/${job.id}/attachments/${att.id}`, { method: 'PATCH', body: { name: $('att-name').value } }));
            });
          });
        }
        pop.close();
        if (a === 'cover') await act(() => patch(job, { cover: { attachmentId: att.id } }));
        if (a === 'uncover') await act(() => patch(job, { cover: null }));
        if (a === 'delete') {
          if (!confirm(`Delete the attachment "${att.name}"?`)) return null;
          await act(() => api(`/api/jobs/${job.id}/attachments/${att.id}`, { method: 'DELETE' }));
        }
        return null;
      });
    },
  });
}

dialog.addEventListener('change', async (event) => {
  const job = byId(openId);
  if (!job) return;
  const shopSet = event.target.closest('[data-shop-set]');
  if (shopSet) {
    try { await shopifyAction('set', job, dialog, shopSet); await refresh(true); } catch (err) { toast(err.message, 'alert'); }
    return;
  }
  // The card's kind decides its panel; this only corrects a wrong guess (owner, 28 Nov 2026).
  const kindSet = event.target.closest('[data-kind-set]');
  if (kindSet) {
    try { await api(`/api/jobs/${job.id}`, { method: 'PATCH', body: { kind: kindSet.value } }); await refresh(true); } catch (err) { toast(err.message, 'alert'); }
    return;
  }
  const box = event.target.closest('[data-item]');
  if (!box) return;
  const checklists = structuredClone(job.checklists);
  checklists.find((l) => l.id === box.dataset.list).items.find((i) => i.id === box.dataset.item).done = box.checked;
  await act(() => patch(job, { checklists }));
});

dialog.addEventListener('submit', async (event) => {
  event.preventDefault();
  const job = byId(openId);
  const form = event.target.closest('[data-add-item]');
  if (!job || !form) return;
  const input = form.querySelector('input');
  const text = input.value.trim();
  if (!text) return;
  const id = input.id;
  input.value = '';
  const checklists = structuredClone(job.checklists);
  checklists.find((l) => l.id === form.dataset.addItem).items.push({ text, done: false });
  await act(() => patch(job, { checklists }));
  // Stay in the box, so a list of items can be typed one after another.
  $(id)?.focus();
});

dialog.addEventListener('keydown', (event) => {
  const t = event.target;
  const ctrlEnter = event.key === 'Enter' && (event.ctrlKey || event.metaKey);
  if (t.closest?.('.editor') && (event.ctrlKey || event.metaKey) && ['b', 'i'].includes(event.key.toLowerCase())) {
    event.preventDefault();
    wrap(t, event.key.toLowerCase() === 'b' ? '**' : '*');
    return;
  }
  if (t.id === 'card-title' && event.key === 'Enter') {
    event.preventDefault();
    t.blur();
  } else if (t.id === 'comment-draft' && ctrlEnter) {
    event.preventDefault();
    dialog.querySelector('[data-act="add-comment"]').click();
  } else if (t.id === 'description' && ctrlEnter) {
    event.preventDefault();
    saveDescription(byId(openId));
  } else if (t.id === 'comment-edit' && ctrlEnter) {
    event.preventDefault();
    dialog.querySelector('[data-act="save-comment"]').click();
  }
});
dialog.addEventListener('input', (event) => {
  if (event.target.id === 'card-title') fitTitle();
  if (event.target.id === 'comment-draft') {
    event.target.style.height = 'auto';
    event.target.style.height = `${Math.min(event.target.scrollHeight, 240)}px`;
  }
});
dialog.addEventListener('focusin', (event) => {
  if (event.target.closest?.('.comment-box')) event.target.closest('.comment-box').classList.add('open');
});
dialog.addEventListener('focusout', async (event) => {
  if (event.target.id === 'comment-draft' && !event.target.value.trim()) {
    const boxEl = event.target.closest('.comment-box');
    // Stay open while focus moves to the toolbar or a formatting menu.
    setTimeout(() => {
      if (!boxEl?.contains(document.activeElement) && !popoverOpen() && !$('comment-draft')?.value.trim()) boxEl?.classList.remove('open');
    }, 200);
  }
  if (event.target.id !== 'card-title') return;
  const job = byId(openId);
  const title = event.target.value.replace(/\s+/g, ' ').trim();
  if (!job || !title || title === job.brief.businessName) {
    if (job && !title) event.target.value = job.brief.businessName;
    return;
  }
  await act(() => patch(job, { title }));
});
// Files dropped anywhere on the card window are attached to it.
dialog.addEventListener('dragover', (event) => {
  if ([...(event.dataTransfer?.types ?? [])].includes('Files')) {
    event.preventDefault();
    dialog.classList.add('file-over');
  }
});
dialog.addEventListener('dragleave', (event) => {
  if (event.target === dialog) dialog.classList.remove('file-over');
});
dialog.addEventListener('drop', async (event) => {
  if (!event.dataTransfer?.files?.length) return;
  event.preventDefault();
  dialog.classList.remove('file-over');
  await uploadFiles(byId(openId), [...event.dataTransfer.files]);
});

export function init() {
  setCardOpener(openCardWindow);
  onLoad(loadHistory);
  onRender(renderCard);
}

