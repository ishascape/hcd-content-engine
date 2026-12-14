import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/workflow/audit";
import type { BrandIdentity } from "@/lib/types";

const EDITABLE: (keyof BrandIdentity)[] = ["name", "colors", "colorsVerified", "typography", "toneOfVoice", "restrictions", "approvedCtas", "guidelinesNotes", "wordmark", "logoAssetId"];

export async function PATCH(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser("brand.edit");
    const { id } = await params;
    const b = await body<Partial<BrandIdentity>>(req);
    const patch: Partial<BrandIdentity> = {};
    for (const k of EDITABLE) if (k in b) (patch as Record<string, unknown>)[k] = b[k];
    const store = await db();
    const updated = await store.update("brands", id, patch);
    await audit(store, user.id, "brand.updated", "brand", id, { fields: Object.keys(patch) });
    return json(updated);
  });
}
