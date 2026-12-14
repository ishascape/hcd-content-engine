import { handle, json } from "@/lib/api";
import { IMAGE_TYPES, MAX_UPLOAD_BYTES, saveAsset } from "@/lib/assets";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { audit } from "@/lib/workflow/audit";

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser("brand.edit");
    const { id } = await params;
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) return json({ error: "No file" }, 400);
    if (![...IMAGE_TYPES, "image/svg+xml"].includes(file.type)) return json({ error: "Use PNG, JPEG, WebP or SVG" }, 400);
    if (file.size > MAX_UPLOAD_BYTES) return json({ error: "File too large" }, 400);
    const store = await db();
    const brand = await store.get("brands", id);
    if (!brand) return json({ error: "Not found" }, 404);
    const asset = await saveAsset(store, Buffer.from(await file.arrayBuffer()), { kind: "logo", mimeType: file.type, originalName: file.name, brand: brand.key });
    const updated = await store.update("brands", id, { logoAssetId: asset.id });
    await audit(store, user.id, "brand.logo_uploaded", "brand", id, { assetId: asset.id });
    return json(updated);
  });
}
