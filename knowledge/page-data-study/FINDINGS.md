# Page-data study: how Fluid Engine stores everything, and how to write it (26 Nov 2026)

Read-only study (no writes to any site). Sources: GET of 6 built page documents (302 blocks), rendered pages, site style/colour/font/header-footer/form endpoints, one library image, the blank-section template; and 223 of the editor's own JS bundles (public CDN), read only.
Each finding is **CERTAIN** (seen in the data or read in the editor code) or **GUESS** (to prove on a test copy). Short version for text/button/line/shape/code: `FIRST-STEPS.md`. Raw samples: `samples/`. General rule: never take one site's values as the rule.

## 1. The page document (CERTAIN)
- `GET /api/pages/by-collection-id/<collectionId>` returns `{regions:[{id, type:"USER_PRIMARY", sections:[…], ownerId:<collectionId>, …}]}`.
- The editor saves the whole page with `PUT` to the same address (`saveBySourceAndId(src,id,Object.assign(omit(page,"regionIds"),{regions}))`). The editor's alt-text routine also does GET, change, PUT.
- One-section save also exists: `PUT /api/page-sections/<sectionId>/collection/<collectionId>` (GUESS for Fluid Engine sections).
- The editor keeps `blocksMap` + `gridContentIds` in memory; it saves `gridContents[]`.
- The editor checks "multitab save conflicts": an editor tab left open on a page can later save its old copy. **Rule: no editor tab open on a page while the tool writes its document.**

## 2. Blocks
Entry shape and examples: FIRST-STEPS.md sections 0 and (a).

| kind | content fields | style fields |
|---|---|---|
| html | `html` = `source`, `engine:"wysiwyg"`, `textAttributes:[]` | `containerStyles` (background, padding, stroke, radius, blur) |
| button | `buttonText`, `buttonLink`, `newWindow` | `buttonSize`: small = tertiary, medium = primary, large = secondary (`#/buttonSize`, `useDeprecatedButtonSizeValues:true`); `containerStyles.stretchedToFill` (Fit false / Fill true); `buttonAlignment` |
| horizontalrule | none | none (theme or CSS) |
| shape | `shape` (seen: `rectangle`) | `backgroundColor`, `borderRadii`, `containerStyles.stroke {style none/solid/dashed, thickness, color, dashLength, gapLength, linecap}`, `dropShadow` + `showDropShadow`, blur |
| code | `html` = `wysiwyg.source`, `wysiwyg {engine:"code", isSource:false, mode:"htmlmixed"}` | none |
| imageFluid | `imageId`, `altText`, `filename`, `imageLink`, `linkTo`, `newwindow`, `lightbox`, `lightboxTheme` | Fit/Fill/Shape, `imageMask`, `imagePosition`, `borderRadii`, `imageOverlay`, `imageEffect` |
| form | `formId` | `buttonVariant`, `buttonAlignment`, `containerStyles`, `useLightbox`, `submission*` |

- Colour values (CERTAIN enum): `THEME_COLOR`; `SITE_PALETTE_COLOR` + `colorName` (white, lightAccent, accent, darkAccent, black); `CUSTOM_COLOR` (its fields not seen yet, GUESS: make one in the editor on the test copy and read it).
- Image Fit/Fill/Shape (CERTAIN, form schema): Fit = `css_styles`, `stretch:false`; Fill = `css_styles`, `stretch:true`; Shape = `imageCropType:"mask"` + `imageMask`. `imageMask` is ignored unless the type is `mask` (why every image shows `circle` and still renders as a rectangle).
- Block ids and text markup: FIRST-STEPS.md (b), (c). Highlight (`textAttributes` + `sqsrte-text-highlight`) and scaled text (`sqsrte-scaled-text-container`) not seen saved (GUESS).

