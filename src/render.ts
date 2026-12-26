import type { Arrow, Cell, Column, Diagram, Point, Row, SectionKind } from "./diagram.js";
import { escape, FONT_SIZE, INK, MUTED, num, text, textWidth } from "./svg.js";

const MARGIN = 12;
const TITLE_SIZE = 14;
const TITLE_HEIGHT = 26;
const HEADER_HEIGHT = 20;
const HEADING_HEIGHT = 20;
const SECTION_GAP = 10;
const LABEL_GAP = 12;
const ROW_HEIGHT = 28;
/** From the edge of a row to a box or a level. */
const ROW_PADDING = 4;
/** Added above a row for an arrow that has no other row to pass, without and with a label. */
const ARROW_SPACE = 12;
const LABEL_SPACE = 20;
const MIN_CELL_WIDTH = 38;
const CELL_PADDING = 7;
const GAP_WIDTH = 26;
/** How far the ends of a value lean in. */
const SLANT = 4;
/** From the edge of a cell to where an arrow starts or ends. */
const ARROW_INSET = 9;
/** How far an arrow within a row goes over the cells. */
const ARROW_RISE = 16;
/** From the middle of an arrow to its label. */
const ARROW_LABEL_GAP = 7;
const HEAD_LENGTH = 10;
const HEAD_WIDTH = 9;

const GRID = "#e4e8ec";
const ARROW = "#c2321f";
const CANCELLED = "#eceff2";
const UNKNOWN = "#d9dee3";
/** For the stages, in the order in which they first appear. */
const COLORS = ["#cfe3f7", "#fbe3b8", "#cdebd0", "#f6d0d3", "#ded5f3", "#c8ebea", "#f3d9ec", "#e6e3b4", "#d5dbe3", "#f8d5bd"];

/** A column, and where it is. */
interface Span extends Column {
  left: number;
  center: number;
  right: number;
}

/** How a row is drawn: a bit has levels, and a bus only has values. */
type RowStyle = "blank" | "pipe" | "clock" | "bit" | "bus";

interface PlacedRow {
  row: Row;
  style: RowStyle;
  top: number;
}

export function render({ title, columns, sections, arrows }: Diagram): string {
  const rows = sections.flatMap((section) => section.rows);
  const names = [...rows.map((row) => row.label), ...sections.map((section) => section.heading)];
  const spans = placeColumns(columns, rows, MARGIN + widest(names) + LABEL_GAP);
  const headerTop = MARGIN + (title === "" ? 0 : TITLE_HEIGHT);
  const gridTop = headerTop + HEADER_HEIGHT;

  const headings: string[] = [];
  const placedRows: PlacedRow[] = [];
  const spaces = spacesAbove(rows.length, arrows);
  let bottom = gridTop;
  for (const { kind, heading, rows: sectionRows } of sections) {
    bottom += SECTION_GAP;
    if (heading !== "") {
      headings.push(text(MARGIN, bottom + HEADING_HEIGHT / 2, heading, `font-weight="bold"`));
      bottom += HEADING_HEIGHT;
    }
    for (const row of sectionRows) {
      const top = bottom + at(spaces, placedRows.length);
      placedRows.push({ row, style: rowStyle(row, kind), top });
      bottom = top + ROW_HEIGHT;
    }
  }

  const colors = stageColors(placedRows);
  const drawnArrows = arrows.map((arrow) => drawArrow(arrow, spans, placedRows));
  let right = Math.max(at(spans, spans.length - 1).right, MARGIN + (textWidth(title) * TITLE_SIZE) / FONT_SIZE);
  for (const arrow of drawnArrows) {
    right = Math.max(right, arrow.right);
  }
  const width = Math.ceil(right + MARGIN);
  const height = Math.ceil(bottom + MARGIN);

  return [
    `<svg xmlns="http://www.w3.org/2000/svg" width="${width}" height="${height}" viewBox="0 0 ${width} ${height}" role="img"` +
      ` font-family="ui-monospace, SFMono-Regular, Menlo, Consolas, 'DejaVu Sans Mono', monospace" font-size="${FONT_SIZE}">`,
    `<title>${escape(title === "" ? "Timing diagram" : title)}</title>`,
    `<rect width="${width}" height="${height}" fill="#ffffff"/>`,
    ...(title === "" ? [] : [text(MARGIN, MARGIN + FONT_SIZE / 2 + 1, title, `font-weight="bold" font-size="${TITLE_SIZE}"`)]),
    ...drawGrid(spans, headerTop, bottom),
    ...headings,
    ...placedRows.flatMap((placed) => drawRow(placed, spans, colors)),
    ...drawGaps(spans, gridTop, bottom),
    ...drawnArrows.map((arrow) => arrow.path),
    ...drawnArrows.flatMap((arrow) => arrow.label),
    `</svg>`,
    ``,
  ].join("\n");
}

