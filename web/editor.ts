import { CyclegramError, toSvg } from "../src/index.js";
import { makeMovable } from "./divider.js";
import { fromHash, toHash } from "./link.js";
import { readItem, writeItem } from "./storage.js";

const FIRST_EXAMPLE = "load_use";
const DEFAULT_NAME = "diagram";
/** The text and its name are kept in the tab, so that they are still there after a reload. */
const DRAFT_KEY = "cyclegram-draft";
const NAME_KEY = "cyclegram-name";
const PNG_SCALE = 2;
const NOTICE_MS = 3000;

const source = find("source", HTMLTextAreaElement);
const preview = find("preview", HTMLImageElement);
const errorButton = find("error", HTMLButtonElement);
const notice = find("notice", HTMLElement);
const fileInput = find("file", HTMLInputElement);
const examples = find("examples", HTMLSelectElement);
const saveSvg = find("save-svg", HTMLButtonElement);
const savePng = find("save-png", HTMLButtonElement);

/** The picture of the last text without an error, or nothing if this diagram had none yet. */
let svg = "";
let errorLine = 1;
/** The name for saved files, without the extension. */
let fileName = DEFAULT_NAME;
/** The text as it was last loaded or saved, to tell whether replacing it loses changes. */
let savedText = "";
let noticeTimer: number | undefined;

function find<T extends HTMLElement>(id: string, type: new () => T): T {
  const element = document.getElementById(id);
  if (!(element instanceof type)) {
    throw new Error(`there is no ${type.name} #${id}`);
  }
  return element;
}

/** Shows the picture of the text, or what is wrong with the text. */
function draw(): void {
  const isEmpty = source.value.trim() === "";
  const error = isEmpty ? undefined : updatePicture();
  if (isEmpty) {
    svg = "";
  }
  if (error !== undefined) {
    errorLine = error.line;
    errorButton.textContent = `Line ${error.line}: ${error.message}`;
  }
  const hasError = error !== undefined;
  errorButton.hidden = !hasError;
  preview.hidden = svg === "";
  preview.classList.toggle("is-old", hasError);
  saveSvg.disabled = hasError || isEmpty;
  savePng.disabled = hasError || isEmpty;
}

/** Keeps the old picture and returns the error if the text is wrong. */
function updatePicture(): CyclegramError | undefined {
  try {
    svg = toSvg(source.value);
  } catch (error) {
    if (error instanceof CyclegramError) {
      return error;
    }
    throw error;
  }
  URL.revokeObjectURL(preview.src);
  // As an image, so that nothing in a diagram from a link could run.
  preview.src = URL.createObjectURL(svgBlob());
  return undefined;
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
  writeItem("sessionStorage", DRAFT_KEY, source.value);
  writeItem("sessionStorage", NAME_KEY, fileName);
}

function load(text: string, name: string): void {
  source.value = text;
  fileName = name;
  // Not the text itself, as the browser changes the ends of lines.
  savedText = source.value;
  source.setSelectionRange(0, 0);
  source.scrollTop = 0;
  // Else an error would leave the picture of another diagram.
  svg = "";
  keepDraft();
  draw();
}

function mayReplaceText(): boolean {
  return source.value === savedText || source.value.trim() === "" || confirm("Replace the diagram? Your changes will be lost.");
}

async function loadExample(name: string): Promise<void> {
  const response = await fetch(`examples/${name}.cyc`);
  if (!response.ok) {
    throw new Error(`the example cannot be loaded (${response.status})`);
  }
  load(await response.text(), name);
}

function createEmpty(): void {
  if (mayReplaceText()) {
    load("", DEFAULT_NAME);
    source.focus();
  }
}

async function openFile(file: File): Promise<void> {
  const bytes = await file.arrayBuffer();
  let text: string;
  try {
    text = new TextDecoder("utf-8", { fatal: true }).decode(bytes);
  } catch {
    throw new Error(`${file.name} is not a text file`);
  }
  if (mayReplaceText()) {
    load(text, file.name.replace(/\.[^.]*$/, "") || DEFAULT_NAME);
  }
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
  load(text, DEFAULT_NAME);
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
find("create", HTMLButtonElement).addEventListener("click", createEmpty);
find("open", HTMLButtonElement).addEventListener("click", () => fileInput.click());
fileInput.addEventListener("change", () => {
  const file = fileInput.files?.[0];
  if (file !== undefined) {
    openFile(file).catch(showFailure);
  }
  // Else opening the same file again would not be a change.
  fileInput.value = "";
});
examples.addEventListener("change", () => {
  const name = examples.value;
  examples.value = "";
  if (mayReplaceText()) {
    loadExample(name).catch(showFailure);
  }
});
find("copy-link", HTMLButtonElement).addEventListener("click", () => void copyLink());
find("save-cyc", HTMLButtonElement).addEventListener("click", () => {
  save(new Blob([source.value], { type: "text/plain" }), `${fileName}.cyc`);
  savedText = source.value;
});
saveSvg.addEventListener("click", () => save(svgBlob(), `${fileName}.svg`));
savePng.addEventListener("click", () => {
  toPng().then((png) => save(png, `${fileName}.png`), showFailure);
});
addEventListener("hashchange", loadFromLink);
makeMovable(find("divider", HTMLElement));

// The draft comes first, so that a link asks before it replaces it.
const draft = readItem("sessionStorage", DRAFT_KEY);
if (draft !== null) {
  load(draft, readItem("sessionStorage", NAME_KEY) ?? DEFAULT_NAME);
  // It may have changes that were never saved.
  savedText = "";
}
if (!loadFromLink() && draft === null) {
  loadExample(FIRST_EXAMPLE).catch(showFailure);
}
