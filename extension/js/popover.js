// One small floating panel at a time, anchored to the button that opened it.
// Used for menus and pickers (labels, dates, move, list actions...).
import { $, esc, icon } from './core.js';

let current = null;

/**
 * Open a popover next to `anchor`.
 *  title   heading text
 *  render  (body, pop) => void   fills the body; pop.rerender() redraws, pop.push(title, render) opens a sub-view
 *  width   in px (default 304)
 *  onClose called once when it closes
 * Returns the popover handle. Opening another popover closes this one.
 */
export function openPopover(anchor, { title, render, width = 304, onClose = null, className = '' }) {
  closePopover();
  const el = document.createElement('div');
  el.className = `popover ${className}`;
  el.setAttribute('role', 'dialog');
  el.setAttribute('aria-label', title);
  el.style.width = `${width}px`;
  // An open dialog makes everything outside it inert, so the popover goes inside it,
  // and into the top layer so it shows above the dialog's own content.
  const host = [...document.querySelectorAll('dialog[open]')].at(-1) ?? $('popover-root');
  host.append(el);
  el.setAttribute('popover', 'manual');
  el.showPopover?.();
  const stack = [{ title, render }];
  const pop = {
    el,
    anchor,
    close: closePopover,
    rerender() {
      const view = stack.at(-1);
      const focused = el.contains(document.activeElement) ? document.activeElement.id : null;
      el.innerHTML = `<header class="pop-head">
        ${stack.length > 1 ? `<button type="button" class="icon-btn" data-pop-back aria-label="Back">${icon('left')}</button>` : '<span></span>'}
        <h2>${esc(view.title)}</h2>
        <button type="button" class="icon-btn" data-pop-close aria-label="Close">${icon('close')}</button>
      </header><div class="pop-body"></div>`;
      view.render(el.querySelector('.pop-body'), pop);
      position();
      if (focused && document.getElementById(focused)) document.getElementById(focused).focus();
    },
    push(subTitle, subRender) {
      stack.push({ title: subTitle, render: subRender });
      pop.rerender();
      el.querySelector('.pop-body input, .pop-body button, .pop-body select')?.focus();
    },
    onClose,
  };
  function position() {
    const box = anchor.getBoundingClientRect();
    const w = el.offsetWidth;
    const h = el.offsetHeight;
    let left = Math.min(box.left, window.innerWidth - w - 8);
    let top = box.bottom + 6;
    if (top + h > window.innerHeight - 8) top = Math.max(8, box.top - h - 6);
    if (top + h > window.innerHeight - 8) top = Math.max(8, window.innerHeight - h - 8);
    el.style.left = `${Math.max(8, left)}px`;
    el.style.top = `${top}px`;
  }
  el.addEventListener('click', (event) => {
    if (event.target.closest('[data-pop-close]')) closePopover();
    else if (event.target.closest('[data-pop-back]')) {
      stack.pop();
      pop.rerender();
    }
  });
  current = pop;
  pop.rerender();
  // Put the cursor in the first field, or on the first button, so it works from the keyboard.
  (el.querySelector('.pop-body input:not([type=checkbox]):not([type=radio]), .pop-body textarea') ?? el.querySelector('.pop-body button'))?.focus();
  return pop;
}

export function closePopover() {
  if (!current) return;
  const pop = current;
  current = null;
  pop.el.remove();
  pop.onClose?.();
  if (document.body.contains(pop.anchor)) pop.anchor.focus({ preventScroll: true });
}

export const popoverOpen = () => Boolean(current);
export const currentPopover = () => current;

// Close on a click outside (read from the click's original path, since clicks can re-render the anchor),
// or on Escape.
document.addEventListener('mousedown', (event) => {
  if (!current) return;
  const path = event.composedPath();
  if (path.includes(current.el) || path.includes(current.anchor)) return;
  closePopover();
});
document.addEventListener('keydown', (event) => {
  if (event.key === 'Escape' && current) {
    event.preventDefault();
    event.stopPropagation();
    closePopover();
  }
}, true);
window.addEventListener('resize', () => closePopover());

/** A list of menu buttons: [{ act, label, icon, danger, disabled, hint }]. Returns HTML. */
export function menuItems(items) {
  return `<div class="pop-menu">${items
    .map((item) =>
      item === '-'
        ? '<hr>'
        : item.heading
          ? `<p class="pop-sub">${esc(item.heading)}</p>`
          : `<button type="button" class="pop-item${item.danger ? ' danger' : ''}" data-act="${esc(item.act)}"${item.disabled ? ' disabled' : ''}${item.arg ? ` data-arg="${esc(item.arg)}"` : ''}>
          ${item.icon ? icon(item.icon) : ''}<span>${esc(item.label)}</span>${item.hint ? `<kbd>${esc(item.hint)}</kbd>` : ''}</button>`,
    )
    .join('')}</div>`;
}
