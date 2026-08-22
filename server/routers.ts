import { z } from "zod";
import { COOKIE_NAME } from "@shared/const";
import { getSessionCookieOptions } from "./_core/cookies";
import { systemRouter } from "./_core/systemRouter";
import { publicProcedure, protectedProcedure, router } from "./_core/trpc";
import {
  createOrder,
  getProductBySlug,
  listCategories,
  listOrdersByUser,
  listProducts,
  listRelatedProducts,
} from "./db";

const catalogInput = z.object({
  search: z.string().trim().max(80).optional(),
  category: z.string().trim().max(120).optional(),
  featured: z.boolean().optional(),
});

const checkoutInput = z.object({
  customerName: z.string().trim().min(2).max(180),
  customerEmail: z.string().email().max(320),
  shippingAddress: z.string().trim().min(8).max(500),
  safetyConfirmed: z.literal(true),
  items: z.array(z.object({ productId: z.number().int().positive(), quantity: z.number().int().min(1).max(20) })).min(1).max(50),
});

export const appRouter = router({
  system: systemRouter,
  auth: router({
    me: publicProcedure.query(opts => opts.ctx.user),
    logout: publicProcedure.mutation(({ ctx }) => {
      const cookieOptions = getSessionCookieOptions(ctx.req);
      ctx.res.clearCookie(COOKIE_NAME, { ...cookieOptions, maxAge: -1 });
      return { success: true } as const;
    }),
  }),
  catalog: router({
    categories: publicProcedure.query(() => listCategories()),
    products: publicProcedure.input(catalogInput.optional()).query(({ input }) => listProducts(input ?? undefined)),
    featured: publicProcedure.query(() => listProducts({ featured: true })),
    bySlug: publicProcedure.input(z.object({ slug: z.string().min(1).max(180) })).query(({ input }) => getProductBySlug(input.slug)),
    related: publicProcedure.input(z.object({ productId: z.number().int().positive(), categoryId: z.number().int().positive() })).query(({ input }) => listRelatedProducts(input)),
  }),
  checkout: publicProcedure.input(checkoutInput).mutation(async ({ input, ctx }) => {
    const parsed = checkoutInput.parse(input);
    try {
      return await createOrder({ ...parsed, userId: ctx.user?.id });
    } catch (error) {
      throw new Error(error instanceof Error ? error.message : "Unable to create order");
    }
  }),
  orders: router({
    mine: protectedProcedure.query(({ ctx }) => listOrdersByUser(ctx.user.id)),
  }),
});

export type AppRouter = typeof appRouter;
