import assert from "node:assert/strict";
import { readdirSync, readFileSync } from "node:fs";
import { test } from "node:test";
import { CyclegramError, toSvg } from "../dist/index.js";
import { parse } from "../dist/parse.js";
import { fromHash, toHash } from "../site/web/link.js";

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

test("the README and the editor have all the examples", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const editor = readFileSync(new URL("../web/index.html", import.meta.url), "utf8");
  for (const file of readdirSync(new URL("../examples/", import.meta.url))) {
    assert(file.endsWith(".cyc") || readme.includes(`(examples/${file})`), `README.md has no ${file}`);
    assert(editor.includes(`value="${file.replace(/\.\w+$/, "")}"`), `web/index.html has no ${file}`);
  }
});

test("the links in the README open the examples as they are now", () => {
  const readme = readFileSync(new URL("../README.md", import.meta.url), "utf8");
  const folder = new URL("../examples/", import.meta.url);
  for (const file of readdirSync(folder).filter((name) => name.endsWith(".cyc"))) {
    const hash = toHash(readFileSync(new URL(file, folder), "utf8"));
    const link = `[${file.replace(/\.cyc$/, "")}]: https://seawyvern.github.io/cyclegram/${hash}`;
    assert(readme.split("\n").includes(link), `README.md needs this line:\n${link}`);
  }
});

test("cycles are numbered from 1 up to the longest row", () => {
  const { columns, sections } = parse("pipe\n a IF ID\n b . IF ID");
  assert.deepEqual(columns.map((column) => column.label), ["1", "2", "3"]);
  assert.equal(texts(sections[0].rows[0]), "IF ID empty");
});

test("a cell can be repeated a number of times", () => {
  assert.equal(texts(rowOf("pipe\n a IF EX*3 .*2 WB")), "IF EX EX EX empty empty WB");
  assert.equal(rowOf("pipe\n a ID!*2").cells[1].isCancelled, true);
  assert.equal(texts(rowOf("wave\n s a*b a*b*2")), "a*b a*b a*b");
});

test("the last cell can be repeated, but not into a gap", () => {
  assert.equal(texts(rowOf("cycle 1 2 3 4\nwave\n s 1 0*")), "1 0 0 0");
  assert.equal(texts(rowOf("cycle 1 2 ~ 9\nwave\n s 1 0*")), "1 0 gap 0");
});

test("a . makes a blank row, which arrows can pass", () => {
  const { sections, arrows } = parse("pipe\n a IF ID\n . # comment\n b . IF\nwave\n .\n s 0 1\na.IF -> b.IF\nb.IF -> s.1");
  assert.deepEqual(sections.map(({ rows }) => rows.map((row) => row.kind)), [["cells", "blank", "cells"], ["blank", "cells"]]);
  assert.deepEqual(arrows.map(({ from, to }) => [from.row, to.row]), [[0, 2], [2, 4]]);

  const height = (source) => Number(/ height="(\d+)"/.exec(toSvg(source))[1]);
  assert.equal(height("pipe\n a IF\n .\n b IF") - height("pipe\n a IF\n b IF"), 28);
  assert.equal(height("wave\n a 0\n .\n .") - height("wave\n a 0"), 56);
});

test("quotes make a label", () => {
  const row = rowOf('wave\n s "a # label" 0 # comment');
  assert.equal(row.label, "a # label");
  assert.equal(texts(row), "0");
  assert.equal(rowOf('pipe\n a "->" IF').label, "->");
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
  assert.match(toSvg("title a\u0001b\uffff\npipe\n a IF"), /<title>a\ufffdb\ufffd<\/title>/);
});

test("0 and 1 are levels, unless the row has another value", () => {
  const drawnTexts = (cells) => {
    const svg = toSvg(`cycle a b c d\nwave\n s ${cells}`);
    return [...svg.matchAll(/>([^<>]+)<\/text>/g)].map((match) => match[1]).join(" ");
  };
  assert.equal(drawnTexts("0 1 1 x"), "a b c d s");
  assert.equal(drawnTexts("0 1 2 x"), "a b c d s 0 1 2");
});

test("a long title fits", () => {
  const width = Number(/ width="(\d+)"/.exec(toSvg(`title ${"m".repeat(100)}\npipe\n a IF`))[1]);
  assert(width >= 100 * 14 * 0.6, `the width is ${width}`);
});

