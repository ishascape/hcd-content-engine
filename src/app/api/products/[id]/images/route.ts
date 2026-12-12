import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { addProductImage } from "@/lib/products";

/** Upload a real product or packaging photo (multipart: file, kind). */
export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser("library.edit");
    const { id } = await params;
    const form = await req.formData();
    const file = form.get("file");
    if (!(file instanceof File)) return json({ error: "No file" }, 400);
    const kind = form.get("kind") === "packaging_photo" ? "packaging_photo" : "product_photo";
    const store = await db();
    const p = await store.get("products", id);
    if (!p) return json({ error: "Not found" }, 404);
    const result = await addProductImage(store, p, { data: Buffer.from(await file.arrayBuffer()), mimeType: file.type, name: file.name }, kind, user.id);
    return json(result, 201);
  });
}
