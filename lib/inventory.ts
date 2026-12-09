// Finished-product stock per SKU and warehouse (sc_items), grouped the way the
// supply-chain team talks about it: by category (MoonBike, D50, ST50, Stax, Lynx...)
// and by condition (new, demo...). Used by components/InventoryByCategory.tsx.
import { num, type Row } from "./format";

export type Stock = {
  category: string; condition: string; item: string; sku: string; itemId: string;
  warehouse: string; warehouseId: string;
  onHand: number; committed: number; available: number; incoming: number; value: number;
};

/** Category: the Zoho "Model" (sub-category), or the product line when the model is "Other". */
export function categoryOf(line: string, model: string): string {
  if (/^Lynx/i.test(model)) return "Lynx";
  if (model && model !== "Other") return model;
  if (line === "E-Bikes") return "Other e-bikes";
  return line || "Other";
}

/** Condition, read from the item name: demo, prototype, older stock or brand new. */
export function conditionOf(item: string): string {
  if (/\bdemo\b/i.test(item)) return "Demo";
  if (/\bproto/i.test(item)) return "Prototype";
  if (/\bold\b/i.test(item)) return "Older model";
  return "New";
}
export const CONDITIONS = ["New", "Demo", "Older model", "Prototype"];

export function toStock(rows: Row[]): Stock[] {
  return rows.map((r) => ({
    category: categoryOf(String(r.Line ?? ""), String(r.Model ?? "")),
    condition: conditionOf(String(r.Item ?? "")),
    item: String(r.Item ?? ""), sku: String(r.SKU ?? ""), itemId: String(r.ItemID ?? ""),
    warehouse: String(r.Warehouse ?? ""), warehouseId: String(r.WarehouseID ?? ""),
    onHand: num(r.OnHand) || 0, committed: num(r.Committed) || 0, available: num(r.Available) || 0,
    incoming: num(r.Incoming) || 0, value: num(r.Value) || 0,
  }));
}

export type Totals = { onHand: number; committed: number; available: number; incoming: number; value: number; skus: number };
export function totals(xs: Stock[]): Totals {
  return {
    onHand: xs.reduce((a, x) => a + x.onHand, 0), committed: xs.reduce((a, x) => a + x.committed, 0),
    available: xs.reduce((a, x) => a + x.available, 0), incoming: xs.reduce((a, x) => a + x.incoming, 0),
    value: xs.reduce((a, x) => a + x.value, 0), skus: new Set(xs.map((x) => x.itemId)).size,
  };
}

export function groupBy(xs: Stock[], key: (x: Stock) => string): Map<string, Stock[]> {
  const m = new Map<string, Stock[]>();
  for (const x of xs) { const k = key(x); if (!m.has(k)) m.set(k, []); m.get(k)!.push(x); }
  return m;
}
