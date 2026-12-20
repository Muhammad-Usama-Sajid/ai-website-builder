# Wix Studio step scripts

These steps come from a real client site built in Wix Studio (Dec 2026). Each one runs inside the signed-in editor
through `node wix/studio-run.mjs wix/steps/<step>.mjs`, using the editor's own Document Services API.

| Step | What it does |
|---|---|
| `swap-image.mjs` | Swaps one photo for another everywhere it is shown; place, shape and style stay |
| `text-replace.mjs` | Changes a text without touching its style |
| `gal-fill.mjs`, `gal-swap.mjs`, `gal-tabs.mjs` | Fills Pro Galleries, swaps a photo inside one, and builds one gallery per tab |
| `select.mjs`, `preview.mjs`, `save.mjs` | Selects a component, takes preview pictures at a width, saves and reads back |
| `page-password.mjs`, `publish.mjs`, `publish-public.mjs` | Page password for client review, publishing (only after a written OK), making a page public |

The client's media list (`wix-media.json`) and site details are not included.
