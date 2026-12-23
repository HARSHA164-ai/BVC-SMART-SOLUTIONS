import assert from "node:assert/strict";
import { test } from "node:test";
import { buildCsvContent, csvEscape, filterReportRows } from "../js/utils.js";

test("CSV escaping neutralizes formula prefixes after whitespace", () => {
  for (const prefix of ["=", "+", "-", "@"]) {
    assert.equal(csvEscape(`  ${prefix}SUM(A1:A2)`), `'  ${prefix}SUM(A1:A2)`);
  }
});

test("CSV escaping preserves ordinary values and quotes delimiters", () => {
  assert.equal(csvEscape("BVC student"), "BVC student");
  assert.equal(csvEscape('=SUM("a,b")'), `"'=SUM(""a,b"")"`);
});

test("report search filters only matching authorized rows and leaves blank searches unchanged", () => {
  const rows = [
    { studentName: "Asha", batch: "BVC-1", status: "present" },
    { studentName: "Ravi", batch: "BVC-2", status: "absent" }
  ];
  assert.deepEqual(filterReportRows(rows, "bvc-2"), [rows[1]]);
  assert.deepEqual(filterReportRows(rows, " "), rows);
  assert.deepEqual(filterReportRows(rows, "missing"), []);
});

test("CSV content retains seeded row values and Excel-compatible separators", () => {
  const content = buildCsvContent(
    ["Student ID", "Student Name", "Session", "Status"],
    [["BVC-001", "Asha", "Programming Lab", "present"]]
  );
  assert.equal(
    content,
    "Student ID,Student Name,Session,Status\r\nBVC-001,Asha,Programming Lab,present"
  );
});