function rowStyle(row: Row, kind: SectionKind): RowStyle {
  if (row.kind !== "cells") {
    return row.kind;
  }
  if (kind === "pipe") {
    return "pipe";
  }
  // With any other value in the row, its 0 and 1 are numbers too.
  const isBit = row.cells.every((cell) => cell.kind !== "value" || ["0", "1", "x"].includes(cell.text));
  return isBit ? "bit" : "bus";
}

function placeColumns(columns: Column[], rows: Row[], start: number): Span[] {
  const texts = new Set(columns.map((column) => column.label));
  for (const row of rows) {
    for (const cell of row.cells) {
      if (cell.kind === "value") {
        texts.add(cell.text);
      }
    }
  }
  // All cycles have the same width, as they take the same time.
  const cellWidth = Math.max(MIN_CELL_WIDTH, Math.ceil(widest(texts) + 2 * CELL_PADDING));
  let right = start;
  return columns.map((column) => {
    const left = right;
    right += column.isGap ? GAP_WIDTH : cellWidth;
    return { ...column, left, center: (left + right) / 2, right };
  });
}

/** The space that arrows need above each row. */
function spacesAbove(rowCount: number, arrows: Arrow[]): number[] {
  const spaces = new Array<number>(rowCount).fill(0);
  for (const { from, to, label } of arrows) {
    if (Math.abs(from.row - to.row) <= 1) {
      const row = Math.max(from.row, to.row);
      spaces[row] = Math.max(at(spaces, row), label === "" ? ARROW_SPACE : LABEL_SPACE);
    }
  }
  return spaces;
}

function stageColors(rows: PlacedRow[]): Map<string, string> {
  const colors = new Map<string, string>();
  for (const { row, style } of rows) {
    for (const cell of style === "pipe" ? row.cells : []) {
      if (cell.kind === "value" && !colors.has(cell.text)) {
        colors.set(cell.text, at(COLORS, colors.size % COLORS.length));
      }
    }
  }
  return colors;
}

function drawGrid(spans: Span[], top: number, bottom: number): string[] {
  const edges = [at(spans, 0).left, ...spans.map((span) => span.right)];
  return [
    ...edges.map((x) => `<line x1="${num(x)}" y1="${top + HEADER_HEIGHT}" x2="${num(x)}" y2="${bottom}" stroke="${GRID}"/>`),
    ...spans.flatMap(({ label, center, isGap }) =>
      isGap ? [] : [text(center, top + HEADER_HEIGHT / 2, label, `text-anchor="middle"`, MUTED)],
    ),
  ];
}

/** Draws two wavy lines over each gap. */
function drawGaps(spans: Span[], top: number, bottom: number): string[] {
  // Whole waves of about 12, so that they end at the bottom.
  const count = Math.round((bottom - top) / 12);
  const half = (bottom - top) / count / 2;
  const waves = `q3 ${num(half / 2)} 0 ${num(half)}t0 ${num(half)}`.repeat(count);
  return spans
    .filter((span) => span.isGap)
    .flatMap(({ center }) => [
      `<path d="M${num(center)} ${top}${waves}" fill="none" stroke="#ffffff" stroke-width="7"/>`,
      `<path d="M${num(center - 4)} ${top}${waves}M${num(center + 4)} ${top}${waves}" fill="none" stroke="${MUTED}"/>`,
    ]);
}

function drawRow({ row, style, top }: PlacedRow, spans: Span[], colors: Map<string, string>): string[] {
  const label = text(MARGIN, top + ROW_HEIGHT / 2, row.label);
  switch (style) {
    case "blank":
      return [];
    case "pipe":
      return [label, ...drawPipe(row, spans, top, colors)];
    case "clock":
      return [label, drawClock(spans, top)];
    case "bit":
    case "bus":
      return [label, ...drawWave(row, style, spans, top)];
  }
}

