import { readItem, writeItem } from "./storage.js";

const SPLIT_KEY = "cyclegram-split";
/** In percent of the page, for the text. */
const MIN_SPLIT = 10;
const MAX_SPLIT = 90;
const KEY_STEP = 2;

/** Lets the user move the divider between the text and the picture, which are next to or above each other. */
export function makeMovable(divider: HTMLElement): void {
  const parent = divider.parentElement;
  if (parent === null) {
    throw new Error("the divider has no parent");
  }

  const isUpright = (): boolean => divider.offsetHeight > divider.offsetWidth;

  /** The split that puts the middle of the divider at a place in the window. */
  const splitAt = (x: number, y: number): number => {
    const box = parent.getBoundingClientRect();
    return isUpright()
      ? ((x - divider.offsetWidth / 2 - box.left) / box.width) * 100
      : ((y - divider.offsetHeight / 2 - box.top) / box.height) * 100;
  };

  const currentSplit = (): number => {
    const box = divider.getBoundingClientRect();
    return splitAt((box.left + box.right) / 2, (box.top + box.bottom) / 2);
  };

  /** For screen readers. */
  const describe = (): void => {
    divider.ariaOrientation = isUpright() ? "vertical" : "horizontal";
    divider.ariaValueNow = String(Math.round(currentSplit()));
  };

  const setSplit = (split: number): void => {
    const limited = Math.min(MAX_SPLIT, Math.max(MIN_SPLIT, split));
    parent.style.setProperty("--split", `${limited}%`);
    describe();
    writeItem("localStorage", SPLIT_KEY, String(limited));
  };

  divider.addEventListener("pointerdown", (event) => {
    if (event.button === 0) {
      divider.setPointerCapture(event.pointerId);
    }
  });
  divider.addEventListener("pointermove", (event) => {
    if (divider.hasPointerCapture(event.pointerId)) {
      setSplit(splitAt(event.clientX, event.clientY));
    }
  });
  divider.addEventListener("dblclick", () => {
    parent.style.removeProperty("--split");
    describe();
    writeItem("localStorage", SPLIT_KEY, "");
  });
  divider.addEventListener("keydown", ({ key }) => {
    const [back, forward] = isUpright() ? ["ArrowLeft", "ArrowRight"] : ["ArrowUp", "ArrowDown"];
    if (key === back || key === forward) {
      setSplit(currentSplit() + (key === back ? -KEY_STEP : KEY_STEP));
    }
  });

  const saved = Number.parseFloat(readItem("localStorage", SPLIT_KEY) ?? "");
  if (Number.isFinite(saved)) {
    setSplit(saved);
  }
  describe();
  // The page can become narrow, which puts the picture below the text.
  addEventListener("resize", describe);
}
