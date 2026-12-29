# PlainTable — GTM & Support Kit

> Last Updated: December 29, 2026 (v0.1.0 Published on Chrome Web Store — Active GTM Kit)
> Note: This file stays in the repository root alongside `CHROMEWEBSTORE.md` and is excluded from `dist/plaintable-v*.zip` by `scripts/package.mjs`'s strict whitelist (`manifest.json`, `popup`, `content`, `lib`, `icons`).

---

## Part 1: Directory Submission Packs (Ready to Paste)

All links below point directly to the live Chrome Web Store listing and GitHub Pages site.

---

### 1. AlternativeTo

- **Submission Status**: Submitted (`2026-12-29`, Free review queue; linked to `Instant Data Scraper`, `Web Scraper`, `Data Miner`, `Simplescraper`, `Octoparse`, `ParseHub`)
- **Placement Note**: Submit under **Instant Data Scraper** alternatives (and optionally **Table Capture**). Lead with the three verifiable differentiators: **`activeTab` Only**, **Open Source**, and **AI Markdown**.
- **Name**: `PlainTable`
- **Tagline**: `Extract any webpage table or repeating list locally to CSV, Excel (TSV), or AI-ready Markdown — activeTab only, open source.`
- **Short Description**:
  ```text
  PlainTable is an open-source Chrome extension that detects HTML tables and repeating lists on the current page and exports them 100% locally to UTF-8 BOM CSV, Excel/Sheets TSV, or clean Markdown for ChatGPT and Claude. Requires activeTab only — zero tracking, zero network requests.
  ```
- **Long Description**:
  ```text
  PlainTable is a lightweight, open-source Chrome (Manifest V3) extension built for fast single-page table and repeating-list extraction without broad site permissions.

  Unlike multi-page scrapers that request wide host permissions, PlainTable only asks for activeTab and on-demand scripting. It runs solely when you click the toolbar icon, highlights detected tables and repeating lists right on the page, lets you switch candidates with Prev/Next and a live preview, and exports cleanly in one click:

  - Download CSV (UTF-8 BOM): Opens cleanly in Microsoft Excel, Apple Numbers, and Google Sheets without garbled Chinese, Japanese, or accented characters.
  - Copy for Excel / Google Sheets (TSV): Preserves merged headers while keeping plain-text paste tab-separated.
  - Copy Markdown (AI): Outputs escaped, tidy Markdown tables ready to paste directly into ChatGPT, Claude, docs, or GitHub issues.

  Everything runs 100% locally inside your browser with zero accounts, zero telemetry, and zero external network requests. Core extraction is free and open source.
  ```
- **Tags / Categories**: `Web Scraping`, `Data Extraction`, `CSV`, `Markdown`, `Productivity`, `Chrome Extension`, `Open Source`, `Privacy`
- **Pricing**: `Free (Open Source)`
- **Exact AlternativeTo Form Fields**:
  - **App Name**: `PlainTable` (name only, no tagline)
  - **Import data from external source**: Click `GitHub` and search `luzaiping/plaintable` (optional)
  - **Source code**: `Open source` → `MIT License` (matches repo root `LICENSE`)
  - **Platforms**: `Google Chrome` *(remove default `Online` — PlainTable is a Chrome extension, not a web app)*
  - **Platform Notes**: *(Leave empty)*
  - **Company / Author**: `Perry Lu`
  - **Release Date**: `2026-12-29`
  - **Social media**: *(Leave empty unless a dedicated product profile exists)*
  - **Install with a package manager**: *(Leave all fields empty — Chrome extensions are not listed in winget/Homebrew/Flathub/Scoop)*
  - **Meta — Note about your changes**:
    ```text
    New submission for PlainTable (v0.1.0), a newly published Chrome Manifest V3 extension for 100% local single-page table and repeating-list extraction (UTF-8 BOM CSV, Excel/Sheets TSV, and AI-ready Markdown) with activeTab-only permissions. Official Chrome Web Store listing: https://chromewebstore.google.com/detail/plaintable-%E2%80%94-local-table/oglmmmaldacmijedlndlejodfmpidfoe — Source repository: https://github.com/luzaiping/plaintable
    ```
