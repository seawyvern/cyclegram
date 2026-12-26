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

export interface Section {
  kind: "pipe" | "wave";
  heading: string;
  rows: Row[];
}

export interface Row {
  /** What arrows call it. */
  id: string;
  label: string;
  isClock: boolean;
  /** One for each column. Empty for a clock. */
  cells: Cell[];
}

export type Cell =
  | { kind: "empty" }
  | { kind: "gap" }
  /** `isLiteral` if it was in quotes, so that "0" is a value and not a level. */
  | { kind: "value"; text: string; isLiteral: boolean; isCancelled: boolean };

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
