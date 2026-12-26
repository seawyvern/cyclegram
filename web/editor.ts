import { CyclegramError, toSvg } from "../src/index.js";
import { makeMovable } from "./divider.js";
import { fromHash, toHash } from "./link.js";

const FIRST_EXAMPLE = "load_use";
/** The text is kept in the tab, so that it is still there after a reload. */
const DRAFT_KEY = "cyclegram-draft";
const PNG_SCALE = 2;
const NOTICE_MS = 3000;

const source = find("source", HTMLTextAreaElement);
const preview = find("preview", HTMLImageElement);
const errorButton = find("error", HTMLButtonElement);
const notice = find("notice", HTMLElement);
const examples = find("examples", HTMLSelectElement);
const saveSvg = find("save-svg", HTMLButtonElement);
const savePng = find("save-png", HTMLButtonElement);

/** The picture of the last text without an error. */
let svg = "";
let errorLine = 1;
/** The text as it was loaded, to tell whether replacing it loses changes. */
let loadedText = "";
let noticeTimer: number | undefined;

function find<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`there is no ${type.name} #${id}`);
  }
  return element;
}

function draw(): void {
  let error: CyclegramError | undefined;
  try {
    svg = toSvg(source.value);
    URL.revokeObjectURL(preview.src);
    // As an image, so that nothing in a diagram from a link could run.
    preview.src = URL.createObjectURL(svgBlob());
  } catch (caught) {
    if (!(caught instanceof CyclegramError)) {
      throw caught;
    }
    error = caught;
    errorLine = error.line;
    errorButton.textContent = `Line ${error.line}: ${error.message}`;
  }
  const hasError = error !== undefined;
  errorButton.hidden = !hasError;
  preview.classList.toggle("is-old", hasError);
  saveSvg.disabled = hasError;
  savePng.disabled = hasError;
}

function svgBlob(): Blob {
  return new Blob([svg], { type: "image/svg+xml" });
}

function selectErrorLine(): void {
  const lines = source.value.split("\n");
  const start = lines.slice(0, errorLine - 1).join("\n").length + (errorLine > 1 ? 1 : 0);
  source.focus();
  source.setSelectionRange(start, start + (lines[errorLine - 1]?.length ?? 0));
}

function keepDraft(): void {
  try {
    sessionStorage.setItem(DRAFT_KEY, source.value);
  } catch {
    // The browser does not allow it. Everything but a reload still works.
  }
}

function readDraft(): string | null {
  try {
    return sessionStorage.getItem(DRAFT_KEY);
  } catch {
    return null;
  }
}

function load(text: string): void {
  source.value = text;
  // Not the text itself, as the browser changes the ends of lines.
  loadedText = source.value;
  source.setSelectionRange(0, 0);
  source.scrollTop = 0;
  keepDraft();
  draw();
}

function mayReplaceText(): boolean {
  return source.value === loadedText || source.value.trim() === "" || confirm("Replace the diagram? Your changes will be lost.");
}

async function loadExample(name: string): Promise<void> {
  const response = await fetch(`examples/${name}.cyc`);
  if (!response.ok) {
    throw new Error(`the example cannot be loaded (${response.status})`);
  }
  load(await response.text());
}

/** Loads the diagram that the link to this page has. Returns whether there was one. */
function loadFromLink(): boolean {
  const { hash, pathname, search } = location;
  let text: string | undefined;
  try {
    text = fromHash(hash);
  } catch {
    showNotice("The link is damaged, so its diagram cannot be shown.");
  }
  if (hash !== "") {
    // Else a reload would bring back the diagram of the link in place of the changes.
    history.replaceState(null, "", pathname + search);
  }
  if (text === undefined || !mayReplaceText()) {
    return false;
  }
  load(text);
  return true;
}

async function copyLink(): Promise<void> {
  const link = location.origin + location.pathname + toHash(source.value);
  try {
    await navigator.clipboard.writeText(link);
    showNotice("Link copied");
  } catch {
    prompt("Copy this link:", link);
  }
}

async function toPng(): Promise<Blob> {
  await preview.decode();
  const canvas = document.createElement("canvas");
  canvas.width = preview.naturalWidth * PNG_SCALE;
  canvas.height = preview.naturalHeight * PNG_SCALE;
  canvas.getContext("2d")?.drawImage(preview, 0, 0, canvas.width, canvas.height);
  const png = await new Promise<Blob | null>((resolve) => canvas.toBlob(resolve, "image/png"));
  if (png === null) {
    throw new Error("the diagram is too large for a PNG; save it as an SVG");
  }
  return png;
}

function save(blob: Blob, name: string): void {
  const link = document.createElement("a");
  link.href = URL.createObjectURL(blob);
  link.download = name;
  link.click();
  // Not at once, as the browser may still have to read it.
  setTimeout(() => URL.revokeObjectURL(link.href), 60_000);
}

function showNotice(message: string): void {
  notice.textContent = message;
  clearTimeout(noticeTimer);
  noticeTimer = setTimeout(() => (notice.textContent = ""), NOTICE_MS);
}

function showFailure(error: unknown): void {
  showNotice(`Error: ${error instanceof Error ? error.message : String(error)}`);
}

source.addEventListener("input", () => {
  keepDraft();
  draw();
});
errorButton.addEventListener("click", selectErrorLine);
examples.addEventListener("change", () => {
  const name = examples.value;
  examples.value = "";
  if (mayReplaceText()) {
    loadExample(name).catch(showFailure);
  }
});
find("copy-link", HTMLButtonElement).addEventListener("click", () => void copyLink());
saveSvg.addEventListener("click", () => save(svgBlob(), "diagram.svg"));
savePng.addEventListener("click", () => {
  toPng().then((png) => save(png, "diagram.png"), showFailure);
});
addEventListener("hashchange", loadFromLink);
makeMovable(find("divider", HTMLElement));

if (!loadFromLink()) {
  const draft = readDraft();
  if (draft === null) {
    loadExample(FIRST_EXAMPLE).catch(showFailure);
  } else {
    load(draft);
  }
}
