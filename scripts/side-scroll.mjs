// Side-scroll check for a page open in a Playwright tab (used by scripts/free-design-build.mjs).
// DEFAULT since 29 Nov 2026 (Kestrel Shop page): compare with the SCREEN width we set, never with innerWidth. On a
// phone tab (isMobile) innerWidth grows with content that is too wide, so "scrollWidth - innerWidth" stayed 0 while
// the page was 509 px wide at 390. Returns { over, wide: ['tag.class', ...] } (over > 0 = the page scrolls sideways).
export async function sideScroll(page, width) {
  return page.evaluate((w) => {
    const over = document.documentElement.scrollWidth - w;
    const wide = [];
    if (over > 0) {
      for (const el of document.querySelectorAll('body *')) {
        const x = el.getBoundingClientRect();
        if (x.right > w + 1 && x.width > 0) wide.push(`${el.tagName.toLowerCase()}.${el.className}`.slice(0, 50));
      }
    }
    return { over, wide: wide.slice(0, 3) };
  }, width);
}
