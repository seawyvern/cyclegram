import type { Arrow, Cell, Column, Diagram, Point, Row, Section } from "./diagram.js";

/** Something is wrong with the text. */
export class CyclegramError extends Error {
  /** The line, counted from 1. */
  readonly line: number;

  constructor(line: number, message: string) {
    super(message);
    this.name = "CyclegramError";
    this.line = line;
  }
}

/** More columns than this are a typing error, such as `0*10000000`. */
const MAX_COLUMNS = 2000;

interface Token {
  text: string;
  isQuoted: boolean;
}

/** A cell, `count` times, or as often as it takes to fill the row. */
interface Run {
  cell: Cell;
  count: number | "fill";
}

interface RawRow {
  line: number;
  row: Row;
  runs: Run[];
  kind: Section["kind"];
}

interface RawArrow {
  line: number;
  from: Token;
  to: Token;
  label: string;
}

export function parse(source: string): Diagram {
  let title = "";
  let columns: Column[] | undefined;
  const sections: Section[] = [];
  const rawRows: RawRow[] = [];
  const rawArrows: RawArrow[] = [];

  source.split(/\r\n|\r|\n/).forEach((text, index) => {
    const line = index + 1;
    const tokens = tokenize(text, line);
    const first = tokens[0];
    if (first === undefined) {
      return;
    }
    const rest = tokens.slice(1);
    if (rest[0] !== undefined && !rest[0].isQuoted && rest[0].text === "->") {
      rawArrows.push(readArrow(tokens, line));
      return;
    }
    if (!first.isQuoted) {
      switch (first.text) {
        case "title":
          title = rest.map((token) => token.text).join(" ");
          return;
        case "cycle":
          if (columns !== undefined) {
            throw new CyclegramError(line, "there is already a cycle line");
          }
          columns = readColumns(rest, line);
          return;
        case "pipe":
        case "wave":
          sections.push({ kind: first.text, heading: readHeading(rest, first.text, line), rows: [] });
          return;
      }
    }
    const section = sections.at(-1);
    if (section === undefined) {
      throw new CyclegramError(line, `"${first.text}" must come after a pipe or a wave line`);
    }
    if (rawRows.some((raw) => raw.row.id === first.text)) {
      throw new CyclegramError(line, `there are two rows named "${first.text}"`);
    }
    const rawRow = readRow(first, rest, section.kind, line);
    section.rows.push(rawRow.row);
    rawRows.push(rawRow);
  });

  const allColumns = columns ?? defaultColumns(rawRows);
  for (const rawRow of rawRows) {
    if (!rawRow.row.isClock) {
      rawRow.row.cells = placeCells(rawRow, allColumns);
    }
  }
  const rows = rawRows.map((raw) => raw.row);
  return { title, columns: allColumns, sections, arrows: rawArrows.map((raw) => resolveArrow(raw, rows, allColumns)) };
}

