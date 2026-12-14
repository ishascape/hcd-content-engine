import { timingSafeEqual } from "node:crypto";
import { loadAssetData } from "@/lib/assets";
import { db } from "@/lib/db";
import { signAsset } from "@/lib/publishing";

/** Time-limited signed URL so Meta can fetch an approved render. Only render assets are served. */
export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const u = new URL(req.url);
  const e = Number(u.searchParams.get("e"));
  const s = u.searchParams.get("s") ?? "";
  const expected = signAsset(id, e);
  if (!e || e < Date.now() / 1000 || s.length !== expected.length || !timingSafeEqual(Buffer.from(s), Buffer.from(expected))) return new Response("Forbidden", { status: 403 });
  const a = await loadAssetData(await db(), id);
  if (!a || a.asset.kind !== "render") return new Response("Not found", { status: 404 });
  return new Response(new Uint8Array(a.data), { headers: { "Content-Type": a.mimeType } });
}
