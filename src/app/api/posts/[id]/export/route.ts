import { handle, json } from "@/lib/api";
import { loadAssetData } from "@/lib/assets";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { toJpeg } from "@/lib/design/render-png";
import type { FormatKey } from "@/lib/types";

/** Downloads a rendered graphic: ?format=ig_portrait&slide=0&type=png|jpeg&version=<id> */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireUser();
    const { id } = await params;
    const u = new URL(req.url);
    const store = await db();
    const post = await store.get("posts", id);
    if (!post) return json({ error: "Not found" }, 404);
    const versionId = u.searchParams.get("version") ?? post.currentVersionId!;
    const v = await store.get("post_versions", versionId);
    if (!v || v.postId !== id) return json({ error: "Version not found" }, 404);
    const format = (u.searchParams.get("format") ?? post.formats[0]) as FormatKey;
    const slide = Number(u.searchParams.get("slide") ?? 0);
    const assetId = v.slides[slide]?.renders[format];
    if (!assetId) return json({ error: "No render for that format" }, 404);
    const a = (await loadAssetData(store, assetId))!;
    const jpeg = u.searchParams.get("type") === "jpeg";
    const data = jpeg ? await toJpeg(a.data) : a.data;
    const slug = post.title.toLowerCase().replace(/[^a-z0-9]+/g, "-").slice(0, 50);
    return new Response(new Uint8Array(data), {
      headers: { "Content-Type": jpeg ? "image/jpeg" : "image/png", "Content-Disposition": `attachment; filename="${slug}-v${v.number}-${format}${v.slides.length > 1 ? `-${slide + 1}` : ""}.${jpeg ? "jpg" : "png"}"` },
    });
  });
}
