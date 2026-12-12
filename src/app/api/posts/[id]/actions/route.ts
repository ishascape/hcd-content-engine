import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { publishPost } from "@/lib/publishing";
import { audit } from "@/lib/workflow/audit";
import { approvePost, createVersion, rejectPost, requestChanges, schedulePost, unschedulePost, WorkflowError } from "@/lib/workflow/lifecycle";

type Action =
  | { action: "approve"; acknowledgeIssues?: boolean }
  | { action: "request_changes"; note: string }
  | { action: "reject"; note?: string }
  | { action: "schedule"; at: string }
  | { action: "unschedule" }
  | { action: "publish_now" }
  | { action: "propose"; at: string }
  | { action: "update_copy"; captions?: { instagram?: string; facebook?: string }; hashtags?: string[]; altText?: string };

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const { id } = await params;
    const b = await body<Action>(req);
    const store = await db();
    switch (b.action) {
      case "approve": {
        const u = await requireUser("content.approve");
        return json(await approvePost(store, id, u.id, { acknowledgeIssues: b.acknowledgeIssues }));
      }
      case "request_changes": {
        const u = await requireUser("content.approve");
        return json(await requestChanges(store, id, u.id, b.note ?? ""));
      }
      case "reject": {
        const u = await requireUser("content.approve");
        return json(await rejectPost(store, id, u.id, b.note ?? ""));
      }
      case "schedule": {
        const u = await requireUser("content.schedule");
        return json(await schedulePost(store, id, b.at, u.id));
      }
      case "unschedule": {
        const u = await requireUser("content.schedule");
        return json(await unschedulePost(store, id, u.id));
      }
      case "publish_now": {
        const u = await requireUser("content.publish");
        return json(await publishPost(store, id, u.id));
      }
      case "propose": {
        // Moves a not-yet-approved post's proposed slot on the calendar. Does not schedule it.
        const u = await requireUser("content.edit");
        if (Number.isNaN(Date.parse(b.at))) throw new WorkflowError("Invalid time", 400);
        const updated = await store.update("posts", id, { proposedAt: new Date(b.at).toISOString() });
        await audit(store, u.id, "post.proposed_time_changed", "post", id, { at: b.at });
        return json(updated);
      }
      case "update_copy": {
        const u = await requireUser("content.edit");
        const post = await store.get("posts", id);
        if (!post?.currentVersionId) throw new WorkflowError("Post not found", 404);
        const v = (await store.get("post_versions", post.currentVersionId))!;
        const captions = { instagram: b.captions?.instagram ?? v.captions.instagram, facebook: b.captions?.facebook ?? v.captions.facebook };
        const copy = { ...v.copy, captionInstagram: captions.instagram, captionFacebook: captions.facebook, hashtags: b.hashtags ?? v.hashtags, altText: b.altText ?? v.altText };
        const { post: updated } = await createVersion(store, post, { slides: v.slides, copy, settings: v.settings, headline: v.headline, captions, hashtags: copy.hashtags, altText: copy.altText, cta: v.cta }, u.id, "Edited caption");
        if (updated.status !== "ready_for_review" && updated.status !== "changes_requested") return json(updated);
        return json(await store.update("posts", id, { status: "ready_for_review" }));
      }
      default:
        return json({ error: "Unknown action" }, 400);
    }
  });
}
