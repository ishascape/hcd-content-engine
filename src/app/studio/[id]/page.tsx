import { notFound } from "next/navigation";
import { StudioClient } from "@/components/studio/studio-client";
import { db } from "@/lib/db";

export default async function StudioPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await db();
  const conversation = await store.get("conversations", id);
  if (!conversation) notFound();
  const posts = (await store.list("posts", { where: { conversationId: id }, orderBy: "createdAt" })).filter((p) => p.status !== "archived");
  const versions = await Promise.all(posts.map((p) => (p.currentVersionId ? store.get("post_versions", p.currentVersionId) : null)));
  const lastJobId = [...conversation.messages].reverse().find((m) => m.jobId)?.jobId;
  const job = lastJobId ? await store.get("jobs", lastJobId) : null;
  const runs = job ? await store.list("agent_runs", { where: { jobId: job.id }, orderBy: "createdAt" }) : [];
  const products = await store.list("products");
  return (
    <StudioClient
      initial={{ conversation, items: posts.map((p, i) => ({ post: p, version: versions[i] })), job, runs: runs.map((r) => ({ agent: r.agent, status: r.status, provider: r.provider, simulated: r.simulated, error: r.error })) }}
      productNames={Object.fromEntries(products.map((p) => [p.id, p.name]))}
    />
  );
}
