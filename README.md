# PlainTable

> **100% local Chrome MV3 extension** to extract HTML tables and repeating lists to **CSV (UTF-8 BOM)**, **TSV for Excel & Google Sheets**, and **Markdown for AI** — `activeTab` only, zero tracking, zero network requests.

**Current Status:** `v0.1.0` submitted to the Chrome Web Store (*In Review*).

- **Website:** https://luzaiping.github.io/plaintable/
- **Privacy Policy:** https://luzaiping.github.io/plaintable/privacy.html
- **Support / Bug Reports:** [GitHub Issues](https://github.com/luzaiping/plaintable/issues) or `perrylu083@gmail.com`

## Key Features

- **Auto-Detect Tables & Repeating Lists:** Detects structured HTML tables and repeating card/row lists (including accessible same-origin iframes), skipping navigation boxes and layout clutter.
- **On-Page Highlight & Switcher:** Highlights the active region directly on the page with row×column counts; switch candidates smoothly with `Prev` / `Next` and a live popup preview.
- **Download CSV (UTF-8 BOM):** RFC 4180 compliant CSV with UTF-8 BOM so accented and CJK characters open cleanly in Microsoft Excel and Apple Numbers.
- **Copy for Excel & Google Sheets:** Copies clean spreadsheet data to your clipboard, preserving merged headers (`rowspan`/`colspan`) while keeping plain-text paste tab-separated (TSV).
- **Copy Markdown (AI):** Formats clean GFM Markdown tables with escaped pipes and normalized whitespace, ready for AI prompts, notes, and docs.

## Privacy Architecture

- **Minimal permissions:** `activeTab` and `scripting` only.
- **No broad access:** No `host_permissions`, no `<all_urls>`, no always-on `content_scripts`, and no `tabs` permission.
- **100% local:** Zero analytics, zero cookies, zero accounts, and zero external network requests. All parsing and export formatting run strictly inside your browser on explicit toolbar icon click.

## Local Development

1. Run unit and static compliance tests:
   ```sh
   npm test
   ```
2. Build the clean Chrome Web Store submission `.zip`:
   ```sh
   npm run package
   ```
   Outputs `dist/plaintable-v0.1.0.zip` using a strict runtime whitelist (`manifest.json`, `popup/`, `content/`, `lib/`, `icons/`).
3. Load unpacked in Chrome:
   - Open `chrome://extensions`
   - Enable **Developer mode**
   - Click **Load unpacked** and select this repository folder
   - Open any webpage with a `<table>` or repeating list and click **PlainTable**

## Repository Layout

- `manifest.json`, `popup/`, `content/`, `lib/`, `icons/` — Chrome MV3 extension source
- `tests/` — Unit and manifest/privacy compliance tests (`node --test`)
- `docs/` — Zero-tracking GitHub Pages site (`index.html`, `privacy.html`)
- `store-assets/` — Chrome Web Store screenshots (1280×800) and promo tile (440×280)
- `scripts/package.mjs` — Whitelist-only `.zip` packager
- `CHROMEWEBSTORE.md` — Store listing metadata, permission justifications, and privacy disclosures
