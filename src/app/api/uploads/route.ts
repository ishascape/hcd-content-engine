import { handle, json } from "@/lib/api";
import { IMAGE_TYPES, MAX_UPLOAD_BYTES, saveAsset } from "@/lib/assets";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

/** Generic image upload used by the editor (replace image) and studio attachments. */
export async function POST(req: Request) {
  return handle(async () => {
    await requireUser("content.edit");
    const file = (await req.formData()).get("file");
    if (!(file instanceof File)) return json({ error: "No file" }, 400);
    if (!IMAGE_TYPES.includes(file.type)) return json({ error: "Use PNG, JPEG or WebP" }, 400);
    if (file.size > MAX_UPLOAD_BYTES) return json({ error: "File too large (20 MB max)" }, 400);
    const store = await db();
    const asset = await saveAsset(store, Buffer.from(await file.arrayBuffer()), { kind: "upload", mimeType: file.type, originalName: file.name });
    return json(asset, 201);
  });
}
