/**
 * PlainTable pure export formatters (zero dependencies, browser + Node testable).
 * All functions are pure and strictly local with no external dependencies.
 */

const UTF8_BOM = "\uFEFF";

/**
 * Normalize a single cell value:
 * - Converts null/undefined to ""
 * - Normalizes CRLF/CR line endings to LF
 * - Replaces NBSP with regular spaces
 * - Collapses consecutive horizontal whitespace and trims each line
 * - Removes empty blank lines and trims leading/trailing whitespace
 *
 * @param {unknown} value
 * @returns {string}
 */
export function normalizeCell(value) {
  if (value === null || value === undefined) {
    return "";
  }

  const normalized = String(value)
    .replace(/\r\n?/g, "\n")
    .replace(/\u00A0/g, " ");

  const lines = normalized
    .split("\n")
    .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
    .filter((line) => line.length > 0);

  return lines.join("\n").trim();
}

/**
 * Normalize a 2D array of tabular rows:
 * - Normalizes every cell via normalizeCell
 * - Pads ragged rows with "" so every row has identical column length
 * - Returns [] for empty or zero-column inputs
 *
 * @param {unknown[][]} rows
 * @returns {string[][]}
 */
export function normalizeRows(rows) {
  if (!Array.isArray(rows) || rows.length === 0) {
    return [];
  }

  let maxCols = 0;
  const cleaned = rows.map((row) => {
    if (!Array.isArray(row)) {
      return [];
    }
    if (row.length > maxCols) {
      maxCols = row.length;
    }
    return row.map((cell) => normalizeCell(cell));
  });

  if (maxCols === 0) {
    return [];
  }

  return cleaned.map((row) => {
    if (row.length === maxCols) {
      return row;
    }
    const padded = row.slice();
    while (padded.length < maxCols) {
      padded.push("");
    }
    return padded;
  });
}

/**
 * Flatten any internal newlines or tabs in a normalized cell to single spaces.
 *
 * @param {string} cell
 * @returns {string}
 */
function flattenSingleLine(cell) {
  return cell.replace(/[\t\r\n]+/g, " ").replace(/ {2,}/g, " ").trim();
}

/**
 * Escape a single cell per RFC 4180.
 *
 * @param {string} cell
 * @returns {string}
 */
