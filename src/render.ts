import type { Arrow, Cell, Column, Diagram, Point, Row } from "./diagram.js";

const FONT_SIZE = 12;
const CHAR_WIDTH = 7.3;
const MARGIN = 12;
const TITLE_HEIGHT = 26;
const HEADER_HEIGHT = 20;
const HEADING_HEIGHT = 20;
const SECTION_GAP = 10;
const ROW_HEIGHT = 28;
/** From the edge of a row to a box or a level. */
const ROW_PADDING = 4;
/** Added above a row for an arrow that has no other row to pass, without and with a label. */
const ARROW_SPACE = 12;
const LABEL_SPACE = 20;
const MIN_CELL_WIDTH = 38;
const GAP_WIDTH = 26;
/** How far the ends of a value lean in. */
const SLANT = 4;
/** How far from the edge of a cell an arrow to another cycle starts and ends. */
const ARROW_INSET = 9;

const INK = "#1f2933";
const MUTED = "#66727f";
const GRID = "#e4e8ec";
const ARROW = "#c2321f";
const CANCELLED = "#eceff2";
/** For the stages, in the order in which they first appear. */
const COLORS = ["#cfe3f7", "#fbe3b8", "#cdebd0", "#f6d0d3", "#ded5f3", "#c8ebea", "#f3d9ec", "#e6e3b4", "#d5dbe3", "#f8d5bd"];

interface Layout {
  /** The left edge of each column, and the right edge of the last one. */
  edges: number[];
  /** The rows of all the sections. */
  rows: PlacedRow[];
}

interface PlacedRow {
  row: Row;
  isWave: boolean;
  top: number;
}

export function render(diagram: Diagram): string {
  const { columns, sections, arrows, title } = diagram;
  const rows = sections.flatMap((section) => section.rows);
  const left = MARGIN + Math.max(0, ...rows.map((row) => textWidth(row.label)), ...sections.map((s) => textWidth(s.heading))) + 12;
  const layout: Layout = { edges: columnEdges(rows, columns, left), rows: [] };
  const right = layout.edges.at(-1) ?? left;
  const headerTop = MARGIN + (title === "" ? 0 : TITLE_HEIGHT);

  const headings: string[] = [];
  let y = headerTop + HEADER_HEIGHT;
  for (const section of sections) {
    y += SECTION_GAP;
    if (section.heading !== "") {
      headings.push(text(MARGIN, y + HEADING_HEIGHT / 2, section.heading, `font-weight="bold"`));
      y += HEADING_HEIGHT;
    }
    for (const row of section.rows) {
      y += spaceAbove(layout.rows.length, arrows);
      layout.rows.push({ row, isWave: section.kind === "wave", top: y });
      y += ROW_HEIGHT;
    }
  }
  const labels = arrows.map((arrow) => arrowShape(arrow, layout));
  const bottom = y;
  const width = Math.ceil(Math.max(right, MARGIN + textWidth(title), ...labels.map((label) => label.right)) + MARGIN);
  const height = Math.ceil(bottom + MARGIN);

  const colors = stageColors(sections.flatMap((section) => (section.kind === "pipe" ? section.rows : [])));
  const body: string[] = [];
  body.push(...grid(columns, layout.edges, headerTop, bottom));
  body.push(...headings);
  for (const { row, isWave, top } of layout.rows) {
    body.push(text(MARGIN, top + ROW_HEIGHT / 2, row.label));
    body.push(...(isWave ? waveRow(row, columns, layout.edges, top) : pipeRow(row, layout.edges, top, colors)));
  }
  body.push(...gapMarks(columns, layout.edges, headerTop + HEADER_HEIGHT, bottom));
  body.push(...labels.map((label) => label.path), ...labels.map((label) => label.text));

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"` +
      ` font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, 'DejaVu Sans Mono', monospace" font-size="${FONT_SIZE}">`,
    `<title>${escape(title === "" ? "Timing diagram" : title)}</title>`,
    `<defs><marker id="cyclegram-head" viewBox="0 0 8 8" refX="7" refY="4" markerWidth="7" markerHeight="7" orient="auto">` +
      `<path d="M0 0.5L8 4L0 7.5z" fill="${ARROW}"/></marker></defs>`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
    ...(title === "" ? [] : [text(MARGIN, MARGIN + FONT_SIZE / 2 + 1, title, `font-weight="bold" font-size="14"`)]),
    ...body.filter((line) => line !== ""),
    `</svg>`,
    ``,
  ].join("\n");
}

