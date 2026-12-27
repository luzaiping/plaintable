# PlainTable

> **100% local Chrome MV3 extension** to extract HTML tables and repeating lists to **CSV**, **TSV (Excel)**, and **Markdown (AI)** — `activeTab` only, zero tracking, zero network requests.

## Status (Sprint #1 · 推进日 2～3 核心功能已完成，待浏览器实测)

- [x] Day 1: Competitor check, unique name (`PlainTable`), MV3 minimal-permission scaffold, smoke test
- [x] Day 2–3: Smart `<table>` & repeating list detection, on-page highlight/switcher, CSV (UTF-8 BOM) / TSV / Markdown exporters, popup wiring + unit tests (核心功能已完成，待浏览器实测)
- [ ] Day 4: Edge cases (`rowspan`/`colspan`, empty columns, newlines) & UI polish
- [ ] Day 5–6: Final store icons, 1280×800 screenshots, GitHub Pages landing + privacy policy, clean `.zip` package
- [ ] Day 7: Submit to Chrome Web Store

## Privacy Architecture

- Permissions: `activeTab` and `scripting` only.
- No `host_permissions`, no `<all_urls>`, no always-on `content_scripts`, no `tabs`, no remote requests or analytics.
- Extraction runs strictly inside the active tab on explicit toolbar icon click.

## Local Development

1. Run scaffold checks:
   ```sh
   npm test
   ```
2. Load unpacked in Chrome:
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked** and select this folder
   - Open any webpage with a `<table>` (e.g., Wikipedia) and click **PlainTable**

## Packaging Note (Day 5–6)

When creating the Chrome Web Store `.zip`, exclude `.git/`, `tests/`, `package.json`, `README.md`, and `CHROMEWEBSTORE.md`.
