import { describe, expect, it } from "vitest";
import { reorderChores, moveItem } from "@/lib/order";
import type { Chore } from "@/lib/types";

const chore = (id: string, sortOrder: number): Chore => ({
  id,
  householdId: "h",
  title: id,
  description: "",
  category: "other",
  icon: "✨",
  color: "#fff",
  assignedMemberId: null,
  active: true,
  sortOrder,
  frequency: "weekly",
  weekdays: [1],
  oneOffDate: null,
  startDate: null,
  endDate: null,
});

const apply = (all: Chore[], changed: Chore[]) =>
  all.map((item) => changed.find((c) => c.id === item.id) ?? item).sort((a, b) => a.sortOrder - b.sortOrder).map((c) => c.id);

describe("reorderChores", () => {
  it("moves a task to the top of its day and leaves other days' tasks in place", () => {
    const all = [chore("a", 1), chore("x", 2), chore("b", 3), chore("y", 4), chore("c", 5)];
    const changed = reorderChores(all, ["c", "a", "b"]);
    expect(apply(all, changed)).toEqual(["c", "x", "a", "y", "b"]);
  });

  it("changes nothing when the order is the same", () => {
    const all = [chore("a", 1), chore("b", 2)];
    expect(reorderChores(all, ["a", "b"])).toEqual([]);
  });

  it("handles duplicate sort values (left over after deletions)", () => {
    const all = [chore("a", 3), chore("b", 3), chore("c", 3)];
    const changed = reorderChores(all, ["c", "b", "a"]);
    expect(apply(all, changed)).toEqual(["c", "b", "a"]);
  });

  it("ignores unknown ids", () => {
    const all = [chore("a", 1), chore("b", 2)];
    expect(apply(all, reorderChores(all, ["b", "zzz", "a"]))).toEqual(["b", "a"]);
  });
});

describe("moveItem", () => {
  it("moves within bounds only", () => {
    expect(moveItem([1, 2, 3], 2, 0)).toEqual([3, 1, 2]);
    expect(moveItem([1, 2, 3], 0, 5)).toEqual([1, 2, 3]);
  });
});