function spaceAbove(row: number, arrows: Arrow[]): number {
  let space = 0;
  for (const { from, to, label } of arrows) {
    if (Math.max(from.row, to.row) === row && Math.abs(from.row - to.row) <= 1) {
      space = Math.max(space, label === "" ? ARROW_SPACE : LABEL_SPACE);
    }
  }
  return space;
}

function columnEdges(rows: Row[], columns: Column[], left: number): number[] {
  const edges = [left];
  const texts = [
    ...columns.map((column) => column.label),
    ...rows.flatMap((row) => row.cells.map((cell) => (cell.kind === "value" ? cell.text : ""))),
  ];
  // All cycles have the same width, as they take the same time.
  const cellWidth = Math.max(MIN_CELL_WIDTH, Math.ceil(Math.max(...texts.map(textWidth)) + 14));
  for (const column of columns) {
    edges.push((edges.at(-1) ?? 0) + (column.isGap ? GAP_WIDTH : cellWidth));
  }
  return edges;
}

function stageColors(rows: Row[]): Map<string, string> {
  const colors = new Map<string, string>();
  for (const cell of rows.flatMap((row) => row.cells)) {
    if (cell.kind === "value" && !colors.has(cell.text)) {
      colors.set(cell.text, COLORS[colors.size % COLORS.length] ?? "");
    }
  }
  return colors;
}

function grid(columns: Column[], edges: number[], top: number, bottom: number): string[] {
  const lines = edges.map(
    (x) => `<line x1="${num(x)}" y1="${top + HEADER_HEIGHT}" x2="${num(x)}" y2="${num(bottom)}" stroke="${GRID}"/>`,
  );
  const labels = columns.map((column, index) =>
    column.isGap ? "" : text(center(edges, index), top + HEADER_HEIGHT / 2, column.label, `text-anchor="middle"`, MUTED),
  );
  return [...lines, ...labels];
}

function gapMarks(columns: Column[], edges: number[], top: number, bottom: number): string[] {
  // Whole waves of about 12, so that they end at the bottom.
  const count = Math.round((bottom - top) / 12);
  const half = (bottom - top) / count / 2;
  return columns.flatMap((column, index) => {
    if (!column.isGap) {
      return [];
    }
    const x = center(edges, index);
    const wave = (offset: number): string => {
      return `M${num(x + offset)} ${top}` + `q3 ${num(half / 2)} 0 ${num(half)}t0 ${num(half)}`.repeat(count);
    };
    return [
      `<path d="${wave(0)}" fill="none" stroke="#ffffff" stroke-width="7"/>`,
      `<path d="${wave(-4)}${wave(4)}" fill="none" stroke="${MUTED}"/>`,
    ];
  });
}

/** The value of a cell, where one in a gap has that of the cell before it. */
function heldCell(cells: Cell[], index: number): Cell {
  const cell = cells[index] ?? { kind: "empty" };
  return cell.kind === "gap" ? heldCell(cells, index - 1) : cell;
}

