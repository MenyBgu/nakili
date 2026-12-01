import type { Chore } from "@/lib/types";

function byOrder(a: Chore, b: Chore) {
  return a.sortOrder - b.sortOrder || a.title.localeCompare(b.title, "he");
}

/**
 * Puts the given chores (the tasks of one day) in the given order, without moving any other
 * chore relative to the rest. Returns only the chores whose sortOrder changed, renumbered 1..N.
 */
export function reorderChores(chores: Chore[], dayIdsInOrder: string[]): Chore[] {
  const sorted = [...chores].sort(byOrder);
  const byId = new Map(sorted.map((chore) => [chore.id, chore]));
  const ids = new Set(dayIdsInOrder.filter((id) => byId.has(id)));
  const queue = dayIdsInOrder.filter((id) => ids.has(id));
  const arranged = sorted.map((chore) => (ids.has(chore.id) ? byId.get(queue.shift() as string)! : chore));
  return arranged
    .map((chore, index) => ({ ...chore, sortOrder: index + 1 }))
    .filter((chore) => chore.sortOrder !== byId.get(chore.id)!.sortOrder);
}

/** Moves one id inside a list (used by drag and by the keyboard). */
export function moveItem<T>(list: T[], from: number, to: number): T[] {
  if (from === to || from < 0 || to < 0 || from >= list.length || to >= list.length) return list;
  const next = [...list];
  const [item] = next.splice(from, 1);
  next.splice(to, 0, item);
  return next;
}
