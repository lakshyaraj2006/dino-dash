/** Read a local-storage value, returning `null` when storage is unavailable. @param {string} key @returns {string|null} */
export function readStorage(key) {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

/** Store a string value; return false when the browser blocks storage. @param {string} key @param {string} value @returns {boolean} */
export function writeStorage(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

/** Remove a stored value without allowing storage errors to escape. @param {string} key @returns {boolean} */
export function removeStorage(key) {
  try {
    globalThis.localStorage?.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

/** Check storage access with a temporary key that is removed immediately. @returns {boolean} */
export function canUseStorage() {
  try {
    const storage = globalThis.localStorage;
    const key = "dino-dash-storage-check";
    storage?.setItem(key, "1");
    storage?.removeItem(key);
    return Boolean(storage);
  } catch {
    return false;
  }
}