- **Links**:
  - **Chrome Web Store**: `https://chromewebstore.google.com/detail/plaintable-%E2%80%94-local-table/oglmmmaldacmijedlndlejodfmpidfoe`
  - **Website**: `https://luzaiping.github.io/plaintable/`
  - **Source Code (GitHub)**: `https://github.com/luzaiping/plaintable`
  - **Comparison Page**: `https://luzaiping.github.io/plaintable/vs/instant-data-scraper/`
  - **Privacy Policy**: `https://luzaiping.github.io/plaintable/privacy.html`

---

### 2. SaaSHub

- **Placement Note**: Link as a lightweight privacy-first alternative to `Instant Data Scraper` and `Table Capture`.
- **Name**: `PlainTable`
- **Tagline**: `100% local Chrome extension to export webpage tables & lists to CSV, Excel, or AI Markdown.`
- **Short Description**:
  ```text
  Extract HTML tables and repeating lists from any active tab to UTF-8 BOM CSV, Excel/Sheets TSV, or AI-ready Markdown — 100% locally with activeTab-only permissions and zero tracking.
  ```
- **Long Description**:
  ```text
  PlainTable helps analysts, researchers, developers, and AI power users turn messy webpage tables or repeating card/row lists into clean structured data in seconds.

  Key capabilities:
  - Automatic detection of structured HTML tables and repeating lists on the active tab
  - On-page visual highlighting with row/column counts and a Prev/Next candidate switcher
  - UTF-8 BOM CSV downloads that display CJK and accented text accurately in Excel
  - Spreadsheet-ready TSV clipboard copy with grouped-header normalization
  - Clean Markdown table copy tailored for ChatGPT, Claude, Notion, and GitHub
  - Strict privacy architecture: Manifest V3, activeTab + scripting only (no <all_urls>), open source, and zero outbound network requests
  ```
- **Tags / Categories**: `Data Extraction`, `Browser Extensions`, `Spreadsheet Tools`, `Productivity`, `Open Source`
- **Pricing**: `Free` (core extraction free forever; optional local Pro utilities planned)
- **Exact SaaSHub Form Fields (Submitted & Verified: 2026-12-29)**:
  - **Submission Status**: Submitted via `Free` queue (`Pending approval...`); Verification `ACTIVE` (`2026-12-29`, re-verify quarterly)
  - **URL**: `https://luzaiping.github.io/plaintable/`
  - **Product Name**: `PlainTable`
  - **Tagline**: `100% local Chrome extension to export webpage tables & lists to CSV, Excel, or AI Markdown.`
  - **Categories**: `Data Extraction`, `Browser Extensions`, `Spreadsheet Tools`, `Productivity`, `Open Source`
  - **Competitors (ordered by priority)**: `Instant Data Scraper`, `Table Capture`, `Simple Scraper`, `Data Miner`, `Web Scraper`, `Octoparse`, `ParseHub`
  - **Details**:
    - **Release Date**: `2026/12/29`
    - **Open Source**: `Yes`
    - **Github URL**: `https://github.com/luzaiping/plaintable`
    - **LinkedIn / Blog / Status Page / App Store / Google Play URLs**: *(Leave empty)*
    - **Startup Details**: Founder `Perry Lu` *(optional)*
  - **Pricing**:
    - **Pricing URL**: *(Leave empty while Pro is waitlist-only)*
    - **Free Option**: `Yes` | **Free Trial**: `No` | **Paid Option**: `No`
    - **Starting Price**: *(Leave empty)*
  - **Images**:
    - **Logo**: `icons/icon-128.png`
    - **Screenshots**: `store-assets/screenshot-1-overview.png`, `store-assets/screenshot-2-formats.png`, `store-assets/screenshot-3-switcher.png`, `store-assets/screenshot-4-privacy.png`
  - **Features and Specs**:
    1. `Auto Table & List Detection` — `Automatically detects HTML tables and repeating card/row lists on the active tab with on-page visual highlighting and Prev/Next switching.`
    2. `UTF-8 BOM CSV Export` — `Downloads Excel-ready CSV files with UTF-8 BOM so CJK and accented characters open cleanly without garbled text.`
    3. `Excel & Sheets TSV Copy` — `Copies spreadsheet-ready tab-separated data to your clipboard with grouped-header normalization.`
    4. `AI-Ready Markdown Tables` — `Copies clean, escaped Markdown tables ready to paste directly into ChatGPT, Claude, Notion, or GitHub.`
    5. `100% Local & activeTab Only` — `Manifest V3 Chrome extension using only activeTab and scripting permissions — zero network requests, zero tracking, open source (MIT).`
