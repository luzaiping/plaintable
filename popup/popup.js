import { toCSV, toTSV, toExcelHTML, toMarkdownTable, sanitizeFilename } from "../lib/exporters.js";

const RESTRICTED_PREFIXES = [
  "chrome://",
  "chrome-extension://",
  "edge://",
  "about:",
  "devtools://",
  "view-source:",
  "https://chromewebstore.google.com/",
  "https://chrome.google.com/webstore",
];

const PREVIEW_MAX_ROWS = 3;
const PREVIEW_MAX_COLS = 4;

const state = {
  tabId: null,
  pageTitle: "",
  candidates: [],
  activeIndex: -1,
  busy: false,
  feedbackTimer: 0,
  lastFeedback: "",
  lastPreviewSignature: "",
};

const els = {
  stateBanner: document.getElementById("state-banner"),
  statusTitle: document.getElementById("status-title"),
  statusMeta: document.getElementById("status-meta"),
  emptyActions: document.getElementById("empty-actions"),
  emptyRescanBtn: document.getElementById("empty-rescan-btn"),
  readyView: document.getElementById("ready-view"),
  prevBtn: document.getElementById("prev-btn"),
  nextBtn: document.getElementById("next-btn"),
  regionCounter: document.getElementById("region-counter"),
  regionType: document.getElementById("region-type"),
  regionDims: document.getElementById("region-dims"),
  regionLabel: document.getElementById("region-label"),
  previewBody: document.getElementById("preview-body"),
  previewCaption: document.getElementById("preview-caption"),
  downloadCsvBtn: document.getElementById("download-csv-btn"),
  copyExcelBtn: document.getElementById("copy-excel-btn"),
  copyMdBtn: document.getElementById("copy-md-btn"),
  feedbackMsg: document.getElementById("feedback-msg"),
  rescanBtn: document.getElementById("rescan-btn"),
  clearBtn: document.getElementById("clear-btn"),
};

function isRestrictedUrl(url) {
  if (!url) {
    return false;
  }
  return RESTRICTED_PREFIXES.some((prefix) => url.startsWith(prefix));
}

function isRestrictedError(message) {
  const lower = String(message || "").toLowerCase();
  return (
    lower.includes("cannot access") ||
    lower.includes("extensions gallery") ||
    lower.includes("chrome://") ||
    lower.includes("restricted") ||
    lower.includes("scripting")
  );
}

function showFeedback(text, tone = "success", durationMs = 2600) {
  window.clearTimeout(state.feedbackTimer);
  els.feedbackMsg.dataset.tone = tone;

  let announcement = text;
  if (announcement && announcement === state.lastFeedback) {
    announcement += "\u00A0";
  }
  state.lastFeedback = announcement;
  els.feedbackMsg.textContent = announcement;

  if (text && durationMs > 0) {
    state.feedbackTimer = window.setTimeout(() => {
      els.feedbackMsg.textContent = "";
    }, durationMs);
  }
}

function setBannerState(mode, title, meta) {
  els.readyView.hidden = true;
  els.stateBanner.hidden = false;
  els.stateBanner.dataset.tone = mode;
  els.statusTitle.textContent = title;
  els.statusMeta.textContent = meta;
  els.emptyActions.hidden = mode !== "empty";
}

function renderPreviewTable(candidate) {
  const previewRows = Array.isArray(candidate.previewRows) ? candidate.previewRows : [];
  const signature = JSON.stringify([candidate.type, candidate.rows, candidate.cols, previewRows]);
  if (signature === state.lastPreviewSignature && els.previewBody.childElementCount > 0) {
    return;
  }
  state.lastPreviewSignature = signature;

  const tbody = els.previewBody;
  while (tbody.firstChild) {
    tbody.removeChild(tbody.firstChild);
  }

  const visibleRows = previewRows.slice(0, PREVIEW_MAX_ROWS);
  const colCount = Math.min(
    PREVIEW_MAX_COLS,
    Math.max(1, ...visibleRows.map((row) => (Array.isArray(row) ? row.length : 0)))
  );

  visibleRows.forEach((row, rowIdx) => {
    const tr = document.createElement("tr");
    const isHeaderRow = rowIdx === 0 && candidate.type === "table";
    if (isHeaderRow) {
      tr.className = "preview-head";
    }

    for (let c = 0; c < colCount; c += 1) {
      const cellEl = document.createElement(isHeaderRow ? "th" : "td");
      if (isHeaderRow) {
        cellEl.scope = "col";
      }
      const value = Array.isArray(row) && typeof row[c] === "string" ? row[c] : "";
      cellEl.textContent = value || "—";
      tr.appendChild(cellEl);
    }

    tbody.appendChild(tr);
  });

  const extraRows = Math.max(0, candidate.rows - visibleRows.length);
  const extraCols = Math.max(0, candidate.cols - colCount);
  if (extraRows > 0 || extraCols > 0) {
    const parts = [];
    if (extraRows > 0) {
      parts.push(`+${extraRows} more row${extraRows === 1 ? "" : "s"}`);
    }
    if (extraCols > 0) {
      parts.push(`+${extraCols} more col${extraCols === 1 ? "" : "s"}`);
    }
    els.previewCaption.textContent = `Preview (${parts.join(" · ")})`;
    els.previewCaption.hidden = false;
  } else {
    els.previewCaption.hidden = true;
  }
}

