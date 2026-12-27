# Chrome Web Store Listing — PlainTable

> Last Updated: 2026-12-27 (Day 1 Complete)

## Listing Metadata

- **Name** (`38 / 75` chars): `PlainTable — Local Table & List to CSV`
- **Short Description** (`116 / 132` chars): `Extract HTML tables & repeating lists locally to CSV, TSV & Markdown for Excel or AI. activeTab only, zero tracking.`
- **Category**: Productivity / Workflow & Planning (finalize before submission)
- **Language**: English

## Single Purpose Statement

Extract structured tables and repeating lists from the current webpage locally into CSV, TSV, or Markdown formats for spreadsheet or AI workflows.

## Permissions Justification

| Permission | Plain-English Justification |
|---|---|
| `activeTab` | Grants temporary access to the active tab only when the user clicks the PlainTable toolbar icon, so the extension can read the visible page's tables and lists without requesting broad access to all websites. |
| `scripting` | Injects the local table/list detection script into the current tab on demand when the user opens the popup. |

No `host_permissions`, `tabs`, `webRequest`, `cookies`, `storage`, or remote servers are used in v0.1.0.

## Privacy & Data Use Disclosure

- **Data collected**: None.
- **Data transmitted**: None (zero network requests, zero analytics/telemetry, zero remote code).
- **Local processing**: All DOM parsing and export formatting execute strictly inside the user's browser.
- **Support Contact Email**: `perrylu083@gmail.com` (publicly displayed on Chrome Web Store; can be swapped to a dedicated support alias anytime)
- **Privacy Policy URL**: *(Pending GitHub Pages setup in Day 5–6)*

## Version History

- **0.1.0** (2026-12-26): Day 1 MV3 minimal-permission scaffold initialized (`activeTab` + `scripting`).
