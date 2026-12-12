import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/workflow/audit";
import type { CompanyProfile } from "@/lib/types";

export async function PATCH(req: Request) {
  return handle(async () => {
    const user = await requireUser("brand.edit");
    const b = await body<Partial<CompanyProfile>>(req);
    const store = await db();
    const [c] = await store.list("company");
    const patch: Partial<CompanyProfile> = {};
    for (const k of ["legalName", "location", "website", "email", "phone", "about", "targetIndustries"] as const) if (k in b) (patch as Record<string, unknown>)[k] = b[k];
    const updated = await store.update("company", c.id, patch);
    await audit(store, user.id, "company.updated", "company", c.id, { fields: Object.keys(patch) });
    return json(updated);
  });
}