/** Splits at spaces, except in quotes. A `#` at the start of a word starts a comment. */
function tokenize(text: string, line: number): Token[] {
  const tokens: Token[] = [];
  const pattern = /\s*(?:(#.*)|"([^"]*)"(?=\s|$)|([^\s"]+)(?=\s|$))/y;
  let end = 0;
  while (text.slice(end).trim() !== "") {
    pattern.lastIndex = end;
    const match = pattern.exec(text);
    if (match === null) {
      throw new CyclegramError(line, "a quote must be around a whole word, and must be closed");
    }
    end = pattern.lastIndex;
    if (match[1] !== undefined) {
      break;
    }
    tokens.push(match[2] !== undefined ? { text: match[2], isQuoted: true } : { text: match[3] ?? "", isQuoted: false });
  }
  return tokens;
}

function readHeading(tokens: Token[], kind: string, line: number): string {
  const [heading, extra] = tokens;
  if (heading === undefined) {
    return "";
  }
  if (!heading.isQuoted || extra !== undefined) {
    throw new CyclegramError(line, `the heading of a ${kind} section must be in quotes; "${kind}" cannot name a row`);
  }
  return heading.text;
}

function readColumns(tokens: Token[], line: number): Column[] {
  const columns = tokens.map((token) => ({ label: token.text, isGap: !token.isQuoted && token.text === "~" }));
  if (columns.length === 0) {
    throw new CyclegramError(line, "the cycle line has no cycles");
  }
  if (columns.length > MAX_COLUMNS) {
    throw new CyclegramError(line, `there are more than ${MAX_COLUMNS} cycles`);
  }
  columns.forEach((column, index) => {
    if (column.isGap && (index === 0 || index === columns.length - 1 || columns[index - 1]?.isGap)) {
      throw new CyclegramError(line, "a ~ must be between two cycles");
    }
    if (!column.isGap && columns.findIndex((other) => other.label === column.label) !== index) {
      throw new CyclegramError(line, `cycle ${column.label} appears twice`);
    }
  });
  return columns;
}

function readRow(name: Token, rest: Token[], kind: Section["kind"], line: number): RawRow {
  if (name.isQuoted || /[.@]/.test(name.text)) {
    throw new CyclegramError(
      line,
      `"${name.text}" cannot name a row, as arrows use . and @; write a short name and then the label in quotes`,
    );
  }
  const row: Row = { id: name.text, label: name.text, isClock: false, cells: [] };
  // A label can only be told from a value in quotes by its place.
  let cells = rest;
  const second = rest[0];
  if (second?.isQuoted) {
    row.label = second.text;
    cells = rest.slice(1);
  }
  if (cells.length === 0) {
    throw new CyclegramError(line, `"${name.text}" has no cells`);
  }
  if (kind === "wave" && cells.length === 1 && !cells[0]?.isQuoted && cells[0]?.text === "clock") {
    row.isClock = true;
    return { line, row, runs: [], kind };
  }
  const runs = cells.map((token) => readRun(token, kind, line));
  if (runs.slice(0, -1).some((run) => run.count === "fill")) {
    throw new CyclegramError(line, "only the last cell of a row can end with a * without a number");
  }
  return { line, row, runs, kind };
}

function readRun(token: Token, kind: Section["kind"], line: number): Run {
  if (token.isQuoted) {
    return { cell: { kind: "value", text: token.text, isLiteral: true, isCancelled: false }, count: 1 };
  }
  const match = /^(.+)\*(\d*)$/.exec(token.text);
  const text = match?.[1] ?? token.text;
  const count = match === null ? 1 : match[2] === "" ? "fill" : Number(match[2]);
  if (count !== "fill" && (count < 1 || count > MAX_COLUMNS)) {
    throw new CyclegramError(line, `"${token.text}" must repeat a cell 1 to ${MAX_COLUMNS} times`);
  }
  if (text === ".") {
    return { cell: { kind: "empty" }, count };
  }
  if (text === "~") {
    return { cell: { kind: "gap" }, count };
  }
  const isCancelled = kind === "pipe" && text.length > 1 && text.endsWith("!");
  return {
    cell: { kind: "value", text: isCancelled ? text.slice(0, -1) : text, isLiteral: false, isCancelled },
    count,
  };
}

/** Numbers the cycles from 1, as many as the longest row has. */
function defaultColumns(rows: RawRow[]): Column[] {
  let length = 0;
  for (const { runs, line } of rows) {
    if (runs.some((run) => run.cell.kind === "gap")) {
      throw new CyclegramError(line, "a ~ needs a cycle line that has one in the same place");
    }
    length = Math.max(length, runs.reduce((sum, run) => sum + (run.count === "fill" ? 1 : run.count), 0));
    if (length > MAX_COLUMNS) {
      throw new CyclegramError(line, `there are more than ${MAX_COLUMNS} cycles`);
    }
  }
  if (length === 0) {
    throw new CyclegramError(1, "there is nothing to draw");
  }
  return Array.from({ length }, (_, index) => ({ label: String(index + 1), isGap: false }));
}

function placeCells({ runs, row, line, kind }: RawRow, columns: Column[]): Cell[] {
  const cells: Cell[] = [];
  for (const { cell, count } of runs) {
    const end = count === "fill" ? Math.max(columns.length, cells.length + 1) : cells.length + count;
    while (cells.length < end) {
      const column = columns[cells.length];
      if (column === undefined) {
        throw new CyclegramError(line, `"${row.id}" has more cells than there are cycles, which are ${columns.length}`);
      }
      if (count === "fill" && column.isGap) {
        cells.push({ kind: "gap" });
        continue;
      }
      if (column.isGap !== (cell.kind === "gap")) {
        throw new CyclegramError(
          line,
          column.isGap
            ? `cell ${cells.length + 1} of "${row.id}" must be a ~, as in the cycle line`
            : `cell ${cells.length + 1} of "${row.id}" is a ~, but the cycle line has cycle ${column.label} there`,
        );
      }
      cells.push(cell);
    }
  }
  if (kind === "wave" && cells.length < columns.length) {
    const hint =
      row.label !== row.id && cells.length === columns.length - 1
        ? `"${row.label}" is taken for its label`
        : "end it with a * to repeat the last cell";
    throw new CyclegramError(line, `"${row.id}" has ${cells.length} cells, but there are ${columns.length} cycles; ${hint}`);
  }
  while (cells.length < columns.length) {
    cells.push({ kind: "empty" });
  }
  return cells;
}

function readArrow(tokens: Token[], line: number): RawArrow {
  const [from, , to, colon, ...label] = tokens;
  if (from === undefined || to === undefined || (colon !== undefined && (colon.isQuoted || colon.text !== ":"))) {
    throw new CyclegramError(line, "an arrow must look like: a.EX -> b@5 : label");
  }
  return { line, from, to, label: label.map((token) => token.text).join(" ") };
}

function resolveArrow({ line, from, to, label }: RawArrow, rows: Row[], columns: Column[]): Arrow {
  const arrow = { from: resolvePoint(from.text, rows, columns, line), to: resolvePoint(to.text, rows, columns, line), label };
  if (arrow.from.row === arrow.to.row && arrow.from.column === arrow.to.column) {
    throw new CyclegramError(line, "an arrow must lead to another cell");
  }
  return arrow;
}

/** Finds `row.STAGE` or `row@cycle`. */
function resolvePoint(text: string, rows: Row[], columns: Column[], line: number): Point {
  const match = /^([^.@]+)([.@])(.+)$/.exec(text);
  if (match === null) {
    throw new CyclegramError(line, `"${text}" must be a row and a stage, as in a.EX, or a row and a cycle, as in a@5`);
  }
  const [, id = "", separator, place = ""] = match;
  const rowIndex = rows.findIndex((row) => row.id === id);
  const row = rows[rowIndex];
  if (row === undefined) {
    throw new CyclegramError(line, `there is no row "${id}"`);
  }
  if (separator === "@") {
    const column = columns.findIndex((other) => !other.isGap && other.label === place);
    if (column === -1) {
      throw new CyclegramError(line, `there is no cycle ${place}`);
    }
    if (row.cells[column]?.kind === "empty") {
      throw new CyclegramError(line, `"${id}" has nothing in cycle ${place}`);
    }
    return { row: rowIndex, column };
  }
  const found = row.cells.flatMap((cell, index) => (cell.kind === "value" && cell.text === place ? [index] : []));
  const [column, second] = found;
  if (column === undefined) {
    throw new CyclegramError(line, `"${id}" has no ${place}`);
  }
  if (second !== undefined) {
    const labels = found.map((index) => `${id}@${columns[index]?.label}`);
    throw new CyclegramError(line, `"${id}" has more than one ${place}; write one of ${labels.join(", ")}`);
  }
  return { row: rowIndex, column };
}