function pipeRow(row: Row, edges: number[], top: number, colors: Map<string, string>): string[] {
  return row.cells.flatMap((cell, index) => {
    const held = heldCell(row.cells, index);
    if (held.kind !== "value") {
      return [];
    }
    const x = edges[index] ?? 0;
    const width = (edges[index + 1] ?? 0) - x;
    const fill = held.isCancelled ? CANCELLED : (colors.get(held.text) ?? "");
    const dash = held.isCancelled ? ` stroke-dasharray="3 2"` : "";
    const box =
      `<rect x="${num(x + 1.5)}" y="${top + ROW_PADDING}" width="${num(width - 3)}" height="${ROW_HEIGHT - 2 * ROW_PADDING}"` +
      ` rx="3" fill="${fill}" stroke="${MUTED}"${dash}/>`;
    if (cell.kind === "gap") {
      return [box];
    }
    const style = `text-anchor="middle"` + (held.isCancelled ? ` text-decoration="line-through"` : "");
    return [box, text(center(edges, index), top + ROW_HEIGHT / 2, held.text, style, held.isCancelled ? MUTED : INK)];
  });
}

/** How a cell of a waveform is drawn: a line at a height, a box with a value, or nothing. */
type Shape = { kind: "line"; y: number } | { kind: "box"; label: string; isUnknown: boolean } | { kind: "none" };

function waveShape(cell: Cell, top: number): Shape {
  if (cell.kind !== "value") {
    return { kind: "none" };
  }
  if (!cell.isLiteral) {
    switch (cell.text) {
      case "0":
        return { kind: "line", y: top + ROW_HEIGHT - ROW_PADDING - 1 };
      case "1":
        return { kind: "line", y: top + ROW_PADDING + 1 };
      case "z":
        return { kind: "line", y: top + ROW_HEIGHT / 2 };
      case "x":
        return { kind: "box", label: "", isUnknown: true };
    }
  }
  return { kind: "box", label: cell.text, isUnknown: false };
}

function waveRow(row: Row, columns: Column[], edges: number[], top: number): string[] {
  const middle = top + ROW_HEIGHT / 2;
  const high = top + ROW_PADDING + 1;
  const low = top + ROW_HEIGHT - ROW_PADDING - 1;
  if (row.isClock) {
    let path = `M${num(edges[0] ?? 0)} ${low}`;
    columns.forEach((column, index) => {
      path += column.isGap ? `H${num(edges[index + 1] ?? 0)}` : `V${high}H${num(center(edges, index))}V${low}H${num(edges[index + 1] ?? 0)}`;
    });
    return [line(path)];
  }

  const out: string[] = [];
  let path = "";
  let previousY: number | undefined; // Where the line has to go on from.
  let start = 0;
  while (start < columns.length) {
    const shape = waveShape(heldCell(row.cells, start), top);
    let end = start + 1;
    while (end < columns.length && isSameShape(shape, waveShape(heldCell(row.cells, end), top))) {
      ++end;
    }
    const x0 = edges[start] ?? 0;
    const x1 = edges[end] ?? 0;
    if (shape.kind === "line") {
      path += previousY === undefined ? `M${num(x0)} ${shape.y}` : `M${num(x0)} ${previousY}V${shape.y}`;
      path += `H${num(x1)}`;
      previousY = shape.y;
    } else if (shape.kind === "box") {
      if (previousY !== undefined && previousY !== middle) {
        path += `M${num(x0)} ${previousY}V${middle}`;
      }
      const fill = shape.isUnknown ? "#d9dee3" : "#ffffff";
      out.push(
        `<path d="M${num(x0)} ${middle}L${num(x0 + SLANT)} ${high}H${num(x1 - SLANT)}L${num(x1)} ${middle}` +
          `L${num(x1 - SLANT)} ${low}H${num(x0 + SLANT)}z" fill="${fill}" stroke="${INK}"/>`,
      );
      if (shape.label !== "") {
        out.push(text(labelCenter(columns, edges, start, end), middle, shape.label, `text-anchor="middle"`));
      }
      previousY = middle;
    } else {
      previousY = undefined;
    }
    start = end;
  }
  if (path !== "") {
    out.push(line(path));
  }
  return out;
}

