import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

/** Everything the studio needs: the conversation, its posts with current versions, and the latest job. */
export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireUser();
    const { id } = await params;
    const store = await db();
    const conversation = await store.get("conversations", id);
    if (!conversation) return json({ error: "Not found" }, 404);
    const posts = (await store.list("posts", { where: { conversationId: id }, orderBy: "createdAt" })).filter((p) => p.status !== "archived");
    const versions = await Promise.all(posts.map((p) => (p.currentVersionId ? store.get("post_versions", p.currentVersionId) : null)));
    const lastJobId = [...conversation.messages].reverse().find((m) => m.jobId)?.jobId;
    const job = lastJobId ? await store.get("jobs", lastJobId) : null;
    const runs = job ? await store.list("agent_runs", { where: { jobId: job.id }, orderBy: "createdAt" }) : [];
    return json({ conversation, items: posts.map((p, i) => ({ post: p, version: versions[i] })), job, runs: runs.map((r) => ({ agent: r.agent, status: r.status, provider: r.provider, simulated: r.simulated, error: r.error })) });
  });
}
