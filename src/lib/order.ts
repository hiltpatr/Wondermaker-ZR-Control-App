/** Returns a copy of `items` with the entry matching `id` moved by `delta` places (clamped to the list). */
export function moveItem<T extends { id: string }>(items: T[], id: string, delta: number): T[] {
  const from = items.findIndex((i) => i.id === id);
  if (from < 0) return items;
  const to = Math.max(0, Math.min(items.length - 1, from + delta));
  if (to === from) return items;
  const next = items.slice();
  const [it] = next.splice(from, 1);
  next.splice(to, 0, it);
  return next;
}

/** Saved order merged with the defaults: unknown keys are dropped, missing ones are appended. */
export function normalizeOrder(saved: string[] | undefined, defaults: string[]): string[] {
  const keep = (saved ?? []).filter((k, i, a) => defaults.includes(k) && a.indexOf(k) === i);
  return [...keep, ...defaults.filter((k) => !keep.includes(k))];
}

/** Move `key` by `delta` places (clamped); returns the same array when nothing changes. */
export function moveKey(order: string[], key: string, delta: number): string[] {
  const from = order.indexOf(key);
  if (from < 0) return order;
  const to = Math.max(0, Math.min(order.length - 1, from + delta));
  if (to === from) return order;
  const next = order.slice();
  next.splice(from, 1);
  next.splice(to, 0, key);
  return next;
}