function drawPipe(row: Row, spans: Span[], top: number, colors: Map<string, string>): string[] {
  return spans.flatMap(({ left, center, right, isGap }, index) => {
    const cell = heldCell(row, index);
    if (cell.kind !== "value") {
      return [];
    }
    const fill = cell.isCancelled ? CANCELLED : colors.get(cell.text);
    const box =
      `<rect x="${num(left + 1.5)}" y="${top + ROW_PADDING}" width="${num(right - left - 3)}" height="${ROW_HEIGHT - 2 * ROW_PADDING}"` +
      ` rx="3" fill="${fill}" stroke="${MUTED}"${cell.isCancelled ? ` stroke-dasharray="3 2"` : ""}/>`;
    if (isGap) {
      return [box];
    }
    const style = `text-anchor="middle"${cell.isCancelled ? ` text-decoration="line-through"` : ""}`;
    return [box, text(center, top + ROW_HEIGHT / 2, cell.text, style, cell.isCancelled ? MUTED : INK)];
  });
}

function drawClock(spans: Span[], top: number): string {
  const high = levelY("1", top);
  const low = levelY("0", top);
  const cycles = spans.map(({ center, right, isGap }) =>
    isGap ? `H${num(right)}` : `V${high}H${num(center)}V${low}H${num(right)}`,
  );
  return drawLine(`M${num(at(spans, 0).left)} ${low}${cycles.join("")}`);
}

function drawWave(row: Row, style: RowStyle, spans: Span[], top: number): string[] {
  const middle = top + ROW_HEIGHT / 2;
  const boxes: string[] = [];
  let line = "";
  let previousY: number | undefined;
  let start = 0;
  while (start < spans.length) {
    // Equal cells are drawn as one.
    const value = heldText(row, start);
    let end = start + 1;
    while (end < spans.length && heldText(row, end) === value) {
      ++end;
    }
    const held = spans.slice(start, end);
    const { left } = at(held, 0);
    const { right } = at(held, held.length - 1);
    const y = style === "bit" ? levelY(value, top) : undefined;
    if (previousY !== undefined && (y !== undefined || previousY !== middle)) {
      line += `M${num(left)} ${previousY}V${y ?? middle}`;
    }
    if (y === undefined) {
      boxes.push(...drawValue(value, held, top));
    } else {
      line += `${previousY === undefined ? `M${num(left)} ${y}` : ""}H${num(right)}`;
    }
    previousY = y ?? middle;
    start = end;
  }
  return line === "" ? boxes : [...boxes, drawLine(line)];
}

/** Draws a value over the columns in which a signal has it. */
function drawValue(value: string, spans: Span[], top: number): string[] {
  const { left } = at(spans, 0);
  const { right } = at(spans, spans.length - 1);
  const high = levelY("1", top);
  const low = levelY("0", top);
  const middle = top + ROW_HEIGHT / 2;
  const isUnknown = value === "x";
  const box =
    `<path d="M${num(left)} ${middle}L${num(left + SLANT)} ${high}H${num(right - SLANT)}L${num(right)} ${middle}` +
    `L${num(right - SLANT)} ${low}H${num(left + SLANT)}z" fill="${isUnknown ? UNKNOWN : "#ffffff"}" stroke="${INK}"/>`;
  if (isUnknown) {
    return [box];
  }
  // Before a gap, which would cover it.
  const labelRight = spans.find((span) => span.isGap)?.left ?? right;
  return [box, text((left + labelRight) / 2, middle, value, `text-anchor="middle"`)];
}

function drawArrow({ from, to, label }: Arrow, spans: Span[], rows: PlacedRow[]): { path: string; label: string[]; right: number } {
  // It leaves near the end of a cycle and arrives near the start of a later one.
  // In a single cycle it stays near the end, clear of the names of stages and the edge of a clock.
  const isBackward = to.column < from.column;
  const isForward = to.column > from.column;
  const x0 = isBackward ? at(spans, from.column).left + ARROW_INSET : at(spans, from.column).right - ARROW_INSET;
  const x1 = isForward ? at(spans, to.column).left + ARROW_INSET : at(spans, to.column).right - ARROW_INSET;
  const y0 = anchorY(from, to.row > from.row, rows);
  const y1 = anchorY(to, to.row < from.row, rows);
  const middle = from.row === to.row ? Math.min(y0, y1) - ARROW_RISE : (y0 + y1) / 2;
  const curve: Curve = [[x0, y0], [x0, middle], [x1, middle], [x1, y1]];
  const labelX = (x0 + x1) / 2 + ARROW_LABEL_GAP;
  const style = `font-size="11" stroke="#ffffff" stroke-width="3" paint-order="stroke"`;
  return {
    path: drawCurve(curve),
    label: label === "" ? [] : [text(labelX, middle, label, style, ARROW)],
    right: label === "" ? 0 : labelX + textWidth(label),
  };
}

