import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

/** Creative memory: manual notes plus what was learned from approvals. */
export async function POST(req: Request) {
  return handle(async () => {
    await requireUser("brand.edit");
    const b = await body<{ value: string; kind?: "note" | "style" | "layout" | "tone" }>(req);
    if (!b.value?.trim()) return json({ error: "Empty note" }, 400);
    const store = await db();
    return json(await store.insert("creative_preferences", { kind: b.kind ?? "note", value: b.value.trim(), weight: 5, source: "manual" }), 201);
  });
}

export async function DELETE(req: Request) {
  return handle(async () => {
    await requireUser("brand.edit");
    const id = new URL(req.url).searchParams.get("id");
    if (!id) return json({ error: "id required" }, 400);
    const store = await db();
    await store.remove("creative_preferences", id);
    return json({ ok: true });
  });
}
