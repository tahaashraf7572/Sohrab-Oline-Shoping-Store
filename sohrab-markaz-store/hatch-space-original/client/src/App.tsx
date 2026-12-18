import { useMemo, useRef, useState } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { SafeAreaTopScrim } from "@hatch/space-sdk/client";
import { actionFields } from "@hatch/space-sdk/fields" with { type: "macro" };
import type { Actions } from "../../server/src/actions";
import { api, type ApiResponse } from "./api";
import { mapCsvToImportRows, parseCsv, SAMPLE_CSV, type ImportRow } from "./csv";

const FIELDS = actionFields<typeof Actions>();

type StoreData = ApiResponse<typeof api, "getStoreData">;
type Product = StoreData["products"][number];
type Order = ApiResponse<typeof api, "listOrders">["orders"][number];

const CATEGORIES = [
  "Fashion & Apparel",
  "Beauty & Skincare",
  "Mobile & Tech Accessories",
  "Home, Kitchen & Gadgets",
  "Health, Fitness & Baby Care",
  "General",
];

const rs = (n: number) => `Rs ${n.toLocaleString("en-US")}`;

function offPercent(p: Product): number | null {
  if (p.compareAtPrice && p.compareAtPrice > p.price) {
    return Math.round(((p.compareAtPrice - p.price) / p.compareAtPrice) * 100);
  }
  return null;
}

