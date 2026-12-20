// Is the owner typing in the open card? (pure: an element-like object and the card dialog)
// 30 Nov 2026 (Moms On Duty): never redraw under his fingers. 14 Dec 2026 (owner: "most of the time I don't get any
// answer"): after he SENT a comment the cursor stayed in the EMPTY comment box, so the card counted as "typing" and was
// never redrawn: the answer was saved but did not show until he clicked elsewhere or reloaded. An EMPTY field is not
// typing (the redraw keeps focus and scroll anyway).
export function isTyping(el, root) {
  if (!el || !root?.contains?.(el)) return false;
  const field = el.tagName === 'TEXTAREA' || (el.tagName === 'INPUT' && !/^(checkbox|radio|button|submit|date|time)$/.test(el.type));
  return field && String(el.value ?? '').trim() !== '';
}
