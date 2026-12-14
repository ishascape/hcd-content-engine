import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireUser();
    const { id } = await params;
    const store = await db();
    const post = await store.get("posts", id);
    if (!post) return json({ error: "Not found" }, 404);
    const versions = (await store.list("post_versions", { where: { postId: id } })).sort((a, b) => b.number - a.number);
    const products = (await Promise.all(post.productIds.map((p) => store.get("products", p)))).filter(Boolean);
    const audit = await store.list("audit_events", { where: { entityId: id }, desc: true });
    return json({ post, versions, products, audit });
  });
}
