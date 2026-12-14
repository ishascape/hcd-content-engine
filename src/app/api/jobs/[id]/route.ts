import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";

export async function GET(_req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    await requireUser();
    const { id } = await params;
    const store = await db();
    const job = await store.get("jobs", id);
    if (!job) return json({ error: "Not found" }, 404);
    const runs = await store.list("agent_runs", { where: { jobId: id } });
    return json({ job, runs: runs.map((r) => ({ id: r.id, agent: r.agent, status: r.status, provider: r.provider, simulated: r.simulated, error: r.error, startedAt: r.startedAt, finishedAt: r.finishedAt, usage: r.usage })) });
  });
}
