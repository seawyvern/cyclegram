/** What a text describes, independent of how it is drawn. */
export interface Diagram {
  title: string;
  columns: Column[];
  sections: Section[];
  arrows: Arrow[];
}

/** A cycle, or a gap that stands for cycles that are left out. */
export interface Column {
  label: string;
  isGap: boolean;
}

export type SectionKind = "pipe" | "wave";

export interface Section {
  kind: SectionKind;
  heading: string;
  rows: Row[];
}

export interface Row {
  /** A blank row only takes up space. */
  kind: "cells" | "clock" | "blank";
  label: string;
  /** One for each column. None for a clock or a blank row. */
  cells: Cell[];
}

/** A row of a wave has no empty cells. Only a stage can be cancelled. */
export type Cell = { kind: "empty" } | { kind: "gap" } | { kind: "value"; text: string; isCancelled: boolean };

export interface Arrow {
  from: Point;
  to: Point;
  label: string;
}

/** A cell of a row. Rows are numbered through all the sections. */
export interface Point {
  row: number;
  column: number;
}
