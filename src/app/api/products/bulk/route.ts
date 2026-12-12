import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { productsFromCsv } from "@/lib/ingest/csv";
import { upsertProducts } from "@/lib/ingest/website";
import { addProductImage } from "@/lib/products";
import { audit } from "@/lib/workflow/audit";

/**
 * Bulk upload. multipart with either `csv` (a product sheet) or several
 * `images` whose file names match product names or SKUs.
 */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser("library.edit");
    const form = await req.formData();
    const store = await db();
    const csv = form.get("csv");
    if (csv instanceof File) {
      const { products, errors } = productsFromCsv(await csv.text());
      const log: string[] = [];
      const r = await upsertProducts(store, products, log);
      await audit(store, user.id, "product.bulk_import", "product", "bulk", { ...r, errors: errors.length });
      return json({ ...r, errors, log });
    }
    const images = form.getAll("images").filter((f): f is File => f instanceof File);
    if (!images.length) return json({ error: "Send a csv file or images" }, 400);
    const products = await store.list("products");
    const norm = (s: string) => s.toLowerCase().replace(/\.[a-z]+$/, "").replace(/[^a-z0-9]+/g, "");
    const results: { file: string; productId?: string; error?: string }[] = [];
    for (const f of images) {
      const key = norm(f.name);
      const match = products.find((p) => (p.sku && norm(p.sku) === key) || norm(p.name) === key) ?? products.find((p) => key.length > 5 && norm(p.name).includes(key));
      if (!match) { results.push({ file: f.name, error: "No product matched this file name" }); continue; }
      try {
        await addProductImage(store, match, { data: Buffer.from(await f.arrayBuffer()), mimeType: f.type, name: f.name }, "product_photo", user.id);
        results.push({ file: f.name, productId: match.id });
      } catch (e) {
        results.push({ file: f.name, error: (e as Error).message });
      }
    }
    return json({ results });
  });
}
