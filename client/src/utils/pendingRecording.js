// A recording that is not saved yet. It is kept outside the page, so it is still there after the
// user leaves the Monitor page to sign in. Closing the tab loses it.
let pending = null;
const listeners = new Set();

function change(next) {
  pending = next;
  listeners.forEach((listener) => listener());
}

export const getPending = () => pending;

export function subscribe(listener) {
  listeners.add(listener);
  return () => listeners.delete(listener);
}

export function keepPending(blob) {
  dropPending();
  // The ID stays the same however often saving is tried, so it is only saved once.
  change({ id: crypto.randomUUID(), blob, url: URL.createObjectURL(blob) });
}

export function dropPending() {
  if (!pending) return;
  URL.revokeObjectURL(pending.url);
  change(null);
}
