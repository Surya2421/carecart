import { describe, expect, it } from "vitest";
import { calculateOrderTotals, validateCheckoutLines, validateStock } from "./db";

describe("checkout validation", () => {
  it("rejects checkout without explicit medication-safety confirmation", () => {
    expect(() => validateCheckoutLines({ safetyConfirmed: false, items: [{ productId: 1, quantity: 1 }] })).toThrow("Safety confirmation is required");
  });

  it("rejects quantities outside the supported range", () => {
    expect(() => validateCheckoutLines({ safetyConfirmed: true, items: [{ productId: 1, quantity: 0 }] })).toThrow("between 1 and 20");
    expect(() => validateCheckoutLines({ safetyConfirmed: true, items: [{ productId: 1, quantity: 21 }] })).toThrow("between 1 and 20");
  });

  it("rejects an empty cart before order creation", () => {
    expect(() => validateCheckoutLines({ safetyConfirmed: true, items: [] })).toThrow("Cart cannot be empty");
  });

  it("rejects a quantity greater than current stock", () => {
    expect(() => validateStock({ name: "Demo tablets", stockQuantity: 2 }, 3)).toThrow("Demo tablets does not have enough stock");
  });
});

describe("server order totals", () => {
  it("calculates paid delivery under the free-delivery threshold", () => {
    expect(calculateOrderTotals([{ unitPrice: 8.49, quantity: 2 }])).toEqual({ subtotal: 16.98, shipping: 5.99, total: 22.97 });
  });

  it("calculates free delivery at or above the threshold", () => {
    expect(calculateOrderTotals([{ unitPrice: 18, quantity: 2 }, { unitPrice: 8.49, quantity: 1 }])).toEqual({ subtotal: 44.49, shipping: 0, total: 44.49 });
  });
});
