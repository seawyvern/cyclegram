#!/usr/bin/env node
import { readFileSync, writeFileSync } from "node:fs";
import { parseArgs } from "node:util";
import { CyclegramError, toSvg } from "./index.js";

const USAGE = `usage: cyclegram <file> [-o <file.svg>]

Turns the text of a diagram into an SVG, which goes to the standard output
without -o. With - as the file, reads the standard input.
`;

function fail(message: string): never {
  process.stderr.write(`${message}\n`);
  process.exit(1);
}

function readOptions(): { input: string; output: string | undefined } {
  try {
    const { values, positionals } = parseArgs({
      allowPositionals: true,
      options: { output: { type: "string", short: "o" }, help: { type: "boolean", short: "h" } },
    });
    if (values.help) {
      process.stdout.write(USAGE);
      process.exit(0);
    }
    const [input, extra] = positionals;
    if (input !== undefined && extra === undefined) {
      return { input, output: values.output };
    }
  } catch (error) {
    fail(`error: ${(error as Error).message}\n${USAGE}`);
  }
  fail(USAGE);
}

const { input, output } = readOptions();
try {
  const svg = toSvg(readFileSync(input === "-" ? 0 : input, "utf8"));
  if (output === undefined) {
    process.stdout.write(svg);
  } else {
    writeFileSync(output, svg);
  }
} catch (error) {
  if (error instanceof CyclegramError) {
    fail(`${input}:${error.line}: ${error.message}`);
  }
  fail(`error: ${(error as Error).message}`);
}
