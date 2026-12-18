# Data Plan

## Context provenance
- `Markaz import wala store yahin bana do` (verbatim build request; the store is built here in Muse, no hosting/domain/Shopify/WooCommerce)
- `agir ma markiz app ma product ko faveret karo or wo mari website set ho jay for sell ka lia` (verbatim build request; workflow = favourite in Markaz app -> Export to My Store file -> import here -> products live for sale)
- Prior assistant explanation accepted by the user: Markaz has no automatic API/feed; favourites are exported via 'Export to My Store' as Shopify CSV / WooCommerce CSV / Excel, products carry an MKZ SKU, and orders placed on the store are re-placed by the owner in the Markaz app using that SKU. The importer is therefore file-based and flexible about column names.
- Sohrab theme is Midnight Navy & Champagne Gold, Playfair Display headings, Manrope body (from ~/memory/topics/sohrab.md, subagent completion reports 2026-12-18); user rejected a green theme.
- User has no Shopify store and chose Markaz only; Markaz account created 2026-12-18 (from ~/memory/topics/sohrab.md).
- Prior store facts carried over as editable defaults: PKR pricing, Cash on Delivery, Rs 250 delivery, free delivery on orders of Rs 5,000+ (from ~/memory/topics/sohrab.md catalog completion report).
- Categories the user specified: Fashion & Apparel, Beauty & Skincare, Mobile & Tech Accessories, Home/Kitchen & Gadgets, Health/Fitness & Baby Care (from ~/memory/topics/sohrab.md) — used as the category list for manual add and import mapping fallback.

## Tested sources
### User-imported Markaz export file (primary data source)
**Used by**: importProducts action
**Test command**: No file exists yet — the user has not yet exported from Markaz; the importer is built to accept the real file at runtime (CSV parsed as text, Excel .xlsx parsed client-side with the SheetJS `xlsx` package into row objects, then sent to the server action).
**Sample output**: n/a — rows arrive only when the user uploads their own export.
**Processing**: Header names are matched case-insensitively against known aliases (title/name/product, sku/MKZ SKU, selling price/price, cost/supplier price, compare/market price, image/image URL, category, description, stock/status, variant). Rows are deduplicated by SKU: an existing SKU is updated, a new one inserted. A preview of parsed rows is shown before the user confirms the import. Products start empty — no seed/demo rows.

### Product images inside the imported file
**Used by**: importProducts action (server-side fetch -> ctx.blobs)
**Test command**: Cannot be tested before the user supplies a real export; the import action fetches each product's first image URL with an abort signal, stores the bytes as an owned blob, and keeps only the blob key. On any fetch failure the product is saved with a null image and renders a clean imageless state.
**Processing**: Remote image URLs are never rendered directly; only owned blob copies are displayed. The original URL is kept on the row for reference only.

## Long-term data behavior
- **Refresh policy**: No automatic refresh — Markaz exports are same-day snapshots; re-importing a fresh export updates prices/stock by SKU. No cron schedule.
- **Growth**: Products grow only through user imports or manual adds; orders grow through customer checkout submissions.
- **Ordering**: Products newest first; orders newest first.
- **Time semantics**: created_at stored as instants, rendered viewer-local.

## Rejected approaches
- **Tried**: Live Markaz API/feed sync on favourite
  **Why rejected**: Markaz offers no public automatic API/feed (established in the parent conversation); file export/import is the real mechanism.
- **Tried**: Seeding the previous 37-product catalog
  **Why rejected**: This store's catalog must come from the user's own Markaz favourites export; seeding old rows would misrepresent what they favourited. Store starts empty with import guidance.
