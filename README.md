# PlainTable

> **100% local Chrome MV3 extension** to extract HTML tables and repeating lists to **CSV**, **TSV (Excel)**, and **Markdown (AI)** — `activeTab` only, zero tracking, zero network requests.

## Status (Sprint #1 · 推进日 5～6 商店素材、合规单页站与 `.zip` 审核包已就绪，待开启 GitHub Pages 与提审)

- [x] Day 1: Competitor check, unique name (`PlainTable`), MV3 minimal-permission scaffold, smoke test
- [x] Day 2–3: Smart `<table>` & repeating list detection, on-page highlight/switcher, CSV (UTF-8 BOM) / TSV / Markdown exporters, popup wiring + unit tests
- [x] Day 4: Edge cases (`rowspan`/`colspan`, multi-level grouped headers, same-origin iframes, empty columns, newlines) & UI polish
- [x] Day 5–6: Final store screenshots (`store-assets/`), GitHub Pages landing & privacy policy (`docs/`), finalized `CHROMEWEBSTORE.md`, and clean `.zip` submission package (`dist/plaintable-v0.1.0.zip`)
- [ ] Day 7: Enable GitHub Pages (`main / docs`), verify live URLs, and submit to Chrome Web Store

## Privacy Architecture

- Permissions: `activeTab` and `scripting` only.
- No `host_permissions`, no `<all_urls>`, no always-on `content_scripts`, no `tabs`, no remote requests or analytics.
- Extraction runs strictly inside the active tab on explicit toolbar icon click.

## Local Development

1. Run all unit and scaffold tests:
   ```sh
   npm test
   ```
2. Build the clean Chrome Web Store submission package:
   ```sh
   npm run package
   ```
   Output: `dist/plaintable-v0.1.0.zip` (whitelist-only: `manifest.json`, `popup/`, `content/`, `lib/`, `icons/`).
3. Load unpacked in Chrome:
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked** and select this folder
   - Open any webpage with a `<table>` or repeating list and click **PlainTable**

## Release Assets

- **Store Listing & Review Checklist**: [CHROMEWEBSTORE.md](./CHROMEWEBSTORE.md)
- **Store Screenshots & Promo Tile**: `store-assets/` (1280×800 & 440×280, 24-bit RGB PNG)
- **GitHub Pages Static Site & Privacy Policy**: `docs/index.html`, `docs/privacy.html` (host via GitHub Pages `main` / `/docs`)
