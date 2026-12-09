export function readStorage(key) {
  try {
    return globalThis.localStorage?.getItem(key) ?? null;
  } catch {
    return null;
  }
}

export function writeStorage(key, value) {
  try {
    globalThis.localStorage?.setItem(key, value);
    return true;
  } catch {
    return false;
  }
}

export function removeStorage(key) {
  try {
    globalThis.localStorage?.removeItem(key);
    return true;
  } catch {
    return false;
  }
}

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
