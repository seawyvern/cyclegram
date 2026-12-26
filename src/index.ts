import { parse } from "./parse.js";
import { render } from "./render.js";

export type * from "./diagram.js";
export { CyclegramError, parse } from "./parse.js";
export { render } from "./render.js";

/** Turns the text of a diagram into an SVG. Throws a CyclegramError if the text is wrong. */
export function toSvg(source: string): string {
  return render(parse(source));
}
