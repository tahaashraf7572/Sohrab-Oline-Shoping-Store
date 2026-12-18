// Actions for the Sohrab Markaz Store.
//
// The catalog comes from the owner's own Markaz "Export to My Store" file
// (CSV): the client parses the file, maps its columns onto the canonical
// import-row shape, shows a preview, and only on confirm calls
// `importProducts`. Product images from the export are fetched server-side
// and stored as owned blobs; the remote URL is never rendered directly.

import { defineAction, z, type ActionsModule, type Ctx } from "@hatch/space-sdk";
import { desc, eq, inArray } from "drizzle-orm";
import * as schema from "./schema";

const productOut = z.object({
  id: z.number(),
  sku: z.string(),
  title: z.string(),
  description: z.string(),
  category: z.string(),
  price: z.number(),
  costPrice: z.number().nullable(),
  compareAtPrice: z.number().nullable(),
  imageUrl: z.string().nullable(),
  sourceImageUrl: z.string().nullable(),
  stockStatus: z.enum(["in_stock", "low", "out"]),
  stockLocation: z.enum(["pakistan", "china", "unknown"]),
  source: z.enum(["import", "manual"]),
  published: z.boolean(),
  variants: z.string().nullable(),
  createdAt: z.string(),
});
type ProductOut = z.infer<typeof productOut>;

const settingsOut = z.object({
  deliveryFee: z.number(),
  freeAbove: z.number(),
});

const orderItemOut = z.object({
  productId: z.number(),
  sku: z.string(),
  title: z.string(),
  qty: z.number(),
  price: z.number(),
});

const orderOut = z.object({
  id: z.number(),
  customerName: z.string(),
  phone: z.string(),
  city: z.string(),
  address: z.string(),
  notes: z.string(),
  items: z.array(orderItemOut),
  subtotal: z.number(),
  deliveryFee: z.number(),
  total: z.number(),
  status: z.enum(["new", "placed_markaz", "delivered", "cancelled"]),
  createdAt: z.string(),
});

const importRow = z.object({
  sku: z.string().trim().max(120).optional(),
  title: z.string().trim().min(1).max(300),
  description: z.string().max(5000).optional(),
  category: z.string().trim().max(120).optional(),
  price: z.number().int().min(0).max(100_000_000).optional(),
  costPrice: z.number().int().min(0).max(100_000_000).optional(),
  compareAtPrice: z.number().int().min(0).max(100_000_000).optional(),
  imageUrl: z.string().trim().max(2000).optional(),
  stockStatus: z.enum(["in_stock", "low", "out"]).optional(),
  stockLocation: z.enum(["pakistan", "china", "unknown"]).optional(),
  variants: z.string().max(1000).optional(),
});

// Management actions are owner-only: a signed-out guest or a shared viewer
// must never read customer orders or change the catalog/settings.
function requireOwner(ctx: Ctx): void {
  const viewer = ctx.viewer;
  if (!viewer || !viewer.authenticated || !viewer.isOwner) {
    throw new Error("Ye action sirf store owner ke liye hai. Owner account se sign in karein.");
  }
}

async function toProductOut(
  ctx: Ctx,
  row: typeof schema.products.$inferSelect,
  includeCost = true,
): Promise<ProductOut> {
  let imageUrl: string | null = null;
  if (row.imageBlobKey) {
    try {
      imageUrl = await ctx.blobs.getUrl(row.imageBlobKey);
    } catch {
      imageUrl = null;
    }
  }
  return {
    id: row.id,
    sku: row.sku,
    title: row.title,
    description: row.description,
    category: row.category,
    price: row.price,
    costPrice: includeCost ? (row.costPrice ?? null) : null,
    compareAtPrice: row.compareAtPrice ?? null,
    imageUrl,
    sourceImageUrl: row.imageUrl ?? null,
    stockStatus: row.stockStatus,
    stockLocation: row.stockLocation,
    source: row.source,
    published: row.published === 1,
    variants: row.variants ?? null,
    createdAt: row.createdAt.toISOString(),
  };
}

async function loadSettings(ctx: Ctx) {
  const db = ctx.db<typeof schema>();
  const rows = await db.select().from(schema.settings);
  return rows[0] ?? { id: 1, deliveryFee: 250, freeAbove: 5000 };
}

