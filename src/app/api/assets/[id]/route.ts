import { loadAssetData } from "@/lib/assets";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { handle, json } from "@/lib/api";

export async function GET(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireUser();
    const { id } = await params;
    const a = await loadAssetData(await db(), id);
    if (!a) return json({ error: "Not found" }, 404);
    const download = new URL(req.url).searchParams.get("download");
    const headers: Record<string, string> = { "Content-Type": a.mimeType, "Cache-Control": "private, max-age=31536000, immutable", "X-Content-Type-Options": "nosniff", "Content-Security-Policy": "default-src 'none'; img-src data:; style-src 'unsafe-inline'; sandbox" };
    if (download) headers["Content-Disposition"] = `attachment; filename="${download.replace(/[^\w.-]/g, "_")}"`;
    return new Response(new Uint8Array(a.data), { headers });
  });
}
