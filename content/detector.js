(() => {
  if (globalThis.__PLAIN_TABLE_DETECTOR_LOADED__) {
    return;
  }
  globalThis.__PLAIN_TABLE_DETECTOR_LOADED__ = true;

  const OVERLAY_ID = "__plain-table-highlight__";
  const OVERLAY_ATTR = "data-plain-table-overlay";
  const MAX_CANDIDATES = 25;
  const MAX_IFRAME_DEPTH = 4;
  const MAX_IFRAME_COUNT = 20;
  const MIN_IFRAME_WIDTH = 60;
  const MIN_IFRAME_HEIGHT = 40;
  const PREVIEW_MAX_ROWS = 3;
  const PREVIEW_MAX_COLS = 4;
  const PREVIEW_CELL_MAX_CHARS = 60;
  const SCROLL_TOP_OFFSET = 80;

  const IGNORED_TAGS = new Set([
    "SCRIPT",
    "STYLE",
    "NOSCRIPT",
    "TEMPLATE",
    "SVG",
    "HEAD",
    "META",
    "LINK",
    "IFRAME",
    "OBJECT",
    "EMBED",
    "CANVAS",
  ]);

  const BLOCK_TAGS = new Set([
    "ADDRESS",
    "ARTICLE",
    "ASIDE",
    "BLOCKQUOTE",
    "DD",
    "DIV",
    "DL",
    "DT",
    "FIGCAPTION",
    "FIGURE",
    "FOOTER",
    "H1",
    "H2",
    "H3",
    "H4",
    "H5",
    "H6",
    "HEADER",
    "LI",
    "MAIN",
    "NAV",
    "OL",
    "P",
    "PRE",
    "SECTION",
    "TR",
    "UL",
  ]);

  const INLINE_PHRASING_TAGS = new Set([
    "A",
    "ABBR",
    "B",
    "BDI",
    "BDO",
    "CITE",
    "CODE",
    "DATA",
    "DEL",
    "DFN",
    "EM",
    "I",
    "INS",
    "KBD",
    "MARK",
    "Q",
    "S",
    "SAMP",
    "SMALL",
    "SPAN",
    "STRONG",
    "SUB",
    "SUP",
    "TIME",
    "U",
    "VAR",
  ]);

  const NOISE_CLASS_TOKENS = new Set([
    "active",
    "selected",
    "current",
    "open",
    "closed",
    "hover",
    "focus",
    "focused",
    "first",
    "last",
    "odd",
    "even",
    "featured",
    "highlighted",
    "expanded",
    "collapsed",
    "visible",
    "show",
    "hide",
    "new",
    "unread",
    "read",
  ]);

  const NON_DATA_TABLE_CLASS_RE =
    /\b(navbox|navbox-inner|navbox-subgroup|ambox|ombox|tmbox|cmbox|fmbox|imbox|mbox-small|multicol|toc|mw-toc|vector-toc|sistersitebox|metadata)\b/i;

  const NON_DATA_LIST_CLASS_RE =
    /\b(breadcrumb|pagination|pager|navbar|nav-menu|topbar|toolbar|toc|mw-toc|vector-toc|navbox|catlinks|mw-normal-catlinks|mw-editsection|reflist|references|mw-references-wrap|hatnote|ambox|ombox|tmbox|cmbox|fmbox|imbox|mbox-text)\b/i;

  /** @type {Array<{ element: Element, frameDoc: Document, frameChain: Element[], type: "table" | "list", mode: "html-table" | "aria-table" | "dl" | "list", skipNestedTables?: boolean, label: string, score: number, rowCount: number, colCount: number, previewRows: string[][], clusterKey?: string }>} */
  let candidates = [];
  let activeIndex = -1;
  let hasScanned = false;
  let highlightVisible = false;

  /** @type {HTMLDivElement | null} */
  let overlayEl = null;
  /** @type {HTMLDivElement | null} */
  let overlayBadgeEl = null;
  let rafId = 0;
  let settleTimerId = 0;
  let settleFramesRemaining = 0;
  /** @type {Set<Window>} */
  const attachedWindows = new Set();

  function getDocOf(el) {
    return (el && el.ownerDocument) || document;
  }

  function getWinOf(el) {
    const doc = getDocOf(el);
    return (doc && doc.defaultView) || window;
  }

  function isCandidateConnected(candidate) {
    if (!candidate || !candidate.element || !candidate.element.isConnected) {
      return false;
    }
    const chain = candidate.frameChain || [];
    for (const frameEl of chain) {
      if (!frameEl || !frameEl.isConnected) {
        return false;
      }
    }
    return true;
  }

  function getFrameContentOriginAndClip(frameEl) {
    const fRect = frameEl.getBoundingClientRect();
    const style = getWinOf(frameEl).getComputedStyle(frameEl);
    const bLeft = parseFloat(style.borderLeftWidth) || 0;
    const bTop = parseFloat(style.borderTopWidth) || 0;
    const bRight = parseFloat(style.borderRightWidth) || 0;
    const bBottom = parseFloat(style.borderBottomWidth) || 0;
    const pLeft = parseFloat(style.paddingLeft) || 0;
    const pTop = parseFloat(style.paddingTop) || 0;
    const pRight = parseFloat(style.paddingRight) || 0;
    const pBottom = parseFloat(style.paddingBottom) || 0;
    return {
      originX: fRect.left + bLeft + pLeft,
      originY: fRect.top + bTop + pTop,
      clipRight: fRect.right - bRight - pRight,
      clipBottom: fRect.bottom - bBottom - pBottom,
    };
  }

  const CLIP_OVERFLOW_VALUES = new Set(["auto", "scroll", "hidden", "clip"]);

  function clipRectToAncestors(el, rect) {
    const doc = getDocOf(el);
    const win = getWinOf(el);
    let { top, left, right, bottom } = rect;
    let parent = el.parentElement;
    let steps = 0;

    while (parent && parent !== doc.body && parent !== doc.documentElement && steps < 20) {
      const style = win.getComputedStyle(parent);
      const overflowX = (style.overflowX || style.overflow || "visible").toLowerCase();
      const overflowY = (style.overflowY || style.overflow || "visible").toLowerCase();
      const clipX = CLIP_OVERFLOW_VALUES.has(overflowX);
      const clipY = CLIP_OVERFLOW_VALUES.has(overflowY);

      if (clipX || clipY) {
        const pRect = parent.getBoundingClientRect();
        if (pRect.width >= 1 && pRect.height >= 1) {
          if (clipX) {
            const bLeft = parseFloat(style.borderLeftWidth) || 0;
            const bRight = parseFloat(style.borderRightWidth) || 0;
            left = Math.max(left, pRect.left + bLeft);
            right = Math.min(right, pRect.right - bRight);
          }
          if (clipY) {
            const bTop = parseFloat(style.borderTopWidth) || 0;
            const bBottom = parseFloat(style.borderBottomWidth) || 0;
            top = Math.max(top, pRect.top + bTop);
            bottom = Math.min(bottom, pRect.bottom - bBottom);
          }
          if (bottom <= top || right <= left) {
            return { top, left, right: left, bottom: top, width: 0, height: 0 };
          }
        }
      }

      parent = parent.parentElement;
      steps += 1;
    }

    return { top, left, right, bottom, width: Math.max(0, right - left), height: Math.max(0, bottom - top) };
  }

  function getElementRectInTopViewport(el, frameChain = [], clipToFrames = true) {
    const rawRect = el.getBoundingClientRect();
    let top = rawRect.top;
    let left = rawRect.left;
    let right = rawRect.right;
    let bottom = rawRect.bottom;

    if (clipToFrames) {
      const clipped = clipRectToAncestors(el, { top, left, right, bottom });
      if (clipped.width < 1 || clipped.height < 1) {
        return clipped;
      }
      top = clipped.top;
      left = clipped.left;
      right = clipped.right;
      bottom = clipped.bottom;
    }

    if (Array.isArray(frameChain) && frameChain.length > 0) {
      for (let i = frameChain.length - 1; i >= 0; i -= 1) {
        const frameEl = frameChain[i];
        const { originX, originY, clipRight, clipBottom } = getFrameContentOriginAndClip(frameEl);
        top += originY;
        bottom += originY;
        left += originX;
        right += originX;
        if (clipToFrames) {
          top = Math.max(top, originY);
          left = Math.max(left, originX);
          bottom = Math.min(bottom, clipBottom);
          right = Math.min(right, clipRight);
          const clippedFrame = clipRectToAncestors(frameEl, { top, left, right, bottom });
          if (clippedFrame.width < 1 || clippedFrame.height < 1) {
            return clippedFrame;
          }
          top = clippedFrame.top;
          left = clippedFrame.left;
          right = clippedFrame.right;
          bottom = clippedFrame.bottom;
        }
      }
    }

    const width = Math.max(0, right - left);
    const height = Math.max(0, bottom - top);
    return {
      top,
      left,
      right: left + width,
      bottom: top + height,
      width,
      height,
    };
  }

  function isFrameVisible(frameEl) {
    if (!frameEl || frameEl.nodeType !== Node.ELEMENT_NODE || !frameEl.isConnected) {
      return false;
    }
    if (frameEl.hidden || (typeof frameEl.hasAttribute === "function" && frameEl.hasAttribute("hidden"))) {
      return false;
    }
    const style = getWinOf(frameEl).getComputedStyle(frameEl);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse" ||
      parseFloat(style.opacity) === 0
    ) {
      return false;
    }
    const rect = frameEl.getBoundingClientRect();
    if (rect.width < MIN_IFRAME_WIDTH || rect.height < MIN_IFRAME_HEIGHT) {
      return false;
    }
    return !isClippedByCollapsedAncestor(frameEl);
  }

  function collectFrameContexts() {
    /** @type {Array<{ doc: Document, win: Window, frameChain: Element[] }>} */
    const contexts = [{ doc: document, win: window, frameChain: [] }];
    const visitedDocs = new Set([document]);

    function walk(ctx, depth) {
      if (depth >= MAX_IFRAME_DEPTH || contexts.length >= MAX_IFRAME_COUNT) {
        return;
      }
      let frames;
      try {
        frames = Array.from(ctx.doc.querySelectorAll("iframe, frame"));
      } catch {
        return;
      }

      for (const frameEl of frames) {
        if (contexts.length >= MAX_IFRAME_COUNT) {
          return;
        }
        if (!isFrameVisible(frameEl)) {
          continue;
        }

        let frameDoc = null;
        let frameWin = null;
        try {
          frameDoc = frameEl.contentDocument;
          frameWin = frameEl.contentWindow || (frameDoc && frameDoc.defaultView) || null;
          // Probe readable access; cross-origin or opaque sandboxed frames throw SecurityError
          if (!frameDoc || !frameDoc.documentElement || !frameDoc.body) {
            continue;
          }
          void frameDoc.querySelectorAll;
        } catch {
          continue;
        }

        if (visitedDocs.has(frameDoc)) {
          continue;
        }
        visitedDocs.add(frameDoc);

        const childCtx = {
          doc: frameDoc,
          win: frameWin || ctx.win,
          frameChain: [...ctx.frameChain, frameEl],
        };
        contexts.push(childCtx);
        walk(childCtx, depth + 1);
      }
    }

    walk(contexts[0], 0);
    return contexts;
  }

  function isOverlayNode(node) {
    if (!node || node.nodeType !== Node.ELEMENT_NODE) {
      return false;
    }
    const el = /** @type {Element} */ (node);
    return el.id === OVERLAY_ID || el.hasAttribute(OVERLAY_ATTR);
  }

  function normalizeText(raw) {
    if (!raw) {
      return "";
    }
    return String(raw)
      .replace(/\r\n?/g, "\n")
      .replace(/\u00A0/g, " ")
      .split("\n")
      .map((line) => line.replace(/[ \t\f\v]+/g, " ").trim())
      .filter((line) => line.length > 0)
      .join("\n")
      .trim();
  }

  function truncateText(text, maxChars) {
    if (!text) {
      return "";
    }
    const singleLine = text.replace(/\s+/g, " ").trim();
    if (singleLine.length <= maxChars) {
      return singleLine;
    }
    return `${singleLine.slice(0, maxChars - 1)}…`;
  }

  function isElementHidden(el) {
    if (!el || el.nodeType !== Node.ELEMENT_NODE) {
      return true;
    }
    if (isOverlayNode(el) || IGNORED_TAGS.has(el.tagName)) {
      return true;
    }
    if (el.hidden || (typeof el.hasAttribute === "function" && el.hasAttribute("hidden"))) {
      return true;
    }
    const style = getWinOf(el).getComputedStyle(el);
    if (
      style.display === "none" ||
      style.visibility === "hidden" ||
      style.visibility === "collapse"
    ) {
      return true;
    }
    return false;
  }

  function isClippedByCollapsedAncestor(el) {
    const doc = getDocOf(el);
    const win = getWinOf(el);
    let parent = el.parentElement;
    let steps = 0;
    while (parent && parent !== doc.body && parent !== doc.documentElement && steps < 12) {
      if (isElementHidden(parent)) {
        return true;
      }
      const style = win.getComputedStyle(parent);
      if (
        style.overflow === "hidden" ||
        style.overflow === "clip" ||
        style.overflowY === "hidden" ||
        style.overflowY === "clip"
      ) {
        const rect = parent.getBoundingClientRect();
        if (rect.width < 2 || rect.height < 2) {
          return true;
        }
      }
      parent = parent.parentElement;
      steps += 1;
    }
    return false;
  }

  function isVisibleBox(el) {
    if (!el || !el.isConnected || isElementHidden(el)) {
      return false;
    }
    const style = getWinOf(el).getComputedStyle(el);
    if (parseFloat(style.opacity) === 0) {
      return false;
    }
    if (style.display === "contents") {
      return el.children.length > 0 && !isClippedByCollapsedAncestor(el);
    }
    const rect = el.getBoundingClientRect();
    if (rect.width < 1 || rect.height < 1) {
      return false;
    }
    return !isClippedByCollapsedAncestor(el);
  }

  function extractCleanText(root, options = {}) {
    const skipNestedTables = Boolean(options.skipNestedTables);
    const parts = [];

    function walk(node) {
      if (!node) {
        return;
      }
      if (node.nodeType === Node.TEXT_NODE) {
        if (node.nodeValue) {
          parts.push(node.nodeValue);
        }
        return;
      }
      if (node.nodeType !== Node.ELEMENT_NODE) {
        return;
      }

      const el = /** @type {Element} */ (node);
      if (isElementHidden(el)) {
        return;
      }
      if (skipNestedTables && el !== root && el.tagName === "TABLE") {
        return;
      }

      if (el.tagName === "BR") {
        parts.push("\n");
        return;
      }

      const isBlock = el !== root && BLOCK_TAGS.has(el.tagName);
      if (isBlock) {
        parts.push("\n");
      }

      for (const child of el.childNodes) {
        walk(child);
      }

      if (isBlock) {
        parts.push("\n");
      }
    }

    walk(root);
    return normalizeText(parts.join(""));
  }

  function cleanGrid(rawRows) {
    if (!Array.isArray(rawRows) || rawRows.length === 0) {
      return [];
    }

    let maxCols = 0;
    for (const row of rawRows) {
      if (row.length > maxCols) {
        maxCols = row.length;
      }
    }
    if (maxCols === 0) {
      return [];
    }

    const padded = rawRows.map((row) => {
      const next = row.map((cell) => normalizeText(cell));
      while (next.length < maxCols) {
        next.push("");
      }
      return next;
    });

    const nonEmptyRows = padded.filter((row) => row.some((cell) => cell.length > 0));
    if (nonEmptyRows.length === 0) {
      return [];
    }

    const keepColIndices = [];
    for (let c = 0; c < maxCols; c += 1) {
      if (nonEmptyRows.some((row) => row[c].length > 0)) {
        keepColIndices.push(c);
      }
    }
    if (keepColIndices.length === 0) {
      return [];
    }

    return nonEmptyRows.map((row) => keepColIndices.map((c) => row[c]));
  }

  function buildPreviewRows(rows) {
    return rows.slice(0, PREVIEW_MAX_ROWS).map((row) =>
      row.slice(0, PREVIEW_MAX_COLS).map((cell) => truncateText(cell, PREVIEW_CELL_MAX_CHARS))
    );
  }

  function computeGridMetrics(rows) {
    const rowCount = rows.length;
    const colCount = rowCount > 0 ? rows[0].length : 0;
    let nonEmptyCells = 0;
    let totalChars = 0;
    for (const row of rows) {
      for (const cell of row) {
        if (cell.length > 0) {
          nonEmptyCells += 1;
          totalChars += cell.length;
        }
      }
    }
    const totalCells = rowCount * colCount;
    const density = totalCells > 0 ? nonEmptyCells / totalCells : 0;
    return { rowCount, colCount, nonEmptyCells, totalChars, density };
  }

  function findNearbyHeading(el) {
    const ariaLabel = normalizeText(el.getAttribute("aria-label"));
    if (ariaLabel) {
      return ariaLabel;
    }

    const labelledBy = el.getAttribute("aria-labelledby");
    if (labelledBy) {
      const doc = getDocOf(el);
      const parts = labelledBy
        .split(/\s+/)
        .map((id) => {
          const target = doc.getElementById(id);
          return target ? extractCleanText(target) : "";
        })
        .filter(Boolean);
      if (parts.length > 0) {
        return parts.join(" ");
      }
    }

    if (el.tagName === "TABLE") {
      const caption = Array.from(el.children).find(
        (child) => child.tagName === "CAPTION" && !isElementHidden(child)
      );
      if (caption) {
        const captionText = extractCleanText(caption);
        if (captionText) {
          return captionText;
        }
      }
    }

    let current = el;
    for (let depth = 0; depth < 3 && current; depth += 1) {
      let sibling = current.previousElementSibling;
      let steps = 0;
      while (sibling && steps < 4) {
        if (/^H[1-6]$/.test(sibling.tagName) && !isElementHidden(sibling)) {
          const text = extractCleanText(sibling);
          if (text) {
            return text;
          }
        }
        // Wikipedia wraps headings inside <div class="mw-heading"><h2>...</h2></div>
        if (sibling.tagName === "DIV" && !isElementHidden(sibling)) {
          const nestedHeading = sibling.querySelector("h1, h2, h3, h4, h5, h6");
          if (nestedHeading && !isElementHidden(nestedHeading)) {
            const text = extractCleanText(nestedHeading);
            if (text) {
              return text;
            }
          }
        }
        sibling = sibling.previousElementSibling;
        steps += 1;
      }
      current = current.parentElement;
    }

    return "";
  }

  function makeCandidateLabel(el, type, rows) {
    const heading = findNearbyHeading(el);
    if (heading) {
      return truncateText(heading, 44);
    }
    if (rows.length > 0) {
      const sample = rows[0].filter(Boolean).slice(0, 2).join(" · ");
      if (sample) {
        return truncateText(sample, 44);
      }
    }
    return type === "table" ? "HTML Table" : "Repeating List";
  }

  /**
   * Collect direct table row groups in canonical thead -> tbody/direct-tr -> tfoot order.
   *
   * @param {HTMLTableElement} table
   * @returns {Array<{ tag: "THEAD" | "TBODY" | "TFOOT", rows: HTMLTableRowElement[] }>}
   */
  function collectTableSections(table) {
    const theadSections = [];
    const tbodySections = [];
    const tfootSections = [];
    let looseRows = [];

    const flushLooseRows = () => {
      if (looseRows.length > 0) {
        tbodySections.push({ tag: "TBODY", rows: looseRows });
        looseRows = [];
      }
    };

    for (const child of Array.from(table.children)) {
      if (isElementHidden(child)) {
        continue;
      }
      if (child.tagName === "THEAD") {
        flushLooseRows();
        const rows = Array.from(child.children).filter(
          (node) => node.tagName === "TR" && !isElementHidden(node)
        );
        if (rows.length > 0) {
          theadSections.push({ tag: "THEAD", rows });
        }
      } else if (child.tagName === "TBODY") {
        flushLooseRows();
        const rows = Array.from(child.children).filter(
          (node) => node.tagName === "TR" && !isElementHidden(node)
        );
        if (rows.length > 0) {
          tbodySections.push({ tag: "TBODY", rows });
        }
      } else if (child.tagName === "TFOOT") {
        flushLooseRows();
        const rows = Array.from(child.children).filter(
          (node) => node.tagName === "TR" && !isElementHidden(node)
        );
        if (rows.length > 0) {
          tfootSections.push({ tag: "TFOOT", rows });
        }
      } else if (child.tagName === "TR") {
        looseRows.push(child);
      }
    }
    flushLooseRows();

    return [...theadSections, ...tbodySections, ...tfootSections];
  }

  /**
   * Flatten leading multi-row header groups (colspan/rowspan) into a single clean header row:
   * - Propagates colspan group titles across sub-columns ("Windows - 10/11", "Windows - 7/8")
   * - Deduplicates rowspan non-grouped headers ("Browser" stays "Browser" once, not duplicated)
   * - Ignores full-width banner header rows when followed by real column headers
   *
   * @param {string[][]} grid
   * @param {string[][]} propagatedGrid
   * @param {Array<{ sectionTag: string, isAllTh: boolean, hasSpan: boolean, cellCount: number, maxCellColSpan: number }>} rowMeta
   * @returns {string[][]}
   */
  function flattenMultiRowHeaders(grid, propagatedGrid, rowMeta) {
    if (grid.length < 3) {
      return grid;
    }

    let maxCols = 0;
    for (const row of grid) {
      if (row.length > maxCols) {
        maxCols = row.length;
      }
    }
    if (maxCols < 2) {
      return grid;
    }

    // Determine how many contiguous leading rows form the table header block
    let headerRowCount = 0;
    const hasThead = rowMeta[0] && rowMeta[0].sectionTag === "THEAD";

    if (hasThead) {
      while (headerRowCount < rowMeta.length && rowMeta[headerRowCount].sectionTag === "THEAD") {
        headerRowCount += 1;
      }
      // Also include immediately following all-<th> rows if a multi-level header spills into <tbody>
      while (headerRowCount < rowMeta.length && rowMeta[headerRowCount].isAllTh) {
        headerRowCount += 1;
      }
    } else {
      while (headerRowCount < rowMeta.length && rowMeta[headerRowCount].isAllTh) {
        headerRowCount += 1;
      }
    }

    // Must have at least 2 header rows and at least 1 data row below
    if (headerRowCount < 2 || headerRowCount >= grid.length) {
      return grid;
    }

    // Only flatten when the multi-row header actually uses colspan or rowspan grouping
    let hasHeaderSpan = false;
    for (let r = 0; r < headerRowCount; r += 1) {
      if (rowMeta[r].hasSpan) {
        hasHeaderSpan = true;
        break;
      }
    }
    if (!hasHeaderSpan) {
      return grid;
    }

    // Identify full-width banner rows (1 cell spanning the entire table width)
    const isBannerRow = [];
    let nonBannerHeaderRows = 0;
    for (let r = 0; r < headerRowCount; r += 1) {
      const banner = rowMeta[r].cellCount === 1 && rowMeta[r].maxCellColSpan >= maxCols;
      isBannerRow.push(banner);
      if (!banner) {
        nonBannerHeaderRows += 1;
      }
    }

    const mergedHeader = [];
    for (let c = 0; c < maxCols; c += 1) {
      const parts = [];
      for (let r = 0; r < headerRowCount; r += 1) {
        if (isBannerRow[r] && nonBannerHeaderRows > 0) {
          continue;
        }
        const value = normalizeText((propagatedGrid[r] && propagatedGrid[r][c]) || "");
        if (!value) {
          continue;
        }
        const singleLineVal = value.replace(/\n+/g, " ");
        if (parts.length === 0 || parts[parts.length - 1] !== singleLineVal) {
          parts.push(singleLineVal);
        }
      }
      mergedHeader.push(parts.join(" - "));
    }

    return [mergedHeader, ...grid.slice(headerRowCount)];
  }

  function extractHtmlTable(table, options = {}) {
    const sections = collectTableSections(table);
    /** @type {string[][]} */
    const grid = [];
    /** @type {string[][]} */
    const propagatedGrid = [];
    /** @type {Array<{ sectionTag: string, isAllTh: boolean, hasSpan: boolean, cellCount: number, maxCellColSpan: number }>} */
    const rowMeta = [];
    let rowOffset = 0;

    for (const section of sections) {
      const sectionRows = section.rows;
      const sectionLength = sectionRows.length;
      const sectionEnd = rowOffset + sectionLength;

      for (let i = 0; i < sectionLength; i += 1) {
        const r = rowOffset + i;
        if (!grid[r]) {
          grid[r] = [];
        }
        if (!propagatedGrid[r]) {
          propagatedGrid[r] = [];
        }

        const tr = sectionRows[i];
        const cells = Array.from(tr.children).filter(
          (node) => (node.tagName === "TD" || node.tagName === "TH") && !isElementHidden(node)
        );

        let allTh = cells.length > 0;
        let hasSpan = false;
        let maxCellColSpan = 1;
        let c = 0;

        for (const cell of cells) {
          if (cell.tagName !== "TH") {
            allTh = false;
          }

          while (grid[r][c] !== undefined) {
            c += 1;
          }

          const rawColSpan = parseInt(cell.getAttribute("colspan") || "1", 10);
          const colSpan = Number.isFinite(rawColSpan)
            ? Math.max(1, Math.min(100, rawColSpan))
            : 1;

          const rowSpanAttr = cell.getAttribute("rowspan");
          let rowSpan = 1;
          if (rowSpanAttr !== null) {
            const parsed = parseInt(rowSpanAttr, 10);
            if (parsed === 0) {
              rowSpan = sectionEnd - r;
            } else if (Number.isFinite(parsed) && parsed > 1) {
              rowSpan = Math.min(parsed, sectionEnd - r, 200);
            }
          }

          if (colSpan > 1 || rowSpan > 1) {
            hasSpan = true;
          }
          if (colSpan > maxCellColSpan) {
            maxCellColSpan = colSpan;
          }

          const text = extractCleanText(cell, options);

          for (let dr = 0; dr < rowSpan; dr += 1) {
            const targetRow = r + dr;
            if (!grid[targetRow]) {
              grid[targetRow] = [];
            }
            if (!propagatedGrid[targetRow]) {
              propagatedGrid[targetRow] = [];
            }
            for (let dc = 0; dc < colSpan; dc += 1) {
              const targetCol = c + dc;
              if (grid[targetRow][targetCol] === undefined) {
                grid[targetRow][targetCol] = dc === 0 ? text : "";
              }
              if (propagatedGrid[targetRow][targetCol] === undefined) {
                propagatedGrid[targetRow][targetCol] = text;
              }
            }
          }

          c += colSpan;
        }

        rowMeta[r] = {
          sectionTag: section.tag,
          isAllTh: allTh,
          hasSpan,
          cellCount: cells.length,
          maxCellColSpan,
        };
      }

      rowOffset = sectionEnd;
    }

    const flattened = flattenMultiRowHeaders(grid, propagatedGrid, rowMeta);
    return cleanGrid(flattened);
  }

  /**
   * Extract HTML table structure preserving original colspan, rowspan, and header semantics
   * so Excel / Google Sheets clipboard paste natively reproduces merged cells.
   *
   * @param {HTMLTableElement} table
   * @param {{ skipNestedTables?: boolean }} [options]
   * @returns {Array<Array<{ text: string, isHeader?: boolean, colSpan?: number, rowSpan?: number }>> | null}
   */
  function extractHtmlTableRich(table, options = {}) {
    const sections = collectTableSections(table);
    /** @type {Array<Array<{ text: string, isHeader?: boolean, colSpan?: number, rowSpan?: number }>>} */
    const richRows = [];
    let hasNonEmpty = false;

    for (const section of sections) {
      const sectionRows = section.rows;
      const sectionLength = sectionRows.length;
      /** @type {boolean[][]} */
      const occupied = Array.from({ length: sectionLength }, () => []);

      for (let i = 0; i < sectionLength; i += 1) {
        const tr = sectionRows[i];
        const cells = Array.from(tr.children).filter(
          (node) => (node.tagName === "TD" || node.tagName === "TH") && !isElementHidden(node)
        );
        const rowCells = [];
        let c = 0;

        for (const cell of cells) {
          while (occupied[i][c]) {
            c += 1;
          }

          const rawColSpan = parseInt(cell.getAttribute("colspan") || "1", 10);
          let colSpan = Number.isFinite(rawColSpan)
            ? Math.max(1, Math.min(100, rawColSpan))
            : 1;

          // Avoid overlapping an already occupied slot on the same row from a prior rowspan
          let safeColSpan = 1;
          while (safeColSpan < colSpan && !occupied[i][c + safeColSpan]) {
            safeColSpan += 1;
          }
          colSpan = safeColSpan;

          const rowSpanAttr = cell.getAttribute("rowspan");
          let rowSpan = 1;
          if (rowSpanAttr !== null) {
            const parsed = parseInt(rowSpanAttr, 10);
            if (parsed === 0) {
              rowSpan = sectionLength - i;
            } else if (Number.isFinite(parsed) && parsed > 1) {
              rowSpan = Math.min(parsed, sectionLength - i, 200);
            }
          }

          for (let dr = 0; dr < rowSpan; dr += 1) {
            for (let dc = 0; dc < colSpan; dc += 1) {
              occupied[i + dr][c + dc] = true;
            }
          }

          const text = extractCleanText(cell, options);
          if (text.length > 0) {
            hasNonEmpty = true;
          }

          /** @type {{ text: string, isHeader?: boolean, colSpan?: number, rowSpan?: number }} */
          const entry = { text };
          if (cell.tagName === "TH" || section.tag === "THEAD") {
            entry.isHeader = true;
          }
          if (colSpan > 1) {
            entry.colSpan = colSpan;
          }
          if (rowSpan > 1) {
            entry.rowSpan = rowSpan;
          }
          rowCells.push(entry);

          c += colSpan;
        }

        const hasOccupiedSlot = occupied[i].some(Boolean);
        if (rowCells.length > 0 || hasOccupiedSlot) {
          richRows.push(rowCells);
        }
      }
    }

    return hasNonEmpty && richRows.length > 0 ? richRows : null;
  }

  function isLikelyLayoutOrNavTable(table) {
    const role = (table.getAttribute("role") || "").toLowerCase();
    if (role === "presentation" || role === "none" || role === "navigation") {
      return true;
    }
    if (table.closest("nav, [role='navigation'], [role='menubar'], [role='menu']")) {
      return true;
    }

    const classId = `${table.className || ""} ${table.id || ""}`;
    if (NON_DATA_TABLE_CLASS_RE.test(classId)) {
      return true;
    }

    // Reject layout tables that only arrange <ul>/<ol> lists into visual columns (e.g. multicol lists)
    const sections = collectTableSections(table);
    const allTrs = sections.flatMap((s) => s.rows);
    if (allTrs.length < 2) {
      return true;
    }

    const hasHeaderElements = Boolean(
      sections.some((s) => s.tag === "THEAD") ||
        allTrs.some((tr) => Array.from(tr.children).some((c) => c.tagName === "TH" && !isElementHidden(c)))
    );

    if (!hasHeaderElements || allTrs.length <= 3) {
      let totalTd = 0;
      let listWrapperTd = 0;
      for (const tr of allTrs) {
        for (const cell of Array.from(tr.children)) {
          if (cell.tagName !== "TD" || isElementHidden(cell)) {
            continue;
          }
          totalTd += 1;
          const listEl = cell.querySelector("ul, ol");
          if (listEl && listEl.querySelectorAll("li").length >= 2) {
            listWrapperTd += 1;
          }
        }
      }
      const threshold = hasHeaderElements ? 0.6 : 0.5;
      if (totalTd > 0 && listWrapperTd / totalTd >= threshold) {
        return true;
      }
    }

    return false;
  }

  function extractAriaTable(container) {
    const allRows = Array.from(container.querySelectorAll('[role="row"]')).filter((row) => {
      if (isElementHidden(row)) {
        return false;
      }
      const owner = row.closest('[role="table"], [role="grid"], [role="treegrid"]');
      return owner === container;
    });

    /** @type {string[][]} */
    const grid = [];
    for (let r = 0; r < allRows.length; r += 1) {
      if (!grid[r]) {
        grid[r] = [];
      }
      const rowEl = allRows[r];
      const cells = Array.from(
        rowEl.querySelectorAll('[role="columnheader"], [role="rowheader"], [role="gridcell"], [role="cell"]')
      ).filter((cell) => !isElementHidden(cell) && cell.closest('[role="row"]') === rowEl);

      let c = 0;
      for (const cell of cells) {
        while (grid[r][c] !== undefined) {
          c += 1;
        }
        const rawColSpan = parseInt(cell.getAttribute("aria-colspan") || "1", 10);
        const colSpan = Number.isFinite(rawColSpan) ? Math.max(1, Math.min(50, rawColSpan)) : 1;
        const rawRowSpan = parseInt(cell.getAttribute("aria-rowspan") || "1", 10);
        const rowSpan = Number.isFinite(rawRowSpan)
          ? Math.max(1, Math.min(allRows.length - r, rawRowSpan, 100))
          : 1;
        const text = extractCleanText(cell);

        for (let dr = 0; dr < rowSpan; dr += 1) {
          const targetRow = r + dr;
          if (!grid[targetRow]) {
            grid[targetRow] = [];
          }
          for (let dc = 0; dc < colSpan; dc += 1) {
            if (grid[targetRow][c + dc] === undefined) {
              grid[targetRow][c + dc] = dc === 0 ? text : "";
            }
          }
        }
        c += colSpan;
      }
    }

    return cleanGrid(grid);
  }

  function extractAriaTableRich(container) {
    const allRows = Array.from(container.querySelectorAll('[role="row"]')).filter((row) => {
      if (isElementHidden(row)) {
        return false;
      }
      const owner = row.closest('[role="table"], [role="grid"], [role="treegrid"]');
      return owner === container;
    });

    if (allRows.length === 0) {
      return null;
    }

    /** @type {boolean[][]} */
    const occupied = Array.from({ length: allRows.length }, () => []);
    /** @type {Array<Array<{ text: string, isHeader?: boolean, colSpan?: number, rowSpan?: number }>>} */
    const richRows = [];
    let hasNonEmpty = false;

    for (let r = 0; r < allRows.length; r += 1) {
      const rowEl = allRows[r];
      const cells = Array.from(
        rowEl.querySelectorAll('[role="columnheader"], [role="rowheader"], [role="gridcell"], [role="cell"]')
      ).filter((cell) => !isElementHidden(cell) && cell.closest('[role="row"]') === rowEl);

      const rowCells = [];
      let c = 0;
      for (const cell of cells) {
        while (occupied[r][c]) {
          c += 1;
        }
        const rawColSpan = parseInt(cell.getAttribute("aria-colspan") || "1", 10);
        const colSpan = Number.isFinite(rawColSpan) ? Math.max(1, Math.min(50, rawColSpan)) : 1;
        const rawRowSpan = parseInt(cell.getAttribute("aria-rowspan") || "1", 10);
        const rowSpan = Number.isFinite(rawRowSpan)
          ? Math.max(1, Math.min(allRows.length - r, rawRowSpan, 100))
          : 1;

        for (let dr = 0; dr < rowSpan; dr += 1) {
          for (let dc = 0; dc < colSpan; dc += 1) {
            occupied[r + dr][c + dc] = true;
          }
        }

        const text = extractCleanText(cell);
        if (text.length > 0) {
          hasNonEmpty = true;
        }
        const role = (cell.getAttribute("role") || "").toLowerCase();
        /** @type {{ text: string, isHeader?: boolean, colSpan?: number, rowSpan?: number }} */
        const entry = { text };
        if (role === "columnheader" || role === "rowheader") {
          entry.isHeader = true;
        }
        if (colSpan > 1) {
          entry.colSpan = colSpan;
        }
        if (rowSpan > 1) {
          entry.rowSpan = rowSpan;
        }
        rowCells.push(entry);
        c += colSpan;
      }

      if (rowCells.length > 0 || occupied[r].some(Boolean)) {
        richRows.push(rowCells);
      }
    }

    return hasNonEmpty && richRows.length > 0 ? richRows : null;
  }

  function extractDefinitionList(dl) {
    const rows = [];
    let currentTerms = [];
    let currentDefs = [];

    const flush = () => {
      if (currentTerms.length > 0 || currentDefs.length > 0) {
        rows.push([currentTerms.join(" / "), currentDefs.join(" · ")]);
        currentTerms = [];
        currentDefs = [];
      }
    };

    const children = Array.from(dl.children).filter((child) => !isElementHidden(child));
    for (const child of children) {
      if (child.tagName === "DT") {
        if (currentDefs.length > 0) {
          flush();
        }
        const text = extractCleanText(child);
        if (text) {
          currentTerms.push(text);
        }
      } else if (child.tagName === "DD") {
        const text = extractCleanText(child);
        if (text) {
          currentDefs.push(text);
        }
      } else if (child.tagName === "DIV") {
        const dt = Array.from(child.children).find((el) => el.tagName === "DT");
        const dd = Array.from(child.children).find((el) => el.tagName === "DD");
        if (dt || dd) {
          flush();
          rows.push([dt ? extractCleanText(dt) : "", dd ? extractCleanText(dd) : ""]);
        }
      }
    }
    flush();

    return cleanGrid(rows);
  }

  function normalizeClassTokens(el) {
    if (!el.classList || el.classList.length === 0) {
      return [];
    }
    const tokens = [];
    for (const raw of el.classList) {
      const token = raw.toLowerCase().trim();
      if (!token || token.length > 40) {
        continue;
      }
      if (NOISE_CLASS_TOKENS.has(token) || /^(is|has)-/.test(token)) {
        continue;
      }
      const cleaned = token
        .replace(/[_-][0-9a-f]{5,}$/i, "")
        .replace(/\d+$/g, "")
        .replace(/[_-]+$/g, "");
      if (cleaned.length >= 2) {
        tokens.push(cleaned);
      }
    }
    return [...new Set(tokens)].sort().slice(0, 4);
  }

  function getDirectChildTagSketch(el) {
    const tags = [];
    for (const child of Array.from(el.children)) {
      if (isElementHidden(child)) {
        continue;
      }
      tags.push(child.tagName);
      if (tags.length >= 6) {
        break;
      }
    }
    return tags.join(",");
  }

  function getElementSignature(el) {
    const classes = normalizeClassTokens(el);
    if (classes.length > 0) {
      return `${el.tagName}|c:${classes.join(".")}`;
    }
    const role = el.getAttribute("role");
    if (role) {
      return `${el.tagName}|r:${role.toLowerCase()}`;
    }
    return `${el.tagName}|s:${getDirectChildTagSketch(el)}`;
  }

  function getRelaxedSignature(el) {
    const classes = normalizeClassTokens(el);
    if (classes.length > 0) {
      return `${el.tagName}|p:${classes[0]}`;
    }
    return `${el.tagName}|t:${Math.min(el.children.length, 4)}`;
  }

  function selectRepeatingChildren(container, preferredClusterKey) {
    const visibleChildren = Array.from(container.children).filter(
      (child) => !IGNORED_TAGS.has(child.tagName) && isVisibleBox(child)
    );
    if (visibleChildren.length < 3) {
      return null;
    }

    /** @type {Map<string, Element[]>} */
    const strictClusters = new Map();
    for (const child of visibleChildren) {
      const key = getElementSignature(child);
      if (!strictClusters.has(key)) {
        strictClusters.set(key, []);
      }
      strictClusters.get(key).push(child);
    }

    if (preferredClusterKey && strictClusters.has(preferredClusterKey)) {
      const items = strictClusters.get(preferredClusterKey);
      if (items.length >= 3) {
        return { clusterKey: preferredClusterKey, items };
      }
    }

    let bestKey = "";
    let bestItems = [];
    for (const [key, items] of strictClusters.entries()) {
      if (items.length > bestItems.length) {
        bestKey = key;
        bestItems = items;
      }
    }

    if (bestItems.length >= 3) {
      return { clusterKey: bestKey, items: bestItems };
    }

    /** @type {Map<string, Element[]>} */
    const relaxedClusters = new Map();
    for (const child of visibleChildren) {
      const key = getRelaxedSignature(child);
      if (!relaxedClusters.has(key)) {
        relaxedClusters.set(key, []);
      }
      relaxedClusters.get(key).push(child);
    }

    if (preferredClusterKey && relaxedClusters.has(preferredClusterKey)) {
      const items = relaxedClusters.get(preferredClusterKey);
      if (items.length >= 3) {
        return { clusterKey: preferredClusterKey, items };
      }
    }

    for (const [key, items] of relaxedClusters.entries()) {
      if (items.length > bestItems.length) {
        bestKey = key;
        bestItems = items;
      }
    }

    if (bestItems.length >= 3) {
      return { clusterKey: bestKey, items: bestItems };
    }

    return null;
  }

  function isPhrasingOnlyContainer(el) {
    let hasVisibleElementChild = false;
    for (const child of Array.from(el.children)) {
      if (isElementHidden(child)) {
        continue;
      }
      hasVisibleElementChild = true;
      if (!INLINE_PHRASING_TAGS.has(child.tagName)) {
        return false;
      }
      if (child.children.length > 0 && !isPhrasingOnlyContainer(child)) {
        return false;
      }
    }
    return hasVisibleElementChild;
  }

  function hasDirectNonEmptyText(el) {
    for (const node of el.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.nodeValue && node.nodeValue.trim().length > 0) {
        return true;
      }
    }
    return false;
  }

  function makeRelativeSlotKey(el, itemRoot) {
    const segments = [];
    let cursor = el;
    let depth = 0;
    while (cursor && cursor !== itemRoot && depth < 4) {
      const classes = normalizeClassTokens(cursor);
      const classPart = classes.length > 0 ? `.${classes[0]}` : "";
      segments.push(`${cursor.tagName.toLowerCase()}${classPart}`);
      cursor = cursor.parentElement;
      depth += 1;
    }
    if (segments.length === 0) {
      return "self";
    }
    segments.reverse();
    return segments.join(">");
  }

  function extractItemSlots(itemRoot) {
    /** @type {Array<{ baseKey: string, text: string }>} */
    const rawSlots = [];

    function walk(el, depth) {
      if (isElementHidden(el) || depth > 8) {
        return;
      }

      const visibleChildren = Array.from(el.children).filter((child) => !isElementHidden(child));

      if (visibleChildren.length === 0) {
        const text = extractCleanText(el);
        if (text) {
          rawSlots.push({ baseKey: makeRelativeSlotKey(el, itemRoot), text });
        }
        return;
      }

      const isCompactSemantic =
        el !== itemRoot &&
        (/^H[1-6]$/.test(el.tagName) ||
          el.tagName === "A" ||
          el.tagName === "P" ||
          el.tagName === "TIME" ||
          el.tagName === "BUTTON" ||
          (INLINE_PHRASING_TAGS.has(el.tagName) && isPhrasingOnlyContainer(el)));

      if (isCompactSemantic && isPhrasingOnlyContainer(el)) {
        const text = extractCleanText(el);
        if (text) {
          rawSlots.push({ baseKey: makeRelativeSlotKey(el, itemRoot), text });
        }
        return;
      }

      if (hasDirectNonEmptyText(el)) {
        const directParts = [];
        for (const node of el.childNodes) {
          if (node.nodeType === Node.TEXT_NODE && node.nodeValue) {
            directParts.push(node.nodeValue);
          }
        }
        const directText = normalizeText(directParts.join(" "));
        if (directText) {
          rawSlots.push({ baseKey: `${makeRelativeSlotKey(el, itemRoot)}:text`, text: directText });
        }
      }

      for (const child of visibleChildren) {
        walk(child, depth + 1);
      }
    }

    walk(itemRoot, 0);

    if (rawSlots.length === 0) {
      const fallbackText = extractCleanText(itemRoot);
      if (fallbackText) {
        rawSlots.push({ baseKey: "self", text: fallbackText });
      }
    }

    /** @type {Map<string, number>} */
    const counts = new Map();
    return rawSlots.map((slot) => {
      const idx = counts.get(slot.baseKey) || 0;
      counts.set(slot.baseKey, idx + 1);
      return {
        key: `${slot.baseKey}#${idx}`,
        text: slot.text,
      };
    });
  }

  function extractRepeatingListRows(items) {
    /** @type {Array<Map<string, string>>} */
    const itemMaps = [];
    /** @type {string[]} */
    const orderedKeys = [];
    /** @type {Map<string, number>} */
    const keyFrequency = new Map();

    for (const item of items) {
      const slots = extractItemSlots(item);
      if (slots.length === 0) {
        continue;
      }
      const map = new Map();
      for (const slot of slots) {
        if (!map.has(slot.key)) {
          map.set(slot.key, slot.text);
          if (!keyFrequency.has(slot.key)) {
            orderedKeys.push(slot.key);
            keyFrequency.set(slot.key, 0);
          }
          keyFrequency.set(slot.key, keyFrequency.get(slot.key) + 1);
        }
      }
      if (map.size > 0) {
        itemMaps.push(map);
      }
    }

    if (itemMaps.length < 3 || orderedKeys.length === 0) {
      return [];
    }

    let selectedKeys = orderedKeys;
    if (selectedKeys.length > 10) {
      const frequentKeys = selectedKeys.filter((key) => (keyFrequency.get(key) || 0) >= 2);
      if (frequentKeys.length >= 2) {
        selectedKeys = frequentKeys;
      }
      selectedKeys = selectedKeys.slice(0, 16);
    }

    const rows = itemMaps.map((map) => selectedKeys.map((key) => map.get(key) || ""));
    return cleanGrid(rows);
  }

  function isLikelyNavigationContainer(el) {
    if (el.tagName === "NAV") {
      return true;
    }
    const role = (el.getAttribute("role") || "").toLowerCase();
    if (
      role === "navigation" ||
      role === "menubar" ||
      role === "menu" ||
      role === "tablist" ||
      role === "note" ||
      role === "alert" ||
      role === "status"
    ) {
      return true;
    }
    if (
      el.closest(
        "nav, [role='navigation'], [role='menubar'], [role='menu'], [role='note'], [role='alert'], .navbox, .toc, .mw-toc, .vector-toc, .catlinks, #catlinks, .hatnote, .ambox, .ombox, .tmbox, .cmbox, .fmbox, .imbox, .mbox-text, .reflist, .references, .mw-references-wrap"
      )
    ) {
      return true;
    }
    const classId = `${el.className || ""} ${el.id || ""}`;
    if (NON_DATA_LIST_CLASS_RE.test(classId)) {
      return true;
    }
    return false;
  }

  function isProseWithInlineChildren(container, items) {
    // Reject prose paragraphs/banners whose direct text surrounds inline links (e.g. "This article contains <a>...</a>")
    let directTextLen = 0;
    for (const node of container.childNodes) {
      if (node.nodeType === Node.TEXT_NODE && node.nodeValue) {
        directTextLen += node.nodeValue.trim().length;
      }
    }
    if (directTextLen >= 12) {
      return true;
    }

    // Reject inline phrasing elements (like <a> or <span>) flowing inline in text
    const allInlinePhrasing = items.every((item) => {
      if (!INLINE_PHRASING_TAGS.has(item.tagName)) {
        return false;
      }
      const display = getWinOf(item).getComputedStyle(item).display;
      return display === "inline";
    });
    return allInlinePhrasing;
  }

  function scoreCandidate(type, rows, el, extra = {}) {
    const { rowCount, colCount, totalChars, density } = computeGridMetrics(rows);
    let score = 0;

    if (type === "table") {
      score += extra.isAria ? 35 : 42;
      if (extra.hasHeader) {
        score += 14;
      }
    } else {
      score += extra.isDl ? 24 : 12;
    }

    score += Math.min(rowCount, 60) * 2.5;
    score += Math.min(colCount, 12) * 9;
    score += density * 24;
    score += Math.min(totalChars, 2400) / 90;

    if (colCount === 1) {
      score -= 16;
    }
    if (rowCount < 2) {
      score -= 18;
    }

    const avgRowChars = rowCount > 0 ? totalChars / rowCount : 0;
    if (type === "list" && colCount === 1 && avgRowChars < 12) {
      score -= 22;
    }

    if (el.closest("footer, header")) {
      score -= 18;
    }

    return Math.round(score * 10) / 10;
  }

  function detectTableCandidates(ctx) {
    const doc = ctx.doc;
    const rawTables = Array.from(doc.querySelectorAll("table")).filter(isVisibleBox);
    const validTableElements = new Set();
    const collected = [];

    // Process inner-most tables first so outer layout wrapper tables can be filtered out
    rawTables.sort((a, b) => {
      if (a.contains(b)) return 1;
      if (b.contains(a)) return -1;
      return 0;
    });

    for (const table of rawTables) {
      if (isLikelyLayoutOrNavTable(table)) {
        continue;
      }

      const hasValidNestedTable = Array.from(validTableElements).some((inner) =>
        table.contains(inner)
      );

      if (hasValidNestedTable) {
        const ownRows = extractHtmlTable(table, { skipNestedTables: true });
        const ownMetrics = computeGridMetrics(ownRows);
        if (ownMetrics.rowCount < 2 || ownMetrics.colCount < 2 || ownMetrics.totalChars < 24) {
          continue;
        }
      }

      const rows = extractHtmlTable(table, { skipNestedTables: hasValidNestedTable });
      const metrics = computeGridMetrics(rows);

      // Real data tables must have >= 2 rows and meaningful cell content
      if (metrics.rowCount < 2 || metrics.nonEmptyCells < 3 || metrics.totalChars < 8) {
        continue;
      }

      validTableElements.add(table);
      const hasHeader = Boolean(
        table.querySelector("thead, tr > th")
      );
      const score = scoreCandidate("table", rows, table, { hasHeader });

      collected.push({
        element: table,
        frameDoc: doc,
        frameChain: ctx.frameChain,
        type: "table",
        mode: "html-table",
        skipNestedTables: hasValidNestedTable,
        label: makeCandidateLabel(table, "table", rows),
        score,
        rowCount: metrics.rowCount,
        colCount: metrics.colCount,
        previewRows: buildPreviewRows(rows),
      });
    }

    const ariaTables = Array.from(
      doc.querySelectorAll('[role="table"], [role="grid"], [role="treegrid"]')
    ).filter((el) => el.tagName !== "TABLE" && isVisibleBox(el));

    for (const gridEl of ariaTables) {
      if (Array.from(validTableElements).some((tbl) => tbl.contains(gridEl) || gridEl.contains(tbl))) {
        continue;
      }
      const rows = extractAriaTable(gridEl);
      const metrics = computeGridMetrics(rows);
      if (metrics.rowCount < 2 || metrics.colCount < 2 || metrics.totalChars < 10) {
        continue;
      }
      const hasHeader = Boolean(gridEl.querySelector('[role="columnheader"]'));
      collected.push({
        element: gridEl,
        frameDoc: doc,
        frameChain: ctx.frameChain,
        type: "table",
        mode: "aria-table",
        label: makeCandidateLabel(gridEl, "table", rows),
        score: scoreCandidate("table", rows, gridEl, { isAria: true, hasHeader }),
        rowCount: metrics.rowCount,
        colCount: metrics.colCount,
        previewRows: buildPreviewRows(rows),
      });
    }

    return collected;
  }

  function detectListCandidates(ctx, tableCandidates) {
    const doc = ctx.doc;
    const tableEls = tableCandidates.map((c) => c.element);
    const collected = [];

    const dls = Array.from(doc.querySelectorAll("dl")).filter(
      (dl) => isVisibleBox(dl) && !isLikelyNavigationContainer(dl)
    );
    for (const dl of dls) {
      if (tableEls.some((tbl) => tbl.contains(dl))) {
        continue;
      }
      const rows = extractDefinitionList(dl);
      const metrics = computeGridMetrics(rows);
      if (metrics.rowCount < 3 || metrics.totalChars < 15) {
        continue;
      }
      collected.push({
        element: dl,
        frameDoc: doc,
        frameChain: ctx.frameChain,
        type: "list",
        mode: "dl",
        label: makeCandidateLabel(dl, "list", rows),
        score: scoreCandidate("list", rows, dl, { isDl: true }),
        rowCount: metrics.rowCount,
        colCount: metrics.colCount,
        previewRows: buildPreviewRows(rows),
      });
    }

    const selector = "ul, ol, div, section, main, article, aside, [role='list']";
    const containers = Array.from(doc.querySelectorAll(selector));
    let inspected = 0;

    for (const container of containers) {
      if (inspected >= 400) {
        break;
      }
      if (container.children.length < 3) {
        continue;
      }
      if (isLikelyNavigationContainer(container) || !isVisibleBox(container)) {
        continue;
      }
      if (tableEls.some((tbl) => tbl.contains(container))) {
        continue;
      }

      inspected += 1;
      const cluster = selectRepeatingChildren(container);
      if (!cluster || cluster.items.length < 3) {
        continue;
      }
      if (isProseWithInlineChildren(container, cluster.items)) {
        continue;
      }

      const wrapsTable = tableEls.some((tbl) => container.contains(tbl));
      if (wrapsTable) {
        const itemsContainingTable = cluster.items.filter((item) =>
          tableEls.some((tbl) => item.contains(tbl) || tbl === item)
        );
        if (itemsContainingTable.length > 0) {
          continue;
        }
      }

      const rows = extractRepeatingListRows(cluster.items);
      const metrics = computeGridMetrics(rows);

      // Repeating lists/cards must have >= 2 aligned columns so 1-col bullet/link lists are excluded
      if (metrics.rowCount < 3 || metrics.colCount < 2 || metrics.totalChars < 18) {
        continue;
      }

      const score = scoreCandidate("list", rows, container);
      if (score < 15) {
        continue;
      }

      collected.push({
        element: container,
        frameDoc: doc,
        frameChain: ctx.frameChain,
        type: "list",
        mode: "list",
        clusterKey: cluster.clusterKey,
        label: makeCandidateLabel(container, "list", rows),
        score,
        rowCount: metrics.rowCount,
        colCount: metrics.colCount,
        previewRows: buildPreviewRows(rows),
      });
    }

    return collected;
  }

  function getArea(el) {
    const rect = el.getBoundingClientRect();
    return Math.max(0, rect.width) * Math.max(0, rect.height);
  }

  function compareDocumentOrder(a, b) {
    if (a.element === b.element) {
      return 0;
    }
    const pathA = [...(a.frameChain || []), a.element];
    const pathB = [...(b.frameChain || []), b.element];
    let i = 0;
    while (i < pathA.length && i < pathB.length && pathA[i] === pathB[i]) {
      i += 1;
    }
    const nodeA = pathA[i];
    const nodeB = pathB[i];
    if (nodeA && nodeB && getDocOf(nodeA) === getDocOf(nodeB)) {
      if (typeof nodeA.compareDocumentPosition === "function") {
        const pos = nodeA.compareDocumentPosition(nodeB);
        if (pos & Node.DOCUMENT_POSITION_FOLLOWING) {
          return -1;
        }
        if (pos & Node.DOCUMENT_POSITION_PRECEDING) {
          return 1;
        }
      }
    }
    const rectA = getElementRectInTopViewport(a.element, a.frameChain, false);
    const rectB = getElementRectInTopViewport(b.element, b.frameChain, false);
    if (Math.abs(rectA.top - rectB.top) > 1) {
      return rectA.top - rectB.top;
    }
    return rectA.left - rectB.left;
  }

  function deduplicateAndOrderCandidates(allCandidates) {
    // Rank by data value first when deduplicating overlapping wrappers and capping count
    const ranked = allCandidates.slice().sort((a, b) => b.score - a.score);
    const kept = [];

    for (const candidate of ranked) {
      let redundant = false;

      for (const existing of kept) {
        if (existing.element === candidate.element) {
          redundant = true;
          break;
        }

        if (existing.frameDoc !== candidate.frameDoc) {
          continue;
        }

        const existingContains = existing.element.contains(candidate.element);
        const candidateContains = candidate.element.contains(existing.element);

        if (!existingContains && !candidateContains) {
          continue;
        }

        if (existing.type === "table" && candidate.type === "list" && candidateContains) {
          const innerArea = getArea(existing.element);
          const outerArea = getArea(candidate.element);
          if (outerArea === 0 || innerArea / outerArea >= 0.45) {
            redundant = true;
            break;
          }
        }

        if (existing.type === "list" && candidate.type === "list") {
          const innerEl = existingContains ? candidate.element : existing.element;
          const outerEl = existingContains ? existing.element : candidate.element;
          const innerArea = getArea(innerEl);
          const outerArea = getArea(outerEl);
          const areaRatio = outerArea > 0 ? innerArea / outerArea : 1;
          const similarRowCount =
            Math.abs(existing.rowCount - candidate.rowCount) <=
            Math.max(1, Math.floor(Math.max(existing.rowCount, candidate.rowCount) * 0.25));

          if (areaRatio >= 0.6 || similarRowCount) {
            redundant = true;
            break;
          }
        }
      }

      if (!redundant) {
        kept.push(candidate);
      }

      if (kept.length >= MAX_CANDIDATES) {
        break;
      }
    }

    // Order strictly top-to-bottom in DOM document order so Prev/Next scroll predictably
    kept.sort(compareDocumentOrder);
    return kept;
  }

  function extractCandidateRows(candidate) {
    if (!isCandidateConnected(candidate)) {
      return null;
    }

    if (candidate.mode === "html-table") {
      return extractHtmlTable(/** @type {HTMLTableElement} */ (candidate.element), {
        skipNestedTables: Boolean(candidate.skipNestedTables),
      });
    }
    if (candidate.mode === "aria-table") {
      return extractAriaTable(candidate.element);
    }
    if (candidate.mode === "dl") {
      return extractDefinitionList(candidate.element);
    }
    if (candidate.mode === "list") {
      const cluster = selectRepeatingChildren(candidate.element, candidate.clusterKey);
      if (!cluster) {
        return [];
      }
      return extractRepeatingListRows(cluster.items);
    }
    return [];
  }

  function extractCandidateRichRows(candidate) {
    if (!isCandidateConnected(candidate)) {
      return null;
    }

    if (candidate.mode === "html-table") {
      return extractHtmlTableRich(/** @type {HTMLTableElement} */ (candidate.element), {
        skipNestedTables: Boolean(candidate.skipNestedTables),
      });
    }
    if (candidate.mode === "aria-table") {
      return extractAriaTableRich(candidate.element);
    }
    return null;
  }

  function getViewportOverlapHeightForRect(rect, viewportHeight) {
    const visibleTop = Math.max(0, rect.top);
    const visibleBottom = Math.min(viewportHeight, rect.bottom);
    return Math.max(0, visibleBottom - visibleTop);
  }

  function getViewportOverlapHeight(candidate) {
    const rect = getElementRectInTopViewport(candidate.element, candidate.frameChain, true);
    return getViewportOverlapHeightForRect(rect, window.innerHeight || 800);
  }

  function isRectComfortablyVisible(rect, viewportHeight) {
    const vh = viewportHeight || 800;
    const overlap = getViewportOverlapHeightForRect(rect, vh);
    if (overlap <= 0 || rect.height <= 0) {
      return false;
    }

    // Small/medium region: most of it should sit comfortably inside the viewport
    if (rect.height <= vh * 0.5) {
      return overlap >= rect.height * 0.75 && rect.top >= 20 && rect.bottom <= vh - 20;
    }

    // Tall region: must occupy a meaningful share of the viewport (not just peeking at the bottom edge)
    return overlap >= vh * 0.45 && rect.top <= vh * 0.55;
  }

  function isElementComfortablyVisible(el, frameChain = []) {
    const rect = getElementRectInTopViewport(el, frameChain, true);
    return isRectComfortablyVisible(rect, window.innerHeight || 800);
  }

  function isElementComfortablyVisibleInOwnWindow(el) {
    const win = getWinOf(el);
    return isRectComfortablyVisible(el.getBoundingClientRect(), win.innerHeight || 800);
  }

  function pickInitialCandidateIndex(list) {
    if (list.length === 0) {
      return -1;
    }
    // Prefer the first table currently visible in the viewport; fallback to first visible candidate
    let bestTableIdx = -1;
    let bestAnyIdx = -1;
    for (let i = 0; i < list.length; i += 1) {
      const overlap = getViewportOverlapHeight(list[i]);
      if (overlap >= 40) {
        if (bestAnyIdx === -1) {
          bestAnyIdx = i;
        }
        if (list[i].type === "table" && bestTableIdx === -1) {
          bestTableIdx = i;
          break;
        }
      }
    }
    if (bestTableIdx !== -1) {
      return bestTableIdx;
    }
    if (bestAnyIdx !== -1) {
      return bestAnyIdx;
    }
    return 0;
  }

  function findScrollableVerticalAncestor(el) {
    const doc = getDocOf(el);
    const win = getWinOf(el);
    let parent = el.parentElement;
    while (parent && parent !== doc.documentElement) {
      if (parent === doc.body && doc.scrollingElement === doc.body) {
        break;
      }
      const style = win.getComputedStyle(parent);
      if (
        (style.overflowY === "auto" || style.overflowY === "scroll") &&
        parent.scrollHeight > parent.clientHeight + 4
      ) {
        return parent;
      }
      parent = parent.parentElement;
    }
    return null;
  }

  function scrollElementInOwnWindow(el) {
    if (!el || !el.isConnected) {
      return;
    }

    const win = getWinOf(el);
    const rect = el.getBoundingClientRect();
    const vh = win.innerHeight || 800;
    const isTall = rect.height >= vh * 0.65;
    const nestedScroller = findScrollableVerticalAncestor(el);

    if (nestedScroller) {
      try {
        el.scrollIntoView({
          behavior: "smooth",
          block: isTall ? "start" : "center",
          inline: "nearest",
        });
      } catch {
        el.scrollIntoView();
      }
      return;
    }

    if (typeof win.scrollTo === "function") {
      const targetTop = isTall
        ? win.scrollY + rect.top - SCROLL_TOP_OFFSET
        : win.scrollY + rect.top - Math.max(SCROLL_TOP_OFFSET, (vh - rect.height) / 2);

      try {
        win.scrollTo({
          top: Math.max(0, Math.round(targetTop)),
          behavior: "smooth",
        });
      } catch {
        win.scrollTo(0, Math.max(0, Math.round(targetTop)));
      }
      return;
    }

    try {
      el.scrollIntoView({
        behavior: "smooth",
        block: isTall ? "start" : "center",
        inline: "nearest",
      });
    } catch {
      el.scrollIntoView();
    }
  }

  function scrollCandidateIntoView(candidate) {
    if (!isCandidateConnected(candidate)) {
      return;
    }

    const chain = candidate.frameChain || [];
    if (chain.length === 0) {
      scrollElementInOwnWindow(candidate.element);
      return;
    }

    if (!isElementComfortablyVisibleInOwnWindow(candidate.element)) {
      scrollElementInOwnWindow(candidate.element);
    }

    for (let i = chain.length - 1; i >= 0; i -= 1) {
      const frameEl = chain[i];
      if (!isElementComfortablyVisibleInOwnWindow(frameEl)) {
        scrollElementInOwnWindow(frameEl);
      }
    }
  }

  function ensureOverlay() {
    if (overlayEl && overlayEl.isConnected) {
      return overlayEl;
    }

    const existing = document.getElementById(OVERLAY_ID);
    if (existing) {
      existing.remove();
    }

    const box = document.createElement("div");
    box.id = OVERLAY_ID;
    box.setAttribute(OVERLAY_ATTR, "true");
    box.setAttribute("aria-hidden", "true");
    Object.assign(box.style, {
      position: "fixed",
      top: "0px",
      left: "0px",
      width: "0px",
      height: "0px",
      zIndex: "2147483646",
      pointerEvents: "none",
      boxSizing: "border-box",
      border: "2px solid #0f766e",
      borderRadius: "6px",
      backgroundColor: "rgba(15, 118, 110, 0.10)",
      boxShadow: "0 0 0 2px rgba(255, 255, 255, 0.85)",
      display: "none",
    });

    const badge = document.createElement("div");
    badge.setAttribute(OVERLAY_ATTR, "badge");
    Object.assign(badge.style, {
      position: "absolute",
      top: "-24px",
      left: "-2px",
      padding: "2px 8px",
      borderRadius: "4px",
      backgroundColor: "#0f766e",
      color: "#ffffff",
      fontFamily: "system-ui, -apple-system, BlinkMacSystemFont, 'Segoe UI', sans-serif",
      fontSize: "11px",
      fontWeight: "600",
      lineHeight: "16px",
      whiteSpace: "nowrap",
      boxShadow: "0 2px 6px rgba(15, 23, 42, 0.18)",
    });

    box.appendChild(badge);
    (document.documentElement || document.body).appendChild(box);
    overlayEl = box;
    overlayBadgeEl = badge;
    return box;
  }

  function updateOverlayPositionNow() {
    if (!highlightVisible || activeIndex < 0 || activeIndex >= candidates.length) {
      return;
    }
    const candidate = candidates[activeIndex];
    if (!isCandidateConnected(candidate)) {
      clearHighlight(false);
      return;
    }

    const rect = getElementRectInTopViewport(candidate.element, candidate.frameChain, true);
    const box = ensureOverlay();

    if (rect.width < 1 || rect.height < 1) {
      box.style.display = "none";
      return;
    }

    const pad = 3;
    const top = Math.max(2, rect.top - pad);
    const left = Math.max(2, rect.left - pad);
    const bottom = Math.min(window.innerHeight - 2, rect.bottom + pad);
    const right = Math.min(window.innerWidth - 2, rect.right + pad);
    const width = right - left;
    const height = bottom - top;

    if (width < 2 || height < 2) {
      box.style.display = "none";
      return;
    }

    box.style.display = "block";
    box.style.top = `${top}px`;
    box.style.left = `${left}px`;
    box.style.width = `${width}px`;
    box.style.height = `${height}px`;

    if (overlayBadgeEl) {
      const typeLabel = candidate.type === "table" ? "Table" : "List";
      overlayBadgeEl.textContent = `PlainTable · ${activeIndex + 1}/${candidates.length} · ${typeLabel} (${candidate.rowCount}×${candidate.colCount})`;
      overlayBadgeEl.style.top = top < 28 ? "4px" : "-24px";
      overlayBadgeEl.style.left = top < 28 ? "4px" : "-2px";
    }
  }

  function scheduleOverlayPositionUpdate() {
    if (rafId) {
      return;
    }
    rafId = window.requestAnimationFrame(() => {
      rafId = 0;
      updateOverlayPositionNow();
      if (settleFramesRemaining > 0) {
        settleFramesRemaining -= 1;
        scheduleOverlayPositionUpdate();
      }
    });
  }

  function startScrollSettleTracking() {
    settleFramesRemaining = 24;
    scheduleOverlayPositionUpdate();
    window.clearTimeout(settleTimerId);
    settleTimerId = window.setTimeout(() => {
      settleFramesRemaining = 0;
      scheduleOverlayPositionUpdate();
    }, 550);
  }

  function getTargetWindowsForCandidate(candidate) {
    const wins = new Set([window]);
    const chain = (candidate && candidate.frameChain) || [];
    for (const frameEl of chain) {
      try {
        const frameWin = frameEl.contentWindow || (frameEl.contentDocument && frameEl.contentDocument.defaultView);
        if (frameWin && typeof frameWin.addEventListener === "function") {
          wins.add(frameWin);
        }
      } catch {
        // Ignore inaccessible frame windows
      }
    }
    return wins;
  }

  function attachViewportListeners(candidate) {
    const targetWins = getTargetWindowsForCandidate(candidate);

    for (const win of Array.from(attachedWindows)) {
      if (!targetWins.has(win)) {
        try {
          win.removeEventListener("scroll", scheduleOverlayPositionUpdate, { capture: true });
          win.removeEventListener("resize", scheduleOverlayPositionUpdate);
        } catch {
          // Frame window may already be unloaded
        }
        attachedWindows.delete(win);
      }
    }

    for (const win of targetWins) {
      if (!attachedWindows.has(win)) {
        try {
          win.addEventListener("scroll", scheduleOverlayPositionUpdate, { passive: true, capture: true });
          win.addEventListener("resize", scheduleOverlayPositionUpdate, { passive: true });
          attachedWindows.add(win);
        } catch {
          // Ignore inaccessible frame windows
        }
      }
    }
  }

  function detachViewportListeners() {
    for (const win of Array.from(attachedWindows)) {
      try {
        win.removeEventListener("scroll", scheduleOverlayPositionUpdate, { capture: true });
        win.removeEventListener("resize", scheduleOverlayPositionUpdate);
      } catch {
        // Frame window may already be unloaded
      }
      attachedWindows.delete(win);
    }
  }

  function clearHighlight(resetIndex = false) {
    highlightVisible = false;
    settleFramesRemaining = 0;
    window.clearTimeout(settleTimerId);
    if (resetIndex) {
      activeIndex = -1;
    }
    if (rafId) {
      window.cancelAnimationFrame(rafId);
      rafId = 0;
    }
    detachViewportListeners();
    if (overlayEl) {
      overlayEl.remove();
      overlayEl = null;
      overlayBadgeEl = null;
    }
    const stale = document.getElementById(OVERLAY_ID);
    if (stale) {
      stale.remove();
    }
  }

  function highlightCandidate(index, shouldScroll) {
    if (!Number.isInteger(index) || index < 0 || index >= candidates.length) {
      return { ok: false, error: "Invalid region index." };
    }

    const candidate = candidates[index];
    if (!isCandidateConnected(candidate)) {
      clearHighlight(true);
      return {
        ok: false,
        error: "That region was removed from the page. Click Rescan to refresh.",
      };
    }

    activeIndex = index;
    highlightVisible = true;
    ensureOverlay();
    attachViewportListeners(candidate);

    if (shouldScroll) {
      scrollCandidateIntoView(candidate);
      startScrollSettleTracking();
    } else {
      scheduleOverlayPositionUpdate();
    }

    return {
      ok: true,
      index,
      type: candidate.type,
      label: candidate.label,
      rows: candidate.rowCount,
      cols: candidate.colCount,
      previewRows: candidate.previewRows,
    };
  }

  function serializeCandidates() {
    return candidates.map((candidate, index) => ({
      index,
      type: candidate.type,
      label: candidate.label,
      rows: candidate.rowCount,
      cols: candidate.colCount,
      previewRows: candidate.previewRows,
    }));
  }

  function scanPage(options = {}) {
    const forceRescan = Boolean(options.forceRescan);
    const preserveSelection = Boolean(options.preserveSelection);

    // Reopening the popup preserves the user's current region without resetting or scrolling
    if (
      preserveSelection &&
      !forceRescan &&
      hasScanned &&
      candidates.length > 0 &&
      activeIndex >= 0 &&
      activeIndex < candidates.length &&
      isCandidateConnected(candidates[activeIndex])
    ) {
      if (highlightVisible) {
        attachViewportListeners(candidates[activeIndex]);
        scheduleOverlayPositionUpdate();
      }
      return {
        ok: true,
        title: document.title || "",
        activeIndex,
        candidates: serializeCandidates(),
      };
    }

    const previousElement =
      activeIndex >= 0 && activeIndex < candidates.length ? candidates[activeIndex].element : null;
    const hadHighlight = highlightVisible;

    clearHighlight(true);
    const contexts = collectFrameContexts();
    const allDetected = [];
    for (const ctx of contexts) {
      const tableCandidates = detectTableCandidates(ctx);
      const listCandidates = detectListCandidates(ctx, tableCandidates);
      allDetected.push(...tableCandidates, ...listCandidates);
    }
    candidates = deduplicateAndOrderCandidates(allDetected);
    hasScanned = true;

    if (candidates.length > 0) {
      let nextIndex = -1;
      let shouldScroll = false;

      if (previousElement) {
        nextIndex = candidates.findIndex((c) => c.element === previousElement);
      }

      if (nextIndex === -1) {
        nextIndex = pickInitialCandidateIndex(candidates);
        const initialCandidate = candidates[nextIndex];
        shouldScroll = !isElementComfortablyVisible(
          initialCandidate.element,
          initialCandidate.frameChain
        );
      }

      if (hadHighlight || !forceRescan || nextIndex !== -1) {
        highlightCandidate(nextIndex, shouldScroll);
      }
    }

    return {
      ok: true,
      title: document.title || "",
      activeIndex,
      candidates: serializeCandidates(),
    };
  }

  chrome.runtime.onMessage.addListener((message, _sender, sendResponse) => {
    if (!message || typeof message.type !== "string" || !message.type.startsWith("PLAIN_TABLE_")) {
      return false;
    }

    try {
      if (message.type === "PLAIN_TABLE_SCAN") {
        sendResponse(
          scanPage({
            forceRescan: Boolean(message.forceRescan),
            preserveSelection: Boolean(message.preserveSelection),
          })
        );
        return false;
      }

      if (message.type === "PLAIN_TABLE_SELECT") {
        if (typeof message.index !== "number" || !Number.isInteger(message.index)) {
          sendResponse({ ok: false, error: "Region index must be an integer." });
          return false;
        }
        sendResponse(highlightCandidate(message.index, true));
        return false;
      }

      if (message.type === "PLAIN_TABLE_EXTRACT") {
        if (typeof message.index !== "number" || !Number.isInteger(message.index)) {
          sendResponse({ ok: false, error: "Region index must be an integer." });
          return false;
        }
        if (message.index < 0 || message.index >= candidates.length) {
          sendResponse({ ok: false, error: "Region index out of range." });
          return false;
        }
        const candidate = candidates[message.index];
        if (!isCandidateConnected(candidate)) {
          sendResponse({
            ok: false,
            error: "That region was removed from the page. Click Rescan to refresh.",
          });
          return false;
        }
        const rows = extractCandidateRows(candidate);
        if (!rows || rows.length === 0) {
          sendResponse({
            ok: false,
            error: "No extractable cells remain in this region. Click Rescan to refresh.",
          });
          return false;
        }
        sendResponse({
          ok: true,
          title: document.title || "",
          label: candidate.label,
          type: candidate.type,
          rows,
          richRows: extractCandidateRichRows(candidate),
        });
        return false;
      }

      if (message.type === "PLAIN_TABLE_CLEAR") {
        clearHighlight(false);
        sendResponse({ ok: true });
        return false;
      }

      sendResponse({ ok: false, error: `Unsupported message type: ${message.type}` });
      return false;
    } catch (error) {
      const msg = error instanceof Error ? error.message : String(error);
      sendResponse({ ok: false, error: msg || "Unexpected detector error." });
      return false;
    }
  });
})();