export const Actions = {
  getStoreData: defineAction({
    description:
      "Public storefront read: only published products, with supplier cost prices stripped, plus the delivery settings.",
    request: z.object({}),
    response: z.object({
      products: z.array(productOut),
      settings: settingsOut,
    }),
    async handler(ctx) {
      const db = ctx.db<typeof schema>();
      const rows = await db
        .select()
        .from(schema.products)
        .where(eq(schema.products.published, 1))
        .orderBy(desc(schema.products.id));
      const products = await Promise.all(rows.map((row) => toProductOut(ctx, row, false)));
      const s = await loadSettings(ctx);
      return { products, settings: { deliveryFee: s.deliveryFee, freeAbove: s.freeAbove } };
    },
  }),

  getManageData: defineAction({
    description:
      "Owner-only manage read: every product including drafts and supplier cost prices, plus the delivery settings.",
    request: z.object({}),
    response: z.object({
      products: z.array(productOut),
      settings: settingsOut,
    }),
    async handler(ctx) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.products).orderBy(desc(schema.products.id));
      const products = await Promise.all(rows.map((row) => toProductOut(ctx, row)));
      const s = await loadSettings(ctx);
      return { products, settings: { deliveryFee: s.deliveryFee, freeAbove: s.freeAbove } };
    },
  }),

  importProducts: defineAction({
    description:
      "Imports parsed Markaz export rows: dedupes by SKU (existing SKU updates, new SKU inserts), applies the optional margin when a row has cost but no selling price, and stores each product image as an owned blob.",
    request: z.object({
      rows: z.array(importRow).min(1).max(500),
      marginPercent: z.number().min(0).max(500).optional(),
    }),
    response: z.object({
      inserted: z.number(),
      updated: z.number(),
      skipped: z.number(),
      notes: z.array(z.string()),
    }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const existing = await db.select().from(schema.products);
      const bySku = new Map(existing.map((p) => [p.sku.toLowerCase(), p]));
      const usedSkus = new Set(bySku.keys());
      let inserted = 0;
      let updated = 0;
      let skipped = 0;
      const notes: string[] = [];

      for (const [index, row] of args.rows.entries()) {
        // Selling price: explicit price wins; otherwise cost + margin.
        let price = row.price && row.price > 0 ? row.price : undefined;
        if (price === undefined && row.costPrice && row.costPrice > 0) {
          if (args.marginPercent !== undefined) {
            price = Math.round(row.costPrice * (1 + args.marginPercent / 100));
          } else {
            price = row.costPrice;
            if (notes.length < 8) {
              notes.push(`"${row.title}": selling price cost ke barabar rakhi hai — margin set karke dobara import karein ya price edit kar dein.`);
            }
          }
        }
        if (price === undefined) {
          skipped += 1;
          if (notes.length < 8) notes.push(`Row ${index + 1} ("${row.title}") skip hua: price mojood nahi.`);
          continue;
        }

        let sku = (row.sku ?? "").trim();
        if (!sku) {
          const base = row.title
            .toLowerCase()
            .replace(/[^a-z0-9]+/g, "-")
            .replace(/^-+|-+$/g, "")
            .slice(0, 40);
          sku = `SOHRAB-${base || "product"}-${index + 1}`;
          let n = 2;
          while (usedSkus.has(sku.toLowerCase())) {
            sku = `SOHRAB-${base || "product"}-${index + 1}-${n}`;
            n += 1;
          }
        }

        // Fetch the product image into owned blob storage; failure keeps the
        // product with no image rather than failing the import.
        let imageBlobKey: string | null = null;
        const sourceImageUrl = row.imageUrl && /^https?:\/\//i.test(row.imageUrl) ? row.imageUrl : undefined;
        if (sourceImageUrl) {
          imageBlobKey = await fetchImageToBlob(ctx, sourceImageUrl, sku);
        }

        const prior = bySku.get(sku.toLowerCase());
        const now = new Date();
        if (prior) {
          await db
            .update(schema.products)
            .set({
              title: row.title,
              description: row.description ?? prior.description,
              category: row.category || prior.category,
              price,
              costPrice: row.costPrice ?? prior.costPrice ?? null,
              compareAtPrice: row.compareAtPrice ?? prior.compareAtPrice ?? null,
              imageBlobKey: imageBlobKey ?? prior.imageBlobKey ?? null,
              imageUrl: sourceImageUrl ?? prior.imageUrl ?? null,
              stockStatus: row.stockStatus ?? prior.stockStatus,
              stockLocation: row.stockLocation ?? prior.stockLocation,
              variants: row.variants ?? prior.variants ?? null,
              updatedAt: now,
            })
            .where(eq(schema.products.id, prior.id));
          updated += 1;
        } else {
          const [created] = await db
            .insert(schema.products)
            .values({
              sku,
              title: row.title,
              description: row.description ?? "",
              category: row.category || "General",
              price,
              costPrice: row.costPrice ?? null,
              compareAtPrice: row.compareAtPrice ?? null,
              imageBlobKey,
              imageUrl: sourceImageUrl ?? null,
              stockStatus: row.stockStatus ?? "in_stock",
              stockLocation: row.stockLocation ?? "unknown",
              source: "import",
              published: 1,
              variants: row.variants ?? null,
            })
            .returning();
          if (created) bySku.set(sku.toLowerCase(), created);
          usedSkus.add(sku.toLowerCase());
          inserted += 1;
        }
      }
      ctx.invalidateQueries();
      return { inserted, updated, skipped, notes };
    },
  }),

  addProduct: defineAction({
    description: "Adds one product manually to the catalog.",
    request: z.object({
      sku: z.string().trim().min(1).max(120),
      title: z.string().trim().min(1).max(300),
      description: z.string().max(5000).default(""),
      category: z.string().trim().min(1).max(120),
      price: z.number().int().min(1).max(100_000_000),
      costPrice: z.number().int().min(0).max(100_000_000).optional(),
      compareAtPrice: z.number().int().min(0).max(100_000_000).optional(),
      stockStatus: z.enum(["in_stock", "low", "out"]).default("in_stock"),
      stockLocation: z.enum(["pakistan", "china", "unknown"]).default("unknown"),
    }),
    response: z.object({ id: z.number() }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const clash = await db.select().from(schema.products).where(eq(schema.products.sku, args.sku));
      if (clash.length > 0) throw new Error(`SKU "${args.sku}" pehle se mojood hai.`);
      const [created] = await db
        .insert(schema.products)
        .values({
          sku: args.sku,
          title: args.title,
          description: args.description,
          category: args.category,
          price: args.price,
          costPrice: args.costPrice ?? null,
          compareAtPrice: args.compareAtPrice ?? null,
          stockStatus: args.stockStatus,
          stockLocation: args.stockLocation,
          source: "manual",
          published: 1,
        })
        .returning();
      if (!created) throw new Error("Product save nahi ho saka.");
      ctx.invalidateQueries();
      return { id: created.id };
    },
  }),

  updateProduct: defineAction({
    description: "Edits one product's title, description, category, prices, stock and publish state.",
    request: z.object({
      id: z.number().int().positive(),
      title: z.string().trim().min(1).max(300),
      description: z.string().max(5000),
      category: z.string().trim().min(1).max(120),
      price: z.number().int().min(1).max(100_000_000),
      costPrice: z.number().int().min(0).max(100_000_000).nullable(),
      compareAtPrice: z.number().int().min(0).max(100_000_000).nullable(),
      stockStatus: z.enum(["in_stock", "low", "out"]),
      stockLocation: z.enum(["pakistan", "china", "unknown"]),
      published: z.boolean(),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .update(schema.products)
        .set({
          title: args.title,
          description: args.description,
          category: args.category,
          price: args.price,
          costPrice: args.costPrice,
          compareAtPrice: args.compareAtPrice,
          stockStatus: args.stockStatus,
          stockLocation: args.stockLocation,
          published: args.published ? 1 : 0,
          updatedAt: new Date(),
        })
        .where(eq(schema.products.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  deleteProduct: defineAction({
    description: "Deletes one product from the catalog.",
    request: z.object({ id: z.number().int().positive() }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const [row] = await db.select().from(schema.products).where(eq(schema.products.id, args.id));
      if (row?.imageBlobKey) {
        await ctx.blobs.delete(row.imageBlobKey).catch(() => undefined);
      }
      await db.delete(schema.products).where(eq(schema.products.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  placeOrder: defineAction({
    description:
      "Places a Cash on Delivery order: prices are recomputed from the stored products, the delivery fee comes from settings (free at or above the free-above threshold), and the order is saved for the owner to place in the Markaz app by SKU.",
    request: z.object({
      customerName: z.string().trim().min(2).max(120),
      phone: z.string().trim().min(7).max(30),
      city: z.string().trim().min(2).max(80),
      address: z.string().trim().min(8).max(500),
      notes: z.string().max(500).default(""),
      items: z
        .array(z.object({ productId: z.number().int().positive(), qty: z.number().int().min(1).max(20) }))
        .min(1)
        .max(50),
    }),
    response: z.object({ orderId: z.number(), total: z.number(), deliveryFee: z.number() }),
    async handler(ctx, args) {
      const db = ctx.db<typeof schema>();
      const ids = [...new Set(args.items.map((i) => i.productId))];
      const rows = await db.select().from(schema.products).where(inArray(schema.products.id, ids));
      const byId = new Map(rows.map((r) => [r.id, r]));
      const items: z.infer<typeof orderItemOut>[] = [];
      let subtotal = 0;
      for (const item of args.items) {
        const product = byId.get(item.productId);
        if (!product || product.published !== 1) throw new Error("Ek product ab available nahi hai. Cart refresh karein.");
        if (product.stockStatus === "out") throw new Error(`"${product.title}" out of stock hai.`);
        items.push({ productId: product.id, sku: product.sku, title: product.title, qty: item.qty, price: product.price });
        subtotal += product.price * item.qty;
      }
      const s = await loadSettings(ctx);
      const deliveryFee = subtotal >= s.freeAbove ? 0 : s.deliveryFee;
      const total = subtotal + deliveryFee;
      const [created] = await db
        .insert(schema.orders)
        .values({
          customerName: args.customerName,
          phone: args.phone,
          city: args.city,
          address: args.address,
          notes: args.notes,
          itemsJson: JSON.stringify(items),
          subtotal,
          deliveryFee,
          total,
          status: "new",
        })
        .returning();
      if (!created) throw new Error("Order save nahi ho saka.");
      ctx.invalidateQueries();
      return { orderId: created.id, total, deliveryFee };
    },
  }),

  listOrders: defineAction({
    description: "Lists all customer orders, newest first, with their items and totals.",
    request: z.object({ limit: z.number().int().positive().max(200).default(100) }),
    response: z.object({ orders: z.array(orderOut) }),
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      const rows = await db.select().from(schema.orders).orderBy(desc(schema.orders.id)).limit(args.limit);
      return {
        orders: rows.map((row) => ({
          id: row.id,
          customerName: row.customerName,
          phone: row.phone,
          city: row.city,
          address: row.address,
          notes: row.notes,
          items: parseItems(row.itemsJson),
          subtotal: row.subtotal,
          deliveryFee: row.deliveryFee,
          total: row.total,
          status: row.status,
          createdAt: row.createdAt.toISOString(),
        })),
      };
    },
  }),

  updateOrderStatus: defineAction({
    description: "Updates an order's status (new, placed on Markaz, delivered, cancelled).",
    request: z.object({
      id: z.number().int().positive(),
      status: z.enum(["new", "placed_markaz", "delivered", "cancelled"]),
    }),
    response: z.object({ ok: z.literal(true) }),
    async handler(ctx, args): Promise<{ ok: true }> {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db.update(schema.orders).set({ status: args.status }).where(eq(schema.orders.id, args.id));
      ctx.invalidateQueries();
      return { ok: true };
    },
  }),

  updateSettings: defineAction({
    description: "Updates the delivery fee and the free-delivery threshold in PKR.",
    request: z.object({
      deliveryFee: z.number().int().min(0).max(100_000),
      freeAbove: z.number().int().min(0).max(10_000_000),
    }),
    response: settingsOut,
    async handler(ctx, args) {
      requireOwner(ctx);
      const db = ctx.db<typeof schema>();
      await db
        .insert(schema.settings)
        .values({ id: 1, deliveryFee: args.deliveryFee, freeAbove: args.freeAbove })
        .onConflictDoUpdate({
          target: schema.settings.id,
          set: { deliveryFee: args.deliveryFee, freeAbove: args.freeAbove },
        });
      ctx.invalidateQueries();
      return { deliveryFee: args.deliveryFee, freeAbove: args.freeAbove };
    },
  }),
} satisfies ActionsModule;

function parseItems(json: string): z.infer<typeof orderItemOut>[] {
  try {
    const parsed: unknown = JSON.parse(json);
    const result = z.array(orderItemOut).safeParse(parsed);
    return result.success ? result.data : [];
  } catch {
    return [];
  }
}

async function fetchImageToBlob(ctx: Ctx, url: string, sku: string): Promise<string | null> {
  try {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), 12000);
    const response = await fetch(url, { signal: controller.signal });
    clearTimeout(timer);
    if (!response.ok) return null;
    const contentType = response.headers.get("content-type") ?? "";
    if (!contentType.startsWith("image/")) return null;
    const bytes = new Uint8Array(await response.arrayBuffer());
    if (bytes.length === 0 || bytes.length > 6_000_000) return null;
    const safeSku = sku.toLowerCase().replace(/[^a-z0-9-]+/g, "-").slice(0, 60) || "product";
    const key = `product-images/${safeSku}`;
    await ctx.blobs.put(key, bytes, { contentType });
    return key;
  } catch {
    return null;
  }
}
