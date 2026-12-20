# SAMPLE inbox for `node scripts/auto-work.mjs --dry --inbox test/fixtures/auto-work-sample-inbox.md` (tool fix phase 7).
# Not the real inbox. Pages zz-sample-* have no finish reports, so the plan does not depend on live page data.

- [ ] 2026-12-03T01:00 PAGE BUILD: "Harbor Health" (card mz9c1e90d286) page zz-sample-a -> build ONLY this page (times UTC)
- [x] 2026-12-03T00:00 PAGE BUILD: "Harbor Health" (card mz9c1e90d286) page zz-sample-b -> build ONLY this page (times UTC)
- [ ] 2026-12-03T01:00 PAGE REVIEW: "Harbor Health" (card mz9c1e90d286) page zz-sample-b -> SEPARATE REVIEW with review-page.mjs (times UTC)
- [ ] 2026-12-03T01:00 PAGE REVIEW: "Harbor Health" (card mz9c1e90d286) page zz-sample-a -> SEPARATE REVIEW with review-page.mjs (times UTC)
- [ ] 2026-12-03T01:00 PAGE BUILD: "Harbor Health" (card mz9c1e90d286) page zz-sample-c (round 7) -> fix the review faults (times UTC)
- [ ] 2026-12-03T01:05 SITE END: "Harbor Health" (card mz9c1e90d286) -> after the page lines of this card are done: header, footer, publish, deliver-site.mjs (our card to Review) (times UTC)
- [ ] 2026-12-01T09:00 FINISH BLOOM (card mz1bbc4de199) -> all pages
- [ ] 2026-11-30T22:08 BUILD: "Cobalt & Co" (card mz9bcf1e1557) -> 8 approved pages (times UTC)
- [ ] 2026-12-03T02:00 NEW REVISION: "Sample client" -> our card mx9sample0001 (https://trello.com/c/zzzzzzzz) (times UTC)
- [ ] 2026-12-03T02:10 RE-CHECK: "Harbor Health" (card mz9c1e90d286) -> run finish-page.mjs check on every page, report the counts (times UTC)
- [ ] 2026-12-03T02:20 OWNER REQUEST: "what is the status of Wellness?" -> our card mzfa1c379d36 (times UTC)