## 3. Sections
### 3.1 Fields (CERTAIN, 31 sections)
- `id` (24 hex), `sectionName:"FLUID_ENGINE"`, `sourceType:"blank"` (or `"section"` + `sourceSectionId`), `parentSectionId`, `regionId`, `isCloneable`.
- `backgroundImageId` only when the section has a photo (a library item id).
- `styles`: `sectionTheme`, `backgroundMode:"image"`, `imageOverlayOpacity` 0-1, `sectionHeight`, `customSectionHeight`, `backgroundWidth`, `contentWidth`, `customContentWidth`, alignments, `sectionAnimation`. Also `video`, `backgroundMediaEffect`, `divider`, `childrenEstimatedLayouts:[]`.
- `fluidEngineContext`: `{id, gridContents, gridSettings:{rowGap, columnGap (px), rowStretch, breakpointSettings:{desktop:{rows, columns:24, rowSize 2vw}, mobile:{rows, columns:8, rowSize 6vw}}}}`.
- Theme names: white, white-bold, light, light-bold, dark, dark-bold, black, black-bold, bright, bright-inverse.
### 3.2 Background picture (GUESS, high confidence)
Set `backgroundImageId` (library item id), `styles.backgroundMode:"image"`, overlay via `imageOverlayOpacity`. The editor sets `backgroundMode` IMAGE whenever `backgroundImageId` is set.
### 3.3 A new section (CERTAIN about the calls, untested)
Section ids are issued by the server. Two calls: `GET /api/catalog-preview/blankFluidEngineSection` -> `{websiteId, sectionId, html}`; `POST /api/content/add/fluidEngineSection?sectionId=<id>&sectionDefinitionName=fluidEngineSection` (empty body) returns the section; the editor inserts it after `afterSectionId` and saves the page. Others: copy `POST /api/content/copy/section?sourceWebsiteId&sourceCollectionId&sourceSectionId`; duplicate `POST /api/content/copy/section-clone`; saved sections `/api/reusable-sections`. GUESS: whether a page PUT accepts client-made section ids.