/* ---------- small inline icons (stroke style) ---------- */
function Icon({ d, className }: { d: string; className?: string }) {
  return (
    <svg viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" strokeLinecap="round" strokeLinejoin="round" className={className ?? "h-5 w-5"} aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
const CartIcon = ({ className }: { className?: string }) => (
  <Icon className={className} d="M3 4h2l2.4 12.2a1.5 1.5 0 0 0 1.5 1.2h8.9a1.5 1.5 0 0 0 1.5-1.2L21 8H6M9 21a1 1 0 1 0 0-2 1 1 0 0 0 0 2Zm9 0a1 1 0 1 0 0-2 1 1 0 0 0 0 2Z" />
);
const UploadIcon = ({ className }: { className?: string }) => (
  <Icon className={className} d="M12 16V4m0 0 4 4m-4-4L8 8M4 16v3a1 1 0 0 0 1 1h14a1 1 0 0 0 1-1v-3" />
);
const SearchIcon = ({ className }: { className?: string }) => (
  <Icon className={className} d="M11 5a6 6 0 1 0 0 12 6 6 0 0 0 0-12Zm10 16-4.3-4.3" />
);

type View = "store" | "manage";

export function App() {
  const [view, setView] = useState<View>("store");
  const [cart, setCart] = useState<Record<number, number>>(() => {
    try {
      const raw = localStorage.getItem("sohrab-cart");
      return raw ? (JSON.parse(raw) as Record<number, number>) : {};
    } catch {
      return {};
    }
  });
  const [cartOpen, setCartOpen] = useState(false);
  const [selected, setSelected] = useState<Product | null>(null);

  const store = useQuery({ queryKey: ["store"], queryFn: () => api.getStoreData({}) });
  const manage = useQuery({
    queryKey: ["manage"],
    queryFn: () => api.getManageData({}),
    enabled: view === "manage",
    retry: false,
  });
  const products = store.data?.products ?? [];
  const settings = store.data?.settings ?? { deliveryFee: 250, freeAbove: 5000 };
  const cartCount = Object.values(cart).reduce((a, b) => a + b, 0);

  const saveCart = (next: Record<number, number>) => {
    setCart(next);
    try {
      localStorage.setItem("sohrab-cart", JSON.stringify(next));
    } catch {
      /* storage unavailable */
    }
  };
  const addToCart = (id: number) => saveCart({ ...cart, [id]: (cart[id] ?? 0) + 1 });

  return (
    <div className="min-h-screen bg-[var(--bg)] text-[var(--text)]">
      <SafeAreaTopScrim backgroundColor="var(--navy)" />

      {/* Header */}
      <header className="sticky top-0 z-40 bg-[var(--navy)] pt-safe shadow-md">
        <div className="mx-auto flex max-w-6xl items-center gap-3 px-4 py-3">
          <div className="min-w-0 flex-1">
            <p className="font-display text-2xl font-bold leading-none tracking-wide text-[var(--gold-bright)]">Sohrab</p>
            <p className="mt-0.5 text-[11px] font-semibold uppercase tracking-[0.22em] text-[#cdbd93]">Markaz Store · Pakistan</p>
          </div>
          <nav aria-label="Main views" className="flex rounded-full border border-[#33507c] p-1">
            <button
              type="button"
              onClick={() => setView("store")}
              aria-pressed={view === "store"}
              className={`rounded-full px-4 py-1.5 text-sm font-bold ${view === "store" ? "bg-[var(--gold-bright)] text-[#0d1b2e]" : "text-[#d8c491]"}`}
            >
              Store
            </button>
            <button
              type="button"
              onClick={() => setView("manage")}
              aria-pressed={view === "manage"}
              className={`rounded-full px-4 py-1.5 text-sm font-bold ${view === "manage" ? "bg-[var(--gold-bright)] text-[#0d1b2e]" : "text-[#d8c491]"}`}
            >
              Manage
            </button>
          </nav>
          {view === "store" && (
            <button
              type="button"
              onClick={() => setCartOpen(true)}
              aria-label={`Cart kholein, ${cartCount} items`}
              className="relative rounded-full border border-[#33507c] p-2 text-[#e9dcba]"
            >
              <CartIcon />
              {cartCount > 0 && (
                <span className="absolute -right-1 -top-1 flex h-5 min-w-5 items-center justify-center rounded-full bg-[var(--gold-bright)] px-1 text-[11px] font-extrabold text-[#0d1b2e]">
                  {cartCount}
                </span>
              )}
            </button>
          )}
        </div>
      </header>

      {store.isPending && <p className="mx-auto max-w-6xl px-4 py-10 text-[var(--dim)]">Store load ho raha hai…</p>}
      {store.error && (
        <div className="mx-auto max-w-6xl px-4 py-10">
          <p className="font-semibold text-[var(--danger)]">Store load nahi ho saka.</p>
          <button type="button" onClick={() => store.refetch()} className="mt-3 rounded-lg bg-[var(--navy)] px-4 py-2 font-bold text-[var(--on-accent)]">
            Dobara koshish karein
          </button>
        </div>
      )}

      {store.data && view === "store" && (
        <StoreView
          products={products.filter((p) => p.published)}
          settings={settings}
          cart={cart}
          onAdd={addToCart}
          onSelect={setSelected}
          onImportClick={() => setView("manage")}
        />
      )}
      {view === "manage" && manage.isPending && <p className="mx-auto max-w-6xl px-4 py-10 text-[var(--dim)]">Manage data load ho raha hai…</p>}
      {view === "manage" && manage.error && (
        <div className="mx-auto max-w-6xl px-4 py-10">
          <p className="font-display text-2xl font-bold">Ye section sirf store owner ke liye hai</p>
          <p className="mt-2 max-w-md text-[var(--dim)]">Products manage karna, import aur orders dekhna sirf owner account se ho sakta hai. Owner ke tor par sign in karke dobara koshish karein.</p>
        </div>
      )}
      {view === "manage" && manage.data && <ManageView products={manage.data.products} settings={manage.data.settings} />}

      {selected && (
        <ProductSheet
          product={selected}
          settings={settings}
          onClose={() => setSelected(null)}
          onAdd={() => {
            addToCart(selected.id);
            setSelected(null);
            setCartOpen(true);
          }}
        />
      )}
      {cartOpen && (
        <CartDrawer
          products={products}
          cart={cart}
          settings={settings}
          onClose={() => setCartOpen(false)}
          onChangeQty={(id, qty) => {
            const next = { ...cart };
            if (qty <= 0) delete next[id];
            else next[id] = qty;
            saveCart(next);
          }}
          onClear={() => saveCart({})}
        />
      )}
    </div>
  );
}

/* ================= Storefront ================= */

function StoreView({
  products,
  settings,
  cart,
  onAdd,
  onSelect,
  onImportClick,
}: {
  products: Product[];
  settings: { deliveryFee: number; freeAbove: number };
  cart: Record<number, number>;
  onAdd: (id: number) => void;
  onSelect: (p: Product) => void;
  onImportClick: () => void;
}) {
  const [query, setQuery] = useState("");
  const [category, setCategory] = useState<string>("Sab");
  const categories = useMemo(() => ["Sab", ...new Set(products.map((p) => p.category))], [products]);
  const visible = products.filter((p) => {
    const matchesCategory = category === "Sab" || p.category === category;
    const q = query.trim().toLowerCase();
    const matchesQuery = !q || p.title.toLowerCase().includes(q) || p.category.toLowerCase().includes(q);
    return matchesCategory && matchesQuery;
  });

  return (
    <main>
      {/* Hero */}
      <section className="bg-[var(--navy)] text-[#f3e9d2]">
        <div className="mx-auto max-w-6xl px-4 pb-10 pt-8">
          <p className="text-xs font-bold uppercase tracking-[0.25em] text-[var(--gold-bright)]">Cash on Delivery · Poore Pakistan Mein Delivery</p>
          <h1 className="font-display mt-3 max-w-2xl text-4xl font-bold leading-tight sm:text-5xl">
            Sohrab — Premium Shopping, Pakistan Bhar Mein
          </h1>
          <p className="mt-3 max-w-xl text-base text-[#d9d2bd]">
            Fashion, beauty, tech aur home essentials — quality products, munasib prices aur Cash on Delivery ke sath.
          </p>
          <div className="mt-6 flex flex-wrap gap-3">
            <a href="#products" className="rounded-full bg-[var(--gold-bright)] px-6 py-3 font-extrabold text-[#0d1b2e]">
              Abhi Order Karein
            </a>
            <button type="button" onClick={onImportClick} className="rounded-full border border-[#4a6a99] px-6 py-3 font-bold text-[#e9dcba]">
              Markaz se Import Karein
            </button>
          </div>
          <div className="mt-8 grid grid-cols-1 gap-3 text-sm sm:grid-cols-3">
            <div className="rounded-xl border border-[#2c4568] bg-[var(--navy-soft)] px-4 py-3">
              <p className="font-bold text-[var(--gold-bright)]">Cash on Delivery</p>
              <p className="text-[#c9cfdb]">Payment sirf jab product aap ke hath mein ho.</p>
            </div>
            <div className="rounded-xl border border-[#2c4568] bg-[var(--navy-soft)] px-4 py-3">
              <p className="font-bold text-[var(--gold-bright)]">Delivery {rs(settings.deliveryFee)}</p>
              <p className="text-[#c9cfdb]">{rs(settings.freeAbove)}+ ke order par delivery bilkul free.</p>
            </div>
            <div className="rounded-xl border border-[#2c4568] bg-[var(--navy-soft)] px-4 py-3">
              <p className="font-bold text-[var(--gold-bright)]">Markaz Verified Sellers</p>
              <p className="text-[#c9cfdb]">Har product Markaz ke trusted suppliers se aata hai.</p>
            </div>
          </div>
        </div>
      </section>

      <section id="products" className="mx-auto max-w-6xl scroll-mt-24 px-4 py-8">
        <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
          <h2 className="font-display text-3xl font-bold">Products</h2>
          <label className="relative flex-1 sm:max-w-sm sm:ml-auto">
            <span className="sr-only">Product search karein</span>
            <SearchIcon className="pointer-events-none absolute left-3 top-1/2 h-5 w-5 -translate-y-1/2 text-[var(--dim)]" />
            <input
              type="search"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              placeholder="Search karein — serum, abaya, earbuds…"
              className="w-full rounded-full border border-[var(--border)] bg-[var(--surface)] py-2.5 pl-10 pr-4 text-base outline-none focus:border-[var(--gold)]"
            />
          </label>
        </div>

        <div className="mt-4 flex flex-wrap gap-2" role="group" aria-label="Category filter">
          {categories.map((c) => (
            <button
              key={c}
              type="button"
              onClick={() => setCategory(c)}
              aria-pressed={category === c}
              className={`rounded-full border px-4 py-1.5 text-sm font-bold ${
                category === c
                  ? "border-[var(--navy)] bg-[var(--navy)] text-[var(--on-accent)]"
                  : "border-[var(--border)] bg-[var(--surface)] text-[var(--text)]"
              }`}
            >
              {c}
            </button>
          ))}
        </div>

        {products.length === 0 && (
          <div className="mt-10 rounded-2xl border border-dashed border-[var(--gold)] bg-[var(--surface)] px-6 py-10 text-center">
            <p className="font-display text-2xl font-bold">Abhi koi product live nahi hai</p>
            <p className="mx-auto mt-2 max-w-md text-[var(--dim)]">
              Markaz app mein products favourite karein, <strong>Export to My Store</strong> se CSV file download karein, aur yahan import kar dein — products foran store par live ho jayenge.
            </p>
            <button type="button" onClick={onImportClick} className="mt-5 rounded-full bg-[var(--navy)] px-6 py-3 font-extrabold text-[var(--on-accent)]">
              Pehla Import Karein
            </button>
          </div>
        )}

        {products.length > 0 && visible.length === 0 && (
          <p className="mt-10 text-center text-[var(--dim)]">Is search ya category mein koi product nahi mila.</p>
        )}

        <div className="mt-6 grid grid-cols-2 gap-4 pb-10 md:grid-cols-3 xl:grid-cols-4">
          {visible.map((p) => (
            <ProductCard key={p.id} product={p} inCart={cart[p.id] ?? 0} onAdd={() => onAdd(p.id)} onSelect={() => onSelect(p)} />
          ))}
        </div>
      </section>
    </main>
  );
}

function ProductCard({ product: p, inCart, onAdd, onSelect }: { product: Product; inCart: number; onAdd: () => void; onSelect: () => void }) {
  const off = offPercent(p);
  const out = p.stockStatus === "out";
  return (
    <article className="flex flex-col overflow-hidden rounded-2xl border border-[var(--border)] bg-[var(--surface)] shadow-sm">
      <button type="button" onClick={onSelect} className="relative block text-left" aria-label={`${p.title} ki tafseel dekhein`}>
        <div className="relative aspect-[4/3] w-full bg-[var(--surface-alt)]">
          {p.imageUrl ? (
            <img src={p.imageUrl} alt={p.title} className="h-full w-full object-cover" loading="lazy" />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <span className="font-display text-5xl font-bold text-[var(--gold)]">{p.title.charAt(0)}</span>
            </div>
          )}
          {off && (
            <span className="absolute left-2 top-2 rounded-full bg-[var(--gold-bright)] px-2 py-0.5 text-xs font-extrabold text-[#0d1b2e]">{off}% OFF</span>
          )}
          {p.stockLocation === "china" && (
            <span className="absolute right-2 top-2 rounded-full bg-[#7a2d1d] px-2 py-0.5 text-[11px] font-bold text-white">China Stock · 10–17 din</span>
          )}
          {out && (
            <span className="absolute inset-x-0 bottom-0 bg-[#0d1b2ecc] py-1.5 text-center text-sm font-bold text-white">Out of Stock</span>
          )}
        </div>
      </button>
      <div className="flex flex-1 flex-col px-3.5 pb-3.5 pt-3">
        <p className="text-[11px] font-bold uppercase tracking-wider text-[var(--gold)]">{p.category}</p>
        <button type="button" onClick={onSelect} className="mt-1 text-left">
          <h3 className="line-clamp-2 font-semibold leading-snug">{p.title}</h3>
        </button>
        <div className="mt-2 flex items-baseline gap-2">
          <span className="font-display text-xl font-bold">{rs(p.price)}</span>
          {p.compareAtPrice && p.compareAtPrice > p.price && (
            <span className="text-sm text-[var(--dim)] line-through">{rs(p.compareAtPrice)}</span>
          )}
        </div>
        {p.stockStatus === "low" && !out && <p className="mt-1 text-xs font-bold text-[#a3541f]">Sirf chand pieces baqi</p>}
        <button
          type="button"
          disabled={out}
          onClick={onAdd}
          className="mt-3 rounded-full bg-[var(--navy)] py-2.5 text-sm font-extrabold text-[var(--on-accent)] disabled:opacity-40"
        >
          {out ? "Out of Stock" : inCart > 0 ? `Cart Mein Add Karein (${inCart})` : "Cart Mein Add Karein"}
        </button>
      </div>
    </article>
  );
}

function ProductSheet({ product: p, settings, onClose, onAdd }: { product: Product; settings: { deliveryFee: number; freeAbove: number }; onClose: () => void; onAdd: () => void }) {
  const off = offPercent(p);
  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" role="dialog" aria-modal="true" aria-label={p.title}>
      <div className="max-h-[92vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--surface)] pb-safe sm:rounded-3xl">
        <div className="relative aspect-[4/3] w-full bg-[var(--surface-alt)]">
          {p.imageUrl ? (
            <img src={p.imageUrl} alt={p.title} className="h-full w-full object-cover" />
          ) : (
            <div className="flex h-full w-full items-center justify-center">
              <span className="font-display text-7xl font-bold text-[var(--gold)]">{p.title.charAt(0)}</span>
            </div>
          )}
          <button type="button" onClick={onClose} aria-label="Band karein" className="absolute right-3 top-3 rounded-full bg-[#0d1b2e] px-3 py-1.5 font-bold text-white">
            ✕
          </button>
        </div>
        <div className="px-5 py-5">
          <p className="text-xs font-bold uppercase tracking-wider text-[var(--gold)]">{p.category}</p>
          <h3 className="font-display mt-1 text-2xl font-bold leading-snug">{p.title}</h3>
          <div className="mt-3 flex flex-wrap items-baseline gap-2">
            <span className="font-display text-3xl font-bold">{rs(p.price)}</span>
            {p.compareAtPrice && p.compareAtPrice > p.price && (
              <>
                <span className="text-lg text-[var(--dim)] line-through">{rs(p.compareAtPrice)}</span>
                {off && <span className="rounded-full bg-[var(--gold-bright)] px-2 py-0.5 text-xs font-extrabold text-[#0d1b2e]">{off}% OFF</span>}
              </>
            )}
          </div>
          <p className="mt-2 text-sm text-[var(--dim)]">
            Delivery {rs(settings.deliveryFee)} · {rs(settings.freeAbove)}+ par free · Cash on Delivery
            {p.stockLocation === "china" ? " · China stock — delivery 10–17 din" : p.stockLocation === "pakistan" ? " · Pakistan stock — tez delivery" : ""}
          </p>
          {p.variants && <p className="mt-2 text-sm"><span className="font-bold">Variants:</span> {p.variants}</p>}
          {p.description && <p className="mt-4 whitespace-pre-line leading-relaxed text-[var(--text)]">{p.description}</p>}
          <button
            type="button"
            disabled={p.stockStatus === "out"}
            onClick={onAdd}
            className="mt-6 w-full rounded-full bg-[var(--navy)] py-3.5 font-extrabold text-[var(--on-accent)] disabled:opacity-40"
          >
            {p.stockStatus === "out" ? "Out of Stock" : "Cart Mein Add Karein"}
          </button>
        </div>
      </div>
    </div>
  );
}

/* ================= Cart + COD checkout ================= */

function CartDrawer({
  products,
  cart,
  settings,
  onClose,
  onChangeQty,
  onClear,
}: {
  products: Product[];
  cart: Record<number, number>;
  settings: { deliveryFee: number; freeAbove: number };
  onClose: () => void;
  onChangeQty: (id: number, qty: number) => void;
  onClear: () => void;
}) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ customerName: "", phone: "", city: "", address: "", notes: "" });
  const [formError, setFormError] = useState("");
  const [placed, setPlaced] = useState<{ orderId: number; total: number } | null>(null);

  const lines = Object.entries(cart)
    .map(([id, qty]) => ({ product: products.find((p) => p.id === Number(id)), qty }))
    .filter((l): l is { product: Product; qty: number } => Boolean(l.product));
  const subtotal = lines.reduce((sum, l) => sum + l.product.price * l.qty, 0);
  const deliveryFee = lines.length === 0 || subtotal >= settings.freeAbove ? 0 : settings.deliveryFee;
  const total = subtotal + deliveryFee;

  const place = useMutation({
    mutationFn: async () =>
      await api.placeOrder({
        ...form,
        items: lines.map((l) => ({ productId: l.product.id, qty: l.qty })),
      }),
    onSuccess: (result) => {
      setPlaced({ orderId: result.orderId, total: result.total });
      onClear();
      queryClient.invalidateQueries({ queryKey: ["orders"] });
    },
    onError: (error) => setFormError(error instanceof Error ? error.message : "Order place nahi ho saka. Dobara koshish karein."),
  });

  const submit = () => {
    if (form.customerName.trim().length < 2) return setFormError("Apna poora naam likhein.");
    if (form.phone.trim().length < 7) return setFormError("Sahi mobile number likhein.");
    if (form.city.trim().length < 2) return setFormError("Sheher (city) likhein.");
    if (form.address.trim().length < 8) return setFormError("Poora address likhein taake delivery ho sake.");
    setFormError("");
    place.mutate();
  };

  const inputCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--surface)] px-3.5 py-2.5 text-base outline-none focus:border-[var(--gold)]";

  return (
    <div className="fixed inset-0 z-50 flex items-end justify-center bg-black/60 sm:items-center" role="dialog" aria-modal="true" aria-label="Cart aur checkout">
      <div className="max-h-[94vh] w-full max-w-lg overflow-y-auto rounded-t-3xl bg-[var(--bg)] px-5 py-5 pb-safe sm:rounded-3xl">
        <div className="flex items-center justify-between">
          <h3 className="font-display text-2xl font-bold">Aap ki Cart</h3>
          <button type="button" onClick={onClose} aria-label="Cart band karein" className="rounded-full bg-[var(--surface-alt)] px-3 py-1.5 font-bold">
            ✕
          </button>
        </div>

        {placed ? (
          <div className="py-8 text-center">
            <p className="font-display text-3xl font-bold text-[var(--gold)]">Order Mil Gaya!</p>
            <p className="mt-3 leading-relaxed">
              Order <strong>#{placed.orderId}</strong> confirm ho gaya hai. Total <strong>{rs(placed.total)}</strong> Cash on Delivery par ada karna hai — payment sirf product milne par.
            </p>
            <button type="button" onClick={onClose} className="mt-6 rounded-full bg-[var(--navy)] px-6 py-3 font-extrabold text-[var(--on-accent)]">
              Shopping Jaari Rakhein
            </button>
          </div>
        ) : lines.length === 0 ? (
          <p className="py-10 text-center text-[var(--dim)]">Cart khaali hai. Pehle koi product add karein.</p>
        ) : (
          <>
            <ul className="mt-4 divide-y divide-[var(--border)]">
              {lines.map(({ product: p, qty }) => (
                <li key={p.id} className="flex items-center gap-3 py-3">
                  <div className="h-14 w-14 shrink-0 overflow-hidden rounded-lg bg-[var(--surface-alt)]">
                    {p.imageUrl ? (
                      <img src={p.imageUrl} alt="" className="h-full w-full object-cover" />
                    ) : (
                      <div className="flex h-full w-full items-center justify-center font-display text-xl font-bold text-[var(--gold)]">{p.title.charAt(0)}</div>
                    )}
                  </div>
                  <div className="min-w-0 flex-1">
                    <p className="truncate font-semibold">{p.title}</p>
                    <p className="text-sm text-[var(--dim)]">{rs(p.price)} · SKU {p.sku}</p>
                  </div>
                  <div className="flex items-center gap-2">
                    <button type="button" aria-label={`${p.title} ki quantity kam karein`} onClick={() => onChangeQty(p.id, qty - 1)} className="h-9 w-9 rounded-full border border-[var(--border)] font-bold">−</button>
                    <span className="w-6 text-center font-bold" aria-label="Quantity">{qty}</span>
                    <button type="button" aria-label={`${p.title} ki quantity barhayein`} onClick={() => onChangeQty(p.id, qty + 1)} className="h-9 w-9 rounded-full border border-[var(--border)] font-bold">+</button>
                  </div>
                  <span className="w-20 text-right font-bold">{rs(p.price * qty)}</span>
                </li>
              ))}
            </ul>

            <dl className="mt-4 space-y-1.5 rounded-2xl bg-[var(--surface)] p-4 text-[15px]">
              <div className="flex justify-between"><dt className="text-[var(--dim)]">Subtotal</dt><dd className="font-semibold">{rs(subtotal)}</dd></div>
              <div className="flex justify-between">
                <dt className="text-[var(--dim)]">Delivery</dt>
                <dd className="font-semibold">{deliveryFee === 0 ? "FREE" : rs(deliveryFee)}</dd>
              </div>
              {deliveryFee > 0 && (
                <p className="text-xs text-[var(--dim)]">Sirf {rs(settings.freeAbove - subtotal)} aur add karein — delivery free ho jayegi.</p>
              )}
              <div className="flex justify-between border-t border-[var(--border)] pt-2 text-lg"><dt className="font-bold">Total (COD)</dt><dd className="font-display font-bold">{rs(total)}</dd></div>
            </dl>

            <h4 className="mt-6 font-display text-xl font-bold">Delivery Details</h4>
            <div className="mt-3 space-y-3">
              <div>
                <label htmlFor="co-name" className="mb-1 block text-sm font-bold">Poora Naam</label>
                <input id="co-name" {...FIELDS.placeOrder.customerName} className={inputCls} value={form.customerName} onChange={(e) => setForm({ ...form, customerName: e.target.value })} placeholder="Maslan: Ali Raza" />
              </div>
              <div>
                <label htmlFor="co-phone" className="mb-1 block text-sm font-bold">Mobile Number (WhatsApp)</label>
                <input id="co-phone" {...FIELDS.placeOrder.phone} className={inputCls} value={form.phone} onChange={(e) => setForm({ ...form, phone: e.target.value })} placeholder="03xx-xxxxxxx" inputMode="tel" />
              </div>
              <div>
                <label htmlFor="co-city" className="mb-1 block text-sm font-bold">Sheher (City)</label>
                <input id="co-city" {...FIELDS.placeOrder.city} className={inputCls} value={form.city} onChange={(e) => setForm({ ...form, city: e.target.value })} placeholder="Maslan: Lahore" />
              </div>
              <div>
                <label htmlFor="co-address" className="mb-1 block text-sm font-bold">Poora Address</label>
                <textarea id="co-address" {...FIELDS.placeOrder.address} className={inputCls} rows={3} value={form.address} onChange={(e) => setForm({ ...form, address: e.target.value })} placeholder="Makan no, gali, area, landmark" />
              </div>
              <div>
                <label htmlFor="co-notes" className="mb-1 block text-sm font-bold">Note (optional)</label>
                <input id="co-notes" {...FIELDS.placeOrder.notes} className={inputCls} value={form.notes} onChange={(e) => setForm({ ...form, notes: e.target.value })} placeholder="Size, color ya koi khas baat" />
              </div>
            </div>
            {formError && <p role="alert" className="mt-3 font-semibold text-[var(--danger)]">{formError}</p>}
            <button type="button" onClick={submit} disabled={place.isPending} className="mt-5 w-full rounded-full bg-[var(--navy)] py-3.5 font-extrabold text-[var(--on-accent)] disabled:opacity-50">
              {place.isPending ? "Order ja raha hai…" : `Order Confirm Karein — ${rs(total)} COD`}
            </button>
          </>
        )}
      </div>
    </div>
  );
}

