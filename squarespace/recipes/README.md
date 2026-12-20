# Recipes: fixed commands for jobs that were solved once by hand

Owner, 29 Nov 2026: less AI use, same quality. A recipe is ONE command for a job a helper once solved by hand, so
the next session runs the command instead of finding the method again.

Every recipe that writes does: read -> backup -> change ONLY the named values -> save -> read back -> compare.
Any difference that was not asked for = the backup is put back. `--dry` shows the difference and writes nothing.
Writes need `SQSP_SITE_URL` = the same site (no site is written by accident) and no open editor tab of that site.
All recipes use the shared browser (http://127.0.0.1:9555, one tab, closed at the end) and the shared save queue.
Run them from the tool folder. Always run `--dry` first.

| Recipe | What it does | First done by hand |
|---|---|---|
| `menu-colours.mjs` | Colours of the OPEN phone menu (4 menu-overlay keys of one colour theme). Finds the theme by itself from the live page. | Northwind, 29 Nov (data/revisions/northwind/2026-11-29-trello/REV-29NOV.md) |
| `template-tweak.mjs` | Reads or sets ONE template tweak (older Site Styles values, e.g. the phone logo size); restores a backup. | Northwind, 29 Nov (REV-29NOV-LOGO.md) |
| `carousel-autoplay.mjs` | A List section carousel slides by itself every N s (pauses on hover, touch, keyboard focus, hidden tab; nothing with reduced motion; invisible block). Prints the quick.mjs job. | Umbrella Temple About, 29 Nov (data/revisions/oakhillstudio/REV-29NOV-EVENING.md) |
| `code-blocks.mjs` | Overlay gradient, eased fade, play icon and pop-up video code blocks, each with the EDITOR fix built in. | WRK HRD, 29 Nov (data/clients/mz2a1a7546c9/pages/owner-look-29nov/LOG.md Round 2) |
| `common.mjs` | Shared small parts (command words, grid lines, quick.mjs job). | - |

## menu-colours.mjs

```
SQSP_SITE_URL=https://cedar-lantern-p8f2.squarespace.com node squarespace/recipes/menu-colours.mjs https://cedar-lantern-p8f2.squarespace.com --background black --links white --buttons safeLightAccent --button-text safeInverseLightAccent --dry
```
Options: `--background`, `--links`, `--buttons`, `--button-text` (palette names: white, lightAccent, accent, darkAccent,
black, safeLightAccent, safeDarkAccent, safeInverseAccent, safeInverseLightAccent, safeInverseDarkAccent), `--theme`
(only when the home page cannot be read), `--no-measure`, `--dry`. Theme: the menu's own theme on the live page, else
the site's default theme (NOT the header's theme: on Northwind the header says "black" but the open menu shows the
default "light-bold"). Then the rule is CHECKED: one own tab opens the home page at 390, presses the menu button and
reads the open menu's 4 colours; the chosen theme must be among the themes with those colours (one other match = that
one; none or several = stop, nothing sent). `--no-measure` skips the check. It prints the undo command. Then look at the open phone menu at 390 / 375 / 360.

## template-tweak.mjs

```
node squarespace/recipes/template-tweak.mjs https://cedar-lantern-p8f2.squarespace.com get logo
SQSP_SITE_URL=https://cedar-lantern-p8f2.squarespace.com node squarespace/recipes/template-tweak.mjs https://cedar-lantern-p8f2.squarespace.com set header-mobile-logo-max-height 54px --expect 77px --dry
SQSP_SITE_URL=<site> node squarespace/recipes/template-tweak.mjs <site> restore data/copies/site-backups/<host>/tweaks-<time>.json --dry
```
`set` changes exactly one value (a unit is kept: `54` -> `54px`; another unit is refused); `--expect` stops when the
value is not the one seen before. The backup goes to data/copies/site-backups/<host>/tweaks-*.json; the undo command
is printed. Known tweaks: `header-mobile-logo-max-height` (phone logo), `header-logo-height` (desktop logo).

## carousel-autoplay.mjs

```
node squarespace/recipes/carousel-autoplay.mjs job https://oakhillstudio.squarespace.com about 6b0aec5ee71d60cdb225cf6c --seconds 5 --out data/revisions/<site>/<folder>/about-autoplay.job.json
node squarespace/quick.mjs https://oakhillstudio.squarespace.com run data/revisions/<site>/<folder>/about-autoplay.job.json
```
It reads the live page document (read only; or `--doc <file>`), puts ONE script-only code block into the grid section
right above the List section (else right below) in an empty cell of rows already used (`--d` / `--m` to choose the
place), and refuses when the carousel already slides by itself. Then the normal quick.mjs way: try, `--write` once,
`check <page> --shots`, and watch the carousel move. `html <listSectionId>` prints only the block's code.

## code-blocks.mjs

```
node squarespace/recipes/code-blocks.mjs fade hero-scrim --color #0A0A0B --dir 90deg --until 60 --phone "linear-gradient(180deg,rgba(10,10,11,0) 40%,#0A0A0B 100%)"
node squarespace/recipes/code-blocks.mjs play home-play --size 84
node squarespace/recipes/code-blocks.mjs video --video https://assets.mixkit.co/.../100543-video-720.mp4 --label "John N.'s story" --out video.html
```
In a make script: `import { overlayGradient, easedFade, playIcon, popupVideo, withEditorFix, codeBlockChange } from
'../squarespace/recipes/code-blocks.mjs'`. `withEditorFix(html, cls)` adds the fix to an old overlay block;
`codeBlockChange(id, html)` is the layout-changes entry that replaces an existing code block's html. The editor fix
(`.sqs-block-content:has(.X),.sqs-block-content *:has(.X){position:static!important}`) keeps overlays full size in
the Squarespace EDITOR (knowledge/patterns/INDEX.md).

Tests: `test/recipes-*.test.js` (no browser, no site: fake answers).

## native-component-css.mjs

```
node squarespace/recipes/native-component-css.mjs <clientId> <page> --path <built page urlId> [--only form,accordion,list,gallery,labels] [--label-role monospace|p3]
sh squarespace/quick-queue.sh <site> data/clients/<id>/build/native-components/native-components-job.json
node squarespace/recipes/native-component-css.mjs check <site> <page urlId> [--shots <dir>] [--width 390]
```
Squarespace's own form / accordion / list section / gallery and the small-label text style get the design's look from
ONE site-wide Custom CSS part each (owner rule feedback-native-sections-css, 2 Dec 2026). Only the components the
design has get a part. The job REPLACES parts of the same headings. A component added later gets the look by itself.
Test: `test/native-component-css.test.js`.
