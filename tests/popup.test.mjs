import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import vm from "node:vm";
import { fileURLToPath } from "node:url";
import * as exporters from "../lib/exporters.js";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const POPUP_SRC = fs.readFileSync(path.join(ROOT, "popup/popup.js"), "utf8");

function createPopupSandbox({
  tab = { id: 1, url: "https://example.com", title: "Example" },
  sendMessageImpl = async () => ({ ok: true, title: "Example", activeIndex: 0, candidates: [] }),
  executeScriptImpl = async () => {},
  clipboard = null,
  execCommandImpl = () => true,
} = {}) {
  const elements = new Map();
  const domListeners = new Map();
  const bodyChildren = [];
  const execCommands = [];

  class FakeElement {
    constructor(id = "", tag = "div") {
      this.id = id;
      this.tagName = tag.toUpperCase();
      this.hidden = false;
      this.disabled = false;
      this.textContent = "";
      this.value = "";
      this.className = "";
      this.dataset = {};
      this.style = {};
      this.attrs = new Map();
      this.children = [];
      this.listeners = new Map();
    }
    get firstChild() {
      return this.children[0] || null;
    }
    get childElementCount() {
      return this.children.length;
    }
    setAttribute(k, v) {
      this.attrs.set(k, String(v));
    }
    appendChild(child) {
      this.children.push(child);
      return child;
    }
    removeChild(child) {
      const idx = this.children.indexOf(child);
      if (idx >= 0) this.children.splice(idx, 1);
      return child;
    }
    remove() {
      const idx = bodyChildren.indexOf(this);
      if (idx >= 0) bodyChildren.splice(idx, 1);
    }
    focus() {}
    select() {}
    click() {}
    addEventListener(type, fn) {
      if (!this.listeners.has(type)) this.listeners.set(type, []);
      this.listeners.get(type).push(fn);
    }
    async dispatch(type) {
      for (const fn of this.listeners.get(type) || []) {
        await fn({ target: this });
      }
    }
  }

  const ids = [
    "state-banner",
    "status-title",
    "status-meta",
    "empty-actions",
    "empty-rescan-btn",
    "ready-view",
    "prev-btn",
    "next-btn",
    "region-counter",
    "region-type",
    "region-dims",
    "region-label",
    "preview-body",
    "preview-caption",
    "download-csv-btn",
    "copy-excel-btn",
    "copy-md-btn",
    "feedback-msg",
    "rescan-btn",
    "clear-btn",
  ];
  for (const id of ids) {
    elements.set(id, new FakeElement(id));
  }

  const doc = {
    activeElement: null,
    body: {
      appendChild(el) {
        bodyChildren.push(el);
        return el;
      },
    },
    getElementById(id) {
      return elements.get(id) || null;
    },
    createElement(tag) {
      return new FakeElement("", tag);
    },
    addEventListener(type, fn) {
      if (!domListeners.has(type)) domListeners.set(type, []);
      domListeners.get(type).push(fn);
    },
    execCommand(cmd) {
      execCommands.push(cmd);
      return execCommandImpl(cmd);
    },
  };

  class FakeClipboardItem {
    constructor(items) {
      this.items = items;
    }
  }

  const win = {
    setTimeout(fn) {
      return 1;
    },
    clearTimeout() {},
  };

  const nav = clipboard === null ? {} : { clipboard };
  const stripped = POPUP_SRC.replace(/^import\s+\{[^}]+\}\s+from\s+["'][^"']+["'];\s*\n/, "");

  const sandbox = {
    window: win,
    document: doc,
    navigator: nav,
    HTMLElement: FakeElement,
    ClipboardItem: FakeClipboardItem,
    Blob,
    URL: {
      createObjectURL: () => "blob:mock",
      revokeObjectURL: () => {},
    },
    chrome: {
      tabs: {
        query: async () => (tab ? [tab] : []),
        sendMessage: sendMessageImpl,
      },
      scripting: {
        executeScript: executeScriptImpl,
      },
    },
    toCSV: exporters.toCSV,
    toTSV: exporters.toTSV,
    toExcelHTML: exporters.toExcelHTML,
    toMarkdownTable: exporters.toMarkdownTable,
    sanitizeFilename: exporters.sanitizeFilename,
    setTimeout: () => 1,
    clearTimeout: () => {},
    console,
  };
  sandbox.globalThis = sandbox;

  vm.runInNewContext(stripped, sandbox);

  async function boot() {
    for (const fn of domListeners.get("DOMContentLoaded") || []) {
      fn();
    }
    await new Promise((r) => setImmediate(r));
    await new Promise((r) => setImmediate(r));
  }

  return { elements, execCommands, bodyChildren, boot };
}

