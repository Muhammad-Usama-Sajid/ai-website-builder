# AI Website Builder: Squarespace · Shopify · Wix

**A local "web agency in a box". Client orders come in on a Trello-style board, AI writes the strategy, copy and design, and the tool builds the site natively on Squarespace, Shopify or Wix. Then it checks the result against the design, pixel by pixel. I manage the whole thing from my phone.**

![Node.js](https://img.shields.io/badge/Node.js-ESM-339933) ![Playwright](https://img.shields.io/badge/Playwright-CDP-2EAD33) ![Chrome](https://img.shields.io/badge/Chrome-MV3_extension_+_PWA-4285F4) ![Python](https://img.shields.io/badge/Python-OpenCV-3776AB) ![Tests](https://img.shields.io/badge/tests-2,000+-brightgreen)

---

## ⭐ The hardest part: building Squarespace pages

**Shopify** has a CLI, an Admin API and an official MCP server. **Wix** has an MCP server. **Squarespace has no public API, MCP server, CLI or SDK for building pages.** (It does offer official tools for other areas, such as commerce and domains, but not for page layout.) Its page editor is a closed web app.

So the tool automates the editor from a signed-in browser session, the same way a person works in it.

### How it works
1. **Studied how the editor saves a page.** I studied **6 complete page documents (302 blocks)** and the editor's own scripts in the browser, read-only, to learn the page data format and the requests the editor sends when you save (`knowledge/page-data-study/FINDINGS.md`).
2. **Works inside a signed-in Chrome tab.** Playwright drives a real Chrome over the DevTools Protocol. The tool sends each request from inside the page, with the session's CSRF "crumb" token, exactly as the editor would:

   | Endpoint (internal) | Used for |
   |---|---|
   | `/api/pages/by-collection-id/` | read and write the whole page document |
   | `/api/content/add/fluidEngineSection` | add Fluid Engine sections |
   | `/api/website-styles`, `-fonts`, `-colors` | site-wide fonts, colours and buttons |
   | `/api/template/SetTemplateCustomCss` | custom CSS |
   | `/api/site-header-footer` | header and footer |
   | `/api/commondata/SaveCollectionSettings`, `CopyCollection` | page settings, duplicating pages |
   | `/api/rest/forms`, media-api `asset-reference` | forms, image uploads |

3. **Clicking in the editor is only a fallback.** It is used for the few things with no data route.

### What it can build on Squarespace
- **Pages:** create, duplicate and rename pages, and create new sites.
- **Fluid Engine sections:** colour themes, height, width, background photo and overlay.
- **Blocks:** text, button, image, shape, line, code, form and accordion.
- **Exact layout:** blocks placed on the **24-column desktop grid** and the **8-column native phone grid**, each designed separately.
- **Site Styles:** fonts, 125 font roles, the palette, 10 colour themes and button styles.
- **Header, footer and custom CSS.**
- **Images:** upload, focal points and alt text.
- **Forms:** form fields.
- **SEO:** a unique SEO title and a 50–300 character meta description on every page.
- **Safe publishing:** site password, and publishing only after a written "OK PUBLISH" from me.

### Problems I had to solve
- **Saving without breaking anything.** Every save follows the same loop: read, back up, change, write, read again, then compare (with keys sorted). Any change I did not ask for is **reverted automatically**. A cross-process lock stops two saves from colliding.
- **Session conflicts.** Separate browsers had their saves refused, so all work goes through **one shared signed-in browser**. An open editor tab can also overwrite the tool's save with its old copy, so the tool detects that and waits.
- **From free design to rigid grid.** The AI designs in free HTML. The tool converts that design into exact grid cells for desktop and phone, and stamps each block list with a proof of where it came from.
- **A map of native features.** `knowledge/squarespace-map.json` lists 134 Squarespace features and marks each one as proven by data or not yet tested.
- **Visual verification.**
  - Screenshots of the built page are compared side by side with the approved design.
  - OpenCV face detection checks that photos are not cropping faces.
  - An editor-vs-live check catches 1–2 px differences.
  - A finish gate blocks delivery while any fault is open.
- **Fail safe.** It stops at once on HTTP 401 / 403 or when the data shape changes. Hard rules are checked at every save.

## 🛍️ Shopify

- **Theme work:** pull, push and duplicate with a pinned Shopify CLI. It **never pushes to the live theme**.
- **Validation:** the Shopify Dev MCP client, Theme Check, and schema-limit checks.
- **Store data:** the Admin API. Settings that have no API are changed through a plain-Chrome admin lane.
- **Product images:** generated through an AI image tool.
- **Delivery:** the approved design is built into a hidden copy of the client's own theme, matched to the design within 1–20 px.

## 🎨 Wix

- **Through the Wix MCP:** site creation, media folders and uploads, forms and SEO tags.
- **Layout:** the Wix MCP cannot do layout, so the tool works in the Wix Studio editor from a signed-in browser session, using the editor's own *Document Services API*. It adds native sections, text, images, Pro Galleries, tabs and forms, and sets the separate desktop, tablet and phone layouts.
- **Quick changes:** photo swaps (also inside a Pro Gallery), text changes and link swaps, without touching the rest of the page.
- **Delivery:** page passwords for client review, publishing only after my written OK, making pages public, form e-mails to the client's address, and transferring the site to the client's own Wix account.
- **Used on a real client site:** a full Wix Studio site was built, published and handed over to the client this way (16–18 Dec 2026).

## 📋 Our board, inspired by Trello

The whole agency runs from one board. I designed and built it myself.

- **Board views:** lists and cards, plus **table**, **calendar** and **planner** views.
- **Card detail:** checklists, comments, design pictures, and **Approve** buttons for designs and deliveries.
- **Trello sync:** client orders arrive from a partner's Trello board every 30 minutes. The sync uses no AI and costs nothing.
- **Autonomous worker:**
  - It picks up cards and runs parallel AI sessions: design, build, review, revise and deliver.
  - Each card's work stays within a token budget.
  - Stuck jobs are found and repaired automatically.
  - A daily summary shows what was done.
- **Automation rules:** for example, "after card X is done, start Y".
- **Built as a Chrome MV3 extension and a PWA.** It opens as a side panel in Chrome, or as a full-screen app.

## 📱 Manage it from your phone

The board installs on a phone as an app (PWA). It works on iPhone through Safari's *Add to Home Screen* and on Android through Chrome's *Install app*. It needs no App Store and no Mac.

- **The full board on the phone:** every list, card and design picture, with the same Approve buttons as on the PC.
- **Reachable from anywhere:** a **Cloudflare Tunnel** connects out from the PC, so no router port is opened. The server still listens only on `127.0.0.1`.
- **Secure:**
  - Every request from outside needs the board password.
  - Only a **scrypt hash** of the password is stored, and session tokens are stored as SHA-256 hashes.
  - Five wrong tries lock that address for 15 minutes (`server/remote-gate.js`).
- **Chat with the PC:**
  - Ask "What is running?", "Did the PC restart?" or "Anything stuck?", or give orders like "start the build".
  - The **Status** button shows real facts from the PC at no AI cost.
- **Offline mode:** if the PC can't be reached, the phone shows the last saved board, read-only.
- **Your data stays home:** the PC is the database, and the phone is only a screen.

## 💰 AI cost (real numbers)

**Real cost: about $15 of AI credit per complete website.**

The AI runs through Claude Code in headless mode (`claude -p`) on a flat-rate subscription. The table below uses a different measure: the **API-equivalent price** that Claude Code reports for each session, meaning what the same work would cost at pay-per-use API rates. It shows how much work was done; it is not the money actually spent.

| Measure | Value |
|---|---|
| Sessions logged (29 Nov – 19 Dec 2026) | **566** |
| Total API-equivalent cost | **$1,668.91**, an average of **$2.95** per session |
| Opus sessions (design and build) | 340, **$4.70** each on average |
| Sonnet sessions (lighter work) | 226, **$0.31** each on average |
| Cost per finished page | **$5.23 – $23.62** |
| One complete client site (API-equivalent) | **$69–90** for the newest 5–7 page sites, down from $165 for the first |
| One phone chat message | about **$0.50** (the Status button is free) |

**How I brought costs down:**
- **Shorter prompts:** the start prompt went from 51k to 27k tokens.
- **Measured trials:** a fix round fell from $1.65 to $1.16 (−30%), and a review from $0.88 to $0.63.
- **Hard token budgets:** 25M tokens per page for design and for build, 10M per card for revisions and 5M per card for delivery.
- **Hand-over:** a session passes its work to a fresh one at 160k tokens of context.
- **Cheaper model for light work:** Sonnet handles it, and Opus is kept for design and build.
- **Free without AI:** checks, previews, Trello sync, metrics and all the builder scripts run as plain code at no AI cost.

## Development timeline

The dates come from the tool's own records and its private Git history (422 commits, 3–20 Dec 2026). That history is not published, because it contains client data. From now on, new work is committed here.

**How it was built:** by me with AI coding assistants (Claude Code). I designed, directed, tested and reviewed every part.

| Date (2026) | Milestone |
|---|---|
| 26 Nov | Read-only study of how the Squarespace editor stores and saves a page (6 page documents, 302 blocks) |
| 29 Nov | First AI work sessions logged by the board's worker |
| 30 Nov – 1 Dec | Phone app (PWA) and secure remote access through a Cloudflare Tunnel |
| 3 Dec | The tool moves into Git (local, private repository) |
| 5–9 Dec | First client sites built from block lists; "proof of origin" for the design-to-grid converter |
| 10–11 Dec | Visual check suite (check version 6) and live read-back of published pages |
| 13–14 Dec | Board comments and replies always reach the card; Shopify work for client stores |
| 15–19 Dec | Check versions 11–14: a stricter finish gate before delivery |
| 20 Dec | This public snapshot, with client data removed |

## Size

| Language | Files | Lines |
|---|---|---|
| JavaScript (`.js`) | ~540 | ~64,000 |
| JavaScript modules (`.mjs`) | ~220 | ~46,000 |
| HTML / CSS | 23 | ~11,400 |
| Python | 6 | ~235 |
| **Tests** | **~420 files** | **2,000+ test cases** |

## Tech stack

- **Server:** Node.js (ESM), on a local port only
- **Browser automation:** `playwright-core` driving real Chrome over CDP, with one shared signed-in browser
- **Board and phone app:** a Chrome Manifest V3 extension and a Progressive Web App, with a service worker
- **Vision checks:** Python, OpenCV, numpy and ffmpeg
- **Platforms:** Squarespace (editor automation in a signed-in browser session), Shopify CLI + Admin API + Dev MCP, Wix MCP + Studio Document Services
- **AI:** Claude Code in headless mode
- **Remote access:** Cloudflare Tunnel
- **Deploy previews:** Cloudflare Pages (wrangler)

## About this repository

- This is a **public snapshot** of the tool's code and tests.
- **Client data has been removed.** Client names, site addresses and IDs were replaced with made-up ones, and all client data, sign-ins, keys and my private working notes are left out.
- Some tests check private files that are not included, so they are left out too.
- Squarespace's internal endpoints are not a public API and can change at any time. The tool checks the data shape on every call and stops safely when it changes.

## Run

```bash
npm install
node server/index.js          # or start.cmd on Windows
# then load the extension/ folder in Chrome (chrome://extensions → Load unpacked)
npm test
```

## Author

**Muhammad Usama Sajid** · BS Computer Science, University of Gujrat (2022)
Squarespace, Shopify and Wix web designer: Level 2 seller on Fiverr, rated 4.9 from 388 reviews.