function renderReadyState() {
  const total = state.candidates.length;
  if (total === 0 || state.activeIndex < 0 || state.activeIndex >= total) {
    setBannerState(
      "empty",
      "No tables or repeating lists found",
      "Try scrolling or loading dynamic content, then click Rescan."
    );
    return;
  }

  const candidate = state.candidates[state.activeIndex];
  els.stateBanner.hidden = true;
  els.readyView.hidden = false;

  els.regionCounter.textContent = `${state.activeIndex + 1} / ${total}`;
  const isTable = candidate.type === "table";
  els.regionType.textContent = isTable ? "Table" : "List";
  els.regionType.dataset.type = isTable ? "table" : "list";
  els.regionDims.textContent = `${candidate.rows} row${candidate.rows === 1 ? "" : "s"} × ${candidate.cols} col${candidate.cols === 1 ? "" : "s"}`;
  els.regionLabel.textContent = candidate.label || (isTable ? "HTML Table" : "Repeating List");

  const multiRegion = total > 1;
  els.prevBtn.disabled = !multiRegion || state.busy;
  els.nextBtn.disabled = !multiRegion || state.busy;
  els.downloadCsvBtn.disabled = state.busy;
  els.copyExcelBtn.disabled = state.busy;
  els.copyMdBtn.disabled = state.busy;
  els.rescanBtn.disabled = state.busy;
  els.clearBtn.disabled = state.busy;

  renderPreviewTable(candidate);
}

function legacyCopyText(text) {
  const previousFocus = document.activeElement;
  const field = document.createElement("textarea");
  field.value = text;
  field.setAttribute("readonly", "");
  field.style.position = "fixed";
  field.style.top = "0";
  field.style.left = "-9999px";
  field.style.opacity = "0";
  document.body.appendChild(field);
  field.focus();
  field.select();

  try {
    return document.execCommand("copy");
  } finally {
    field.remove();
    if (previousFocus instanceof HTMLElement) {
      previousFocus.focus({ preventScroll: true });
    }
  }
}

async function copyToClipboard(text) {
  if (navigator.clipboard && typeof navigator.clipboard.writeText === "function") {
    try {
      await navigator.clipboard.writeText(text);
      return true;
    } catch {
      // Fallback below for restricted clipboard permissions
    }
  }
  return legacyCopyText(text);
}

async function copyRichToClipboard(plainText, htmlText) {
  if (
    htmlText &&
    navigator.clipboard &&
    typeof navigator.clipboard.write === "function" &&
    typeof ClipboardItem === "function"
  ) {
    try {
      const item = new ClipboardItem({
        "text/plain": new Blob([plainText], { type: "text/plain" }),
        "text/html": new Blob([htmlText], { type: "text/html" }),
      });
      await navigator.clipboard.write([item]);
      return true;
    } catch {
      // Fall back to plain-text TSV copy if rich ClipboardItem write is rejected
    }
  }
  return copyToClipboard(plainText);
}

function triggerCsvDownload(csvText, title) {
  const filename = `${sanitizeFilename(title)}.csv`;
  const blob = new Blob([csvText], { type: "text/csv;charset=utf-8" });
  const objectUrl = URL.createObjectURL(blob);
  const link = document.createElement("a");
  link.href = objectUrl;
  link.download = filename;
  link.style.display = "none";
  document.body.appendChild(link);
  link.click();
  link.remove();
  window.setTimeout(() => {
    URL.revokeObjectURL(objectUrl);
  }, 1500);
}

