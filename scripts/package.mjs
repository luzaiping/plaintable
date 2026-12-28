import fs from "node:fs";
import path from "node:path";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const WHITELIST_ENTRIES = ["manifest.json", "popup", "content", "lib", "icons"];
const FORBIDDEN_PATTERNS = [
  /^\.git(\/|$)/,
  /^tests(\/|$)/,
  /^docs(\/|$)/,
  /^store-assets(\/|$)/,
  /^scripts(\/|$)/,
  /^package\.json$/,
  /^README\.md$/,
  /^CHROMEWEBSTORE\.md$/,
  /(^|\/)\.DS_Store$/,
  /(^|\/)Thumbs\.db$/,
];

function collectWhitelistedFiles(rootDir, entries) {
  const files = [];

  function walk(relPath) {
    const absPath = path.join(rootDir, relPath);
    if (!fs.existsSync(absPath)) {
      throw new Error(`Required whitelist entry missing: ${relPath}`);
    }
    const stat = fs.statSync(absPath);
    if (stat.isFile()) {
      const base = path.basename(relPath);
      if (base === ".DS_Store" || base === "Thumbs.db" || base.startsWith(".")) {
        return;
      }
      files.push(relPath.split(path.sep).join("/"));
      return;
    }
    if (stat.isDirectory()) {
      const children = fs.readdirSync(absPath).sort();
      for (const child of children) {
        if (child === ".DS_Store" || child === "Thumbs.db" || child.startsWith(".")) {
          continue;
        }
        walk(path.join(relPath, child));
      }
    }
  }

  for (const entry of entries) {
    walk(entry);
  }
  return files;
}

const manifestPath = path.join(ROOT, "manifest.json");
const manifest = JSON.parse(fs.readFileSync(manifestPath, "utf8"));
if (!manifest.version) {
  throw new Error("manifest.json is missing a version field.");
}

const files = collectWhitelistedFiles(ROOT, WHITELIST_ENTRIES);
for (const relFile of files) {
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(relFile)) {
      throw new Error(`Forbidden file matched during packaging: ${relFile}`);
    }
  }
}

const distDir = path.join(ROOT, "dist");
fs.mkdirSync(distDir, { recursive: true });

const outputName = `plaintable-v${manifest.version}.zip`;
const outputPath = path.join(distDir, outputName);
if (fs.existsSync(outputPath)) {
  fs.unlinkSync(outputPath);
}

execFileSync("zip", ["-X", "-q", outputPath, ...files], {
  cwd: ROOT,
  stdio: "inherit",
});

// Verify zip contents contain only whitelisted files and zero forbidden entries
const listOutput = execFileSync("unzip", ["-Z1", outputPath], {
  cwd: ROOT,
  encoding: "utf8",
});
const archivedEntries = listOutput
  .split(/\r?\n/)
  .map((line) => line.trim())
  .filter(Boolean);

for (const entry of archivedEntries) {
  for (const pattern of FORBIDDEN_PATTERNS) {
    if (pattern.test(entry)) {
      throw new Error(`Forbidden entry found inside archive: ${entry}`);
    }
  }
}

const stat = fs.statSync(outputPath);
console.log(
  `Packaged dist/${outputName} (${archivedEntries.length} files, ${stat.size} bytes)`
);
