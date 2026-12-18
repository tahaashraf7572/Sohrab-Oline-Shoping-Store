// CSV parsing + Markaz export column mapping.
//
// Markaz "Export to My Store" offers Shopify CSV, WooCommerce CSV and Excel.
// This parser handles the CSV formats (and tab-separated pastes). Column
// headers are matched case-insensitively against known aliases, so Shopify,
// WooCommerce and Markaz's own layouts all land on the same canonical shape
// the server's importProducts action expects.

export interface ImportRow {
  sku?: string;
  title: string;
  description?: string;
  category?: string;
  price?: number;
  costPrice?: number;
  compareAtPrice?: number;
  imageUrl?: string;
  stockStatus?: "in_stock" | "low" | "out";
  stockLocation?: "pakistan" | "china" | "unknown";
  variants?: string;
}

const ALIASES: Record<keyof Omit<ImportRow, "stockStatus" | "stockLocation">, string[]> = {
  sku: ["sku", "mkz sku", "mkzsku", "item sku", "variant sku", "product sku"],
  title: ["title", "name", "product name", "product title", "item name", "handle"],
  description: ["description", "body (html)", "body", "product description", "details"],
  category: ["category", "product category", "categories", "type", "product type", "tags"],
  price: ["price", "selling price", "sale price", "retail price", "regular price", "variant price", "amount"],
  costPrice: ["cost", "cost price", "supplier price", "purchase price", "markaz price", "cost per item", "wholesale price"],
  compareAtPrice: ["compare at price", "compare-at price", "market price", "mrp", "old price", "variant compare at price"],
  imageUrl: ["image", "image url", "image src", "images", "image link", "picture", "photo", "thumbnail"],
  variants: ["variant", "variants", "option1 value", "size", "color", "colour"],
};

/** Minimal RFC-4180 CSV parser: quotes, escaped quotes, commas, CRLF. */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let inQuotes = false;
  const clean = text.replace(/^\uFEFF/, "");
  for (let i = 0; i < clean.length; i += 1) {
    const ch = clean[i] ?? "";
    if (inQuotes) {
      if (ch === '"') {
        if (clean[i + 1] === '"') {
          field += '"';
          i += 1;
        } else {
          inQuotes = false;
        }
      } else {
        field += ch;
      }
    } else if (ch === '"') {
      inQuotes = true;
    } else if (ch === ",") {
      row.push(field);
      field = "";
    } else if (ch === "\n" || ch === "\r") {
      if (ch === "\r" && clean[i + 1] === "\n") i += 1;
      row.push(field);
      field = "";
      if (row.some((c) => c.trim() !== "")) rows.push(row);
      row = [];
    } else {
      field += ch;
    }
  }
  row.push(field);
  if (row.some((c) => c.trim() !== "")) rows.push(row);
  return rows;
}

function stripHtml(value: string): string {
  return value
    .replace(/<br\s*\/?>/gi, "\n")
    .replace(/<[^>]+>/g, " ")
    .replace(/&nbsp;/gi, " ")
    .replace(/&amp;/gi, "&")
    .replace(/\s+\n/g, "\n")
    .replace(/[ \t]{2,}/g, " ")
    .trim();
}

function toPrice(value: string | undefined): number | undefined {
  if (!value) return undefined;
  const num = Number(value.replace(/[^0-9.]/g, ""));
  if (!Number.isFinite(num) || num <= 0) return undefined;
  return Math.round(num);
}

function detectStockStatus(record: Record<string, string>): ImportRow["stockStatus"] {
  const joined = Object.entries(record)
    .filter(([k]) => /stock|inventory|status|qty|quantity/i.test(k))
    .map(([, v]) => v.toLowerCase())
    .join(" ");
  if (/out of stock|sold out|outofstock|unavailable/.test(joined)) return "out";
  if (/^\s*0\s*$/.test(joined.trim())) return "out";
  if (/low|limited/.test(joined)) return "low";
  return "in_stock";
}

function detectStockLocation(record: Record<string, string>, title: string): ImportRow["stockLocation"] {
  const joined = `${Object.values(record).join(" ")} ${title}`.toLowerCase();
  if (/\bchina\b|china stock|imported/.test(joined)) return "china";
  if (/\bpakistan\b|pak stock|local stock/.test(joined)) return "pakistan";
  return "unknown";
}

/**
 * Turns parsed CSV rows (first row = headers) into canonical import rows.
 * Rows sharing a SKU (Shopify variant rows) are merged: first row wins for
 * title/price, variant option values are collected.
 */
export function mapCsvToImportRows(table: string[][]): { rows: ImportRow[]; headers: string[] } {
  if (table.length < 2) return { rows: [], headers: table[0] ?? [] };
  const headers = (table[0] ?? []).map((h) => h.trim());
  const normalized = headers.map((h) => h.toLowerCase().replace(/\s+/g, " "));
  const columnFor = (key: keyof typeof ALIASES): number => {
    const aliases = ALIASES[key];
    return normalized.findIndex((h) => aliases.includes(h));
  };
  const idx = {
    sku: columnFor("sku"),
    title: columnFor("title"),
    description: columnFor("description"),
    category: columnFor("category"),
    price: columnFor("price"),
    costPrice: columnFor("costPrice"),
    compareAtPrice: columnFor("compareAtPrice"),
    imageUrl: columnFor("imageUrl"),
    variants: columnFor("variants"),
  };

  const bySku = new Map<string, ImportRow>();
  const rows: ImportRow[] = [];
  for (const cells of table.slice(1)) {
    const get = (i: number) => (i >= 0 ? (cells[i] ?? "").trim() : "");
    const record: Record<string, string> = {};
    headers.forEach((h, i) => {
      record[h] = cells[i] ?? "";
    });
    const title = get(idx.title);
    if (!title) continue;
    const sku = get(idx.sku) || undefined;
    const variantValue = get(idx.variants);
    const imageRaw = get(idx.imageUrl);
    const imageUrl = imageRaw ? (imageRaw.split(/[\s,;|]+/).find((p) => /^https?:\/\//i.test(p)) ?? undefined) : undefined;
    const mapped: ImportRow = {
      sku,
      title,
      description: idx.description >= 0 ? stripHtml(get(idx.description)) || undefined : undefined,
      category: get(idx.category).split(",")[0]?.trim() || undefined,
      price: toPrice(get(idx.price)),
      costPrice: toPrice(get(idx.costPrice)),
      compareAtPrice: toPrice(get(idx.compareAtPrice)),
      imageUrl,
      stockStatus: detectStockStatus(record),
      stockLocation: detectStockLocation(record, title),
      variants: variantValue || undefined,
    };
    if (sku && bySku.has(sku.toLowerCase())) {
      const prior = bySku.get(sku.toLowerCase());
      if (prior) {
        const extra = [mapped.variants, mapped.title !== prior.title ? undefined : undefined]
          .filter(Boolean)
          .join(" / ");
        prior.variants = [prior.variants, extra].filter(Boolean).join(" · ") || undefined;
        prior.price = prior.price ?? mapped.price;
        prior.imageUrl = prior.imageUrl ?? mapped.imageUrl;
      }
      continue;
    }
    if (sku) bySku.set(sku.toLowerCase(), mapped);
    rows.push(mapped);
  }
  return { rows, headers };
}

export const SAMPLE_CSV = [
  "SKU,Title,Category,Cost Price,Price,Compare At Price,Image URL,Stock,Description",
  "MKZ-1001,Example Product,Beauty & Skincare,900,1499,1999,https://example.com/product.jpg,In Stock,Apna Markaz product yahan likhein",
].join("\n");
