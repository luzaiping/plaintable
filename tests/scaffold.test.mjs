import test from "node:test";
import assert from "node:assert/strict";
import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const manifest = JSON.parse(fs.readFileSync(path.join(ROOT, "manifest.json"), "utf8"));

test("manifest uses MV3 and minimal activeTab + scripting permissions only", () => {
  assert.equal(manifest.manifest_version, 3);
  assert.deepEqual([...manifest.permissions].sort(), ["activeTab", "scripting"]);
  assert.equal(manifest.host_permissions, undefined);
  assert.equal(manifest.content_scripts, undefined);
  assert.equal(manifest.side_panel, undefined);
  assert.equal(manifest.action?.default_popup, "popup/popup.html");
});

test("manifest title and description fit Chrome Web Store limits", () => {
  assert.ok(manifest.name.length <= 75, `name too long: ${manifest.name.length}`);
  assert.ok(manifest.description.length <= 132, `description too long: ${manifest.description.length}`);

  const cwsDoc = fs.readFileSync(path.join(ROOT, "CHROMEWEBSTORE.md"), "utf8");
  const nameMatch = cwsDoc.match(/\*\*Name\*\*[^`]*`([^`]+)`/);
  const descMatch = cwsDoc.match(/\*\*Short Description\*\*[^`]*`([^`]+)`/);
  assert.ok(nameMatch, "CHROMEWEBSTORE.md should document listing Name");
  assert.ok(descMatch, "CHROMEWEBSTORE.md should document Short Description");
  assert.ok(nameMatch[1].length <= 75, `CHROMEWEBSTORE Name too long: ${nameMatch[1].length}`);
  assert.ok(descMatch[1].length <= 132, `CHROMEWEBSTORE Short Description too long: ${descMatch[1].length}`);
});

test("all referenced icons and popup files exist", () => {
  const paths = [
    manifest.action?.default_popup,
    ...Object.values(manifest.icons || {}),
    ...Object.values(manifest.action?.default_icon || {}),
  ].filter(Boolean);

  for (const relPath of paths) {
    assert.ok(fs.existsSync(path.join(ROOT, relPath)), `Missing file: ${relPath}`);
  }
});

test("PNG icons match their declared pixel dimensions", () => {
  for (const [sizeStr, relPath] of Object.entries(manifest.icons || {})) {
    const size = Number(sizeStr);
    const buf = fs.readFileSync(path.join(ROOT, relPath));
    assert.equal(buf.toString("ascii", 1, 4), "PNG", `${relPath} is not a valid PNG`);
    const width = buf.readUInt32BE(16);
    const height = buf.readUInt32BE(20);
    assert.equal(width, size, `${relPath} width mismatch`);
    assert.equal(height, size, `${relPath} height mismatch`);
  }
});

test("extension runtime source enforces zero-network, zero-eval, and safe DOM rules", () => {
  const sourceFiles = [
    "popup/popup.html",
    "popup/popup.css",
    "popup/popup.js",
    "content/detector.js",
    "lib/exporters.js",
  ];

  for (const relPath of sourceFiles) {
    const content = fs.readFileSync(path.join(ROOT, relPath), "utf8");
    assert.doesNotMatch(content, /\beval\s*\(/, `Found eval() in ${relPath}`);
    assert.doesNotMatch(content, /new\s+Function\s*\(/, `Found new Function() in ${relPath}`);
    assert.doesNotMatch(content, /\bfetch\s*\(/, `Found fetch() in ${relPath}`);
    assert.doesNotMatch(content, /\bXMLHttpRequest\b/, `Found XMLHttpRequest in ${relPath}`);
    assert.doesNotMatch(content, /\bWebSocket\b/, `Found WebSocket in ${relPath}`);
    assert.doesNotMatch(content, /\bsendBeacon\b/, `Found sendBeacon in ${relPath}`);
    assert.doesNotMatch(content, /\.innerHTML\b/, `Found innerHTML in ${relPath}`);
    assert.doesNotMatch(content, /\.outerHTML\b/, `Found outerHTML in ${relPath}`);
    assert.doesNotMatch(content, /\binsertAdjacentHTML\b/, `Found insertAdjacentHTML in ${relPath}`);
    assert.doesNotMatch(content, /\bdocument\.write\s*\(/, `Found document.write in ${relPath}`);
  }
});

test("popup.html uses ES module script with no inline scripts or inline event handlers", () => {
  const html = fs.readFileSync(path.join(ROOT, "popup/popup.html"), "utf8");
  assert.match(html, /<script\s+type="module"\s+src="popup\.js"\s*><\/script>/);
  assert.doesNotMatch(html, /<script(?![^>]*\bsrc=)[^>]*>/i, "Inline <script> is forbidden");
  assert.doesNotMatch(html, /\son[a-z]+\s*=/i, "Inline event handlers are forbidden");
});
