import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { approvePost, schedulePost } from "@/lib/workflow/lifecycle";

export async function POST(req: Request) {
  return handle(async () => {
    const b = await body<{ action: "approve" | "schedule_proposed"; postIds: string[] }>(req);
    const store = await db();
    const results: { id: string; ok: boolean; error?: string }[] = [];
    const user = await requireUser(b.action === "approve" ? "content.approve" : "content.schedule");
    for (const id of b.postIds) {
      try {
        if (b.action === "approve") await approvePost(store, id, user.id);
        else {
          const p = await store.get("posts", id);
          if (!p?.proposedAt) throw new Error("No proposed time");
          const at = new Date(p.proposedAt) < new Date() ? new Date(Date.now() + 3600_000).toISOString() : p.proposedAt;
          await schedulePost(store, id, at, user.id);
        }
        results.push({ id, ok: true });
      } catch (e) {
        results.push({ id, ok: false, error: (e as Error).message });
      }
    }
    return json({ results });
  });
}
