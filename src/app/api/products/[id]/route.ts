import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { computeFlags } from "@/lib/products";
import { audit } from "@/lib/workflow/audit";
import type { Product } from "@/lib/types";

const EDITABLE: (keyof Product)[] = ["name", "sku", "brand", "category", "description", "specifications", "features", "applications", "targetIndustries", "certifications", "price", "availability", "productUrl", "tags", "primaryImageAssetId", "approvedSellingPoints"];

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireUser();
    const store = await db();
    const p = await store.get("products", (await params).id);
    return p ? json(p) : json({ error: "Not found" }, 404);
  });
}

/**
 * Edits a product. Any edit to a confirmed product sends it back to review,
 * so changed facts are re-confirmed before they appear in marketing.
 */
export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser("library.edit");
    const { id } = await params;
    const b = await body<Partial<Product> & { archive?: boolean }>(req);
    const store = await db();
    const p = await store.get("products", id);
    if (!p) return json({ error: "Not found" }, 404);
    const patch: Partial<Product> = {};
    for (const k of EDITABLE) if (k in b) (patch as Record<string, unknown>)[k] = b[k];
    // Certifications can only be marked verified through the confirm route.
    if (patch.certifications) patch.certifications = patch.certifications.map((c) => ({ ...c, verified: p.certifications.find((o) => o.name === c.name)?.verified ?? false }));
    const factChanged = Object.keys(patch).some((k) => k !== "tags" && k !== "primaryImageAssetId");
    if (b.archive) patch.status = "archived";
    else if (factChanged && p.status === "confirmed") { patch.status = "needs_review"; patch.confirmedAt = null; patch.confirmedBy = null; }
    const next = { ...p, ...patch };
    const assets = new Map((await store.list("assets", { where: { productId: id } })).map((a) => [a.id, a]));
    patch.flags = computeFlags(next, assets);
    const updated = await store.update("products", id, patch);
    await audit(store, user.id, b.archive ? "product.archived" : "product.updated", "product", id, { fields: Object.keys(patch) });
    return json(updated);
  });
}
