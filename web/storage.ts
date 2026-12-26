type StorageName = "localStorage" | "sessionStorage";

/** Returns nothing if there is no such item, or if the browser does not allow storage. */
export function readItem(storage: StorageName, key: string): string | null {
  try {
    return window[storage].getItem(key);
  } catch {
    return null;
  }
}

/** Does nothing if the browser does not allow storage, as the page works without it. */
export function writeItem(storage: StorageName, key: string, value: string): void {
  try {
    window[storage].setItem(key, value);
  } catch {
    // See above.
  }
}
