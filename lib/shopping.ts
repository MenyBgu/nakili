import type { ShoppingItem } from "@/lib/types";

/** Shopping lists are displayed as items, with a text-only description kept for compatibility. */
export const MAX_SHOPPING_ITEMS = 30;
export const MAX_ITEM_LENGTH = 50;

export function parseShoppingItems(description: string): string[] {
  return description
    .split(/\r?\n/)
    .map((line) => line.trim())
    .filter(Boolean)
    .slice(0, MAX_SHOPPING_ITEMS);
}

export function serializeShoppingItems(items: string[]): string {
  return items
    .map((item) => item.trim())
    .filter(Boolean)
    .slice(0, MAX_SHOPPING_ITEMS)
    .join("\n");
}

export function shoppingItemsFromDescription(description: string): ShoppingItem[] {
  return parseShoppingItems(description).map((text) => ({ text, checked: false }));
}

export function normalizeShoppingItems(
  value: unknown,
  description: string,
): ShoppingItem[] {
  if (Array.isArray(value)) {
    const items = value
      .filter((item): item is { text?: unknown; checked?: unknown } => Boolean(item && typeof item === "object"))
      .map((item) => ({
        text: typeof item.text === "string" ? item.text.trim().slice(0, MAX_ITEM_LENGTH) : "",
        checked: item.checked === true,
      }))
      .filter((item) => item.text)
      .slice(0, MAX_SHOPPING_ITEMS);
    if (items.length) return items;
  }
  return shoppingItemsFromDescription(description);
}

export function shoppingDescription(items: ShoppingItem[]): string {
  return serializeShoppingItems(items.map((item) => item.text));
}
