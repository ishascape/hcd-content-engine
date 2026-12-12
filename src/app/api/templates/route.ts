import { body, handle, json } from "@/lib/api";
import { loadAssetData, saveAsset } from "@/lib/assets";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { DesignDoc } from "@/lib/types";

/** Saved layout templates: a design document stored as JSON. */
export async function GET(req: Request) {
  return handle(async () => {
    await requireUser();
    const format = new URL(req.url).searchParams.get("format");
    const store = await db();
    const list = await store.list("assets", { where: { kind: "template" }, orderBy: "createdAt", desc: true });
    const out = [];
    for (const a of list) {
      if (format && !a.tags.includes(format)) continue;
      const d = await loadAssetData(store, a.id);
      if (d) out.push({ id: a.id, name: a.originalName, doc: JSON.parse(d.data.toString("utf8")) as DesignDoc });
    }
    return json(out);
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    await requireUser("content.edit");
    const b = await body<{ name: string; doc: DesignDoc }>(req);
    if (!b.doc?.layers) return json({ error: "Missing design" }, 400);
    const store = await db();
    const a = await saveAsset(store, Buffer.from(JSON.stringify(b.doc)), { kind: "template", mimeType: "application/json", originalName: (b.name || "Template").slice(0, 80), tags: [b.doc.format, b.doc.layout, b.doc.style] });
    return json({ id: a.id }, 201);
  });
}
