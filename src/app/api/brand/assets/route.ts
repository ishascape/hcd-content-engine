import { handle, json } from "@/lib/api";
import { IMAGE_TYPES, MAX_UPLOAD_BYTES, saveAsset } from "@/lib/assets";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { AssetKind } from "@/lib/types";

/** Reference designs, guideline documents and other brand assets. */
export async function POST(req: Request) {
  return handle(async () => {
    await requireUser("brand.edit");
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "No file" }, 400);
    const kind = (form.get("kind") as AssetKind) || "reference_design";
    const okType = [...IMAGE_TYPES, "application/pdf"].includes(file.type);
    if (!okType) return json({ error: "Use PNG, JPEG, WebP or PDF" }, 400);
    if (file.size > MAX_UPLOAD_BYTES) return json({ error: "File too large" }, 400);
    const store = await db();
    const asset = await saveAsset(store, Buffer.from(await file.arrayBuffer()), { kind, mimeType: file.type, originalName: file.name, notes: String(form.get("notes") ?? "") });
    return json(asset, 201);
  });
}
