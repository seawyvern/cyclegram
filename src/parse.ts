import type { Arrow, Cell, Column, Diagram, Point, Row, Section, SectionKind } from "./diagram.js";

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

/** More than this is a typing error, and could take all the memory. */
const MAX_REPEATS = 10000;

interface Token {
  text: string;
  isQuoted: boolean;
}

/** A row as it is written, before the number of columns is known. */
interface RawRow {
  line: number;
  /** What arrows call it. */
  id: string;
  /** Counted through all the sections. */
  index: number;
  kind: SectionKind;
  /** What it becomes. The cells are added when the columns are known. */
  row: Row;
  written: Cell[];
  /** Whether the last written cell repeats up to the last column. */
  isFilled: boolean;
}

/** An arrow as it is written, before all the rows are known. */
interface RawArrow {
  line: number;
  from: string;
  to: string;
  label: string;
}

export function parse(source: string): Diagram {
  let title: string | undefined;
  let columns: Column[] | undefined;
  const sections: Section[] = [];
  const rawRows = new Map<string, RawRow>();
  const rawArrows: RawArrow[] = [];
  let rowCount = 0;

  source.split(/\r\n|\r|\n/).forEach((text, index) => {
    const line = index + 1;
    const [first, ...rest] = tokenize(text, line);
    if (first === undefined) {
      return;
    }
    if (first.isQuoted) {
      throw new CyclegramError(line, "a line cannot start with a quote");
    }
    if (rest[0]?.text === "->" && !rest[0].isQuoted) {
      rawArrows.push(readArrow(first, rest.slice(1), line));
      return;
    }
    switch (first.text) {
      case "title":
        if (title !== undefined) {
          throw new CyclegramError(line, "there is already a title line");
        }
        title = joinWords(rest);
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
    const section = sections.at(-1);
    if (section === undefined) {
      throw new CyclegramError(line, `"${first.text}" must come after a pipe or a wave line`);
    }
    if (first.text === ".") {
      if (rest.length > 0) {
        throw new CyclegramError(line, "a . that makes a blank row must be alone on its line; a row starts with its name");
      }
      section.rows.push({ kind: "blank", label: "", cells: [] });
      ++rowCount;
      return;
    }
    if (rawRows.has(first.text)) {
      throw new CyclegramError(line, `there are two rows named "${first.text}"`);
    }
    const rawRow = readRow(first.text, rest, section.kind, rowCount, line);
    ++rowCount;
    section.rows.push(rawRow.row);
    rawRows.set(rawRow.id, rawRow);
  });

  if (rawRows.size === 0) {
    throw new CyclegramError(1, "there is nothing to draw");
  }
  const allColumns = columns ?? numberColumns(rawRows.values());
  for (const rawRow of rawRows.values()) {
    if (rawRow.row.kind === "cells") {
      rawRow.row.cells = placeCells(rawRow, allColumns);
    }
  }
  const arrows = rawArrows.map((rawArrow) => resolveArrow(rawArrow, rawRows, allColumns));
  return { title: title ?? "", columns: allColumns, sections, arrows };
}

/** Splits at spaces, except in quotes. A `#` at the start of a word starts a comment. */
function tokenize(text: string, line: number): Token[] {
  const tokens: Token[] = [];
  const pattern = /\s*(?:(#)|"([^"]*)"(?!\S)|([^\s"]+)(?!\S))/y;
  const end = text.trimEnd().length;
  while (pattern.lastIndex < end) {
    const match = pattern.exec(text);
    if (match === null) {
      throw new CyclegramError(line, "a quote must be around a whole word, and must be closed");
    }
    const [, comment, quoted, word = ""] = match;
    if (comment !== undefined) {
      break;
    }
    tokens.push({ text: quoted ?? word, isQuoted: quoted !== undefined });
  }
  return tokens;
}

function joinWords(tokens: Token[]): string {
  return tokens.map((token) => token.text).join(" ");
}

function readHeading(tokens: Token[], kind: SectionKind, line: number): string {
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
  if (tokens.length === 0) {
    throw new CyclegramError(line, "the cycle line has no cycles");
  }
  const labels = new Set<string>();
  return tokens.map(({ text, isQuoted }, index) => {
    if (isQuoted) {
      throw new CyclegramError(line, "a cycle cannot be in quotes");
    }
    const isGap = text === "~";
    if (isGap && (index === 0 || index === tokens.length - 1 || tokens[index - 1]?.text === "~")) {
      throw new CyclegramError(line, "a ~ must be between two cycles");
    }
    if (!isGap && labels.has(text)) {
      throw new CyclegramError(line, `cycle ${text} appears twice`);
    }
    labels.add(text);
    return { label: text, isGap };
  });
}

function readRow(id: string, rest: Token[], kind: SectionKind, index: number, line: number): RawRow {
  if (/[.@]/.test(id)) {
    throw new CyclegramError(
      line,
      `"${id}" cannot name a row, as arrows use . and @; write a short name and then the label in quotes`,
    );
  }
  const label = rest[0]?.isQuoted ? rest[0].text : undefined;
  const tokens = label === undefined ? rest : rest.slice(1);
  const last = tokens.at(-1);
  if (last === undefined) {
    throw new CyclegramError(line, `"${id}" has no cells`);
  }
  const isClock = kind === "wave" && tokens.length === 1 && last.text === "clock";
  const isFilled = isRepeatedToEnd(last);
  const written = tokens.flatMap((token) => {
    if (token.isQuoted) {
      throw new CyclegramError(line, "only the label of a row can be in quotes, not a cell");
    }
    if (isRepeatedToEnd(token) && token !== last) {
      throw new CyclegramError(line, "only the last cell of a row can end with a * that has no number");
    }
    return readCells(token.text, kind, line);
  });
  const row: Row = { kind: isClock ? "clock" : "cells", label: label ?? id, cells: [] };
  return { line, id, index, kind, row, written: isClock ? [] : written, isFilled };
}

function isRepeatedToEnd({ text }: Token): boolean {
  return text.length > 1 && text.endsWith("*");
}

/** Reads `EX`, `EX*3` or `EX*`, which is a single cell until the number of columns is known. */
function readCells(text: string, kind: SectionKind, line: number): Cell[] {
  const [, repeated, digits] = /^(.+)\*(\d*)$/.exec(text) ?? [];
  const cell = readCell(repeated ?? text, kind);
  // Else the * would silently become a part of the name.
  if (cell.kind === "value" && /.\*\d*$/.test(cell.text)) {
    throw new CyclegramError(line, `"${text}" must have a single * after everything else, as in EX*3 or EX!*3`);
  }
  if (repeated === undefined) {
    return [cell];
  }
  const count = digits ? Number(digits) : 1;
  if (count < 1 || count > MAX_REPEATS) {
    throw new CyclegramError(line, `"${text}" must repeat a cell 1 to ${MAX_REPEATS} times`);
  }
  return new Array<Cell>(count).fill(cell);
}

function readCell(text: string, kind: SectionKind): Cell {
  if (text === "~") {
    return { kind: "gap" };
  }
  if (kind === "pipe" && text === ".") {
    return { kind: "empty" };
  }
  if (kind === "pipe" && text.length > 1 && text.endsWith("!")) {
    return { kind: "value", text: text.slice(0, -1), isCancelled: true };
  }
  return { kind: "value", text, isCancelled: false };
}

/** Numbers the cycles from 1, as many as the longest row has. */
function numberColumns(rawRows: Iterable<RawRow>): Column[] {
  let length = 0;
  for (const { written, line } of rawRows) {
    if (written.some((cell) => cell.kind === "gap")) {
      throw new CyclegramError(line, "a ~ needs a cycle line that has one in the same place");
    }
    length = Math.max(length, written.length);
  }
  if (length === 0) {
    throw new CyclegramError(1, "a clock does not tell how many cycles there are; add a cycle line");
  }
  return Array.from({ length }, (_, index) => ({ label: String(index + 1), isGap: false }));
}

/** Makes one cell for each column. */
function placeCells({ written, isFilled, id, kind, line }: RawRow, columns: Column[]): Cell[] {
  if (written.length > columns.length) {
    throw new CyclegramError(line, `"${id}" has ${written.length} cells, but there are only ${columns.length} cycles`);
  }
  if (kind === "wave" && !isFilled && written.length < columns.length) {
    throw new CyclegramError(
      line,
      `"${id}" has ${written.length} of the ${columns.length} cells that it needs; end it with a * to repeat the last one`,
    );
  }
  const last: Cell = written.at(-1) ?? { kind: "empty" };
  return columns.map((column, index) => {
    const isWritten = index < written.length;
    if (!isWritten && !isFilled) {
      return { kind: "empty" };
    }
    if (!isWritten && column.isGap) {
      return { kind: "gap" };
    }
    const cell = written[index] ?? last;
    if (column.isGap && cell.kind !== "gap") {
      throw new CyclegramError(line, `cell ${index + 1} of "${id}" must be a ~, as in the cycle line`);
    }
    if (!column.isGap && cell.kind === "gap") {
      throw new CyclegramError(line, `cell ${index + 1} of "${id}" is a ~, but the cycle line has ${column.label} there`);
    }
    return cell;
  });
}

function readArrow(from: Token, rest: Token[], line: number): RawArrow {
  const [to, colon, ...label] = rest;
  if (to === undefined || (colon !== undefined && colon.text !== ":")) {
    throw new CyclegramError(line, "an arrow must look like: a.EX -> b@5 : label");
  }
  return { line, from: from.text, to: to.text, label: joinWords(label) };
}

function resolveArrow({ line, from, to, label }: RawArrow, rawRows: Map<string, RawRow>, columns: Column[]): Arrow {
  const arrow = { from: resolvePoint(from, rawRows, columns, line), to: resolvePoint(to, rawRows, columns, line), label };
  if (arrow.from.row === arrow.to.row && arrow.from.column === arrow.to.column) {
    throw new CyclegramError(line, "an arrow must lead to another cell");
  }
  return arrow;
}

/** Finds `row.STAGE` or `row@cycle`. */
function resolvePoint(text: string, rawRows: Map<string, RawRow>, columns: Column[], line: number): Point {
  const match = /^([^.@]+)([.@])(.+)$/.exec(text);
  if (match === null) {
    throw new CyclegramError(line, `"${text}" must be a row and a stage, as in a.EX, or a row and a cycle, as in a@5`);
  }
  const [, id = "", separator, place = ""] = match;
  const rawRow = rawRows.get(id);
  if (rawRow === undefined) {
    throw new CyclegramError(line, `there is no row "${id}"`);
  }
  const row = rawRow.index;
  const { cells } = rawRow.row;
  if (separator === "@") {
    const column = columns.findIndex((other) => !other.isGap && other.label === place);
    if (column === -1) {
      throw new CyclegramError(line, `there is no cycle ${place}`);
    }
    if (cells[column]?.kind === "empty") {
      throw new CyclegramError(line, `"${id}" has nothing in cycle ${place}`);
    }
    return { row, column };
  }
  const isPlace = (cell: Cell): boolean => cell.kind === "value" && cell.text === place;
  const column = cells.findIndex(isPlace);
  if (column === -1) {
    throw new CyclegramError(line, `"${id}" has no ${place}`);
  }
  if (cells.findLastIndex(isPlace) !== column) {
    const choices = columns.flatMap(({ label }, index) => {
      const cell = cells[index];
      return cell !== undefined && isPlace(cell) ? [`${id}@${label}`] : [];
    });
    throw new CyclegramError(line, `"${id}" has more than one ${place}; write one of ${choices.join(", ")}`);
  }
  return { row, column };
}
