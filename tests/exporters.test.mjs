import test from "node:test";
import assert from "node:assert/strict";
import {
  normalizeCell,
  normalizeRows,
  toCSV,
  toTSV,
  toExcelHTML,
  toMarkdownTable,
  sanitizeFilename,
} from "../lib/exporters.js";

test("normalizeCell trims whitespace, normalizes newlines, and collapses horizontal spaces", () => {
  assert.equal(normalizeCell(null), "");
  assert.equal(normalizeCell(undefined), "");
  assert.equal(normalizeCell("  hello   world \u00A0 "), "hello world");
  assert.equal(normalizeCell("  line 1 \r\n\r\n  line\t\t2 \r  line 3  "), "line 1\nline 2\nline 3");
  assert.equal(normalizeCell("   \n\t  "), "");
});

test("normalizeRows pads ragged rows and handles empty inputs", () => {
  assert.deepEqual(normalizeRows([]), []);
  assert.deepEqual(normalizeRows([[], []]), []);
  assert.deepEqual(
    normalizeRows([
      ["A", "B", "C"],
      ["1"],
      [],
      ["2", "3"],
    ]),
    [
      ["A", "B", "C"],
      ["1", "", ""],
      ["", "", ""],
      ["2", "3", ""],
    ]
  );
});

test("toCSV adds UTF-8 BOM, applies RFC 4180 escaping, and uses CRLF", () => {
  const csv = toCSV([
    ["Name", "Note", "Quote", "Multi"],
    ["Alice, Bob", 'He said "hi"', "Plain", "Line 1\r\nLine 2"],
  ]);

  assert.ok(csv.startsWith("\uFEFF"), "CSV should start with UTF-8 BOM");
  assert.equal(
    csv,
    '\uFEFFName,Note,Quote,Multi\r\n"Alice, Bob","He said ""hi""",Plain,"Line 1\nLine 2"'
  );
});

test("toCSV handles Unicode/Chinese, ragged rows, empty rows, and empty input", () => {
  assert.equal(toCSV([]), "");
  assert.equal(toCSV([[]]), "");

  const csv = toCSV([
    ["产品名称", "价格（元）", "备注"],
    ["纯本地表格工具", "0", "支持中文、emoji 📊"],
    ["不齐整行"],
    [],
  ]);

  assert.equal(
    csv,
    "\uFEFF产品名称,价格（元）,备注\r\n纯本地表格工具,0,支持中文、emoji 📊\r\n不齐整行,,\r\n,,"
  );
});

test("toTSV uses tab separators, CRLF line endings, and flattens tabs and newlines", () => {
  const tsv = toTSV([
    ["Col A", "Col B", "Col C"],
    ["a\tb", "line1\r\nline2", "x\ry\nz"],
    ["only one"],
  ]);

  assert.equal(tsv, "Col A\tCol B\tCol C\r\na b\tline1 line2\tx y z\r\nonly one\t\t");
  assert.equal(toTSV([]), "");
  assert.equal(toTSV([[]]), "");
  assert.equal(toTSV([["", ""]]), "\t");
});

test("toMarkdownTable formats GFM tables, escapes pipes, and flattens newlines", () => {
  const md = toMarkdownTable([
    ["Tool", "Format | Notes", "Lines"],
    ["PlainTable", "CSV | TSV | MD", "Line 1\nLine 2"],
    ["Minimal", ""],
  ]);

  assert.equal(
    md,
    [
      "| Tool | Format \\| Notes | Lines |",
      "| --- | --- | --- |",
      "| PlainTable | CSV \\| TSV \\| MD | Line 1 Line 2 |",
      "| Minimal |  |  |",
    ].join("\n")
  );
});

test("toMarkdownTable handles single-row tables, empty cells, and empty input", () => {
  assert.equal(toMarkdownTable([]), "");
  assert.equal(toMarkdownTable([[]]), "");
  assert.equal(
    toMarkdownTable([["Header 1", "Header 2"]]),
    "| Header 1 | Header 2 |\n| --- | --- |"
  );
  assert.equal(
    toMarkdownTable([[""], ["value"]]),
    "|  |\n| --- |\n| value |"
  );
});

