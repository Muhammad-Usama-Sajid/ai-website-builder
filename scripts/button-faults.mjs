// Button look check for a page open in a Playwright tab (used by scripts/free-design-build.mjs, DEFAULT since
// 30 Nov 2026). Moms On Duty Home v2: a button's words broke onto 2 lines in a narrow grid column ("SEE OPEN / DATES"),
// and after nowrap the same button stuck out past the page's content edge. Neither makes the page scroll sideways, so
// the side-scroll check said nothing; only looking at the picture found it. Returns ['WRAPS a.btn "See open dates"',
// 'OUTSIDE a.btn "..." by 54px', ...] (empty = fine).
export async function buttonFaults(page) {
  return page.evaluate(() => {
    const out = [];
    const name = (el) => `${el.tagName.toLowerCase()}.${String(el.className).split(' ')[0]} "${el.textContent.trim().replace(/\s+/g, ' ').slice(0, 30)}"`;
    for (const el of document.querySelectorAll('.btn, button, [class*="button"]')) {
      const r = el.getBoundingClientRect();
      if (!r.width || !el.textContent.trim()) continue;
      // lines of text inside the button: distinct line tops of its text
      const range = document.createRange();
      range.selectNodeContents(el);
      const tops = new Set([...range.getClientRects()].filter((x) => x.width > 1).map((x) => Math.round(x.top)));
      if (tops.size > 1) out.push(`WRAPS ${name(el)}`);
      // the button must stay inside the content box of its page container (.wrap or the section)
      const box = el.closest('.wrap') || el.closest('section');
      if (box) {
        const b = box.getBoundingClientRect();
        const pr = parseFloat(getComputedStyle(box).paddingRight) || 0;
        const over = Math.round(r.right - (b.right - pr));
        if (over > 1) out.push(`OUTSIDE ${name(el)} by ${over}px`);
      }
    }
    return out;
  });
}
