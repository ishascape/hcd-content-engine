import { body, handle, json } from "@/lib/api";
import { audit } from "@/lib/workflow/audit";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { createProductWithPlaceholder } from "@/lib/ingest/seed";
import type { NewProductInput } from "@/lib/ingest/types";

export async function GET() {
  return handle(async () => {
    await requireUser();
    const store = await db();
    return json(await store.list("products", { orderBy: "name" }));
  });
}

/** Manual product entry. Starts as needs_review like every other source. */
export async function POST(req: Request) {
  return handle(async () => {
    const user = await requireUser("library.edit");
    const b = await body<Partial<NewProductInput>>(req);
    if (!b.name?.trim()) return json({ error: "Name is required" }, 400);
    const store = await db();
    const brands = await store.list("brands");
    const input: NewProductInput = {
      name: b.name.trim(), sku: b.sku ?? null, brand: b.brand ?? "parent", category: b.category ?? "Uncategorised", description: b.description ?? null,
      specifications: b.specifications ?? [], features: b.features ?? [], approvedSellingPoints: [], applications: b.applications ?? [], targetIndustries: b.targetIndustries ?? [],
      certifications: (b.certifications ?? []).map((c) => ({ ...c, verified: false })), price: null /* pricing is internal to HCD and never stored here */, availability: b.availability ?? "unknown",
      productUrl: b.productUrl ?? null, sourceUrls: [], source: "manual", flags: [], tags: b.tags ?? [],
    };
    const p = await createProductWithPlaceholder(store, input, brands.find((x) => x.key === input.brand));
    await audit(store, user.id, "product.created", "product", p.id, { name: p.name });
    return json(p, 201);
  });
}