test("popup shows restricted state on chrome:// and Chrome Web Store URLs without injecting", async () => {
  for (const url of [
    "chrome://extensions",
    "chrome-extension://abcdef/popup.html",
    "https://chromewebstore.google.com/detail/example",
    "https://chrome.google.com/webstore/detail/example",
  ]) {
    let injected = false;
    const { elements, boot } = createPopupSandbox({
      tab: { id: 7, url, title: "Restricted" },
      executeScriptImpl: async () => {
        injected = true;
      },
    });
    await boot();
    assert.equal(injected, false, `must not inject into ${url}`);
    assert.equal(elements.get("state-banner").hidden, false);
    assert.equal(elements.get("state-banner").dataset.tone, "restricted");
    assert.equal(elements.get("status-title").textContent, "Page cannot be inspected");
  }
});

test("popup handles injection restriction error cleanly as restricted state", async () => {
  const { elements, boot } = createPopupSandbox({
    tab: { id: 9, url: "https://example.org/protected", title: "Protected" },
    executeScriptImpl: async () => {
      throw new Error("Cannot access contents of the page. Extension manifest must request permission.");
    },
  });
  await boot();
  assert.equal(elements.get("state-banner").dataset.tone, "restricted");
  assert.equal(elements.get("status-title").textContent, "Page cannot be inspected");
});

test("Copy for Excel falls back from clipboard.write -> writeText -> execCommand('copy')", async () => {
  const rows = [
    ["公司", "日期", "备注"],
    ["测试, A", "2012-01-18", "第一行\n第二行"],
  ];
  const candidate = { index: 0, type: "table", label: "Demo", rows: 2, cols: 3, previewRows: rows };
  const sendMessageImpl = async (_tabId, msg) => {
    if (msg.type === "PLAIN_TABLE_SCAN") {
      return { ok: true, title: "Demo", activeIndex: 0, candidates: [candidate] };
    }
    if (msg.type === "PLAIN_TABLE_EXTRACT") {
      return { ok: true, title: "Demo", label: "Demo", type: "table", rows, richRows: null };
    }
    return { ok: true };
  };

  // Case 1: rich clipboard.write succeeds
  let writeCalled = false;
  let writeTextCalled = false;
  const s1 = createPopupSandbox({
    sendMessageImpl,
    clipboard: {
      async write() {
        writeCalled = true;
      },
      async writeText() {
        writeTextCalled = true;
      },
    },
  });
  await s1.boot();
  await s1.elements.get("copy-excel-btn").dispatch("click");
  await new Promise((r) => setImmediate(r));
  assert.equal(writeCalled, true);
  assert.equal(writeTextCalled, false);
  assert.equal(s1.execCommands.length, 0);
  assert.equal(s1.elements.get("feedback-msg").textContent, "Copied for Excel!");

  // Case 2: clipboard.write rejects -> falls back to clipboard.writeText (plain TSV)
  let fallbackText = "";
  const s2 = createPopupSandbox({
    sendMessageImpl,
    clipboard: {
      async write() {
        throw new Error("Rich clipboard blocked");
      },
      async writeText(text) {
        fallbackText = text;
      },
    },
  });
  await s2.boot();
  await s2.elements.get("copy-excel-btn").dispatch("click");
  await new Promise((r) => setImmediate(r));
  assert.equal(fallbackText, exporters.toTSV(rows));
  assert.equal(s2.execCommands.length, 0);
  assert.equal(s2.elements.get("feedback-msg").textContent, "Copied for Excel!");

  // Case 3: both clipboard APIs reject -> falls back to temporary textarea + execCommand('copy')
  const s3 = createPopupSandbox({
    sendMessageImpl,
    clipboard: {
      async write() {
        throw new Error("Blocked");
      },
      async writeText() {
        throw new Error("Blocked");
      },
    },
  });
  await s3.boot();
  await s3.elements.get("copy-excel-btn").dispatch("click");
  await new Promise((r) => setImmediate(r));
  assert.deepEqual(s3.execCommands, ["copy"]);
  assert.equal(s3.bodyChildren.length, 0, "temporary textarea must be removed after copy");
  assert.equal(s3.elements.get("feedback-msg").textContent, "Copied for Excel!");
});
