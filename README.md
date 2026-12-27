# <img src="web/icon.svg" alt="" width="32"> Cyclegram

Draws pipeline diagrams and waveforms on one cycle axis, from plain text to SVG.

**[Open the editor](https://seawyvern.github.io/cyclegram/)** to draw in the
browser, with nothing to install.

![Out-of-order execution: three instructions above the clock and a wakeup signal](examples/out_of_order.svg)

[Text](examples/out_of_order.cyc) · [Edit this diagram][out_of_order]

## How it looks as text

Each cell is one cycle, for instructions and for signals. `0*` goes on to the end:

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

[Text](examples/load_use.cyc) · [Edit this diagram][load_use]

The editor opens and saves `.cyc` files, and saves pictures as SVG or PNG. Your
diagram is not sent anywhere: a link that you copy has the whole text in it.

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
| `.` | A blank row, to set rows apart. |
| `<from> -> <to> : <text>` | An arrow. The text is optional. |

The ends of an arrow are a row and a stage or value (`lw.ME`), or a row and a
cycle (`lw@4`). The second is needed if the row has that stage more than once.

A row cannot be named `title`, `cycle`, `pipe` or `wave`, and its name cannot have
a `.` or an `@`.

Cells of a `pipe` row:

| Cell | Meaning |
|---|---|
| `EX`, or any other word | A stage |
| `EX!` | A stage that is cancelled, or whose work is thrown away |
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

## More examples

| Diagram | Picture |
|---|---|
| [Text](examples/valid_ready.cyc) · [Edit][valid_ready] | ![valid / ready handshake](examples/valid_ready.svg) |
| [Text](examples/fifo.cyc) · [Edit][fifo] | ![FIFO](examples/fifo.svg) |
| [Text](examples/cache_miss.cyc) · [Edit][cache_miss] | ![Cache miss](examples/cache_miss.svg) |
| [Text](examples/branch_mispredict.cyc) · [Edit][branch_mispredict] | ![Branch misprediction](examples/branch_mispredict.svg) |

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

<!-- The links to the editor have the text of the example in them. npm test checks them. -->

[load_use]: https://seawyvern.github.io/cyclegram/#text=dGl0bGUgIExvYWQtdXNlIHN0YWxsIGluIGEgNS1zdGFnZSBwaXBlbGluZQoKcGlwZQogIGx3ICAgICAibHcgIHgxLCAwKHgyKSIgICAgSUYgSUQgRVggTUUgV0IKICBhZGQgICAgImFkZCB4MywgeDEsIHg0IiAgIC4gIElGIElEIElEIEVYIE1FIFdCCiAgc3ViICAgICJzdWIgeDUsIHg2LCB4NyIgICAuICAuICBJRiBJRiBJRCBFWCBNRSBXQgoKd2F2ZQogIGNsayAgICBjbG9jawogIHN0YWxsICAwICAwICAxICAwKgoKbHcuTUUgLT4gYWRkQDQgOiBmb3J3YXJkCg
[out_of_order]: https://seawyvern.github.io/cyclegram/#text=dGl0bGUgIE91dC1vZi1vcmRlciBleGVjdXRpb24gd2l0aCBhbiBpbi1vcmRlciBjb21taXQKCiMgYWRkIHN0YXlzIGluIElTIHVudGlsIHgxIGlzIHJlYWR5LCBzdWIgaW4gQ00gdW50aWwgdGhlIG9sZGVyIGluc3RydWN0aW9ucyBjb21taXQuCnBpcGUKICBkaXYgICAgImRpdiB4MSwgeDIsIHgzIiAgIElGIElEIFJOIElTIFJSIEVYIEVYIEVYIEVYIFdCIENNCiAgYWRkICAgICJhZGQgeDQsIHgxLCB4NSIgICBJRiBJRCBSTiBJUyo1IFJSIEVYIFdCIENNCiAgc3ViICAgICJzdWIgeDYsIHg3LCB4OCIgICBJRiBJRCBSTiBJUyBSUiBFWCBXQiBDTSBDTSBDTSBDTSBDTQoKd2F2ZQogIGNsayAgICAgIGNsb2NrCiAgd2FrZXVwICAgIndha2V1cCB4MSIgICAwKjYgMSAwKgoKd2FrZXVwQDcgLT4gYWRkQDgKZGl2QDkgLT4gYWRkLlJSIDogYnlwYXNzCg
[valid_ready]: https://seawyvern.github.io/cyclegram/#text=dGl0bGUgIHZhbGlkIC8gcmVhZHkgaGFuZHNoYWtlCgp3YXZlCiAgY2xrICAgIGNsb2NrCiAgdmFsaWQgIDAgIDEgIDEgIDEgIDEgIDAKICByZWFkeSAgMSAgMCAgMSAgMSAgMSAgMQogIGRhdGEgICB4ICBBICBBICBCICBDICB4Cgp3YXZlICJUcmFuc2ZlcnMiCiAgZmlyZSAgICJmaXJlID0gdmFsaWQgJiByZWFkeSIgICAwICAwICAxICAxICAxICAwCg
[fifo]: https://seawyvern.github.io/cyclegram/#text=dGl0bGUgIEEgRklGTyB3aXRoIDIgZW50cmllcwoKIyBjb3VudCBjaGFuZ2VzIGluIHRoZSBjeWNsZSBhZnRlciBhIHB1c2ggb3IgYSBwb3AsIGFuZCBzdGF5cyB0aGUgc2FtZSBhZnRlciBib3RoLgp3YXZlCiAgY2xrICAgIGNsb2NrCiAgcHVzaCAgIDEgIDEgIDAgIDEgIDAgIDAKICBwb3AgICAgMCAgMCAgMSAgMSAgMSAgMAogIGNvdW50ICAwICAxICAyICAxICAxICAwCiAgZnVsbCAgIDAgIDAgIDEgIDAgIDAgIDAKICBlbXB0eSAgMSAgMCAgMCAgMCAgMCAgMQoKcG9wQDMgLT4gY291bnRANCA6IC0xCg
[cache_miss]: https://seawyvern.github.io/cyclegram/#text=dGl0bGUgIEEgbG9hZCB0aGF0IG1pc3NlcyBpbiB0aGUgZGF0YSBjYWNoZQpjeWNsZSAgMSAgMiAgMyAgNCAgNSAgfiAgMTA0ICAxMDUKCnBpcGUKICBsdyAgICAgICAgICJsdyAgeDEsIDAoeDIpIiAgICBJRiBJRCBFWCBNRSBNRSB-ICBNRSAgIFdCCgp3YXZlCiAgY2xrICAgICAgICBjbG9jawogIHJlcV92YWxpZCAgMCAgMCAgMCAgMSAgMCoKICByZXFfYWRkciAgIHggIHggIHggIEEgIHgqCiAgcnNwX3ZhbGlkICAwICAwICAwICAwICAwICB-ICAxICAgIDAqCiAgcnNwX2RhdGEgICB4ICB4ICB4ICB4ICB4ICB-ICBEICAgIHgqCgpyZXFfdmFsaWRANCAtPiByc3BfdmFsaWRAMTA0IDogMTAwIGN5Y2xlcwo
[branch_mispredict]: https://seawyvern.github.io/cyclegram/#text=dGl0bGUgIEEgYnJhbmNoIHRoYXQgaXMgd3JvbmdseSBwcmVkaWN0ZWQgYXMgbm90IHRha2VuCgpwaXBlCiAgYmVxICAgICAgICJiZXEgeDEsIHgyLCB0YXJnZXQiICAgSUYgSUQgRVggIE1FIFdCCiAgd3JvbmcxICAgICJ3cm9uZyBwYXRoIDEiICAgICAgICAgLiAgSUYhIElEIQogIHdyb25nMiAgICAid3JvbmcgcGF0aCAyIiAgICAgICAgIC4gIC4gIElGIQogIHRhcmdldCAgICAidGFyZ2V0OiBhZGQgLi4uIiAgICAgIC4gIC4gIC4gICBJRiBJRCBFWCBNRSBXQgoKd2F2ZQogIGNsayAgICAgICBjbG9jawogIHJlZGlyZWN0ICAwICAwICAxICAwKgoKYmVxLkVYIC0-IHRhcmdldC5JRiA6IHJlZGlyZWN0Cg