test("toExcelHTML preserves colspan/rowspan merged headers, unified alignment, text guards, and safe escaping", () => {
  const html = toExcelHTML(
    [
      ["Browser", "Latest release - Version", "Latest release - Date"],
      ["Amaya", "11.4.4", "2012-01-18"],
    ],
    [
      [
        { text: "Browser", isHeader: true, rowSpan: 2 },
        { text: "Latest release", isHeader: true, colSpan: 2 },
      ],
      [
        { text: "Version", isHeader: true },
        { text: "Date", isHeader: true },
      ],
      [
        { text: "<script>alert('x')</script> & Amaya\n(old)", isHeader: true },
        { text: '11.4.4 "beta"' },
        { text: "2012-01-18" },
      ],
      [
        { text: "Arachne", isHeader: true },
        { text: "10/11" },
        { text: "2006-05" },
      ],
      [
        { text: "Numeric Row", isHeader: true },
        { text: "42.5" },
        { text: "00123" },
      ],
    ]
  );

  assert.match(html, /<style>th\{text-align:center;vertical-align:middle;\}td\{text-align:left;vertical-align:middle;\}\.rh\{text-align:left;\}\.txt\{mso-number-format:"\\@";\}<\/style>/);
  const colWidths = [...html.matchAll(/<col width="(\d+)" style="mso-width-source:userset;width:[\d.]+pt">/g)].map(
    (m) => Number(m[1])
  );
  assert.equal(colWidths.length, 3);
  assert.ok(colWidths.every((w) => w >= 76 && w <= 300), `Expected clamped widths, got ${colWidths}`);
  assert.ok(colWidths[0] > colWidths[2], "Wider first column should receive larger width hint");

  assert.match(html, /<th rowspan="2" width="\d+" style="width:[\d.]+pt">Browser<\/th>/);
  assert.match(html, /<th colspan="2">Latest release<\/th>/);
  assert.match(
    html,
    /<tr><th width="\d+" style="width:[\d.]+pt">Version<\/th><th width="\d+" style="width:[\d.]+pt">Date<\/th><\/tr>/
  );
  // Row headers in data rows align left (.rh), dates / slash strings / leading-zero codes get .txt guard
  assert.match(
    html,
    /<tr><th class="rh" style="text-align:left">&lt;script&gt;alert\(&#39;x&#39;\)&lt;\/script&gt; &amp; Amaya \(old\)<\/th><td>11\.4\.4 &quot;beta&quot;<\/td><td class="txt" style="mso-number-format:\\@">2012-01-18<\/td><\/tr>/
  );
  assert.match(
    html,
    /<tr><th class="rh" style="text-align:left">Arachne<\/th><td class="txt" style="mso-number-format:\\@">10\/11<\/td><td class="txt" style="mso-number-format:\\@">2006-05<\/td><\/tr>/
  );
  // Real decimals like 42.5 remain numeric (no .txt guard), while leading-zero code 00123 is preserved as text
  assert.match(
    html,
    /<tr><th class="rh" style="text-align:left">Numeric Row<\/th><td>42\.5<\/td><td class="txt" style="mso-number-format:\\@">00123<\/td><\/tr>/
  );
});

test("toExcelHTML falls back to flat rows with clamped widths and handles empty input", () => {
  assert.equal(toExcelHTML([]), "");
  assert.equal(toExcelHTML([[]]), "");
  assert.equal(toExcelHTML([["", ""]], [[{ text: "" }]]), "");

  const html = toExcelHTML([
    ["ID", "中文说明", "Long Notes"],
    ["1", "纯本地网页表格提取工具", "A".repeat(120)],
  ]);

  const colWidths = [...html.matchAll(/<col width="(\d+)" style="mso-width-source:userset;width:[\d.]+pt">/g)].map(
    (m) => Number(m[1])
  );
  assert.equal(colWidths.length, 3);
  assert.equal(colWidths[0], 76, "Short ID column should clamp to minimum width");
  assert.ok(colWidths[1] > 120, "CJK column should expand to accommodate wide glyphs");
  assert.equal(colWidths[2], 300, "Very long column should cap at maximum width");
  assert.match(html, /<td>纯本地网页表格提取工具<\/td>/);
});

test("sanitizeFilename cleans titles safely with fallback", () => {
  assert.equal(sanitizeFilename("List of countries: 2026 / Stats?"), "List-of-countries-2026-Stats");
  assert.equal(sanitizeFilename("中文表格测试 — Report"), "中文表格测试-—-Report");
  assert.equal(sanitizeFilename("   :::   "), "plaintable-export");
  assert.equal(sanitizeFilename(""), "plaintable-export");
});
