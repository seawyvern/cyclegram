export const FONT_SIZE = 12;
export const INK = "#1f2933";
export const MUTED = "#66727f";

const CHAR_WIDTH = 7.3;
/** Chinese, Japanese and Korean characters and emoji, which are twice as wide as the others. */
const WIDE =
  /[\u1100-\u115f\u2e80-\ua4cf\uac00-\ud7a3\uf900-\ufaff\ufe30-\ufe6f\uff00-\uff60\u{1f300}-\u{1faff}\u{20000}-\u{3fffd}]/u;

/** An estimate, as only the viewer knows the font. */
export function textWidth(content: string): number {
  let width = 0;
  for (const char of content) {
    width += WIDE.test(char) ? 2 : 1;
  }
  return width * CHAR_WIDTH;
}

/** A line of text with its middle at `y`. */
export function text(x: number, y: number, content: string, attributes = "", fill = INK): string {
  // Not dominant-baseline, which some viewers ignore.
  const baseline = y + FONT_SIZE * 0.35;
  return `<text x="${num(x)}" y="${num(baseline)}" fill="${fill}"${attributes && ` ${attributes}`}>${escape(content)}</text>`;
}

/** What XML does not allow, even if it is escaped. */
const NOT_ALLOWED = /[^\t\n\r\u0020-\ud7ff\ue000-\ufffd\u{10000}-\u{10ffff}]/gu;

export function escape(content: string): string {
  return content
    .replace(NOT_ALLOWED, "\ufffd")
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

/** Rounds, to keep the file short. */
export function num(value: number): string {
  return String(Math.round(value * 100) / 100);
}