async function ensureDetectorInjected(tabId) {
  await chrome.scripting.executeScript({
    target: { tabId },
    files: ["content/detector.js"],
  });
}

async function sendTabMessage(payload) {
  if (typeof state.tabId !== "number") {
    return { ok: false, error: "No active tab." };
  }
  return chrome.tabs.sendMessage(state.tabId, payload);
}

function setInteractiveDisabled(disabled) {
  const multiRegion = state.candidates.length > 1;
  els.prevBtn.disabled = !multiRegion || disabled;
  els.nextBtn.disabled = !multiRegion || disabled;
  els.downloadCsvBtn.disabled = disabled;
  els.copyExcelBtn.disabled = disabled;
  els.copyMdBtn.disabled = disabled;
  els.rescanBtn.disabled = disabled;
  els.clearBtn.disabled = disabled;
}

async function scanActiveTab(options = {}) {
  if (state.busy) {
    return;
  }

  const forceRescan = Boolean(options.forceRescan);
  const preserveSelection = Boolean(options.preserveSelection);
  const keepReadyLayout = forceRescan && !els.readyView.hidden;

  state.busy = true;
  let busyUiTimer = 0;
  let busyUiShown = false;

  if (keepReadyLayout) {
    // Only show disabled state + "Rescanning…" if the scan actually takes longer than 180ms;
    // avoids a ~10ms gray-out strobe on buttons and feedback text for fast local scans.
    busyUiTimer = window.setTimeout(() => {
      busyUiShown = true;
      setInteractiveDisabled(true);
      showFeedback("Rescanning…", "neutral", 0);
    }, 180);
  } else {
    state.lastPreviewSignature = "";
    showFeedback("", "neutral", 0);
    setBannerState("scanning", "Scanning current page…", "Detecting tables and repeating lists locally.");
  }

  try {
    const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });

    if (!tab || typeof tab.id !== "number") {
      state.tabId = null;
      state.candidates = [];
      state.activeIndex = -1;
      setBannerState("restricted", "No active tab found", "Open a standard webpage and click PlainTable again.");
      return;
    }

    if (isRestrictedUrl(tab.url)) {
      state.tabId = null;
      state.candidates = [];
      state.activeIndex = -1;
      setBannerState(
        "restricted",
        "Page cannot be inspected",
        "Chrome blocks extensions on internal browser and Chrome Web Store pages."
      );
      return;
    }

    state.tabId = tab.id;
    state.pageTitle = tab.title || "";

    await ensureDetectorInjected(tab.id);
    const response = await sendTabMessage({
      type: "PLAIN_TABLE_SCAN",
      forceRescan,
      preserveSelection,
    });

    if (!response || !response.ok) {
      state.candidates = [];
      state.activeIndex = -1;
      setBannerState(
        "empty",
        "Unable to scan this page",
        (response && response.error) || "Reload the page and click PlainTable again."
      );
      return;
    }

    state.pageTitle = response.title || state.pageTitle;
    state.candidates = Array.isArray(response.candidates) ? response.candidates : [];
    const returnedIndex =
      typeof response.activeIndex === "number" &&
      Number.isInteger(response.activeIndex) &&
      response.activeIndex >= 0 &&
      response.activeIndex < state.candidates.length
        ? response.activeIndex
        : state.candidates.length > 0
          ? 0
          : -1;
    state.activeIndex = returnedIndex;
    state.busy = false;
    window.clearTimeout(busyUiTimer);
    renderReadyState();
    if (keepReadyLayout && state.candidates.length > 0) {
      showFeedback(`Rescanned (${state.candidates.length} found)`, "neutral", 1800);
    }
  } catch (error) {
    state.candidates = [];
    state.activeIndex = -1;
    const message = error instanceof Error ? error.message : String(error);
    if (isRestrictedError(message)) {
      setBannerState(
        "restricted",
        "Page cannot be inspected",
        "Browser restricts local script injection on this page."
      );
      return;
    }
    setBannerState("empty", "Unable to scan this page", "Reload the tab and click PlainTable again.");
  } finally {
    window.clearTimeout(busyUiTimer);
    state.busy = false;
    if (busyUiShown && !els.readyView.hidden) {
      setInteractiveDisabled(false);
    }
  }
}

