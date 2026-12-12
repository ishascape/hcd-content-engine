import { Library } from "@/components/products/library";
import { db } from "@/lib/db";
import { pickerProducts } from "@/lib/picker";
import { formatEAT } from "@/lib/workflow/schedule";

export default async function ProductsPage({ searchParams }: { searchParams: Promise<{ status?: string }> }) {
  const { status } = await searchParams;
  const store = await db();
  const [products, assets, runs] = await Promise.all([store.list("products"), store.list("assets"), store.list("import_runs", { orderBy: "createdAt", desc: true, limit: 1 })]);
  const flags = new Map(products.map((p) => [p.id, p.flags.length]));
  const sku = new Map(products.map((p) => [p.id, p.sku]));
  const list = pickerProducts(products, assets).map((p) => ({ ...p, flags: flags.get(p.id) ?? 0, sku: sku.get(p.id) ?? null }));
  const archived = products.filter((p) => p.status === "archived").map((p) => ({ id: p.id, name: p.name, brand: p.brand, category: p.category, status: p.status, thumb: null, placeholder: false, flags: p.flags.length, sku: p.sku }));
  const r = runs[0];
  return (
    <Library
      products={[...list, ...archived]}
      initialStatus={status}
      lastImport={r ? { at: formatEAT(r.createdAt), status: r.status, summary: `${r.productsFound} found, ${r.productsCreated} new, ${r.productsUpdated} updated` } : null}
    />
  );
}