function escapeCSVCell(cell) {
  if (/[",\r\n]/.test(cell)) {
    return `"${cell.replace(/"/g, '""')}"`;
  }
  return cell;
}

/**
 * Serialize tabular rows as RFC 4180 CSV with UTF-8 BOM for Excel compatibility.
 * Uses CRLF (\r\n) line endings. Returns "" for empty inputs.
 *
 * @param {unknown[][]} rows
 * @returns {string}
 */
export function toCSV(rows) {
  const normalized = normalizeRows(rows);
  if (normalized.length === 0) {
    return "";
  }

  const lines = normalized.map((row) => row.map(escapeCSVCell).join(","));
  return UTF8_BOM + lines.join("\r\n");
}

/**
 * Serialize tabular rows as TSV for direct paste into Excel / Google Sheets.
 * Internal tabs and newlines are flattened to spaces so pasted data never breaks columns/rows.
 * Uses CRLF (\r\n) line endings. Returns "" for empty inputs.
 *
 * @param {unknown[][]} rows
 * @returns {string}
 */
export function toTSV(rows) {
  const normalized = normalizeRows(rows);
  if (normalized.length === 0) {
    return "";
  }

  const lines = normalized.map((row) => row.map(flattenSingleLine).join("\t"));
  return lines.join("\r\n");
}

/**
 * Serialize tabular rows as a GitHub-Flavored Markdown table for AI prompts.
 * Escapes "|" as "\|" and flattens internal newlines to spaces.
 * Handles 1-row tables, ragged rows, empty cells, and empty inputs.
 *
 * @param {unknown[][]} rows
 * @returns {string}
 */
export function toMarkdownTable(rows) {
  const normalized = normalizeRows(rows);
  if (normalized.length === 0) {
    return "";
  }

  const escapeMdCell = (cell) => flattenSingleLine(cell).replace(/\|/g, "\\|");
  const formatRow = (row) => `| ${row.map(escapeMdCell).join(" | ")} |`;

  const colCount = normalized[0].length;
  const headerLine = formatRow(normalized[0]);
  const separatorLine = `| ${Array(colCount).fill("---").join(" | ")} |`;
  const bodyLines = normalized.slice(1).map(formatRow);

  return [headerLine, separatorLine, ...bodyLines].join("\n");
}

/**
 * Escape text for safe inclusion inside HTML table cells.
 *
 * @param {string} value
 * @returns {string}
 */
function escapeHTML(value) {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

const MIN_EXCEL_COL_WIDTH_PX = 76;
const MAX_EXCEL_COL_WIDTH_PX = 300;

/**
 * Estimate a comfortable Excel column width in pixels for a single-line cell string.
 * Accounts for wide CJK/emoji characters and caps extremes so spreadsheets stay readable.
 *
 * @param {string} text
 * @returns {number}
 */
function estimateCellWidthPx(text) {
  if (!text) {
    return 0;
  }
  let units = 0;
  for (const ch of text) {
    const code = ch.codePointAt(0) || 0;
    if (code >= 0x2e80) {
      units += 1.85;
    } else if (/[ilI.,:;!'|]/.test(ch)) {
      units += 0.55;
    } else if (/[A-ZMW@#%&]/.test(ch)) {
      units += 1.1;
    } else {
      units += 1.0;
    }
  }
  return Math.round(units * 7.5 + 22);
}

/**
 * Convert pixels to Excel points (96 DPI -> 72 pt/in = 0.75) rounded to 0.5pt.
 *
 * @param {number} px
 * @returns {number}
 */
function pxToPt(px) {
  return Math.round(px * 0.75 * 2) / 2;
}

/**
 * Compute clamped per-column widths (in px) from placed cells, honoring multi-column spans.
 *
 * @param {number} colCount
 * @param {number[]} singleColMaxPx
 * @param {Array<{ startCol: number, colSpan: number, neededPx: number }>} spanConstraints
 * @returns {number[]}
 */
function finalizeColumnWidths(colCount, singleColMaxPx, spanConstraints) {
  const widths = Array.from({ length: colCount }, (_, c) =>
    Math.max(MIN_EXCEL_COL_WIDTH_PX, Math.min(MAX_EXCEL_COL_WIDTH_PX, singleColMaxPx[c] || 0))
  );

  for (const constraint of spanConstraints) {
    const endCol = Math.min(colCount, constraint.startCol + constraint.colSpan);
    const spanLen = endCol - constraint.startCol;
    if (spanLen <= 0) {
      continue;
    }
    const targetTotal = Math.min(constraint.neededPx, MAX_EXCEL_COL_WIDTH_PX * spanLen);
    let currentTotal = 0;
    for (let c = constraint.startCol; c < endCol; c += 1) {
      currentTotal += widths[c];
    }
    if (currentTotal < targetTotal) {
      const extraPerCol = Math.ceil((targetTotal - currentTotal) / spanLen);
      for (let c = constraint.startCol; c < endCol; c += 1) {
        widths[c] = Math.min(MAX_EXCEL_COL_WIDTH_PX, widths[c] + extraPerCol);
      }
    }
  }

  return widths;
}

const EXCEL_TABLE_STYLE =
  'th{text-align:center;vertical-align:middle;}' +
  'td{text-align:left;vertical-align:middle;}' +
  '.rh{text-align:left;}' +
  '.txt{mso-number-format:"\\@";}';

/**
 * Detect strings that Excel silently reformats or corrupts on HTML paste
 * (ISO/slashed dates, version/fraction-like labels such as "10/11" or "11.4.4",
 * leading-zero IDs, or 12+ digit identifiers) while leaving normal numbers numeric.
 *
 * @param {string} text
 * @returns {boolean}
 */
function shouldPreserveAsExcelText(text) {
  if (!text) {
    return false;
  }
  return (
    /^\d{4}[-/.]\d{1,2}(?:[-/.]\d{1,2})?$/.test(text) ||
    /^\d{1,2}[-/]\d{1,2}(?:[-/]\d{2,4})?$/.test(text) ||
    /^\d+(?:\.\d+){2,}$/.test(text) ||
    /^0\d+$/.test(text) ||
    /^\d{12,}$/.test(text)
  );
}

/**
 * Build an Excel-friendly <colgroup> definition with both px width and mso-width-source pt hints.
 *
 * @param {number[]} colWidthsPx
 * @returns {string}
 */
function buildColGroupHTML(colWidthsPx) {
  if (colWidthsPx.length === 0) {
    return "";
  }
  const cols = colWidthsPx.map(
    (px) => `<col width="${px}" style="mso-width-source:userset;width:${pxToPt(px)}pt">`
  );
  return `<colgroup>${cols.join("")}</colgroup>`;
}

/**
 * Serialize tabular data as minimal semantic HTML for Excel / Google Sheets clipboard paste.
 * When `richRows` (cell objects with optional colSpan/rowSpan/isHeader) is supplied,
 * native merged cells are preserved via colspan/rowspan attributes.
 * Includes adaptive per-column width hints (<colgroup> + first-cell width), unified cell alignment
 * (column headers centered, row headers and data cells left-aligned), and Excel text guards for
 * dates/slash strings/leading-zero IDs while keeping normal numbers numeric.
 * Otherwise falls back to flat 2D `rows`. All cell text is strictly HTML-escaped.
 *
 * @param {unknown[][]} rows
 * @param {Array<Array<{ text?: unknown, isHeader?: boolean, colSpan?: number, rowSpan?: number }>> | null} [richRows]
 * @returns {string}
 */
export function toExcelHTML(rows, richRows = null) {
  /** @type {Array<Array<{ tag: "th" | "td", colSpan: number, rowSpan: number, colIndex: number, text: string }>>} */
  const placedRows = [];
  /** @type {number[]} */
  const singleColMaxPx = [];
  /** @type {Array<{ startCol: number, colSpan: number, neededPx: number }>} */
  const spanConstraints = [];
  let maxCols = 0;
  let hasContent = false;

  if (Array.isArray(richRows) && richRows.length > 0) {
    /** @type {boolean[][]} */
    const occupied = [];

    for (let r = 0; r < richRows.length; r += 1) {
      const row = richRows[r];
      if (!Array.isArray(row)) {
        continue;
      }
      if (!occupied[r]) {
        occupied[r] = [];
      }
      const placedCells = [];
      let c = 0;

      for (const cell of row) {
        if (!cell || typeof cell !== "object") {
          continue;
        }
        while (occupied[r][c]) {
          c += 1;
        }
        const colSpan =
          Number.isInteger(cell.colSpan) && cell.colSpan > 1 ? Math.min(100, cell.colSpan) : 1;
        const rowSpan =
          Number.isInteger(cell.rowSpan) && cell.rowSpan > 1 ? Math.min(200, cell.rowSpan) : 1;

        for (let dr = 0; dr < rowSpan; dr += 1) {
          if (!occupied[r + dr]) {
            occupied[r + dr] = [];
          }
          for (let dc = 0; dc < colSpan; dc += 1) {
            occupied[r + dr][c + dc] = true;
          }
        }

        const cleaned = flattenSingleLine(normalizeCell(cell.text));
        if (cleaned.length > 0) {
          hasContent = true;
        }

        const neededPx = estimateCellWidthPx(cleaned);
        if (colSpan === 1) {
          singleColMaxPx[c] = Math.max(singleColMaxPx[c] || 0, neededPx);
        } else if (neededPx > 0) {
          spanConstraints.push({ startCol: c, colSpan, neededPx });
        }

        if (c + colSpan > maxCols) {
          maxCols = c + colSpan;
        }

        placedCells.push({
          tag: cell.isHeader ? "th" : "td",
          colSpan,
          rowSpan,
          colIndex: c,
          text: cleaned,
        });
        c += colSpan;
      }

      placedRows.push(placedCells);
    }
  } else {
    const normalized = normalizeRows(rows);
    if (normalized.length === 0) {
      return "";
    }
    maxCols = normalized[0].length;
    for (const row of normalized) {
      const placedCells = row.map((cell, c) => {
        const cleaned = flattenSingleLine(cell);
        if (cleaned.length > 0) {
          hasContent = true;
        }
        singleColMaxPx[c] = Math.max(singleColMaxPx[c] || 0, estimateCellWidthPx(cleaned));
        return {
          tag: /** @type {"td"} */ ("td"),
          colSpan: 1,
          rowSpan: 1,
          colIndex: c,
          text: cleaned,
        };
      });
      placedRows.push(placedCells);
    }
  }

  if (!hasContent || placedRows.length === 0 || maxCols === 0) {
    return "";
  }

  const colWidthsPx = finalizeColumnWidths(maxCols, singleColMaxPx, spanConstraints);
  const colWidthApplied = new Array(maxCols).fill(false);

  const trParts = placedRows.map((cells) => {
    const hasDataCell = cells.some((cell) => cell.tag === "td");
    const cellsHtml = cells.map((cell) => {
      let attrs = "";
      const classes = [];
      const styles = [];

      if (cell.colSpan > 1) {
        attrs += ` colspan="${cell.colSpan}"`;
      }
      if (cell.rowSpan > 1) {
        attrs += ` rowspan="${cell.rowSpan}"`;
      }
      if (cell.colSpan === 1 && !colWidthApplied[cell.colIndex]) {
        const px = colWidthsPx[cell.colIndex];
        attrs += ` width="${px}"`;
        styles.push(`width:${pxToPt(px)}pt`);
        colWidthApplied[cell.colIndex] = true;
      }
      if (cell.tag === "th" && hasDataCell) {
        classes.push("rh");
        styles.push("text-align:left");
      }
      if (shouldPreserveAsExcelText(cell.text)) {
        classes.push("txt");
        styles.push("mso-number-format:\\@");
      }
      if (classes.length > 0) {
        attrs += ` class="${classes.join(" ")}"`;
      }
      if (styles.length > 0) {
        attrs += ` style="${styles.join(";")}"`;
      }
      return `<${cell.tag}${attrs}>${escapeHTML(cell.text)}</${cell.tag}>`;
    });
    return `<tr>${cellsHtml.join("")}</tr>`;
  });

  const colGroup = buildColGroupHTML(colWidthsPx);
  return (
    `<!DOCTYPE html><html><head><meta charset="utf-8"><style>${EXCEL_TABLE_STYLE}</style></head>` +
    `<body><table>${colGroup}${trParts.join("")}</table></body></html>`
  );
}

/**
 * Produce a safe download filename stem from a webpage title.
 *
 * @param {string} title
 * @param {string} [fallback="plaintable-export"]
 * @returns {string}
 */
export function sanitizeFilename(title, fallback = "plaintable-export") {
  const base = normalizeCell(title)
    .replace(/[\r\n]+/g, " ")
    .replace(/[<>:"/\\|?*\u0000-\u001F]/g, " ")
    .replace(/\s+/g, "-")
    .replace(/[-._]+$/g, "")
    .replace(/^[-._]+/g, "")
    .slice(0, 80);

  return base || fallback;
}