- **Links**:
  - **Chrome Web Store**: `https://chromewebstore.google.com/detail/plaintable-%E2%80%94-local-table/oglmmmaldacmijedlndlejodfmpidfoe`
  - **Website**: `https://luzaiping.github.io/plaintable/`
  - **GitHub**: `https://github.com/luzaiping/plaintable`
  - **Compare vs Instant Data Scraper**: `https://luzaiping.github.io/plaintable/vs/instant-data-scraper/`

---

### 3. Uneed

- **Submission Status**: Skipped (`2026-12-29`, zero-budget policy — draft created at `uneed.best/tool/plaintable`, but Uneed's free waiting line rejects `*.github.io` subdomains and Chrome Web Store URLs without a custom domain; paid tiers start at USD 19.99 / USD 39.99. Revisit only if PlainTable moves to a custom domain.)
- **Name**: `PlainTable`
- **Tagline**: `One-click local webpage table & list extractor for CSV, Excel, and AI Markdown`
- **Short Description**:
  ```text
  Turn any webpage table or repeating list into clean UTF-8 CSV, Excel TSV, or ChatGPT/Claude-ready Markdown in one click — 100% local, open source, and activeTab only.
  ```
- **Long Description**:
  ```text
  Copying tables from websites into Excel or an AI chat usually breaks columns, mangles accents/CJK characters, or requires a heavyweight scraper asking for access to every website you visit.

  PlainTable takes the opposite approach:
  1. Click the toolbar icon on any page with a table or repeating list.
  2. Preview the highlighted region (or step through candidates with Prev/Next).
  3. Export in one click: UTF-8 BOM CSV (Excel-safe), TSV for Sheets/Excel, or tidy Markdown tables for ChatGPT & Claude.

  Built on Chrome Manifest V3 with only activeTab + scripting permissions, open-source code on GitHub, and zero tracking or network requests. Core single-page extraction is free forever.
  ```
- **Tags / Categories**: `Chrome Extensions`, `Productivity`, `Data`, `AI Tools`, `Developer Tools`, `Open Source`
- **Pricing**: `Free` (planned optional Pro waitlist at `/pro/`)
- **Links**:
  - **Website**: `https://luzaiping.github.io/plaintable/`
  - **Chrome Web Store**: `https://chromewebstore.google.com/detail/plaintable-%E2%80%94-local-table/oglmmmaldacmijedlndlejodfmpidfoe`
  - **GitHub**: `https://github.com/luzaiping/plaintable`
  - **Pro Waitlist**: `https://luzaiping.github.io/plaintable/pro/`

---

### 4. Microlaunch

- **Submission Status**: Skipped (`2026-12-29`, zero-budget policy — `+ New Launch` currently routes exclusively to paid `Pro Launch` with no free launch option.)
- **Name**: `PlainTable`
- **Tagline**: `Extract webpage tables & lists to CSV, Excel, or AI Markdown — 100% local & activeTab only`
- **Short Description**:
  ```text
  A tiny, open-source Chrome extension that extracts tables and repeating lists from the current tab into UTF-8 CSV, Excel TSV, or AI-ready Markdown — with zero tracking and zero <all_urls> permissions.
  ```
- **Long Description**:
  ```text
  Why I built PlainTable:
  Every time I wanted to grab a single table from a docs page or dashboard to paste into Claude, ChatGPT, or Excel, existing tools either asked for permission to read every site I visit or broke UTF-8 characters on import.

  What PlainTable does:
  - Auto-detects HTML tables and repeating card/row lists only when you click the icon
  - Highlights detected regions on the page with live row x column previews and Prev/Next switching
  - Exports to UTF-8 BOM CSV (no garbled CJK/accents in Excel), TSV for Sheets/Excel, or escaped Markdown tables for AI prompts
  - Runs 100% locally in Chrome (MV3, activeTab + scripting only, zero network requests, open source)

  Core single-page extraction is free forever. If you want local domain presets, batch multi-table ZIP export, or JSON/SQL templates later, you can join the Pro waitlist on the site.
  ```
- **Tags / Categories**: `Chrome Extension`, `Productivity`, `Data Extraction`, `AI Workflow`, `Indie Tool`, `Open Source`
- **Pricing**: `Free` (core extraction free forever; Pro waitlist open)
- **Links**:
  - **Website**: `https://luzaiping.github.io/plaintable/`
  - **Chrome Web Store**: `https://chromewebstore.google.com/detail/plaintable-%E2%80%94-local-table/oglmmmaldacmijedlndlejodfmpidfoe`
  - **GitHub**: `https://github.com/luzaiping/plaintable`
  - **Support**: `perrylu083@gmail.com`

---

## Part 2: Post-Approval Activation Status (Completed)

All post-approval static site activations for v0.1.0 are now live:

- [x] **Chrome Web Store Install Links**: Live across `docs/index.html`, `docs/vs/instant-data-scraper/index.html`, `docs/pro/index.html`, `README.md`, and all 4 directory blocks above → `https://chromewebstore.google.com/detail/plaintable-%E2%80%94-local-table/oglmmmaldacmijedlndlejodfmpidfoe`
- [x] **Pro Waitlist Form**: Live on `docs/pro/index.html` (opens in a new tab with `rel="noopener noreferrer"`) → `https://forms.gle/jY4KqRRV7tgUxXif9`
- [x] **Cloudflare Web Analytics (Docs Site Only)**: Cookie-free beacon installed before `</body>` on `docs/index.html`, `docs/privacy.html`, `docs/vs/instant-data-scraper/index.html`, and `docs/pro/index.html`, and disclosed as active in `docs/privacy.html` Section 5. *(Never injected into Chrome extension source files.)*

---

## Part 3: Support Email Reply Templates (`perrylu083@gmail.com`)

### 1. Bug Report / Extraction Issue

**Subject**: `Re: [Original Subject]`

```text
Hi [Name],

Thanks for sending this over — I've logged the issue and want to get it fixed cleanly.

Because PlainTable runs 100% locally in your browser, I can't see the page structure automatically. If it's a public page, could you share the URL (or, if it's behind a login, a sanitized HTML snippet of the table/list and whether it's a standard <table> or custom <div> cards)?

Once I reproduce and ship a fix, I'll reply here right away so you know when the update is live.

What were you trying to do when you hit this?

Best,
Perry
PlainTable (perrylu083@gmail.com)
```

---

### 2. Feature Request

**Subject**: `Re: [Original Subject]`

```text
Hi [Name],

Thanks for taking the time to suggest this — it's super helpful as I decide what to build next.

Core single-page extraction in PlainTable will always stay free and minimal, and I'm currently collecting ideas for both core improvements and optional local power features on the Pro waitlist:
https://luzaiping.github.io/plaintable/pro/

Quick question to help me prioritize it properly: how often do you run into this in your week?

What were you trying to do when you hit this?

Best,
Perry
PlainTable (perrylu083@gmail.com)
```

---

### 3. Refund / Pricing Inquiry (Future Pro Phase)

**Subject**: `Re: [Original Subject]`

```text
Hi [Name],

Happy to help with that right away.

[If requesting a refund]: No problem at all — I've processed a full refund on my side with no hoops to jump through. You should see it back on your original payment method within 5 to 10 business days depending on your bank. Core PlainTable remains free to use anytime.

[If asking about pricing]: Core single-page table and list extraction (UTF-8 CSV, Excel TSV, and AI Markdown) is free forever with no account required. PlainTable Pro is planned as a simple one-time lifetime license (no recurring subscription) for local power features like domain presets, single-page batch export, and custom templates. You can check the latest status here: https://luzaiping.github.io/plaintable/pro/

What were you trying to do when you hit this?

Best,
Perry
PlainTable (perrylu083@gmail.com)
```
