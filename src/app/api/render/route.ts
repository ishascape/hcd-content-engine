import { body, handle } from "@/lib/api";
import { loadAssetData } from "@/lib/assets";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { renderDesignPng, toJpeg } from "@/lib/design/render-png";
import type { DesignDoc } from "@/lib/types";

/** Renders an unsaved design document from the editor for export. */
export async function POST(req: Request) {
  return handle(async () => {
    await requireUser();
    const b = await body<{ doc: DesignDoc; type?: "png" | "jpeg"; name?: string }>(req);
    const store = await db();
    const png = await renderDesignPng(b.doc, async (id) => {
      const a = await loadAssetData(store, id);
      return a ? { data: a.data, mimeType: a.mimeType } : null;
    });
    const out = b.type === "jpeg" ? await toJpeg(png) : png;
    const name = (b.name ?? "design").replace(/[^\w.-]/g, "_");
    return new Response(new Uint8Array(out), { headers: { "Content-Type": b.type === "jpeg" ? "image/jpeg" : "image/png", "Content-Disposition": `attachment; filename="${name}.${b.type === "jpeg" ? "jpg" : "png"}"` } });
  });
}
