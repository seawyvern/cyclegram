import { parse } from "./parse.js";
import { render } from "./render.js";

export { CyclegramError } from "./parse.js";

/** Turns the text of a diagram into an SVG. Throws a CyclegramError if the text is wrong. */
export function toSvg(source: string): string {
  return render(parse(source));
}