test("the head of an arrow is in line with the end of its curve", () => {
  const svg = toSvg("pipe\n a A B C D E F G H\n b A B C D E F G H\na@1 -> b@1\na@1 -> b@2\na@1 -> b@8\nb@8 -> a@2\nb@2 -> b@5");
  const arrows = [...svg.matchAll(/<path d="M[^"]*C([^"]*)"[^>]*\/><path d="M([^"]*)z"/g)];
  assert.equal(arrows.length, 5);
  for (const [, curve, head] of arrows) {
    const [x, y] = curve.split(" ").slice(-2).map(Number);
    const [leftX, leftY, tipX, tipY, rightX, rightY] = head.split(/[ L]/).map(Number);
    // The line ends 1 into the head, which is 10 long, on the way from the middle of its base to its tip.
    assert(Math.hypot(x - (leftX + rightX) / 2, y - (leftY + rightY) / 2) < 1.05, `${curve} / ${head}`);
    assert(Math.abs(Math.hypot(x - tipX, y - tipY) - 9) < 0.05, `${curve} / ${head}`);
  }
});

test("links can be read, also those that people already have", () => {
  assert.equal(fromHash("#text=cGlwZQogYSBJRiBJRAo"), "pipe\n a IF ID\n");
  const source = "title \u4e2d\u6587 \u{1f642} ?>~\n";
  assert.match(toHash(source), /^#text=[\w-]+$/);
  assert.equal(fromHash(toHash(source)), source);
  assert.equal(fromHash("#format"), undefined);
  assert.throws(() => fromHash("#text=%%%"));
});

test("a large diagram can be drawn", () => {
  const rows = Array.from({ length: 1000 }, (_, index) => ` i${index} ${". ".repeat(index)}IF ID EX WB`);
  const arrows = rows.slice(1).map((_, index) => `i${index}.EX -> i${index + 1}.EX`);
  assert.match(toSvg(["pipe", ...rows, ...arrows].join("\n")), /<\/svg>\n$/);
});

test("errors name the line", () => {
  assertError("", 1, /nothing to draw/);
  assertError("cycle 1 2", 1, /nothing to draw/);
  assertError("wave\n c clock", 1, /add a cycle line/);
  assertError("title a\ntitle b", 2, /already a title/);
  assertError('cycle "1" 2', 1, /cannot be in quotes/);
  assertError("a IF", 1, /after a pipe or a wave/);
  assertError("pipe\n a IF\n a ID", 3, /two rows/);
  assertError("pipe\n a", 2, /no cells/);
  assertError('pipe\n a "x"', 2, /no cells/);
  assertError('pipe\n a "x', 2, /must be closed/);
  assertError('pipe\n "a" IF', 2, /start with a quote/);
  assertError('pipe\n a IF "ID"', 2, /not a cell/);
  assertError("pipe a IF", 1, /heading/);
  assertError("pipe\n a.b IF", 2, /cannot name a row/);
  assertError(".\npipe\n a IF", 1, /after a pipe or a wave/);
  assertError("pipe\n .", 1, /nothing to draw/);
  assertError("pipe\n . IF ID", 2, /alone on its line/);
  assertError("pipe\n a IF* ID", 2, /only the last cell/);
  assertError("pipe\n a IF*0", 2, /1 to 10000 times/);
  assertError("pipe\n a IF*999999999999", 2, /1 to 10000 times/);
  assertError("pipe\n a IF*3!", 2, /"IF\*3!" must have a single \*/);
  assertError("pipe\n a IF*!", 2, /must have a single \*/);
  assertError("pipe\n a IF*3!*2", 2, /must have a single \*/);
  assertError("pipe\n a IF**3", 2, /must have a single \*/);
  assertError("cycle 1 2\nwave\n s 0*3*", 3, /must have a single \*/);
  assertError("cycle 1 2\npipe\n a IF*3", 3, /has 3 cells, but there are only 2/);
  assertError("cycle 1 2 ~ 9\npipe\n a IF*4", 3, /must be a ~/);
  assertError("pipe\n a IF ~ ID", 2, /needs a cycle line/);
  assertError("cycle", 1, /no cycles/);
  assertError("cycle 1\ncycle 1", 2, /already/);
  assertError("cycle 1 1\npipe\n a IF", 1, /twice/);
  assertError("cycle 1 ~\npipe\n a IF", 1, /between two/);
  assertError("cycle 1 ~ ~ 2\npipe\n a IF", 1, /between two/);
  assertError("cycle 1 2\npipe\n a IF ID EX", 3, /has 3 cells, but there are only 2/);
  assertError("cycle 1 ~ 9\npipe\n a IF ID EX", 3, /must be a ~/);
  assertError("cycle 1 ~ 2 3\nwave\n s 0 ~*", 3, /is a ~/);
  assertError("cycle 1 2 9\npipe\n a IF ~ EX", 3, /is a ~/);
  assertError("cycle 1 2\nwave\n s 0", 3, /has 1 of the 2 cells/);
  assertError("pipe\n a IF ID\na.IF -> b.IF", 3, /no row "b"/);
  assertError("pipe\n a IF ID\na.IF -> a.EX", 3, /has no EX/);
  assertError("pipe\n a IF ID ID\na.IF -> a.ID", 3, /a@2, a@3/);
  assertError("pipe\n a IF ID\na.IF -> a@3", 3, /no cycle 3/);
  assertError("pipe\n a IF .\na.IF -> a@2", 3, /nothing in cycle 2/);
  assertError("pipe\n a IF ID\na.IF -> a.IF", 3, /another cell/);
  assertError("pipe\n a IF ID\na -> a.IF", 3, /must be a row and a stage/);
  assertError("pipe\n a IF ID\na.IF -> a.ID forward", 3, /must look like/);
});