type Position = readonly [x: number, y: number];
/** A cubic Bézier curve: its start, two control points and its end. */
type Curve = readonly [Position, Position, Position, Position];

/**
 * Draws a curve with a head at its end. The head points from where the line
 * enters it. A marker would point as the very end of the curve does, which
 * differs if the curve still bends within the length of the head.
 */
function drawCurve(curve: Curve): string {
  const [x, y] = curve[3];
  // A bit into the head, so that no gap shows between them.
  const line = cutCurve(curve, HEAD_LENGTH - 1);
  const [lineX, lineY] = line[3];
  const distance = Math.hypot(x - lineX, y - lineY);
  const dx = (x - lineX) / distance;
  const dy = (y - lineY) / distance;
  const baseX = x - dx * HEAD_LENGTH;
  const baseY = y - dy * HEAD_LENGTH;
  const half = HEAD_WIDTH / 2;
  const [start, control1, control2, end] = line.map((position) => position.map(num).join(" "));
  return (
    `<path d="M${start}C${control1} ${control2} ${end}" fill="none" stroke="${ARROW}" stroke-width="1.5"/>` +
    `<path d="M${num(baseX - dy * half)} ${num(baseY + dx * half)}L${num(x)} ${num(y)}` +
    `L${num(baseX + dy * half)} ${num(baseY - dx * half)}z" fill="${ARROW}"/>`
  );
}

/** The part of a curve up to where it is `distance` away from its end. */
function cutCurve(curve: Curve, distance: number): Curve {
  const [endX, endY] = curve[3];
  let low = 0;
  let high = 1;
  for (let step = 0; step < 20; ++step) {
    const t = (low + high) / 2;
    const [x, y] = startOfCurve(curve, t)[3];
    if (Math.hypot(endX - x, endY - y) > distance) {
      low = t;
    } else {
      high = t;
    }
  }
  return startOfCurve(curve, low);
}

/** The part of a curve from 0 to `t`, by De Casteljau's algorithm. */
function startOfCurve([a, b, c, d]: Curve, t: number): Curve {
  const between = (from: Position, to: Position): Position => [
    from[0] + (to[0] - from[0]) * t,
    from[1] + (to[1] - from[1]) * t,
  ];
  const ab = between(a, b);
  const bc = between(b, c);
  const abc = between(ab, bc);
  return [a, ab, abc, between(abc, between(bc, between(c, d)))];
}

/** Where an arrow touches a cell: the level of a signal, or else the edge of the row. */
function anchorY({ row, column }: Point, isBelow: boolean, rows: PlacedRow[]): number {
  const placed = at(rows, row);
  const level = placed.style === "bit" ? levelY(heldText(placed.row, column), placed.top) : undefined;
  return level ?? (isBelow ? placed.top + ROW_HEIGHT - ROW_PADDING : placed.top + ROW_PADDING);
}

/** The cell of a row in a column, where a gap has that of the column before it. */
function heldCell(row: Row, column: number): Cell {
  const cell = at(row.cells, column);
  return cell.kind === "gap" ? at(row.cells, column - 1) : cell;
}

function heldText(row: Row, column: number): string {
  const cell = heldCell(row, column);
  return cell.kind === "value" ? cell.text : "";
}

/** The height of a low or a high signal, or nothing for another value. */
function levelY(value: "0" | "1", top: number): number;
function levelY(value: string, top: number): number | undefined;
function levelY(value: string, top: number): number | undefined {
  switch (value) {
    case "0":
      return top + ROW_HEIGHT - ROW_PADDING - 1;
    case "1":
      return top + ROW_PADDING + 1;
    default:
      return undefined;
  }
}

function drawLine(path: string): string {
  return `<path d="${path}" fill="none" stroke="${INK}" stroke-width="1.5"/>`;
}

function widest(texts: Iterable<string>): number {
  let width = 0;
  for (const content of texts) {
    width = Math.max(width, textWidth(content));
  }
  return width;
}

function at<T>(items: readonly T[], index: number): T {
  const item = items[index];
  if (item === undefined) {
    throw new RangeError(`there is no item ${index} of ${items.length}`);
  }
  return item;
}