function isSameShape(a: Shape, b: Shape): boolean {
  if (a.kind === "line") {
    return b.kind === "line" && a.y === b.y;
  }
  if (a.kind === "box") {
    return b.kind === "box" && a.label === b.label && a.isUnknown === b.isUnknown;
  }
  return b.kind === "none";
}

/** The middle of the cells, or of those before a gap, so that the gap does not cover the label. */
function labelCenter(columns: Column[], edges: number[], start: number, end: number): number {
  const gap = columns.findIndex((column, index) => index > start && index < end && column.isGap);
  return ((edges[start] ?? 0) + (edges[gap === -1 ? end : gap] ?? 0)) / 2;
}

/** Where an arrow touches a cell: the level of a signal, or else the edge of the row. */
function anchorY({ row, column }: Point, isBelow: boolean, { rows }: Layout): number {
  const placed = rows[row];
  if (placed === undefined) {
    return 0;
  }
  if (placed.isWave && !placed.row.isClock) {
    const shape = waveShape(heldCell(placed.row.cells, column), placed.top);
    if (shape.kind === "line") {
      return shape.y;
    }
  }
  return isBelow ? placed.top + ROW_HEIGHT - ROW_PADDING : placed.top + ROW_PADDING;
}

function arrowShape({ from, to, label }: Arrow, layout: Layout): { path: string; text: string; right: number } {
  const { edges } = layout;
  const direction = Math.sign(to.column - from.column);
  // It leaves near the end of a cycle and arrives near the start of a later one.
  // In a single cycle it stays near the end, clear of the names of stages and the edge of a clock.
  const reach = (column: number): number => ((edges[column + 1] ?? 0) - (edges[column] ?? 0)) / 2 - ARROW_INSET;
  const x0 = center(edges, from.column) + (direction === 0 ? 1 : direction) * reach(from.column);
  const x1 = center(edges, to.column) - (direction === 0 ? -1 : direction) * reach(to.column);
  const isDown = to.row > from.row;
  const y0 = anchorY(from, isDown, layout);
  const y1 = anchorY(to, to.row < from.row, layout);
  let path: string;
  let labelY: number;
  if (from.row === to.row) {
    const y = Math.min(y0, y1) - 16;
    path = `M${num(x0)} ${y0}C${num(x0)} ${y} ${num(x1)} ${y} ${num(x1)} ${y1}`;
    labelY = y;
  } else {
    const middle = (y0 + y1) / 2;
    path = `M${num(x0)} ${y0}C${num(x0)} ${num(middle)} ${num(x1)} ${num(middle)} ${num(x1)} ${y1}`;
    labelY = middle;
  }
  const labelX = (x0 + x1) / 2 + 7;
  return {
    path: `<path d="${path}" fill="none" stroke="${ARROW}" stroke-width="1.5" marker-end="url(#cyclegram-head)"/>`,
    text: label === "" ? "" : text(labelX, labelY, label, `font-size="11" stroke="#ffffff" stroke-width="3" paint-order="stroke"`, ARROW),
    right: label === "" ? 0 : labelX + textWidth(label),
  };
}

function center(edges: number[], column: number): number {
  return ((edges[column] ?? 0) + (edges[column + 1] ?? 0)) / 2;
}

function line(path: string): string {
  return `<path d="${path}" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
}

function text(x: number, y: number, content: string, attributes = "", fill = INK): string {
  // Not dominant-baseline, which some viewers ignore.
  const space = attributes === "" ? "" : " ";
  return `<text x="${num(x)}" y="${num(y + FONT_SIZE * 0.35)}" fill="${fill}"${space}${attributes}>${escape(content)}</text>`;
}

/** Characters such as Chinese ones are twice as wide as the others. */
function textWidth(content: string): number {
  let width = 0;
  for (const char of content) {
    width += /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u.test(char) ? 2 : 1;
  }
  return width * CHAR_WIDTH;
}

function escape(content: string): string {
  return content
    .replace(/[\u0000-\u0008\u000b\u000c\u000e-\u001f]/g, "\ufffd")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}
