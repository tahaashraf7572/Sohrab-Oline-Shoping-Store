import { integer, sqliteTable, text } from "drizzle-orm/sqlite-core";

export const products = sqliteTable("products", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  sku: text("sku").notNull().unique(),
  title: text("title").notNull(),
  description: text("description").notNull().default(""),
  category: text("category").notNull().default("General"),
  // Selling price in whole PKR.
  price: integer("price").notNull(),
  // Markaz supplier cost in whole PKR, when the export/manual entry provides it.
  costPrice: integer("cost_price"),
  compareAtPrice: integer("compare_at_price"),
  imageBlobKey: text("image_blob_key"),
  imageUrl: text("image_url"),
  stockStatus: text("stock_status", { enum: ["in_stock", "low", "out"] })
    .notNull()
    .default("in_stock"),
  stockLocation: text("stock_location", { enum: ["pakistan", "china", "unknown"] })
    .notNull()
    .default("unknown"),
  source: text("source", { enum: ["import", "manual"] }).notNull().default("manual"),
  published: integer("published").notNull().default(1),
  variants: text("variants"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
  updatedAt: integer("updated_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const orders = sqliteTable("orders", {
  id: integer("id").primaryKey({ autoIncrement: true }),
  customerName: text("customer_name").notNull(),
  phone: text("phone").notNull(),
  city: text("city").notNull(),
  address: text("address").notNull(),
  notes: text("notes").notNull().default(""),
  itemsJson: text("items_json").notNull(),
  subtotal: integer("subtotal").notNull(),
  deliveryFee: integer("delivery_fee").notNull(),
  total: integer("total").notNull(),
  status: text("status", { enum: ["new", "placed_markaz", "delivered", "cancelled"] })
    .notNull()
    .default("new"),
  createdAt: integer("created_at", { mode: "timestamp_ms" })
    .notNull()
    .$defaultFn(() => new Date()),
});

export const settings = sqliteTable("settings", {
  id: integer("id").primaryKey(),
  deliveryFee: integer("delivery_fee").notNull().default(250),
  freeAbove: integer("free_above").notNull().default(5000),
});
