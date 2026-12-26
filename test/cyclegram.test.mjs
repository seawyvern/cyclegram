import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { CyclegramError, parse, toSvg } from "../dist/index.js";

const texts = (row) => row.cells.map((cell) => (cell.kind === "value" ? cell.text : cell.kind)).join(" ");
const rowOf = (source) => parse(source).sections[0].rows[0];

function assertError(source, line, pattern) {
  assert.throws(
    () => toSvg(source),
    (error) => {
      assert(error instanceof CyclegramError, String(error));
      assert.equal(error.line, line);
      assert.match(error.message, pattern);
      return true;
    },
  );
}

test("the examples have the SVG that is next to them", () => {
  const folder = new URL("../examples/", import.meta.url);
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".cyc"))) {
    const svg = readFileSync(new URL(file.replace(/cyc$/, "svg"), folder), "utf8");
    assert.equal(toSvg(readFileSync(new URL(file, folder), "utf8")), svg, `${file}: run "npm run examples"`);
  }
});

test("cycles are numbered from 1 up to the longest row", () => {
  const { columns, sections } = parse("pipe\n a IF ID\n b . IF ID");
  assert.deepEqual(columns.map((column) => column.label), ["1", "2", "3"]);
  assert.equal(texts(sections[0].rows[0]), "IF ID empty");
});

test("a cell can be repeated", () => {
  assert.equal(texts(rowOf("cycle 1 2 3 4 5\nwave\n s 1*2 0*")), "1 1 0 0 0");
  assert.equal(texts(rowOf("cycle 1 2 ~ 9\nwave\n s 1 0*")), "1 0 gap 0");
});

test("quotes make a label, or a value that is not a level", () => {
  const row = rowOf('wave\n s "a # label" "0" 0');
  assert.equal(row.label, "a # label");
  assert.deepEqual(row.cells.map((cell) => cell.isLiteral), [true, false]);
});

test("a cancelled stage keeps its name", () => {
  const cell = rowOf("pipe\n a IF!").cells[0];
  assert.equal(cell.text, "IF");
  assert.equal(cell.isCancelled, true);
});

test("arrows find a stage or a cycle", () => {
  const { arrows } = parse("cycle 7 8 9\npipe\n a IF EX\n b . IF EX\na.EX -> b@9 : forward it");
  assert.deepEqual(arrows, [{ from: { row: 0, column: 1 }, to: { row: 1, column: 2 }, label: "forward it" }]);
});

test("labels are escaped", () => {
  const svg = toSvg('title <b> & "x"\npipe "<i>"\n a "<script>" <u>');
  assert.doesNotMatch(svg, /<(b|i|u|script)>/);
});

test("errors name the line", () => {
  assertError("", 1, /nothing to draw/);
  assertError("a IF", 1, /after a pipe or a wave/);
  assertError("pipe\n a IF\n a ID", 3, /two rows/);
  assertError("pipe\n a", 2, /no cells/);
  assertError('pipe\n a "x', 2, /quote/);
  assertError("pipe\n a.b IF", 2, /cannot name a row/);
  assertError("pipe\n a IF* ID", 2, /only the last cell/);
  assertError("pipe\n a IF*0", 2, /repeat/);
  assertError("pipe\n a IF*99999999", 2, /repeat/);
  assertError("pipe\n a IF*1500 ID*1500", 2, /more than 2000/);
  assertError("pipe\n a IF ~ ID", 2, /needs a cycle line/);
  assertError("cycle 1 1\npipe\n a IF", 1, /twice/);
  assertError("cycle 1 ~\npipe\n a IF", 1, /between two/);
  assertError("cycle 1 2\npipe\n a IF ID EX", 3, /more cells/);
  assertError("cycle 1 2\npipe\n a IF*3", 3, /more cells/);
  assertError("cycle 1 2\npipe\n a IF ID EX*", 3, /more cells/);
  assertError("cycle 1 ~ 9\npipe\n a IF ID EX", 3, /must be a ~/);
  assertError("cycle 1 2 9\npipe\n a IF ~ EX", 3, /is a ~/);
  assertError("cycle 1 2\nwave\n s 0", 3, /has 1 cells.*end it with/);
  assertError('cycle 1 2\nwave\n s "0" 1', 3, /"0" is taken for its label/);
  assertError("pipe\n a IF ID\na.IF -> b.IF", 3, /no row "b"/);
  assertError("pipe\n a IF ID\na.IF -> a.EX", 3, /has no EX/);
  assertError("pipe\n a IF ID ID\na.IF -> a.ID", 3, /a@2, a@3/);
  assertError("pipe\n a IF ID\na.IF -> a@3", 3, /no cycle 3/);
  assertError("pipe\n a IF .\na.IF -> a@2", 3, /nothing in cycle 2/);
  assertError("pipe\n a IF ID\na.IF -> a.IF", 3, /another cell/);
  assertError("pipe\n a IF ID\na.IF -> a.ID forward", 3, /must look like/);
});
