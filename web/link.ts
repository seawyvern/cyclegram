/**
 * Links have the text of the diagram after the #, which browsers do not send to
 * the server. People keep links, so they have to stay readable.
 */
const PREFIX = "#text=";

export function toHash(source: string): string {
  let bytes = "";
  for (const byte of new TextEncoder().encode(source)) {
    bytes += String.fromCharCode(byte);
  }
  // The characters of base64 that can break a link are replaced.
  return PREFIX + btoa(bytes).replaceAll("+", "-").replaceAll("/", "_").replaceAll("=", "");
}

/** Returns nothing if there is no text, and throws if it is damaged. */
export function fromHash(hash: string): string | undefined {
  if (!hash.startsWith(PREFIX)) {
    return undefined;
  }
  const bytes = atob(hash.slice(PREFIX.length).replaceAll("-", "+").replaceAll("_", "/"));
  return new TextDecoder("utf-8", { fatal: true }).decode(Uint8Array.from(bytes, (char) => char.charCodeAt(0)));
}
