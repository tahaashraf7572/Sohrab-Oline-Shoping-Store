# Sohrab Markaz Store — Code Export

Ye zip aap ke **Sohrab Markaz Store** ka poora code hai, taake aap khud deploy kar saken.
Is mein do folders hain:

## 1. `standalone/` — Deploy ke liye ready version (recommended)

Wohi store, lekin Muse/Hatch ke andar wale system se azaad likha gaya hai taake
ye kahin bhi chal sake:

- Sirf **Node.js 18+** chahiye. Koi npm package, koi build step, koi database
  server nahi — `node server.js` aur store live.
- Data ek JSON file (`data/db.json`) mein save hota hai.
- Features bilkul wohi jo Muse wale store mein thay:
  - Markaz **CSV import** (Shopify CSV / WooCommerce CSV / Markaz export) —
    column names khud pehchane jate hain, preview ke baad import, **SKU par
    dedupe**: dobara import karne se product update hota hai, duplicate nahi banta.
  - Storefront: search, category filter, product cards, cart.
  - **Cash on Delivery** checkout — delivery **Rs 250**, **Rs 5,000+** par free
    (Manage se change ho sakta hai).
  - Manage panel: import, product add/edit/delete, orders ki list SKU ke sath
    (taake wahi order Markaz app mein place ho), order status, delivery settings.
  - Style (aap ki nayi hidayat par): **saaf white background** wala modern
    minimal storefront — simple announcement bar, search/account/cart wala
    saaf header, bari hero image, saaf product grid cards, alag **product
    page** (variant + quantity + Add to cart / Buy it now), **cart drawer**
    (free-delivery progress ke sath) aur do-column saaf **checkout**.
    Branding Sohrab ki apni hai (black and white, Assistant font —
    Shopify Dawn jaisa saaf style) — kisi aur brand ka naam ya logo copy nahi kiya gaya.
    Pehle wala Midnight Navy design original source mein mehfooz hai.
- Shuru karna aur deploy karna: `standalone/README.md` dekhein.

## 2. `hatch-space-original/` — Muse wala original source

Jo store Muse ke andar bana tha, us ka original TypeScript/React source
(client, server actions, Drizzle schema + migrations) bilkul waisa hi shamil hai,
sirf `node_modules`, build output aur database file hata kar.

Note: ye original version `@hatch/space-sdk` par chalta hai jo sirf Muse ke
andar milta hai, is liye bahir deploy karne ke liye `standalone/` wala version
banaya gaya hai. Original sirf reference ke liye hai taake aap dono ka code
compare kar saken.

## Workflow yaad-dihani

1. Markaz app mein product **favourite** karein.
2. **Export to My Store** se **CSV** file download karein (.xlsx importer nahi
   parhta — CSV chunein).
3. Store ke **Manage** tab mein file upload karein, preview dekhein, import karein.
4. Customer COD order kare to order Manage mein SKU ke sath aayega — wahi order
   Markaz app mein place kar dein aur status update kar dein.
