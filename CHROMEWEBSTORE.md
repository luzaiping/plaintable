# Chrome Web Store Listing — PlainTable

> Last Updated: 2026-12-29 (v0.1.0 Published on Chrome Web Store)

This document contains ready-to-paste copy and exact dashboard selections for every field in the Chrome Web Store Developer Dashboard.

---

## 1. Store Listing Metadata

- **Name** (`38 / 75` chars): `PlainTable — Local Table & List to CSV`
- **Short Description** (`116 / 132` chars): `Extract HTML tables & repeating lists locally to CSV, TSV & Markdown for Excel or AI. activeTab only, zero tracking.`
- **Category**: `Productivity` → `Workflow & Planning`
- **Primary Language**: `English`
- **Visibility**: `Public`
- **Regions**: `All regions`

---

## 2. Detailed Description (Ready to Paste)

> Paste the plain text below directly into the Chrome Web Store **Description** field (no Markdown formatting, plain text bullets only).

```text
Extract any HTML table or repeating list from the current webpage to CSV, Excel/Sheets (TSV), or AI-ready Markdown in one click — 100% locally in your browser.
PlainTable only accesses the active tab when you click its toolbar icon, with zero tracking, zero analytics, and zero external network requests.
Ideal for analysts, researchers, developers, and everyday workflows where clean data and strict privacy both matter.

KEY FEATURES
• Auto-Detect Tables & Repeating Lists — Finds structured HTML tables and repeating card or row lists on the active page, skipping navigation clutter and layout containers.
• Visual Highlight & Candidate Switcher — Highlights the selected region directly on the page with row and column counts. Step cleanly through multiple regions with Prev / Next and a live preview inside the popup.
• Download CSV (UTF-8 BOM) — Exports clean, standards-compliant CSV files that open directly in Microsoft Excel, Apple Numbers, and Google Sheets without garbled accents or multilingual characters.
• Copy for Excel & Google Sheets (TSV) — Copies spreadsheet-ready data directly to your clipboard, preserving merged headers while keeping plain-text paste tab-separated.
• Copy Markdown (AI) — Formats clean Markdown tables with escaped pipes and tidy rows, ready to paste straight into AI prompts, notes, documentation, or issue trackers.
• Clean Edge-Case Handling — Normalizes uneven rows, extra whitespace, line breaks, and multi-level grouped headers automatically.

HOW TO USE
1. Open any webpage containing a table or repeating list.
2. Click the PlainTable icon in the Chrome toolbar.
3. Review the highlighted region on the page, or click Prev / Next to switch between detected tables and lists.
4. Click Download CSV, Copy for Excel, or Copy Markdown (AI).

PRIVACY & MINIMAL PERMISSIONS
• 100% Local Processing — All detection and export formatting happen strictly inside your browser on your device.
• Click-Triggered Access Only — PlainTable requests only activeTab and on-demand page scripting when you click the toolbar icon. It never requests access to all websites (<all_urls>) and never runs in the background.
• Zero Data Collection — No login, no cookies, no analytics, no telemetry, and no network requests of any kind.

SUPPORT
Questions, bug reports, or feedback? Contact perrylu083@gmail.com.

Version 0.1.0 — Initial release with automatic table & repeating list detection, on-page region switcher, UTF-8 BOM CSV export, Excel/TSV clipboard copy, and AI Markdown copy.
```

---

## 3. Single Purpose Statement

> Paste into **Privacy practices → Single purpose description**:

```text
Extract structured tables and repeating lists from the currently active webpage locally into CSV, TSV for spreadsheets, or Markdown format.
```

---

## 4. Permissions Justification

> Paste each justification into **Privacy practices → Permission justifications**:

| Permission | Type | Ready-to-Paste Justification |
|---|---|---|
| `activeTab` | `permissions` | Grants temporary, click-triggered access to the currently active tab only when the user clicks the PlainTable toolbar icon, allowing the extension to read and highlight visible tables or repeating lists on that single page without requesting broad host access to all websites. |
| `scripting` | `permissions` | Injects PlainTable's local table and repeating-list detection script into the currently active tab on demand when the user opens the popup, so regions can be highlighted on the page and extracted locally for export. |

