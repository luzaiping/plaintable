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
    constructor(tagName, attrs = {}, rect = { top: 0, left: 0, width: 600, height: 200 }, style = {}, ownerDoc = null) {
      this.nodeType = NodeConsts.ELEMENT_NODE;
      this.tagName = tagName.toUpperCase();
      this.attrs = new Map();
      this.childNodes = [];
      this.parentElement = null;
      this.ownerDocument = ownerDoc;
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
      const targetWin = (this.ownerDocument && this.ownerDocument.defaultView) || win;
      const top = this._rect.top - targetWin.scrollY;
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

  function makeWindowAndDoc(docTitle, wInnerWidth, wInnerHeight) {
    const fScrollCalls = [];
    const fListeners = new Map();
    const fDoc = {
      title: docTitle,
      documentElement: null,
      body: null,
      scrollingElement: null,
      defaultView: null,
      createElement(tag) {
        return new FakeElement(tag, {}, undefined, undefined, fDoc);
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
        return walk(fDoc.documentElement);
      },
      querySelectorAll(selector) {
        return fDoc.documentElement.querySelectorAll(selector);
      },
      querySelector(selector) {
        return fDoc.documentElement.querySelector(selector);
      },
    };
    const fDocEl = new FakeElement("html", {}, { top: 0, left: 0, width: wInnerWidth, height: 3000 }, {}, fDoc);
    const fBody = new FakeElement("body", {}, { top: 0, left: 0, width: wInnerWidth, height: 3000 }, {}, fDoc);
    fDocEl.appendChild(fBody);
    fDoc.documentElement = fDocEl;
    fDoc.body = fBody;
    fDoc.scrollingElement = fDocEl;

    const fWin = {
      innerWidth: wInnerWidth,
      innerHeight: wInnerHeight,
      scrollY: 0,
      scrollX: 0,
      document: fDoc,
      getComputedStyle(el) {
        return {
          display: el.style.display || "block",
          visibility: el.style.visibility || "visible",
          opacity: el.style.opacity || "1",
          overflow: el.style.overflow || "visible",
          overflowY: el.style.overflowY || "visible",
          borderLeftWidth: el.style.borderLeftWidth || "0px",
          borderTopWidth: el.style.borderTopWidth || "0px",
          borderRightWidth: el.style.borderRightWidth || "0px",
          borderBottomWidth: el.style.borderBottomWidth || "0px",
          paddingLeft: el.style.paddingLeft || "0px",
          paddingTop: el.style.paddingTop || "0px",
          paddingRight: el.style.paddingRight || "0px",
          paddingBottom: el.style.paddingBottom || "0px",
        };
      },
      scrollTo(arg1, arg2) {
        if (typeof arg1 === "object" && arg1 !== null) {
          fScrollCalls.push(arg1);
          if (typeof arg1.top === "number") fWin.scrollY = arg1.top;
        } else {
          fScrollCalls.push({ left: arg1, top: arg2 });
          if (typeof arg2 === "number") fWin.scrollY = arg2;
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
      addEventListener(type, fn) {
        if (!fListeners.has(type)) fListeners.set(type, new Set());
        fListeners.get(type).add(fn);
      },
      removeEventListener(type, fn) {
        if (fListeners.has(type)) fListeners.get(type).delete(fn);
      },
    };
    fDoc.defaultView = fWin;

    function fEl(tag, attrs = {}, children = [], rect, style) {
      const node = new FakeElement(tag, attrs, rect, style, fDoc);
      for (const child of children) {
        if (typeof child === "string") {
          node.appendChild(new FakeText(child));
        } else if (child) {
          node.appendChild(child);
        }
      }
      return node;
    }

    return { doc: fDoc, win: fWin, body: fBody, el: fEl, scrollCalls: fScrollCalls, listeners: fListeners };
  }

  const doc = {
    title,
    documentElement: docEl,
    body,
    scrollingElement: docEl,
    defaultView: null,
    createElement(tag) {
      return new FakeElement(tag, {}, undefined, undefined, doc);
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
        borderLeftWidth: el.style.borderLeftWidth || "0px",
        borderTopWidth: el.style.borderTopWidth || "0px",
        borderRightWidth: el.style.borderRightWidth || "0px",
        borderBottomWidth: el.style.borderBottomWidth || "0px",
        paddingLeft: el.style.paddingLeft || "0px",
        paddingTop: el.style.paddingTop || "0px",
        paddingRight: el.style.paddingRight || "0px",
        paddingBottom: el.style.paddingBottom || "0px",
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
      rafQueue.push(cb);
      return rafQueue.length;
    },
    cancelAnimationFrame() {
      rafQueue.length = 0;
    },
    setTimeout() {
      return 1;
    },
    clearTimeout() {},
    addEventListener() {},
    removeEventListener() {},
  };
  const rafQueue = [];
  doc.defaultView = win;
  docEl.ownerDocument = doc;
  body.ownerDocument = doc;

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
    let guard = 0;
    while (rafQueue.length > 0 && guard < 40) {
      const cb = rafQueue.shift();
      cb(guard * 16);
      guard += 1;
    }
    return reply;
  }

  function el(tag, attrs = {}, children = [], rect, style) {
    const node = new FakeElement(tag, attrs, rect, style, doc);
    for (const child of children) {
      if (typeof child === "string") {
        node.appendChild(new FakeText(child));
      } else if (child) {
        node.appendChild(child);
      }
    }
    return node;
  }

  return { body, doc, win, el, sendMessage, scrollCalls, createIframeContext: makeWindowAndDoc };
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

test("detects tables inside accessible same-origin iframes (W3Schools Tryit style), offsets/clips overlay, and skips cross-origin/tiny iframes", () => {
  const { body, doc, el, sendMessage, createIframeContext } = createDomSandbox({
    title: "W3Schools Tryit Editor",
    innerWidth: 1280,
    innerHeight: 900,
  });

  // 1) Cross-origin iframe whose contentDocument throws SecurityError -> safely skipped
  const crossOriginIframe = el("iframe", { id: "ad-frame" }, [], { top: 80, left: 1050, width: 200, height: 600 });
  Object.defineProperty(crossOriginIframe, "contentDocument", {
    get() {
      const err = new Error("Blocked a frame with origin from accessing a cross-origin frame.");
      err.name = "SecurityError";
      throw err;
    },
  });
  body.appendChild(crossOriginIframe);

  // 2) Tiny tracking iframe -> ignored
  const tinyCtx = createIframeContext("tracker", 20, 20);
  tinyCtx.body.appendChild(
    tinyCtx.el("table", {}, [
      tinyCtx.el("tr", {}, [tinyCtx.el("th", {}, ["A"]), tinyCtx.el("th", {}, ["B"])]),
      tinyCtx.el("tr", {}, [tinyCtx.el("td", {}, ["1"]), tinyCtx.el("td", {}, ["2"])]),
    ])
  );
  const tinyIframe = el("iframe", { id: "tiny" }, [], { top: 10, left: 10, width: 20, height: 20 });
  tinyIframe.contentDocument = tinyCtx.doc;
  tinyIframe.contentWindow = tinyCtx.win;
  body.appendChild(tinyIframe);

  // 3) Same-origin W3Schools Tryit preview iframe with border + padding
  const frameCtx = createIframeContext("Result", 616, 400);
  const heading = frameCtx.el("h2", {}, ["HTML Table"], { top: 10, left: 10, width: 580, height: 32 });
  const tryitTable = frameCtx.el(
    "table",
    {},
    [
      frameCtx.el("tr", {}, [
        frameCtx.el("th", {}, ["Company"]),
        frameCtx.el("th", {}, ["Contact"]),
        frameCtx.el("th", {}, ["Country"]),
      ]),
      frameCtx.el("tr", {}, [
        frameCtx.el("td", {}, ["Alfreds Futterkiste"]),
        frameCtx.el("td", {}, ["Maria Anders"]),
        frameCtx.el("td", {}, ["Germany"]),
      ]),
      frameCtx.el("tr", {}, [
        frameCtx.el("td", {}, ["Centro comercial Moctezuma"]),
        frameCtx.el("td", {}, ["Francisco Chang"]),
        frameCtx.el("td", {}, ["Mexico"]),
      ]),
    ],
    // Extends past iframe's 400px inner height to verify clipping
    { top: 50, left: 10, width: 580, height: 480 }
  );
  frameCtx.body.appendChild(heading);
  frameCtx.body.appendChild(tryitTable);

  const resultIframe = el(
    "iframe",
    { id: "iframeResult" },
    [],
    { top: 60, left: 420, width: 616, height: 400 },
    { borderLeftWidth: "2px", borderTopWidth: "4px", borderRightWidth: "2px", borderBottomWidth: "4px", paddingLeft: "3px", paddingTop: "1px" }
  );
  resultIframe.contentDocument = frameCtx.doc;
  resultIframe.contentWindow = frameCtx.win;
  body.appendChild(resultIframe);

  const scan = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(scan.ok, true);
  assert.equal(scan.candidates.length, 1);
  assert.equal(scan.candidates[0].type, "table");
  assert.equal(scan.candidates[0].label, "HTML Table");
  assert.equal(scan.candidates[0].rows, 3);
  assert.equal(scan.candidates[0].cols, 3);

  // Overlay is mounted on top document with iframe origin offset (border + padding) and clipped bottom
  const overlay = doc.getElementById("__plain-table-highlight__");
  assert.ok(overlay);
  assert.equal(overlay.style.display, "block");
  // originX = 420 + 2 + 3 = 425; table left = 10 -> 435; pad = 3 -> 432
  assert.equal(overlay.style.left, "432px");
  // originY = 60 + 4 + 1 = 65; table top = 50 -> 115; pad = 3 -> 112
  assert.equal(overlay.style.top, "112px");
  // clipBottom = 60 + 400 - 4 = 456; table bottom unclipped = 65 + 530 = 595 -> clipped = 456; + pad 3 = 459; height = 459 - 112 = 347
  assert.equal(overlay.style.height, "347px");

  // Scroll listener attached to iframe window
  assert.equal(frameCtx.listeners.get("scroll").size, 1);

  const extracted = sendMessage({ type: "PLAIN_TABLE_EXTRACT", index: 0 });
  assert.equal(extracted.ok, true);
  assert.deepEqual(extracted.rows[0], ["Company", "Contact", "Country"]);
  assert.deepEqual(extracted.rows[1], ["Alfreds Futterkiste", "Maria Anders", "Germany"]);

  // Clear highlight detaches iframe scroll listener
  const cleared = sendMessage({ type: "PLAIN_TABLE_CLEAR" });
  assert.equal(cleared.ok, true);
  assert.equal(frameCtx.listeners.get("scroll").size, 0);

  // Removing the iframe reports disconnected cleanly
  resultIframe.remove();
  const afterRemove = sendMessage({ type: "PLAIN_TABLE_EXTRACT", index: 0 });
  assert.equal(afterRemove.ok, false);
});

test("orders candidates in DOM document order across top document and same-origin iframe, and scrolls iframe + top page when off-screen", () => {
  const { body, el, sendMessage, scrollCalls, createIframeContext } = createDomSandbox({
    innerWidth: 1280,
    innerHeight: 800,
  });

  const makeSimpleTable = (factory, header, rowVal, rect) =>
    factory("table", {}, [
      factory("tr", {}, [factory("th", {}, [header]), factory("th", {}, ["Value"])]),
      factory("tr", {}, [factory("td", {}, [rowVal]), factory("td", {}, ["123"])]),
    ], rect);

  body.appendChild(makeSimpleTable(el, "TopBefore", "RowA", { top: 80, height: 180 }));

  const frameCtx = createIframeContext("Embedded", 600, 360);
  // Table sits scrolled down inside the iframe
  frameCtx.body.appendChild(makeSimpleTable(frameCtx.el, "InsideFrame", "RowB", { top: 700, height: 180 }));
  const iframe = el("iframe", { id: "mid-frame" }, [], { top: 1200, left: 100, width: 600, height: 360 });
  iframe.contentDocument = frameCtx.doc;
  iframe.contentWindow = frameCtx.win;
  body.appendChild(iframe);

  body.appendChild(makeSimpleTable(el, "TopAfter", "RowC", { top: 1800, height: 180 }));

  const scan = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(scan.ok, true);
  assert.equal(scan.candidates.length, 3);
  assert.deepEqual(
    scan.candidates.map((c) => c.label),
    ["TopBefore · Value", "InsideFrame · Value", "TopAfter · Value"]
  );

  // Select the iframe candidate -> scrolls inside iframe AND scrolls top window to show iframe
  const selectRes = sendMessage({ type: "PLAIN_TABLE_SELECT", index: 1 });
  assert.equal(selectRes.ok, true);
  assert.ok(frameCtx.scrollCalls.length >= 1, "expected iframe window to scroll to embedded table");
  assert.ok(scrollCalls.length >= 1, "expected top window to scroll to off-screen iframe");
});

test("clips overlay to inner scrollable container, flips badge inside near top edge, and clears DOM cleanly", () => {
  const { body, doc, el, sendMessage } = createDomSandbox({
    innerWidth: 1280,
    innerHeight: 800,
  });

  // Inner scrollable container (overflow-y: auto) holding a taller table
  const scroller = el(
    "div",
    { class: "table-scroll-wrap" },
    [],
    { top: 100, left: 40, width: 500, height: 240 },
    {
      overflowY: "auto",
      borderTopWidth: "2px",
      borderBottomWidth: "2px",
      borderLeftWidth: "1px",
      borderRightWidth: "1px",
    }
  );
  scroller.scrollHeight = 720;
  scroller.clientHeight = 240;

  const tallTable = el(
    "table",
    {},
    [
      el("thead", {}, [el("tr", {}, [el("th", {}, ["Item"]), el("th", {}, ["Qty"])])]),
      el("tbody", {}, [
        el("tr", {}, [el("td", {}, ["Alpha"]), el("td", {}, ["10"])]),
        el("tr", {}, [el("td", {}, ["Beta"]), el("td", {}, ["20"])]),
      ]),
    ],
    // Extends above and below the scroll container bounds
    { top: 60, left: 50, width: 480, height: 600 }
  );
  scroller.appendChild(tallTable);
  body.appendChild(scroller);

  // Also a table hugging the very top edge of the viewport (top: 8) to test badge flip
  const topEdgeTable = el(
    "table",
    {},
    [
      el("thead", {}, [el("tr", {}, [el("th", {}, ["Name"]), el("th", {}, ["Status"])])]),
      el("tbody", {}, [
        el("tr", {}, [el("td", {}, ["Service A"]), el("td", {}, ["OK"])]),
        el("tr", {}, [el("td", {}, ["Service B"]), el("td", {}, ["OK"])]),
      ]),
    ],
    { top: 8, left: 600, width: 400, height: 120 }
  );
  body.appendChild(topEdgeTable);

  const scan = sendMessage({ type: "PLAIN_TABLE_SCAN" });
  assert.equal(scan.ok, true);
  assert.equal(scan.candidates.length, 2);

  assert.deepEqual(
    scan.candidates.map((c) => c.label),
    ["Item · Qty", "Name · Status"]
  );

  // Select the table inside the scrollable container
  const selScroller = sendMessage({ type: "PLAIN_TABLE_SELECT", index: 0 });
  assert.equal(selScroller.ok, true);
  assert.ok(tallTable._scrollIntoViewCalls.length >= 1, "expected scrollIntoView inside nested scrollable container");

  const overlay = doc.getElementById("__plain-table-highlight__");
  assert.ok(overlay);
  assert.equal(overlay.style.display, "block");
  // Scroller inner vertical bounds: top = 100 + 2 = 102, bottom = 340 - 2 = 338; overlay pad = 3
  assert.equal(overlay.style.top, "99px");
  assert.equal(overlay.style.height, "242px");

  // Select the top-edge table -> badge flips inside the highlight box (top: 4px, left: 4px)
  const selTop = sendMessage({ type: "PLAIN_TABLE_SELECT", index: 1 });
  assert.equal(selTop.ok, true);
  const badge = overlay.children[0];
  assert.equal(badge.style.top, "4px");
  assert.equal(badge.style.left, "4px");

  // Clear highlight removes overlay completely with zero residual DOM nodes
  const clear = sendMessage({ type: "PLAIN_TABLE_CLEAR" });
  assert.equal(clear.ok, true);
  assert.equal(doc.getElementById("__plain-table-highlight__"), null);
});
