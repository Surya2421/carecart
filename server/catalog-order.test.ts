import { describe, expect, it } from "vitest";
import { buildOrderLines, calculateOrderTotals, listCategories, listProducts } from "./db";

describe("public catalog access", () => {
  it("returns an empty collection instead of crashing when no database is configured", async () => {
    const categories = await listCategories();
    const products = await listProducts({ search: "pain" });
    expect(Array.isArray(categories)).toBe(true);
    expect(Array.isArray(products)).toBe(true);
  });
});

describe("successful order preparation", () => {
  it("builds immutable line snapshots and a server total from current catalog prices", () => {
    const lines = [
      buildOrderLines([{ id: 1, name: "CalmDay Pain Relief", price: "8.49", stockQuantity: 5 }], { productId: 1, quantity: 2 }),
      buildOrderLines([{ id: 2, name: "DailyKind Multivitamin", price: "18.00", stockQuantity: 5 }], { productId: 2, quantity: 1 }),
    ];
    expect(lines.map(line => ({ productName: line.product.name, lineTotal: line.lineTotal }))).toEqual([
      { productName: "CalmDay Pain Relief", lineTotal: 16.98 },
      { productName: "DailyKind Multivitamin", lineTotal: 18 },
    ]);
    expect(calculateOrderTotals(lines)).toEqual({ subtotal: 34.98, shipping: 5.99, total: 40.97 });
  });
});
