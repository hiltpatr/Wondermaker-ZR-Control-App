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