- **Host permissions**: None (`host_permissions` is not requested; no `<all_urls>`).
- **Remote code**: **No, I am not using remote code.** All JavaScript is bundled directly inside the extension package.

---

## 5. Privacy Practices Dashboard Checklist

Use these exact selections in **Chrome Web Store Developer Dashboard → Privacy practices**:

### Data Usage (What user data do you plan to collect?)

- **Personally identifiable information**: Unchecked (`No`)
- **Health information**: Unchecked (`No`)
- **Financial and payment information**: Unchecked (`No`)
- **Authentication information**: Unchecked (`No`)
- **Personal communications**: Unchecked (`No`)
- **Location**: Unchecked (`No`)
- **Web history**: Unchecked (`No`)
- **User activity**: Unchecked (`No`)
- **Website content**: Unchecked (`No` — webpage tables/lists are processed transiently in-browser on explicit click and never collected, stored off-device, or transmitted)

### Data Use Certifications (Limited Use)

Check all 3 certifications:

- [x] **I do not sell or transfer user data to third parties, outside of the approved use cases**
- [x] **I do not use or transfer user data for purposes that are unrelated to my item's single purpose**
- [x] **I do not use or transfer user data to determine creditworthiness or for lending purposes**

---

## 6. URLs & Developer Contact

> GitHub Pages is enabled via **Settings → Pages → Source: Deploy from a branch → `main` / `/docs`**.

- **Official URL**: *(Leave empty / None — optional, only for Google Search Console–verified domains)*
- **Homepage URL**: `https://luzaiping.github.io/plaintable/`
  - Template: `https://<username>.github.io/<repo>/`
- **Support URL**: `https://github.com/luzaiping/plaintable/issues`
  - **Next Release TODO**: When submitting the next version on CWS Developer Dashboard, review whether to switch Support URL to `https://luzaiping.github.io/plaintable/support.html` (dedicated support page with one-click email copy + GitHub Issues + quick troubleshooting).
- **Privacy Policy URL** *(entered in **Privacy practices → Privacy policy**)*: `https://luzaiping.github.io/plaintable/privacy.html`
  - Template: `https://<username>.github.io/<repo>/privacy.html`
- **Support / Contact Email**: `perrylu083@gmail.com`

---

## 7. Graphics & Store Assets

All PNG screenshots and promo tile are verified **24-bit RGB (no alpha channel)** for Chrome Web Store upload compatibility.

| Asset | Dimensions | Channel | Status | File Path |
|---|---|---|---|---|
| Store Icon (Required) | 128×128 PNG | RGBA | ✅ Ready | `icons/icon-128.png` |
| Screenshot 1 (Required) | 1280×800 PNG | 24-bit RGB (No Alpha) | ✅ Ready | `store-assets/screenshot-1-overview.png` |
| Screenshot 2 | 1280×800 PNG | 24-bit RGB (No Alpha) | ✅ Ready | `store-assets/screenshot-2-formats.png` |
| Screenshot 3 | 1280×800 PNG | 24-bit RGB (No Alpha) | ✅ Ready | `store-assets/screenshot-3-switcher.png` |
| Screenshot 4 | 1280×800 PNG | 24-bit RGB (No Alpha) | ✅ Ready | `store-assets/screenshot-4-privacy.png` |
| Small Promo Tile | 440×280 PNG | 24-bit RGB (No Alpha) | ✅ Ready | `store-assets/promo-440x280.png` |

---

## 8. Version History

| Version | Date | Summary | Status |
|---|---|---|---|
| `0.1.0` | 2026-12-28 | Core table/list extraction verified; finalized 1280×800 store screenshots, 440×280 promo tile, GitHub Pages landing & privacy policy (`docs/`), and clean submission package (`dist/plaintable-v0.1.0.zip`). | Published |
| `0.1.0` | 2026-12-26 | Day 1 MV3 minimal-permission scaffold initialized (`activeTab` + `scripting`). | Draft |
