// localStorage throws when the browser blocks it. These preferences can do without it.
export function readSaved(key) {
  try {
    return localStorage.getItem(key);
  } catch {
    return null;
  }
}

export function save(key, value) {
  try {
    localStorage.setItem(key, value);
  } catch {
    // Only lasts until the page is closed, then.
  }
}
