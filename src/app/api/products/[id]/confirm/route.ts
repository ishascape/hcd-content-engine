import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/workflow/audit";

/**
 * Human confirmation of imported product information. Only after this can the
 * product be used in generated marketing, and only the selling points and
 * verified certifications chosen here may appear as claims.
 */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser("library.confirm");
    const { id } = await params;
    const b = await body<{ approvedSellingPoints: string[]; verifiedCertifications?: { name: string; evidence: string }[] }>(req);
    const store = await db();
    const p = await store.get("products", id);
    if (!p) return json({ error: "Not found" }, 404);
    const points = (b.approvedSellingPoints ?? []).map((s) => s.trim()).filter(Boolean);
    const verified = new Map((b.verifiedCertifications ?? []).filter((c) => c.evidence?.trim()).map((c) => [c.name, c.evidence.trim()]));
    const certifications = p.certifications.map((c) => (verified.has(c.name) ? { ...c, verified: true, evidence: verified.get(c.name) } : c));
    const updated = await store.update("products", id, {
      approvedSellingPoints: points, certifications, status: "confirmed", confirmedBy: user.name, confirmedAt: new Date().toISOString(),
      flags: p.flags.filter((f) => f.level !== "outdated" && f.level !== "unverified"),
    });
    await audit(store, user.id, "product.confirmed", "product", id, { sellingPoints: points.length, verifiedCertifications: [...verified.keys()] });
    return json(updated);
  });
}
