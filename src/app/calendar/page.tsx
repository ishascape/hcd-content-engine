import { Calendar, type CalItem } from "@/components/calendar/calendar";
import { can, currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { postsWithVersions, thumbFor } from "@/lib/queries";

export default async function CalendarPage() {
  const [items, campaigns, user] = await Promise.all([postsWithVersions(), (await db()).list("campaigns"), currentUser()]);
  const cal: CalItem[] = items.flatMap(({ post, version }) => {
    const published = post.publishResults.find((r) => r.status === "published");
    const kind = post.status === "published" ? "published" : post.status === "scheduled" ? "scheduled" : ["ready_for_review", "changes_requested", "approved"].includes(post.status) ? "proposed" : null;
    const at = kind === "published" ? (published?.at ?? post.scheduledAt) : kind === "scheduled" ? post.scheduledAt : post.proposedAt;
    if (!kind || !at) return [];
    return [{ id: post.id, title: post.title, status: post.status, at, kind, platforms: post.platforms, campaignId: post.campaignId, thumb: thumbFor(post, version) }];
  });
  return <Calendar items={cal} campaigns={campaigns.map((c) => ({ id: c.id, name: c.name }))} canPublish={!!user && can(user, "content.publish")} />;
}
