import { and, desc, eq, ilike, inArray, ne, or } from "drizzle-orm";
import { drizzle } from "drizzle-orm/node-postgres";
import { Pool } from "pg";
import {
  categories,
  InsertUser,
  orderItems,
  orders,
  products,
  users,
} from "../drizzle/schema";
import { ENV } from "./_core/env";

let _db: ReturnType<typeof drizzle> | null = null;

export async function getDb() {
  if (!_db && process.env.DATABASE_URL) {
    try {
      const pool = new Pool({ connectionString: process.env.DATABASE_URL });
      _db = drizzle(pool);
    } catch (error) {
      console.warn("[Database] Failed to connect:", error);
      _db = null;
    }
  }
  return _db;
}

export async function upsertUser(user: InsertUser): Promise<void> {
  if (!user.openId) throw new Error("User openId is required for upsert");
  const db = await getDb();
  if (!db) return;

  const values: InsertUser = {
    openId: user.openId,
    name: user.name ?? null,
    email: user.email ?? null,
    loginMethod: user.loginMethod ?? null,
    lastSignedIn: user.lastSignedIn ?? new Date(),
    role: user.role ?? (user.openId === ENV.ownerOpenId ? "admin" : "user"),
  };
  await db.insert(users).values(values).onConflictDoUpdate({
    target: users.openId,
    set: {
      name: values.name,
      email: values.email,
      loginMethod: values.loginMethod,
      role: values.role,
      lastSignedIn: values.lastSignedIn,
      updatedAt: new Date(),
    },
  });
}

export async function getUserByOpenId(openId: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(users).where(eq(users.openId, openId)).limit(1);
  return result[0];
}

export async function listCategories() {
  const db = await getDb();
  if (!db) return [];
  try {
    return await db.select().from(categories).orderBy(categories.name);
  } catch (error) {
    console.warn("[Catalog] Categories unavailable:", error instanceof Error ? error.message : error);
    return [];
  }
}

export async function listProducts(input?: { search?: string; category?: string; featured?: boolean }) {
  const db = await getDb();
  if (!db) return [];
  try {
    const filters = [];
    if (input?.search) {
      const term = `%${input.search}%`;
      filters.push(or(ilike(products.name, term), ilike(products.shortDescription, term)));
    }
    if (input?.featured !== undefined) filters.push(eq(products.featured, input.featured));
    if (input?.category) {
      const category = await db.select({ id: categories.id }).from(categories).where(eq(categories.slug, input.category)).limit(1);
      if (category[0]) filters.push(eq(products.categoryId, category[0].id));
    }
    return await db.select().from(products).where(filters.length ? and(...filters) : undefined).orderBy(desc(products.featured), products.name);
  } catch (error) {
    console.warn("[Catalog] Products unavailable:", error instanceof Error ? error.message : error);
    return [];
  }
}

export async function getProductBySlug(slug: string) {
  const db = await getDb();
  if (!db) return undefined;
  const result = await db.select().from(products).where(eq(products.slug, slug)).limit(1);
  return result[0];
}

export async function listRelatedProducts(product: { productId: number; categoryId: number }) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(products)
    .where(and(eq(products.categoryId, product.categoryId), ne(products.id, product.productId)))
    .orderBy(desc(products.featured), products.name).limit(4);
}

export type CheckoutLine = { productId: number; quantity: number };
export type CheckoutInput = {
  userId?: number;
  customerName: string;
  customerEmail: string;
  shippingAddress: string;
  safetyConfirmed: boolean;
  items: CheckoutLine[];
};

export function validateCheckoutLines(input: Pick<CheckoutInput, "items" | "safetyConfirmed">) {
  if (!input.safetyConfirmed) throw new Error("Safety confirmation is required");
  if (!input.items.length) throw new Error("Cart cannot be empty");
  if (input.items.some(item => !Number.isInteger(item.quantity) || item.quantity < 1 || item.quantity > 20)) {
    throw new Error("Each quantity must be an integer between 1 and 20");
  }
}

export function validateStock(product: { name: string; stockQuantity: number }, quantity: number) {
  if (product.stockQuantity < quantity) throw new Error(`${product.name} does not have enough stock`);
}

export function buildOrderLines(rows: Array<{ id: number; name: string; price: string | number; stockQuantity: number }>, items: CheckoutLine) {
  const product = rows.find(row => row.id === items.productId);
  if (!product) throw new Error("One or more products could not be found");
  validateStock(product, items.quantity);
  const unitPrice = Number(product.price);
  return { product, quantity: items.quantity, unitPrice, lineTotal: Number((unitPrice * items.quantity).toFixed(2)) };
}

export function calculateOrderTotals(lines: Array<{ unitPrice: number; quantity: number }>) {
  const subtotal = lines.reduce((sum, line) => sum + line.unitPrice * line.quantity, 0);
  const shipping = subtotal >= 40 ? 0 : 5.99;
  return { subtotal: Number(subtotal.toFixed(2)), shipping, total: Number((subtotal + shipping).toFixed(2)) };
}

export async function createOrder(input: CheckoutInput) {
  validateCheckoutLines(input);
  const db = await getDb();
  if (!db) throw new Error("Database is unavailable");

  return db.transaction(async tx => {
    const ids = input.items.map(item => item.productId);
    const rows = await tx.select().from(products).where(inArray(products.id, ids));
    if (rows.length !== ids.length) throw new Error("One or more products could not be found");

    const priced = input.items.map(item => buildOrderLines(rows, item));
    const totals = calculateOrderTotals(priced);
    const { subtotal, shipping, total } = totals;
    const [order] = await tx.insert(orders).values({
      userId: input.userId ?? null,
      subtotal: subtotal.toFixed(2),
      shipping: shipping.toFixed(2),
      total: total.toFixed(2),
      customerName: input.customerName,
      customerEmail: input.customerEmail,
      shippingAddress: input.shippingAddress,
      safetyConfirmed: true,
      status: "confirmed",
    }).returning();
    if (!order) throw new Error("Order could not be created");

    await tx.insert(orderItems).values(priced.map(line => ({
      orderId: order.id,
      productId: line.product.id,
      productName: line.product.name,
      unitPrice: line.unitPrice.toFixed(2),
      quantity: line.quantity,
      lineTotal: line.lineTotal.toFixed(2),
    })));

    for (const line of priced) {
      await tx.update(products).set({ stockQuantity: line.product.stockQuantity - line.quantity, updatedAt: new Date() }).where(eq(products.id, line.product.id));
    }
    return { ...order, calculatedSubtotal: subtotal.toFixed(2), calculatedShipping: shipping.toFixed(2), calculatedTotal: total.toFixed(2) };
  });
}

export async function listOrdersByUser(userId: number) {
  const db = await getDb();
  if (!db) return [];
  return db.select().from(orders).where(eq(orders.userId, userId)).orderBy(desc(orders.createdAt));
}