/* ================= Manage ================= */

function ManageView({ products, settings }: { products: Product[]; settings: { deliveryFee: number; freeAbove: number } }) {
  return (
    <main className="mx-auto max-w-6xl px-4 py-8">
      <ImportSection />
      <ProductsAdmin products={products} />
      <OrdersAdmin />
      <SettingsAdmin settings={settings} />
    </main>
  );
}

function SectionTitle({ children, sub }: { children: string; sub?: string }) {
  return (
    <div className="mt-12 first:mt-0">
      <h2 className="font-display text-3xl font-bold">{children}</h2>
      {sub && <p className="mt-1 text-[var(--dim)]">{sub}</p>}
      <div className="mt-3 h-0.5 w-16 bg-[var(--gold-bright)]" />
    </div>
  );
}

function ImportSection() {
  const queryClient = useQueryClient();
  const fileRef = useRef<HTMLInputElement>(null);
  const [preview, setPreview] = useState<{ rows: ImportRow[]; headers: string[]; fileName: string } | null>(null);
  const [parseError, setParseError] = useState("");
  const [margin, setMargin] = useState("40");
  const [result, setResult] = useState<{ inserted: number; updated: number; skipped: number; notes: string[] } | null>(null);
  const [pasteText, setPasteText] = useState("");
  const [showPaste, setShowPaste] = useState(false);

  const marginNum = Number(margin);
  const effectivePrice = (r: ImportRow) =>
    r.price ?? (r.costPrice ? Math.round(r.costPrice * (1 + (Number.isFinite(marginNum) ? marginNum : 0) / 100)) : undefined);

  const handleText = (text: string, name: string) => {
    setResult(null);
    try {
      const table = parseCsv(text);
      const { rows, headers } = mapCsvToImportRows(table);
      if (rows.length === 0) {
        setParseError("File mein koi product row nahi mili. Check karein ke pehli row column headers hon (Title, SKU, Price waghera).");
        setPreview(null);
        return;
      }
      setParseError("");
      setPreview({ rows, headers, fileName: name });
    } catch {
      setParseError("File parhi nahi ja saki. CSV format use karein (Shopify CSV ya WooCommerce CSV export).");
    }
  };

  const importMutation = useMutation({
    mutationFn: async () =>
      await api.importProducts({
        rows: preview?.rows ?? [],
        marginPercent: Number.isFinite(marginNum) && marginNum > 0 ? marginNum : undefined,
      }),
    onSuccess: (res) => {
      setResult(res);
      setPreview(null);
      queryClient.invalidateQueries({ queryKey: ["store"] });
      queryClient.invalidateQueries({ queryKey: ["manage"] });
    },
    onError: (error) => setParseError(error instanceof Error ? error.message : "Import fail ho gaya. Dobara koshish karein."),
  });

  const downloadSample = () => {
    const blob = new Blob([SAMPLE_CSV], { type: "text/csv" });
    const url = URL.createObjectURL(blob);
    const a = document.createElement("a");
    a.href = url;
    a.download = "sohrab-import-sample.csv";
    a.click();
    URL.revokeObjectURL(url);
  };

  return (
    <section aria-label="Markaz import">
      <SectionTitle sub="Favourite → Export → Import. Products SKU ke sath store par live ho jate hain.">Markaz se Import</SectionTitle>

      <ol className="mt-5 grid gap-3 sm:grid-cols-3">
        {[
          ["1 · Favourite karein", "Markaz app mein jin products ko bechna hai, un par heart daba kar favourite karein — yahi aap ki export list hai."],
          ["2 · Export karein", "Markaz mein Export to My Store kholein aur Shopify CSV ya WooCommerce CSV file download karein."],
          ["3 · Yahan import karein", "Wahi file neeche upload karein. Preview check karke confirm karein — products foran live."],
        ].map(([title, body]) => (
          <li key={title} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <p className="font-display text-lg font-bold">{title}</p>
            <p className="mt-1 text-sm leading-relaxed text-[var(--dim)]">{body}</p>
          </li>
        ))}
      </ol>
      <p className="mt-3 text-sm text-[var(--dim)]">
        Note: Excel (.xlsx) file hai to Markaz se CSV format mein dobara export karein — yeh importer CSV parhta hai. Price ya stock refresh karne ke liye nayi export file dobara import karein; SKU match honay par wahi product update ho jata hai.
      </p>

      <div className="mt-5 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div className="flex flex-wrap items-end gap-4">
          <div>
            <label htmlFor="margin" className="mb-1 block text-sm font-bold">Profit margin % (jin rows mein sirf cost hai)</label>
            <input
              id="margin"
              {...FIELDS.importProducts.marginPercent}
              value={margin}
              onChange={(e) => setMargin(e.target.value)}
              className="w-32 rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2"
            />
          </div>
          <button type="button" onClick={() => fileRef.current?.click()} className="flex items-center gap-2 rounded-full bg-[var(--navy)] px-5 py-2.5 font-extrabold text-[var(--on-accent)]">
            <UploadIcon className="h-5 w-5" /> Export File Chunein (.csv)
          </button>
          <input
            ref={fileRef}
            type="file"
            accept=".csv,.txt,.tsv,text/csv"
            className="hidden"
            aria-label="Markaz export CSV file"
            onChange={(e) => {
              const file = e.target.files?.[0];
              if (file) file.text().then((text) => handleText(text, file.name));
              e.target.value = "";
            }}
          />
          <button type="button" onClick={() => setShowPaste((s) => !s)} className="rounded-full border border-[var(--border)] px-5 py-2.5 font-bold">
            CSV Paste Karein
          </button>
          <button type="button" onClick={downloadSample} className="rounded-full border border-[var(--border)] px-5 py-2.5 font-bold">
            Sample CSV Dekhein
          </button>
        </div>

        {showPaste && (
          <div className="mt-4">
            <label htmlFor="paste-csv" className="mb-1 block text-sm font-bold">CSV content yahan paste karein</label>
            <textarea id="paste-csv" rows={6} value={pasteText} onChange={(e) => setPasteText(e.target.value)} className="w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-mono text-xs" placeholder="SKU,Title,Price,..." />
            <button
              type="button"
              disabled={!pasteText.trim()}
              onClick={() => handleText(pasteText, "Pasted CSV")}
              className="mt-2 rounded-full bg-[var(--navy)] px-5 py-2 font-bold text-[var(--on-accent)] disabled:opacity-40"
            >
              Preview Banayein
            </button>
          </div>
        )}

        {parseError && <p role="alert" className="mt-4 font-semibold text-[var(--danger)]">{parseError}</p>}

        {preview && (
          <div className="mt-5">
            <p className="font-bold">
              {preview.fileName}: {preview.rows.length} products mile.{" "}
              <span className="font-normal text-[var(--dim)]">
                {preview.rows.filter((r) => effectivePrice(r) !== undefined).length} ke pas price hai,{" "}
                {preview.rows.filter((r) => effectivePrice(r) === undefined).length} bina price ke skip honge.
              </span>
            </p>
            <div className="mt-3 overflow-x-auto rounded-xl border border-[var(--border)]">
              <table className="w-full min-w-[560px] text-left text-sm">
                <thead className="bg-[var(--surface-alt)]">
                  <tr>
                    <th className="px-3 py-2">Product</th>
                    <th className="px-3 py-2">SKU</th>
                    <th className="px-3 py-2">Cost</th>
                    <th className="px-3 py-2">Selling Price</th>
                    <th className="px-3 py-2">Category</th>
                  </tr>
                </thead>
                <tbody>
                  {preview.rows.slice(0, 8).map((r, i) => (
                    <tr key={`${r.sku ?? "row"}-${i}`} className="border-t border-[var(--border)]">
                      <td className="max-w-[220px] truncate px-3 py-2 font-medium">{r.title}</td>
                      <td className="px-3 py-2">{r.sku ?? "—"}</td>
                      <td className="px-3 py-2">{r.costPrice ? rs(r.costPrice) : "—"}</td>
                      <td className="px-3 py-2 font-semibold">{effectivePrice(r) ? rs(effectivePrice(r) as number) : "skip"}</td>
                      <td className="px-3 py-2">{r.category ?? "General"}</td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
            {preview.rows.length > 8 && <p className="mt-2 text-sm text-[var(--dim)]">…aur {preview.rows.length - 8} products preview mein nahi dikhaye.</p>}
            <div className="mt-4 flex gap-3">
              <button type="button" disabled={importMutation.isPending} onClick={() => importMutation.mutate()} className="rounded-full bg-[var(--navy)] px-6 py-3 font-extrabold text-[var(--on-accent)] disabled:opacity-50">
                {importMutation.isPending ? "Import ho raha hai…" : `${preview.rows.length} Products Import Karein`}
              </button>
              <button type="button" onClick={() => setPreview(null)} className="rounded-full border border-[var(--border)] px-5 py-3 font-bold">
                Cancel
              </button>
            </div>
          </div>
        )}

        {result && (
          <div role="status" className="mt-5 rounded-xl border border-[var(--gold)] bg-[var(--surface-alt)] p-4">
            <p className="font-bold">Import mukammal: {result.inserted} naye products live, {result.updated} update hue{result.skipped > 0 ? `, ${result.skipped} skip hue` : ""}.</p>
            {result.notes.length > 0 && (
              <ul className="mt-2 list-disc space-y-1 pl-5 text-sm text-[var(--dim)]">
                {result.notes.map((n, i) => (
                  <li key={i}>{n}</li>
                ))}
              </ul>
            )}
          </div>
        )}
      </div>
    </section>
  );
}

function ProductsAdmin({ products }: { products: Product[] }) {
  const queryClient = useQueryClient();
  const [editingId, setEditingId] = useState<number | null>(null);
  const [confirmDeleteId, setConfirmDeleteId] = useState<number | null>(null);
  const [notice, setNotice] = useState("");

  const invalidate = () => { queryClient.invalidateQueries({ queryKey: ["store"] }); queryClient.invalidateQueries({ queryKey: ["manage"] }); };
  const del = useMutation({
    mutationFn: async (id: number) => await api.deleteProduct({ id }),
    onSuccess: () => {
      setNotice("Product delete ho gaya.");
      setConfirmDeleteId(null);
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Delete nahi ho saka."),
    onSettled: invalidate,
  });

  return (
    <section aria-label="Products manage">
      <SectionTitle sub={`${products.length} products — ${products.filter((p) => p.published).length} live, ${products.filter((p) => !p.published).length} draft.`}>
        Products Manage Karein
      </SectionTitle>
      {notice && <p role="status" className="mt-3 text-sm font-semibold">{notice}</p>}

      <AddProductForm onDone={(msg) => setNotice(msg)} />

      <ul className="mt-6 space-y-3 pb-2">
        {products.map((p) => {
          const profit = p.costPrice !== null ? p.price - p.costPrice : null;
          return (
            <li key={p.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
              <div className="flex items-start gap-3">
                <div className="h-16 w-16 shrink-0 overflow-hidden rounded-xl bg-[var(--surface-alt)]">
                  {p.imageUrl ? (
                    <img src={p.imageUrl} alt="" className="h-full w-full object-cover" />
                  ) : (
                    <div className="flex h-full w-full items-center justify-center font-display text-2xl font-bold text-[var(--gold)]">{p.title.charAt(0)}</div>
                  )}
                </div>
                <div className="min-w-0 flex-1">
                  <p className="font-semibold leading-snug">{p.title}</p>
                  <p className="mt-0.5 text-sm text-[var(--dim)]">
                    SKU {p.sku} · {p.category} · {p.source === "import" ? "Markaz import" : "Manual"}
                    {p.stockLocation === "china" ? " · China stock" : p.stockLocation === "pakistan" ? " · Pakistan stock" : ""}
                  </p>
                  <p className="mt-1 text-sm">
                    <span className="font-display text-lg font-bold">{rs(p.price)}</span>
                    {p.costPrice !== null && <span className="text-[var(--dim)]"> · Cost {rs(p.costPrice)}</span>}
                    {profit !== null && (
                      <span className={`font-bold ${profit > 0 ? "text-[var(--gold)]" : "text-[var(--danger)]"}`}> · Profit {rs(profit)} (delivery se pehle)</span>
                    )}
                    {p.stockStatus === "out" && <span className="font-bold text-[var(--danger)]"> · Out of stock</span>}
                    {p.stockStatus === "low" && <span className="font-bold text-[#a3541f]"> · Stock kam</span>}
                    {!p.published && <span className="font-bold text-[var(--dim)]"> · Draft (live nahi)</span>}
                  </p>
                </div>
                <div className="flex shrink-0 flex-col gap-2 sm:flex-row">
                  <button type="button" onClick={() => setEditingId(editingId === p.id ? null : p.id)} className="rounded-full border border-[var(--border)] px-4 py-1.5 text-sm font-bold" aria-expanded={editingId === p.id}>
                    Edit
                  </button>
                  {confirmDeleteId === p.id ? (
                    <button type="button" onClick={() => del.mutate(p.id)} disabled={del.isPending} className="rounded-full bg-[var(--danger)] px-4 py-1.5 text-sm font-bold text-white disabled:opacity-50">
                      Confirm Delete?
                    </button>
                  ) : (
                    <button type="button" onClick={() => setConfirmDeleteId(p.id)} className="rounded-full border border-[var(--border)] px-4 py-1.5 text-sm font-bold text-[var(--danger)]">
                      Delete
                    </button>
                  )}
                </div>
              </div>
              {editingId === p.id && <EditProductForm product={p} onDone={() => setEditingId(null)} />}
            </li>
          );
        })}
        {products.length === 0 && <li className="py-6 text-center text-[var(--dim)]">Abhi koi product nahi. Upar se import karein ya neeche manual add karein.</li>}
      </ul>
    </section>
  );
}

const fieldCls = "w-full rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 text-base outline-none focus:border-[var(--gold)]";
const labelCls = "mb-1 block text-sm font-bold";

function AddProductForm({ onDone }: { onDone: (msg: string) => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({ sku: "", title: "", category: CATEGORIES[0] as string, price: "", costPrice: "", compareAtPrice: "", description: "", stockStatus: "in_stock", stockLocation: "pakistan" });
  const [error, setError] = useState("");
  const add = useMutation({
    mutationFn: async () =>
      await api.addProduct({
        sku: form.sku.trim(),
        title: form.title.trim(),
        category: form.category,
        price: Number(form.price),
        costPrice: form.costPrice ? Number(form.costPrice) : undefined,
        compareAtPrice: form.compareAtPrice ? Number(form.compareAtPrice) : undefined,
        description: form.description,
        stockStatus: form.stockStatus as "in_stock" | "low" | "out",
        stockLocation: form.stockLocation as "pakistan" | "china" | "unknown",
      }),
    onSuccess: () => {
      onDone(`"${form.title}" add ho gaya aur live hai.`);
      setForm({ sku: "", title: "", category: CATEGORIES[0] as string, price: "", costPrice: "", compareAtPrice: "", description: "", stockStatus: "in_stock", stockLocation: "pakistan" });
      queryClient.invalidateQueries({ queryKey: ["store"] });
      queryClient.invalidateQueries({ queryKey: ["manage"] });
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Product add nahi ho saka."),
  });
  const submit = () => {
    if (!form.sku.trim()) return setError("SKU likhein (Markaz product ka MKZ SKU).");
    if (!form.title.trim()) return setError("Product ka naam likhein.");
    if (!form.price || Number(form.price) < 1) return setError("Sahi selling price likhein.");
    setError("");
    add.mutate();
  };
  return (
    <details className="mt-6 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
      <summary className="cursor-pointer font-display text-xl font-bold">Manual Product Add Karein</summary>
      <div className="mt-4 grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor="ap-sku" className={labelCls}>SKU (MKZ SKU)</label>
          <input id="ap-sku" {...FIELDS.addProduct.sku} className={fieldCls} value={form.sku} onChange={(e) => setForm({ ...form, sku: e.target.value })} placeholder="MKZ-XXXX" />
        </div>
        <div>
          <label htmlFor="ap-title" className={labelCls}>Product Name</label>
          <input id="ap-title" {...FIELDS.addProduct.title} className={fieldCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </div>
        <div>
          <label htmlFor="ap-category" className={labelCls}>Category</label>
          <select id="ap-category" className={fieldCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {CATEGORIES.map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor="ap-price" className={labelCls}>Selling Price (Rs)</label>
          <input id="ap-price" {...FIELDS.addProduct.price} className={fieldCls} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} inputMode="numeric" />
        </div>
        <div>
          <label htmlFor="ap-cost" className={labelCls}>Markaz Cost (Rs, optional)</label>
          <input id="ap-cost" {...FIELDS.addProduct.costPrice} className={fieldCls} value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} inputMode="numeric" />
        </div>
        <div>
          <label htmlFor="ap-compare" className={labelCls}>Market Price (Rs, optional — crossed dikhega)</label>
          <input id="ap-compare" {...FIELDS.addProduct.compareAtPrice} className={fieldCls} value={form.compareAtPrice} onChange={(e) => setForm({ ...form, compareAtPrice: e.target.value })} inputMode="numeric" />
        </div>
        <div>
          <label htmlFor="ap-stock" className={labelCls}>Stock</label>
          <select id="ap-stock" className={fieldCls} value={form.stockStatus} onChange={(e) => setForm({ ...form, stockStatus: e.target.value })}>
            <option value="in_stock">In Stock</option>
            <option value="low">Stock Kam</option>
            <option value="out">Out of Stock</option>
          </select>
        </div>
        <div>
          <label htmlFor="ap-loc" className={labelCls}>Stock Location</label>
          <select id="ap-loc" className={fieldCls} value={form.stockLocation} onChange={(e) => setForm({ ...form, stockLocation: e.target.value })}>
            <option value="pakistan">Pakistan</option>
            <option value="china">China</option>
            <option value="unknown">Maloom nahi</option>
          </select>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor="ap-desc" className={labelCls}>Description</label>
          <textarea id="ap-desc" {...FIELDS.addProduct.description} className={fieldCls} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
      </div>
      {error && <p role="alert" className="mt-3 font-semibold text-[var(--danger)]">{error}</p>}
      <button type="button" onClick={submit} disabled={add.isPending} className="mt-4 rounded-full bg-[var(--navy)] px-6 py-2.5 font-extrabold text-[var(--on-accent)] disabled:opacity-50">
        {add.isPending ? "Add ho raha hai…" : "Product Add Karein"}
      </button>
    </details>
  );
}

function EditProductForm({ product: p, onDone }: { product: Product; onDone: () => void }) {
  const queryClient = useQueryClient();
  const [form, setForm] = useState({
    title: p.title,
    category: p.category,
    price: String(p.price),
    costPrice: p.costPrice !== null ? String(p.costPrice) : "",
    compareAtPrice: p.compareAtPrice !== null ? String(p.compareAtPrice) : "",
    description: p.description,
    stockStatus: p.stockStatus,
    stockLocation: p.stockLocation,
    published: p.published,
  });
  const [error, setError] = useState("");
  const save = useMutation({
    mutationFn: async () =>
      await api.updateProduct({
        id: p.id,
        title: form.title.trim(),
        category: form.category,
        price: Number(form.price),
        costPrice: form.costPrice ? Number(form.costPrice) : null,
        compareAtPrice: form.compareAtPrice ? Number(form.compareAtPrice) : null,
        description: form.description,
        stockStatus: form.stockStatus,
        stockLocation: form.stockLocation,
        published: form.published,
      }),
    onSuccess: () => {
      queryClient.invalidateQueries({ queryKey: ["store"] });
      queryClient.invalidateQueries({ queryKey: ["manage"] });
      onDone();
    },
    onError: (e) => setError(e instanceof Error ? e.message : "Save nahi ho saka."),
  });
  return (
    <div className="mt-4 border-t border-[var(--border)] pt-4">
      <div className="grid gap-3 sm:grid-cols-2">
        <div>
          <label htmlFor={`ep-title-${p.id}`} className={labelCls}>Product Name</label>
          <input id={`ep-title-${p.id}`} {...FIELDS.updateProduct.title} className={fieldCls} value={form.title} onChange={(e) => setForm({ ...form, title: e.target.value })} />
        </div>
        <div>
          <label htmlFor={`ep-category-${p.id}`} className={labelCls}>Category</label>
          <select id={`ep-category-${p.id}`} className={fieldCls} value={form.category} onChange={(e) => setForm({ ...form, category: e.target.value })}>
            {[...new Set([p.category, ...CATEGORIES])].map((c) => (
              <option key={c} value={c}>{c}</option>
            ))}
          </select>
        </div>
        <div>
          <label htmlFor={`ep-price-${p.id}`} className={labelCls}>Selling Price (Rs)</label>
          <input id={`ep-price-${p.id}`} {...FIELDS.updateProduct.price} className={fieldCls} value={form.price} onChange={(e) => setForm({ ...form, price: e.target.value })} inputMode="numeric" />
        </div>
        <div>
          <label htmlFor={`ep-cost-${p.id}`} className={labelCls}>Markaz Cost (Rs)</label>
          <input id={`ep-cost-${p.id}`} {...FIELDS.updateProduct.costPrice} className={fieldCls} value={form.costPrice} onChange={(e) => setForm({ ...form, costPrice: e.target.value })} inputMode="numeric" />
        </div>
        <div>
          <label htmlFor={`ep-compare-${p.id}`} className={labelCls}>Market Price (Rs)</label>
          <input id={`ep-compare-${p.id}`} {...FIELDS.updateProduct.compareAtPrice} className={fieldCls} value={form.compareAtPrice} onChange={(e) => setForm({ ...form, compareAtPrice: e.target.value })} inputMode="numeric" />
        </div>
        <div>
          <label htmlFor={`ep-stock-${p.id}`} className={labelCls}>Stock</label>
          <select id={`ep-stock-${p.id}`} className={fieldCls} value={form.stockStatus} onChange={(e) => setForm({ ...form, stockStatus: e.target.value as Product["stockStatus"] })}>
            <option value="in_stock">In Stock</option>
            <option value="low">Stock Kam</option>
            <option value="out">Out of Stock</option>
          </select>
        </div>
        <div>
          <label htmlFor={`ep-loc-${p.id}`} className={labelCls}>Stock Location</label>
          <select id={`ep-loc-${p.id}`} className={fieldCls} value={form.stockLocation} onChange={(e) => setForm({ ...form, stockLocation: e.target.value as Product["stockLocation"] })}>
            <option value="pakistan">Pakistan</option>
            <option value="china">China</option>
            <option value="unknown">Maloom nahi</option>
          </select>
        </div>
        <div className="flex items-end pb-1">
          <label className="flex min-h-9 cursor-pointer items-center gap-2 font-semibold">
            <input type="checkbox" checked={form.published} onChange={(e) => setForm({ ...form, published: e.target.checked })} className="h-5 w-5" />
            Store par live (published)
          </label>
        </div>
        <div className="sm:col-span-2">
          <label htmlFor={`ep-desc-${p.id}`} className={labelCls}>Description</label>
          <textarea id={`ep-desc-${p.id}`} {...FIELDS.updateProduct.description} className={fieldCls} rows={3} value={form.description} onChange={(e) => setForm({ ...form, description: e.target.value })} />
        </div>
      </div>
      {error && <p role="alert" className="mt-3 font-semibold text-[var(--danger)]">{error}</p>}
      <div className="mt-3 flex gap-3">
        <button type="button" onClick={() => save.mutate()} disabled={save.isPending} className="rounded-full bg-[var(--navy)] px-5 py-2 font-bold text-[var(--on-accent)] disabled:opacity-50">
          {save.isPending ? "Save ho raha hai…" : "Save Karein"}
        </button>
        <button type="button" onClick={onDone} className="rounded-full border border-[var(--border)] px-5 py-2 font-bold">Cancel</button>
      </div>
    </div>
  );
}

const ORDER_STATUS_LABELS: Record<Order["status"], string> = {
  new: "Naya Order",
  placed_markaz: "Markaz par Place ho gaya",
  delivered: "Deliver ho gaya",
  cancelled: "Cancel",
};

function OrdersAdmin() {
  const queryClient = useQueryClient();
  const orders = useQuery({ queryKey: ["orders"], queryFn: () => api.listOrders({ limit: 100 }) });
  const [notice, setNotice] = useState("");
  const setStatus = useMutation({
    mutationFn: async (args: { id: number; status: Order["status"] }) => await api.updateOrderStatus(args),
    onSuccess: () => setNotice("Order status update ho gaya."),
    onError: (e) => setNotice(e instanceof Error ? e.message : "Status update nahi ho saka."),
    onSettled: () => queryClient.invalidateQueries({ queryKey: ["orders"] }),
  });

  return (
    <section aria-label="Orders">
      <SectionTitle sub="Naya order aaye to us ka SKU dekh kar wahi order Markaz app mein place karein, phir status update kar dein.">Orders</SectionTitle>
      {notice && <p role="status" className="mt-3 text-sm font-semibold">{notice}</p>}
      {orders.isPending && <p className="mt-4 text-[var(--dim)]">Orders load ho rahe hain…</p>}
      {orders.error && <p className="mt-4 font-semibold text-[var(--danger)]">Orders load nahi ho sake.</p>}
      <ul className="mt-5 space-y-3 pb-2">
        {(orders.data?.orders ?? []).map((o) => (
          <li key={o.id} className="rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-4">
            <div className="flex flex-wrap items-start gap-3">
              <div className="min-w-0 flex-1">
                <p className="font-bold">
                  Order #{o.id} · {o.customerName} <span className="font-normal text-[var(--dim)]">— {o.city}</span>
                </p>
                <p className="text-sm text-[var(--dim)]">
                  {o.phone} · {new Date(o.createdAt).toLocaleString("en-GB", { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}
                </p>
                <p className="mt-1 text-sm">{o.address}</p>
                {o.notes && <p className="text-sm text-[var(--dim)]">Note: {o.notes}</p>}
                <ul className="mt-2 space-y-0.5 text-sm">
                  {o.items.map((item, i) => (
                    <li key={i}>
                      {item.qty} × {item.title} — <span className="font-semibold">{rs(item.price * item.qty)}</span>{" "}
                      <span className="rounded bg-[var(--surface-alt)] px-1.5 py-0.5 text-xs font-bold">SKU {item.sku}</span>
                    </li>
                  ))}
                </ul>
                <p className="mt-2 text-sm">
                  Subtotal {rs(o.subtotal)} · Delivery {o.deliveryFee === 0 ? "FREE" : rs(o.deliveryFee)} ·{" "}
                  <span className="font-display text-lg font-bold">Total {rs(o.total)} COD</span>
                </p>
              </div>
              <label className="block">
                <span className="mb-1 block text-xs font-bold uppercase tracking-wide text-[var(--dim)]">Status</span>
                <select
                  aria-label={`Order ${o.id} ka status`}
                  className="rounded-xl border border-[var(--border)] bg-[var(--bg)] px-3 py-2 font-semibold"
                  value={o.status}
                  onChange={(e) => setStatus.mutate({ id: o.id, status: e.target.value as Order["status"] })}
                >
                  {(Object.keys(ORDER_STATUS_LABELS) as Order["status"][]).map((s) => (
                    <option key={s} value={s}>{ORDER_STATUS_LABELS[s]}</option>
                  ))}
                </select>
              </label>
            </div>
          </li>
        ))}
        {orders.data && orders.data.orders.length === 0 && (
          <li className="py-6 text-center text-[var(--dim)]">Abhi koi order nahi aaya. Pehla order yahan nazar aayega.</li>
        )}
      </ul>
    </section>
  );
}

function SettingsAdmin({ settings }: { settings: { deliveryFee: number; freeAbove: number } }) {
  const queryClient = useQueryClient();
  const [fee, setFee] = useState(String(settings.deliveryFee));
  const [freeAbove, setFreeAbove] = useState(String(settings.freeAbove));
  const [notice, setNotice] = useState("");
  const save = useMutation({
    mutationFn: async () => await api.updateSettings({ deliveryFee: Number(fee), freeAbove: Number(freeAbove) }),
    onSuccess: () => {
      setNotice("Settings save ho gayi.");
      queryClient.invalidateQueries({ queryKey: ["store"] });
      queryClient.invalidateQueries({ queryKey: ["manage"] });
    },
    onError: (e) => setNotice(e instanceof Error ? e.message : "Settings save nahi ho sakin."),
  });
  return (
    <section aria-label="Delivery settings" className="pb-12">
      <SectionTitle sub="Yeh rates storefront aur checkout dono par laagu hote hain.">Delivery Settings</SectionTitle>
      <div className="mt-5 flex flex-wrap items-end gap-4 rounded-2xl border border-[var(--border)] bg-[var(--surface)] p-5">
        <div>
          <label htmlFor="set-fee" className={labelCls}>Delivery Fee (Rs)</label>
          <input id="set-fee" {...FIELDS.updateSettings.deliveryFee} className={`${fieldCls} w-36`} value={fee} onChange={(e) => setFee(e.target.value)} inputMode="numeric" />
        </div>
        <div>
          <label htmlFor="set-free" className={labelCls}>Is amount par delivery free (Rs)</label>
          <input id="set-free" {...FIELDS.updateSettings.freeAbove} className={`${fieldCls} w-44`} value={freeAbove} onChange={(e) => setFreeAbove(e.target.value)} inputMode="numeric" />
        </div>
        <button type="button" onClick={() => save.mutate()} disabled={save.isPending} className="rounded-full bg-[var(--navy)] px-6 py-2.5 font-extrabold text-[var(--on-accent)] disabled:opacity-50">
          {save.isPending ? "Save ho raha hai…" : "Save Karein"}
        </button>
        {notice && <p role="status" className="font-semibold">{notice}</p>}
      </div>
    </section>
  );
}
