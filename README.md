# <img src="web/icon.svg" alt="" width="32"> Cyclegram

Draws pipeline diagrams and waveforms, on the same cycles, from text that is
readable by itself.

```
title  Load-use stall in a 5-stage pipeline

pipe
  lw     "lw  x1, 0(x2)"    IF ID EX ME WB
  add    "add x3, x1, x4"   .  IF ID ID EX ME WB
  sub    "sub x5, x6, x7"   .  .  IF IF ID EX ME WB

wave
  clk    clock
  stall  0  0  1  0*

lw.ME -> add@4 : forward
```

![A pipeline diagram above a waveform](examples/load_use.svg)

**[Open the editor](https://seawyvern.github.io/cyclegram/)** to draw in the browser,
with nothing to install. It opens and saves `.cyc` files, and saves pictures as SVG
or PNG. Your diagram is not sent anywhere: a link that you copy has the whole text
in it.

This is an early version: the format can still change, and it is not on npm yet.

## Use

Needs Node.js 20 or later.

```
npm install
npm run build
node dist/cli.js examples/load_use.cyc -o load_use.svg
```

Without `-o`, the SVG goes to the standard output. With `-` as the file, the text
comes from the standard input.

From JavaScript or TypeScript, `toSvg(text)` returns the SVG. It throws a
`CyclegramError`, which has the `line`, if the text is wrong.

## Format

A row is a name and then one cell for each cycle, with spaces between them.
How many spaces does not matter, so cells can be lined up. `#` at the start of a
word starts a comment, except in quotes.

| Line | Meaning |
|---|---|
| `title <text>` | The title. |
| `cycle 1 2 ~ 9` | The names of the cycles. A `~` stands for cycles that are left out. Without this line, cycles are numbered from 1. |
| `pipe` or `wave` | Starts a section, of which there can be any number. A heading can follow in quotes. |
| `<name> <cells>` | A row. |
| `<name> "<label>" <cells>` | A row with a label to show instead of its name. |
| `<from> -> <to> : <text>` | An arrow. The text is optional. |

The ends of an arrow are a row and a stage or value (`lw.ME`), or a row and a
cycle (`lw@4`). The second is needed if the row has that stage more than once.

A row cannot be named `title`, `cycle`, `pipe` or `wave`, and its name cannot have
a `.` or an `@`.

Cells of a `pipe` row:

| Cell | Meaning |
|---|---|
| `EX`, or any other word | A stage |
| `EX!` | A stage that is cancelled |
| `.` | Nothing |

Cells of a `wave` row:

| Cell | Meaning |
|---|---|
| `0` `1` | Low, high; a value if the row has anything besides `0`, `1` and `x` |
| `x` | Unknown |
| any other word | A value; equal values next to each other are drawn as one |
| `clock` | A clock, if it is the only cell |

So `0 1 1 0` is a signal of one bit, and `0 1 2 3` a number. A number that is only
ever 0 or 1 needs another way to write it, such as `0x0`.

Cells of both:

| Cell | Meaning |
|---|---|
| `~` | Needed where the cycle line has one, unless the row has ended |
| `EX*3` | `EX` 3 times |
| `EX*` | `EX` up to the last cycle, also past a `~`; only at the end of a row |

A `wave` row needs a cell for every cycle, so that a forgotten one is noticed. A
`pipe` row can end early.

## Examples

| Text | Picture |
|---|---|
| [valid_ready.cyc](examples/valid_ready.cyc) | ![valid / ready handshake](examples/valid_ready.svg) |
| [fifo.cyc](examples/fifo.cyc) | ![FIFO](examples/fifo.svg) |
| [cache_miss.cyc](examples/cache_miss.cyc) | ![Cache miss](examples/cache_miss.svg) |
| [branch_mispredict.cyc](examples/branch_mispredict.cyc) | ![Branch misprediction](examples/branch_mispredict.svg) |
| [out_of_order.cyc](examples/out_of_order.cyc) | ![Out-of-order execution](examples/out_of_order.svg) |

A stage that repeats is one that the instruction stays in, because it has to wait
or because the work takes several cycles. It leaves after the last one.

Cyclegram does not know any stages: it draws the names that you write. Those in
the examples are:

| Stage | Meaning |
|---|---|
| `IF` | Instruction fetch |
| `ID` | Instruction decode; without an `RR`, also register read |
| `RN` | Register rename |
| `IS` | Issue: in the issue queue, until it is selected to execute |
| `RR` | Register read: collects the operands, from the registers or a bypass |
| `EX` | Execute |
| `ME` | Memory access |
| `WB` | Write back |
| `CM` | Commit: in the reorder buffer, until it commits in program order |

## Development

`npm test` builds everything and runs the tests. `npm run examples` draws the examples again, which is
needed after a change to how diagrams look.

`npm run site` makes the editor, in `site`. It has to come from a server, such as
`python3 -m http.server -d site`. Each push to `main` that passes the tests
updates the one on GitHub Pages.

## License

MIT