async function selectRegion(nextIndex) {
  if (state.busy || state.candidates.length === 0) {
    return;
  }
  const total = state.candidates.length;
  const wrappedIndex = ((nextIndex % total) + total) % total;

  try {
    const response = await sendTabMessage({ type: "PLAIN_TABLE_SELECT", index: wrappedIndex });
    if (!response || !response.ok) {
      showFeedback((response && response.error) || "Region changed. Click Rescan.", "error", 3500);
      return;
    }

    state.activeIndex = wrappedIndex;
    state.candidates[wrappedIndex] = {
      ...state.candidates[wrappedIndex],
      type: response.type,
      label: response.label,
      rows: response.rows,
      cols: response.cols,
      previewRows: response.previewRows,
    };
    renderReadyState();
  } catch {
    showFeedback("Connection lost. Click Rescan.", "error", 3500);
  }
}

async function extractCurrentRows() {
  if (state.activeIndex < 0 || state.activeIndex >= state.candidates.length) {
    return null;
  }
  try {
    const response = await sendTabMessage({
      type: "PLAIN_TABLE_EXTRACT",
      index: state.activeIndex,
    });
    if (!response || !response.ok || !Array.isArray(response.rows) || response.rows.length === 0) {
      showFeedback((response && response.error) || "Nothing to export. Try Rescan.", "error", 3500);
      return null;
    }
    return response;
  } catch {
    showFeedback("Could not read region. Click Rescan.", "error", 3500);
    return null;
  }
}

async function handleDownloadCsv() {
  const extracted = await extractCurrentRows();
  if (!extracted) {
    return;
  }
  const csv = toCSV(extracted.rows);
  if (!csv) {
    showFeedback("No non-empty cells to export.", "error");
    return;
  }
  triggerCsvDownload(csv, extracted.title || state.pageTitle);
  showFeedback("Downloaded!", "success");
}

async function handleCopy(format) {
  const extracted = await extractCurrentRows();
  if (!extracted) {
    return;
  }

  if (format === "excel") {
    const tsv = toTSV(extracted.rows);
    const html = toExcelHTML(extracted.rows, extracted.richRows);
    if (!tsv && !html) {
      showFeedback("No non-empty cells to copy.", "error");
      return;
    }
    const copied = await copyRichToClipboard(tsv, html);
    if (copied) {
      showFeedback("Copied for Excel!", "success");
    } else {
      showFeedback("Copy failed. Please try again.", "error", 3500);
    }
    return;
  }

  const output = toMarkdownTable(extracted.rows);
  if (!output) {
    showFeedback("No non-empty cells to copy.", "error");
    return;
  }

  const copied = await copyToClipboard(output);
  if (copied) {
    showFeedback("Copied Markdown!", "success");
  } else {
    showFeedback("Copy failed. Please try again.", "error", 3500);
  }
}

async function handleClearHighlight() {
  try {
    const response = await sendTabMessage({ type: "PLAIN_TABLE_CLEAR" });
    if (response && response.ok) {
      showFeedback("Highlight cleared", "neutral", 2000);
    } else {
      showFeedback("Could not clear highlight.", "error");
    }
  } catch {
    showFeedback("Page tab is no longer reachable.", "error");
  }
}

function bindEvents() {
  els.prevBtn.addEventListener("click", () => {
    void selectRegion(state.activeIndex - 1);
  });

  els.nextBtn.addEventListener("click", () => {
    void selectRegion(state.activeIndex + 1);
  });

  els.downloadCsvBtn.addEventListener("click", () => {
    void handleDownloadCsv();
  });

  els.copyExcelBtn.addEventListener("click", () => {
    void handleCopy("excel");
  });

  els.copyMdBtn.addEventListener("click", () => {
    void handleCopy("markdown");
  });

  els.rescanBtn.addEventListener("click", () => {
    void scanActiveTab({ forceRescan: true });
  });

  els.emptyRescanBtn.addEventListener("click", () => {
    void scanActiveTab({ forceRescan: true });
  });

  els.clearBtn.addEventListener("click", () => {
    void handleClearHighlight();
  });
}

document.addEventListener("DOMContentLoaded", () => {
  bindEvents();
  void scanActiveTab({ preserveSelection: true });
});