## 4. Images
### 4.1 A picture already in the library (CERTAIN)
`imageId` = library item id. `GET /api/content-items/<id>`: `recordType:2`, `filename`, `systemDataId`, `assetUrl`, `mediaFocalPoint {x,y,source}`, `originalSize`, `colorData`. Swapping a picture = changing `imageId` (GUESS, very likely).
### 4.2 Uploading a new file (CERTAIN calls from code, untested)
1. Authorise: `https://media-api.squarespace.com/user/authorize`.
2. `POST https://media-api.squarespace.com/uploads/image` (multipart `image`; headers `X-Library-Id:<websiteId>`, `X-Sqsp-Source:web upload`, `X-Sqsp-Retainmetadata`; with credentials) starts a job; success gives `{uploadToken, libraryId, assetId}`.
3. Library item: `POST` form-urlencoded `{assetId, libraryId, recordType, collectionId?, index?, replaceItemId?, publicAsset?, assetUsageType?}` to one of `/api/uploads/images/asset-reference`, `/api/commondata/SaveMedia/asset-reference`, `/api/galleries/{id}/images/asset-reference`, `/api/uploads/tweak-backgrounds/asset-reference`. `data.media[0].id` = the block's `imageId`.
Not found yet: the job-status address; which asset-reference address the image block uses (GUESS: SaveMedia with the page's collection id). Until proven: upload with the editor, reuse the ids.
### 4.3 Focal point and alt text (CERTAIN)
Focal point is on the library item (focal-points.mjs already writes it: PUT without `pushedServices`, `pendingPushedServices`, `internalContentNode`; the editor also drops `author`, `jobId`). Alt text: block `altText` plus `POST /api/commondata/SaveItemField` (`itemId`, `field=altText`, `value`).

## 5. Site styles (CERTAIN: GET to read; the editor saves with a PUT of the whole object)
- Buttons/theme: `/api/website-styles` (`themeId`, `themePack`, `packs`: primary/secondary/tertiary options). Catalogue: `/api/website-styles/config`.
- Fonts: `/api/website-fonts` (`masterFonts` heading/body/meta, `masterSizes` h1-h4/large/normal/small/meta, `fontMappings`: 125 roles).
- Colours: `/api/website-colors` (`palette` HSL, `colorThemes`: 10 themes ~600 mappings each). Presets: `/api/website-colors/presets`.
- Custom CSS: read `templateInstallation.customCss` in `GET /api/context/website`; save `POST /api/template/SetTemplateCustomCss` form `css=<text>` (GUESS: needs the crumb).
- Old tweaks: `templateInstallation.templateTweaks` in `/api/context/website`.
Site-wide: back up first and change last ("Live site: styles last").

## 6. Forms (CERTAIN from the editor code; explains the HTTP 500)
- Read: `GET /api/rest/forms/<id>`.
- Save: `PUT /api/rest/forms/<id>` with a WRAPPER: `{form:{…without backendStorageObject, parsedFields (objects), fields (JSON strings), removedConnectedBackends, submissionMessage as JSON string; minus mailingListEnabled, hasSmsConsentEnabled, mailingList, renderFileFieldCaptchaConfirmModal}, backendConnectionConfigs (CONNECTED=1/PENDING=3 backends), removedBackends (types not connected)}`.
- Backend types GOOGLE=1, MAILCHIMP=2, EMAIL=3, SITE_USER=4, ZAPIER=5, CAMPAIGNS=6, WEBHOOK=7; states CONNECTED=1, DISCONNECTED=2, PENDING=3. Email config `{_type:"emailConnect", connectionState:1, email:<backendId>, backendType:3}`.
- The editor removes `_isFirstEmailField`, `_isFirstPhoneField` before saving; a name field gets `customConstraints`.
- Other calls: create `POST /api/rest/forms`; copy `POST /api/rest/forms/copy/<id>`; delete `DELETE /api/rest/forms/<id>`; list `GET /api/rest/forms?formType=`.
- form-fields.mjs now uses this wrapper (proven on two real forms, 26 Nov 2026).

## 7. Header and footer (CERTAIN address)
`GET /api/site-header-footer` -> `{header, footer:{sections:[…]}}`; the editor saves `PUT {header, footer}` or `{header}`. Header: layout, button (`action {href, buttonText, newWindow}`, `showButton`, `buttonVariant`), `headerStyle`, solid/gradient with palette colours, border, shadow, blur, opacity, mobile layout, cart/social/language. A Fluid Engine footer = `footer.sections` in page-section format. Logo/title: `logoImageId`, `siteTitle` on the website.

## 8. Test plan on a TEST COPY (ordered by time saved)
Each step: one writer on the site, save lock, no editor tab on that page; backup, write, read back (sorted keys), look at 1440 and 390, restore; the editor method takes over on any problem.
1. Add text/button/line/shape/code blocks (FIRST-STEPS.md (d)). **DONE 26 Nov 01:00 on a test copy: 8 blocks added, 6 text edits, read back.** Still to confirm: the editor can edit them and an editor Save keeps them.
2. Text edits: `html` + `source`, palette colour spans, `sqsrte-large/small`, links. (Proven with step 1.)
3. Block styles: shape fill (palette, then custom), radius, stroke; text `containerStyles`; button Fit/Fill and alignment.
4. Library images: swap `imageId`; Fit/Fill/Shape; `altText` + SaveItemField; focal point (already proven).
5. Section settings: theme, height, gaps (already primary, settings-data.js); then `backgroundImageId` + `backgroundMode` + overlay.
6. New section via `/api/content/add/fluidEngineSection`; separately test client-made ids.
7. Image upload: one small file; record the job and asset-reference answers.
8. Forms: DONE (wrapper PUT).
9. Site styles: no-op PUT of each object first, then one small change on a site that is not live, then restore. Custom CSS only after a no-op test.
10. Header and footer: no-op PUT first, then one option.

## 9. Open questions
- Custom colour fields; shape names other than `rectangle`.
- Upload job-status address; which asset-reference address the image block uses.
- Whether a page PUT accepts client-made section ids; whether `content/add` leaves orphans.
- How scaled text and highlight look when saved.

## 10. Header border (CERTAIN, proven 27 Nov 2026 on a live site)
`GET /api/site-header-footer` -> `header.borderOptions = { enabled, position, thickness {unit,value}, color }`.
`position: "bottom"` = a line under the header only (the page then renders `border-width: 0px 0px 1px 0px`);
`"allSides"` = all four sides. Colour: `{ type: "CUSTOM_COLOR", customColor: { hslaValue: { hue, saturation 0-1,
lightness 0-1, alpha 0-1 }, userFormat: "rgb" } }`. Set it with
`node squarespace/header-footer-data.mjs header <site> --patch '{"borderOptions":{...}}'` (backup + read back).

## 11. Block animations, e.g. zoom on hover (CERTAIN, set by the owner in the editor and copied, 27 Nov 2026)
Native Squarespace block Animation = `value.animations` (array) on any block. Hover zoom (owner's setting, Umbrella Home
s4 photos): `{ trigger: "hover", triggerElement: "self", transforms: [ <to: scale 104%>, <from: scale 100%> ] (each
{opacity, rotation.z, scale.x/y, offset.x/y, skew.x/y}), duration {0.4 s}, delay {0 s}, ease "linear", customEase
"0.22,0.61,0.36,1", bounce 0.5, alternate false, threshold, appearPoint "top", replay false, iterations 1, rangeStart,
rangeEnd, invert false, radius, smoothing 1, snapBack true, action "scrolls", insetTop/Bottom, startPoint, endPoint,
id: <new uuid per block> }`. The full object is in data/clients/mzc9f81920a0/pages/layout-edits/home-s4-hover-zoom.json;
copy it with a NEW id. Check with `node squarespace/hover-check.mjs <site> <urlId> <id ends>` (scale 1 -> 1.04 -> 1).
The trigger is the photo itself: over a text block lying on the photo, the photo does not zoom.

## Section anchors and the main menu (28 Nov 2026, Northwind booking)
- A section anchor is the page-data field `customId` on the section (e.g. "book" -> the section renders id="book"; /contact#book scrolls to it). /training on Northwind already used it ("seminars").
- The editor saves the menu with `POST /api/widget/UpdateNavigation`, JSON body {fieldName:"mainNav", templateId, navigation:{items:[...]}}. A link item is {title, externalLink:{title, url, newWindow}, enabled:false, ...} (enabled:false is what the editor sends for links; they still show). A new link lands FIRST; move it by sending the same call with only that item moved. Back up the navigation before every change; read back after. Script: data/revisions/northwind/work/booking/nav-link.mjs, nav-move-last.mjs.

## Page names, homepage, menu moves, footer from nothing (28 Nov 2026, Bloom delivery)
- Page Settings > Save = `POST /api/commondata/SaveCollectionSettings`, JSON {collectionData, memberAreaData: {}}.
  collectionData = `GET /api/commondata/GetCollection?collectionId=<id>` + features {relatedItems, productQuickView
  off} + password "" + collectionId. Change only title / navigationTitle / urlId; read back with the same GET.
  Script: data/clients/mz1bbc4de199/pages/delivery-28nov/rename-api.mjs (backup, compare, restore).
- "Set as homepage" = `POST /api/template/SetHomepageCollection` (form body collectionId=<id>); read back
  homepageCollectionId in /api/context/website.
- A drag from Not Linked into the menu = two `UpdateNavigation` calls: mainNav with its new list, then _hidden
  with its new list (items = /api/navigation links + items []). Script: delivery-28nov/nav-set.mjs.
- An empty site footer can be built from data: a server-made blank section (catalog-preview + content/add, not put
  on a page), logos through upload-image-data.mjs (with a page collectionId), blocks from buildBlock, then
  setFooterSections. Script: delivery-28nov/build-footer.mjs. Desktop-only / phone-only copies (layout visible false)
  give right-aligned text on desktop and left-aligned on phones.
- URL Mappings "/a -> /b 301" answer 301 to http://<site>/b (Squarespace then sends it to https); an iframe on an
  https page cannot follow it (mixed content): check the 301 answer itself.
- Git Bash turns an argument "/join" into "C:/Program Files/Git/join": run node with MSYS_NO_PATHCONV=1.
- The Bloom global button CSS (justify-content: flex-start) makes the native button alignment do nothing.
