import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import { toExcelHTML } from "../lib/exporters.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const DETECTOR_SRC = fs.readFileSync(path.join(ROOT, "content/detector.js"), "utf8");

/**
 * Minimal zero-dependency DOM harness to execute and test content/detector.js in Node.
 */
function createDomSandbox({ title = "Comparison of web browsers - Wikipedia", innerHeight = 800, innerWidth = 1280 } = {}) {
  const NodeConsts = {
    ELEMENT_NODE: 1,
    TEXT_NODE: 3,
    DOCUMENT_POSITION_PRECEDING: 2,
    DOCUMENT_POSITION_FOLLOWING: 4,
  };

  let nextOrder = 1;
  const scrollCalls = [];

  class FakeText {
    constructor(value) {
      this.nodeType = NodeConsts.TEXT_NODE;
      this.nodeValue = String(value);
      this.parentElement = null;
      this._order = nextOrder++;
    }
  }

  class FakeElement {
    constructor(tagName, attrs = {}, rect = { top: 0, left: 0, width: 600, height: 200 }, style = {}) {
      this.nodeType = NodeConsts.ELEMENT_NODE;
      this.tagName = tagName.toUpperCase();
      this.attrs = new Map();
      this.childNodes = [];
      this.parentElement = null;
      this.isConnected = true;
      this.hidden = false;
      this.style = { display: "", visibility: "", opacity: "1", overflow: "visible", overflowY: "visible", ...style };
      this._rect = { top: 0, left: 0, width: 600, height: 200, ...rect };
      this.scrollHeight = this._rect.height;
      this.clientHeight = this._rect.height;
      this._order = nextOrder++;
      this._scrollIntoViewCalls = [];

      for (const [k, v] of Object.entries(attrs)) {
        this.setAttribute(k, v);
      }
    }

    get id() {
      return this.attrs.get("id") || "";
    }

    set id(val) {
      this.attrs.set("id", String(val));
    }

    get className() {
      return this.attrs.get("class") || "";
    }

    set className(val) {
      this.attrs.set("class", String(val));
    }

    get classList() {
      const tokens = this.className.split(/\s+/).filter(Boolean);
      return tokens;
    }

    get children() {
      return this.childNodes.filter((n) => n.nodeType === NodeConsts.ELEMENT_NODE);
    }

    get previousElementSibling() {
      if (!this.parentElement) return null;
      const siblings = this.parentElement.children;
      const idx = siblings.indexOf(this);
      return idx > 0 ? siblings[idx - 1] : null;
    }

    get textContent() {
      return this.childNodes.map((n) => (n.nodeType === NodeConsts.TEXT_NODE ? n.nodeValue : n.textContent)).join("");
    }

    set textContent(val) {
      this.childNodes = [new FakeText(val)];
    }

    setAttribute(name, value) {
      const key = String(name).toLowerCase();
      this.attrs.set(key, String(value));
      if (key === "hidden") {
        this.hidden = true;
      }
    }

    getAttribute(name) {
      const key = String(name).toLowerCase();
      return this.attrs.has(key) ? this.attrs.get(key) : null;
    }

    hasAttribute(name) {
      return this.attrs.has(String(name).toLowerCase());
    }

    appendChild(child) {
      child.parentElement = this;
      this.childNodes.push(child);
      return child;
    }

    remove() {
      if (this.parentElement) {
        const idx = this.parentElement.childNodes.indexOf(this);
        if (idx >= 0) this.parentElement.childNodes.splice(idx, 1);
        this.parentElement = null;
      }
      this.isConnected = false;
    }

    contains(other) {
      let cur = other;
      while (cur) {
        if (cur === this) return true;
        cur = cur.parentElement;
      }
      return false;
    }

    compareDocumentPosition(other) {
      if (this === other) return 0;
      return this._order < other._order
        ? NodeConsts.DOCUMENT_POSITION_FOLLOWING
        : NodeConsts.DOCUMENT_POSITION_PRECEDING;
    }

    getBoundingClientRect() {
      const top = this._rect.top - win.scrollY;
      return {
        top,
        left: this._rect.left,
        width: this._rect.width,
        height: this._rect.height,
        bottom: top + this._rect.height,
        right: this._rect.left + this._rect.width,
      };
    }

    scrollIntoView(opts) {
      this._scrollIntoViewCalls.push(opts);
    }

    matches(selector) {
      return selector.split(",").some((part) => matchesSimple(this, part.trim()));
    }

    closest(selector) {
      let cur = this;
      while (cur) {
        if (cur.matches(selector)) return cur;
        cur = cur.parentElement;
      }
      return null;
    }

    querySelectorAll(selector) {
      const out = [];
      const walk = (node) => {
        for (const child of node.children) {
          if (child.matches(selector)) out.push(child);
          walk(child);
        }
      };
      walk(this);
      return out;
    }

    querySelector(selector) {
      return this.querySelectorAll(selector)[0] || null;
    }
  }

  function matchesSimple(el, sel) {
    if (!sel) return false;
    // Handle direct child selector like "tr > th"
    if (sel.includes(">")) {
      const [parentSel, childSel] = sel.split(">").map((s) => s.trim());
      return Boolean(el.parentElement && matchesSimple(el, childSel) && matchesSimple(el.parentElement, parentSel));
    }
    // Attribute selector [role='navigation'] or [role="table"]
    const attrMatch = sel.match(/^([a-z0-9]*)?\[([a-z0-9_-]+)=['"]([^'"]+)['"]\]$/i);
    if (attrMatch) {
      const [, tag, attr, val] = attrMatch;
      if (tag && el.tagName !== tag.toUpperCase()) return false;
      return (el.getAttribute(attr) || "").toLowerCase() === val.toLowerCase();
    }
    if (sel.startsWith("#")) {
      return el.id === sel.slice(1);
    }
    if (sel.startsWith(".")) {
      return el.classList.includes(sel.slice(1));
    }
    return el.tagName === sel.toUpperCase();
  }

  const docEl = new FakeElement("html", {}, { top: 0, left: 0, width: innerWidth, height: 3000 });
  const body = new FakeElement("body", {}, { top: 0, left: 0, width: innerWidth, height: 3000 });
  docEl.appendChild(body);

  let listener = null;

  const doc = {
    title,
    documentElement: docEl,
    body,
    scrollingElement: docEl,
    createElement(tag) {
      return new FakeElement(tag);
    },
    getElementById(id) {
      const walk = (node) => {
        if (node.id === id) return node;
        for (const child of node.children) {
          const found = walk(child);
          if (found) return found;
        }
        return null;
      };
      return walk(docEl);
    },
    querySelectorAll(selector) {
      return docEl.querySelectorAll(selector);
    },
    querySelector(selector) {
      return docEl.querySelector(selector);
    },
  };

  const win = {
    innerWidth,
    innerHeight,
    scrollY: 0,
    scrollX: 0,
    document: doc,
    getComputedStyle(el) {
      return {
        display: el.style.display || "block",
        visibility: el.style.visibility || "visible",
        opacity: el.style.opacity || "1",
        overflow: el.style.overflow || "visible",
        overflowY: el.style.overflowY || "visible",
      };
    },
    scrollTo(arg1, arg2) {
      if (typeof arg1 === "object" && arg1 !== null) {
        scrollCalls.push(arg1);
        if (typeof arg1.top === "number") win.scrollY = arg1.top;
      } else {
        scrollCalls.push({ left: arg1, top: arg2 });
        if (typeof arg2 === "number") win.scrollY = arg2;
      }
    },
    requestAnimationFrame(cb) {
      cb(0);
      return 1;
    },
    cancelAnimationFrame() {},
    setTimeout() {
      return 1;
    },
    clearTimeout() {},
    addEventListener() {},
    removeEventListener() {},
  };

  const sandbox = {
    window: win,
    document: doc,
    Node: NodeConsts,
    HTMLElement: FakeElement,
    Element: FakeElement,
    chrome: {
      runtime: {
        onMessage: {
          addListener(fn) {
            listener = fn;
          },
        },
      },
    },
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(DETECTOR_SRC, sandbox);

  function sendMessage(msg) {
    let reply = null;
    listener(msg, {}, (res) => {
      reply = res === undefined ? null : JSON.parse(JSON.stringify(res));
    });
    return reply;
  }

  function el(tag, attrs = {}, children = [], rect, style) {
    const node = new FakeElement(tag, attrs, rect, style);
    for (const child of children) {
      if (typeof child === "string") {
        node.appendChild(new FakeText(child));
      } else if (child) {
        node.appendChild(child);
      }
    }
    return node;
  }

  return { body, doc, win, el, sendMessage, scrollCalls };
}

test("rejects presentation, navbox, and multi-column list layout tables", () => {
  const { body, el, sendMessage } = createDomSandbox();

  // 1) Multi-column layout table wrapping <ul><li>...</li></ul> (Wikipedia multicol/presentation pattern)
  const fakeLayoutTable = el(
    "table",
    { class: "multicol", role: "presentation" },
    [
      el("tbody", {}, [
        el("tr", {}, [
          el("td", {}, [el("ul", {}, [el("li", {}, ["Chrome"]), el("li", {}, ["Firefox"]), el("li", {}, ["Safari"])])]),
          el("td", {}, [el("ul", {}, [el("li", {}, ["Edge"]), el("li", {}, ["Brave"]), el("li", {}, ["Opera"])])]),
        ]),
      ]),
    ],
    { top: 100, height: 180 }
  );

  // 2) Wikipedia navbox table
  const navboxTable = el(
    "table",
    { class: "navbox nowraplinks" },
    [
      el("tbody", {}, [
        el("tr", {}, [el("th", {}, ["Web browsers"])]),
        el("tr", {}, [el("td", {}, ["Chrome · Firefox · Safari · Edge"])]),
      ]),
    ],
    { top: 320, height: 120 }
  );

  // 3) Real data table
  const realTable = el(
    "table",
    { class: "wikitable" },
    [
      el("tbody", {}, [
        el("tr", {}, [el("th", {}, ["Browser"]), el("th", {}, ["Engine"])]),
        el("tr", {}, [el("td", {}, ["Firefox"]), el("td", {}, ["Gecko"])]),
        el("tr", {}, [el("td", {}, ["Chrome"]), el("td", {}, ["Blink"])]),
      ]),
    ],
    { top: 500, height: 220 }
  );

  body.appendChild(fakeLayoutTable);
  body.appendChild(navboxTable);
  body.appendChild(realTable);

  const res = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(res.ok, true);
  const detectedTables = res.candidates.filter((c) => c.type === "table");
  assert.equal(detectedTables.length, 1);
  assert.equal(detectedTables[0].rows, 3);
  assert.equal(detectedTables[0].cols, 2);
});

test("orders multiple tables top-to-bottom in DOM order rather than jumping by score", () => {
  const { body, el, sendMessage } = createDomSandbox();

  // Smaller table at the top of the page
  const topTable = el(
    "table",
    { class: "wikitable" },
    [
      el("caption", {}, ["First Table"]),
      el("tbody", {}, [
        el("tr", {}, [el("th", {}, ["Browser"]), el("th", {}, ["OS"])]),
        el("tr", {}, [el("td", {}, ["Firefox"]), el("td", {}, ["All"])]),
      ]),
    ],
    { top: 120, height: 120 }
  );

  // Much larger table further down the page (would have much higher score)
  const bottomRows = [
    el("tr", {}, [
      el("th", {}, ["Browser"]),
      el("th", {}, ["HTML5"]),
      el("th", {}, ["CSS3"]),
      el("th", {}, ["JS"]),
      el("th", {}, ["WASM"]),
    ]),
  ];
  for (let i = 0; i < 8; i += 1) {
    bottomRows.push(
      el("tr", {}, [
        el("td", {}, [`Browser ${i}`]),
        el("td", {}, ["Yes"]),
        el("td", {}, ["Yes"]),
        el("td", {}, ["Yes"]),
        el("td", {}, ["Yes"]),
      ])
    );
  }
  const bottomTable = el(
    "table",
    { class: "wikitable" },
    [el("caption", {}, ["Second Table"]), el("tbody", {}, bottomRows)],
    { top: 1400, height: 600 }
  );

  body.appendChild(topTable);
  body.appendChild(bottomTable);

  const res = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(res.ok, true);
  assert.equal(res.candidates.length, 2);
  assert.equal(res.candidates[0].label, "First Table");
  assert.equal(res.candidates[1].label, "Second Table");
});

test("preserves focused region across popup reopen without resetting or scrolling, and scrolls on select", () => {
  const { body, el, sendMessage, scrollCalls } = createDomSandbox();

  const table1 = el(
    "table",
    { class: "wikitable" },
    [
      el("caption", {}, ["General"]),
      el("tbody", {}, [
        el("tr", {}, [el("th", {}, ["Browser"]), el("th", {}, ["Creator"])]),
        el("tr", {}, [el("td", {}, ["Firefox"]), el("td", {}, ["Mozilla"])]),
      ]),
    ],
    { top: 100, height: 160 }
  );

  const table2 = el(
    "table",
    { class: "wikitable" },
    [
      el("caption", {}, ["OS Support"]),
      el("tbody", {}, [
        el("tr", {}, [el("th", {}, ["Browser"]), el("th", {}, ["Linux"])]),
        el("tr", {}, [el("td", {}, ["Firefox"]), el("td", {}, ["Yes"])]),
      ]),
    ],
    { top: 1500, height: 650 }
  );

  body.appendChild(table1);
  body.appendChild(table2);

  // 1) First open
  const firstScan = sendMessage({ type: "PLAIN_TABLE_SCAN", preserveSelection: true });
  assert.equal(firstScan.activeIndex, 0);

  // 2) User clicks Next -> selects index 1 and scrolls reliably to table2 (tall -> top offset 80)
  const beforeSelectScrolls = scrollCalls.length;
  const sel = sendMessage({ type: "PLAIN_TABLE_SELECT", index: 1 });
  assert.equal(sel.ok, true);
  assert.equal(sel.index, 1);
  assert.equal(scrollCalls.length, beforeSelectScrolls + 1);
  assert.equal(scrollCalls[scrollCalls.length - 1].top, 1420); // 1500 - 80

  // 3) User hides popup and reopens it -> stays on index 1 with ZERO extra scroll
  const beforeReopenScrolls = scrollCalls.length;
  const reopen = sendMessage({ type: "PLAIN_TABLE_SCAN", preserveSelection: true });
  assert.equal(reopen.ok, true);
  assert.equal(reopen.activeIndex, 1);
  assert.equal(scrollCalls.length, beforeReopenScrolls);
});

test("scrolls on first open when the first table only peeks near the bottom edge of the viewport", () => {
  const { body, el, sendMessage, scrollCalls } = createDomSandbox({ innerHeight: 800 });

  // Mirrors Wikipedia Comparison_of_web_browsers where Table 1 starts near the bottom of the initial viewport
  const peekingTable = el(
    "table",
    { class: "wikitable" },
    [
      el("caption", {}, ["General information"]),
      el("tbody", {}, [
        el("tr", {}, [el("th", {}, ["Browser"]), el("th", {}, ["Developer"])]),
        el("tr", {}, [el("td", {}, ["Amaya"]), el("td", {}, ["W3C"])]),
      ]),
    ],
    { top: 690, height: 1800 }
  );

  body.appendChild(peekingTable);

  const scan = sendMessage({ type: "PLAIN_TABLE_SCAN", preserveSelection: true });
  assert.equal(scan.ok, true);
  assert.equal(scan.activeIndex, 0);
  assert.equal(scrollCalls.length, 1);
  assert.equal(scrollCalls[0].top, 610); // 690 - 80 SCROLL_TOP_OFFSET
});

test("flattens multi-level colspan/rowspan grouped headers without duplicating non-grouped headers", () => {
  const { body, el, sendMessage } = createDomSandbox();

  const groupedTable = el(
    "table",
    { class: "wikitable" },
    [
      el("tbody", {}, [
        el("tr", {}, [
          el("th", { rowspan: "2" }, ["Browser"]),
          el("th", { colspan: "3" }, ["Windows"]),
          el("th", { colspan: "2" }, ["macOS"]),
          el("th", { rowspan: "2" }, ["Linux"]),
        ]),
        el("tr", {}, [
          el("th", {}, ["10/11"]),
          el("th", {}, ["7/8"]),
          el("th", {}, ["XP"]),
          el("th", {}, ["Apple Silicon"]),
          el("th", {}, ["Intel"]),
        ]),
        el("tr", {}, [
          el("th", {}, ["Firefox"]),
          el("td", {}, ["Yes"]),
          el("td", {}, ["ESR"]),
          el("td", {}, ["No"]),
          el("td", {}, ["Yes"]),
          el("td", {}, ["Yes"]),
          el("td", {}, ["Yes"]),
        ]),
        el("tr", {}, [
          el("th", {}, ["Safari"]),
          el("td", {}, ["No"]),
          el("td", {}, ["No"]),
          el("td", {}, ["No"]),
          el("td", {}, ["Yes"]),
          el("td", {}, ["Yes"]),
          el("td", {}, ["No"]),
        ]),
      ]),
    ],
    { top: 100, height: 300 }
  );

  body.appendChild(groupedTable);

  const scan = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(scan.ok, true);
  assert.equal(scan.candidates.length, 1);
  assert.equal(scan.candidates[0].rows, 3); // 1 merged header + 2 data rows
  assert.equal(scan.candidates[0].cols, 7);

  const extracted = sendMessage({ type: "PLAIN_TABLE_EXTRACT", index: 0 });
  assert.equal(extracted.ok, true);
  assert.deepEqual(extracted.rows, [
    [
      "Browser",
      "Windows - 10/11",
      "Windows - 7/8",
      "Windows - XP",
      "macOS - Apple Silicon",
      "macOS - Intel",
      "Linux",
    ],
    ["Firefox", "Yes", "ESR", "No", "Yes", "Yes", "Yes"],
    ["Safari", "No", "No", "No", "Yes", "Yes", "No"],
  ]);
});

test("skips full-width banner header row when flattening grouped headers", () => {
  const { body, el, sendMessage } = createDomSandbox();

  const bannerTable = el(
    "table",
    { class: "wikitable" },
    [
      el("thead", {}, [
        el("tr", {}, [el("th", { colspan: "3" }, ["Browser Comparison"])]),
        el("tr", {}, [el("th", {}, ["Browser"]), el("th", {}, ["Engine"]), el("th", {}, ["License"])]),
      ]),
      el("tbody", {}, [
        el("tr", {}, [el("td", {}, ["Firefox"]), el("td", {}, ["Gecko"]), el("td", {}, ["MPL"])]),
      ]),
    ],
    { top: 100, height: 200 }
  );

  body.appendChild(bannerTable);

  const scan = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(scan.candidates.length, 1);
  const extracted = sendMessage({ type: "PLAIN_TABLE_EXTRACT", index: 0 });
  assert.deepEqual(extracted.rows, [
    ["Browser", "Engine", "License"],
    ["Firefox", "Gecko", "MPL"],
  ]);
});

test("rejects hatnote prose with inline links, See also link lists, and Categories bars while keeping multi-column card lists", () => {
  const { body, el, sendMessage } = createDomSandbox();

  // 1) Wikipedia hatnote prose with 3 inline links (Screenshot 1)
  const hatnote = el(
    "div",
    { role: "note", class: "hatnote navigation-not-searchable" },
    [
      "This article contains ",
      el("a", { href: "#1" }, ["dynamic lists"], undefined, { display: "inline" }),
      " that may never be able to satisfy standards. You can help by ",
      el("a", { href: "#2" }, ["adding missing items"], undefined, { display: "inline" }),
      " with ",
      el("a", { href: "#3" }, ["reliable sources"], undefined, { display: "inline" }),
      ".",
    ],
    { top: 80, height: 48 }
  );

  // 2) Plain prose div (without role/class) containing 3 inline links
  const plainProse = el(
    "div",
    {},
    [
      "Read more about ",
      el("a", { href: "#a" }, ["HTML"], undefined, { display: "inline" }),
      ", ",
      el("a", { href: "#b" }, ["CSS"], undefined, { display: "inline" }),
      ", and ",
      el("a", { href: "#c" }, ["JavaScript"], undefined, { display: "inline" }),
      " in our docs.",
    ],
    { top: 140, height: 40 }
  );

  // 3) Wikipedia "See also" 1-column bullet list of links (Screenshot 4)
  const seeAlso = el(
    "ul",
    {},
    [
      el("li", {}, [el("a", { href: "#1" }, ["History of the web browser"])]),
      el("li", {}, [el("a", { href: "#2" }, ["List of web browsers"])]),
      el("li", {}, [el("a", { href: "#3" }, ["Comparison of browser engines"])]),
      el("li", {}, [el("a", { href: "#4" }, ["Browser security"])]),
    ],
    { top: 220, height: 140 }
  );

  // 4) Wikipedia Categories bar (Screenshot 5)
  const categories = el(
    "div",
    { id: "catlinks", class: "catlinks" },
    [
      el("div", { id: "mw-normal-catlinks" }, [
        el("ul", {}, [
          el("li", {}, [el("a", { href: "#c1" }, ["Web browsers"])]),
          el("li", {}, [el("a", { href: "#c2" }, ["Web browser comparisons"])]),
          el("li", {}, [el("a", { href: "#c3" }, ["Online services comparisons"])]),
        ]),
      ]),
    ],
    { top: 400, height: 40 }
  );

  // 5) Real multi-column repeating card list (e.g. GitHub repo list) -> SHOULD be detected
  const repoList = el(
    "ul",
    { class: "repo-list" },
    [
      el("li", { class: "repo-item" }, [
        el("h3", { class: "repo-name" }, ["plaintable"]),
        el("p", { class: "repo-desc" }, ["Local table extractor"]),
        el("span", { class: "repo-lang" }, ["JavaScript"]),
      ]),
      el("li", { class: "repo-item" }, [
        el("h3", { class: "repo-name" }, ["csv-kit"]),
        el("p", { class: "repo-desc" }, ["Command line CSV tools"]),
        el("span", { class: "repo-lang" }, ["Python"]),
      ]),
      el("li", { class: "repo-item" }, [
        el("h3", { class: "repo-name" }, ["markdown-table"]),
        el("p", { class: "repo-desc" }, ["GFM table serializer"]),
        el("span", { class: "repo-lang" }, ["TypeScript"]),
      ]),
    ],
    { top: 500, height: 240 }
  );

  body.appendChild(hatnote);
  body.appendChild(plainProse);
  body.appendChild(seeAlso);
  body.appendChild(categories);
  body.appendChild(repoList);

  const scan = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(scan.ok, true);
  assert.equal(scan.candidates.length, 1);
  assert.equal(scan.candidates[0].type, "list");
  assert.equal(scan.candidates[0].rows, 3);
  assert.equal(scan.candidates[0].cols, 3);
});

test("flattens Wikipedia General information Latest release (Version / Date) header for flat export and preserves native spans in richRows for Excel", () => {
  const { body, el, sendMessage } = createDomSandbox();

  const generalTable = el(
    "table",
    { class: "wikitable sortable" },
    [
      el("thead", {}, [
        el("tr", {}, [
          el("th", { rowspan: "2" }, ["Browser"]),
          el("th", { rowspan: "2" }, ["Developer"]),
          el("th", { rowspan: "2" }, ["Layout", el("br"), "engine"]),
          el("th", { rowspan: "2" }, ["Platform"]),
          el("th", { colspan: "2" }, ["Latest release"]),
          el("th", { rowspan: "2" }, ["License"]),
          el("th", { rowspan: "2" }, ["Cost", el("br"), "(USD)"]),
        ]),
        el("tr", {}, [el("th", {}, ["Version"]), el("th", {}, ["Date"])]),
      ]),
      el("tbody", {}, [
        el("tr", {}, [
          el("th", { rowspan: "2" }, ["Amaya (discontinued)"]),
          el("td", { rowspan: "2" }, ["W3C, INRIA"]),
          el("td", { rowspan: "2" }, ["Custom"]),
          el("td", {}, ["Linux"]),
          el("td", {}, ["11.4.4[1]"]),
          el("td", {}, ["2012-01-18"]),
          el("td", { rowspan: "2" }, ["W3C"]),
          el("td", { rowspan: "2" }, ["No cost"]),
        ]),
        el("tr", {}, [
          el("td", {}, ["Windows"]),
          el("td", {}, ["11.4.4[1]"]),
          el("td", {}, ["2012-01-18"]),
        ]),
      ]),
    ],
    { top: 100, height: 260 }
  );

  body.appendChild(generalTable);

  const scan = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(scan.candidates.length, 1);
  const extracted = sendMessage({ type: "PLAIN_TABLE_EXTRACT", index: 0 });

  // Flat rows (CSV / Markdown / plain-text TSV fallback) flatten headers and expand rowspans
  assert.deepEqual(extracted.rows[0], [
    "Browser",
    "Developer",
    "Layout engine",
    "Platform",
    "Latest release - Version",
    "Latest release - Date",
    "License",
    "Cost (USD)",
  ]);
  assert.equal(extracted.rows[1][0], "Amaya (discontinued)");
  assert.equal(extracted.rows[2][0], "Amaya (discontinued)");
  assert.equal(extracted.rows[1][3], "Linux");
  assert.equal(extracted.rows[2][3], "Windows");

  // Rich rows (Copy for Excel HTML clipboard) preserve native colspan/rowspan merges
  assert.ok(Array.isArray(extracted.richRows));
  assert.equal(extracted.richRows.length, 4);
  assert.deepEqual(extracted.richRows[0][0], { text: "Browser", isHeader: true, rowSpan: 2 });
  assert.deepEqual(extracted.richRows[0][4], { text: "Latest release", isHeader: true, colSpan: 2 });
  assert.deepEqual(extracted.richRows[1], [
    { text: "Version", isHeader: true },
    { text: "Date", isHeader: true },
  ]);
  assert.deepEqual(extracted.richRows[2][0], {
    text: "Amaya (discontinued)",
    isHeader: true,
    rowSpan: 2,
  });

  const excelHtml = toExcelHTML(extracted.rows, extracted.richRows);
  const colMatches = [...excelHtml.matchAll(/<col width="(\d+)"/g)];
  assert.equal(colMatches.length, 8);
  assert.match(excelHtml, /<th rowspan="2"[^>]*>Browser<\/th>/);
  assert.match(excelHtml, /<th colspan="2">Latest release<\/th>/);
  assert.match(excelHtml, /<tr><th[^>]*>Version<\/th><th[^>]*>Date<\/th><\/tr>/);
  assert.match(excelHtml, /<th rowspan="2"[^>]*>Amaya \(discontinued\)<\/th>/);
  assert.match(excelHtml, /<td class="txt" style="mso-number-format:\\@">2012-01-18<\/td>/);
});
