import { Panel, PageHeader } from "@/components/ui";
import { db } from "@/lib/db";

export default async function Analytics() {
  const store = await db();
  const [posts, runs] = await Promise.all([store.list("posts"), store.list("agent_runs")]);
  const published = posts.filter((p) => p.status === "published");
  const simulated = published.filter((p) => p.publishResults.every((r) => r.simulated)).length;
  const cost = runs.reduce((s, r) => s + (r.usage?.costUsd ?? 0), 0);
  const tokens = runs.reduce((s, r) => s + (r.usage ? r.usage.inputTokens + r.usage.outputTokens : 0), 0);
  return (
    <div className="mx-auto max-w-[1000px] px-10 py-8">
      <PageHeader title="Analytics" subtitle="Post performance arrives in Phase 3, once live Meta publishing is connected." />
      <div className="grid grid-cols-3 gap-4">
        <Panel className="p-5"><p className="text-[28px] font-semibold">{published.length}</p><p className="text-[13px] text-ink-2">Posts published{simulated ? ` (${simulated} simulated)` : ""}</p></Panel>
        <Panel className="p-5"><p className="text-[28px] font-semibold">${cost.toFixed(2)}</p><p className="text-[13px] text-ink-2">AI spend recorded</p></Panel>
        <Panel className="p-5"><p className="text-[28px] font-semibold">{tokens.toLocaleString("en-GB")}</p><p className="text-[13px] text-ink-2">AI tokens used</p></Panel>
      </div>
      <Panel className="mt-6 p-8 text-[14px] text-ink-2">
        <p className="font-medium text-ink">No engagement data yet</p>
        <p className="mt-2">Reach, impressions, engagement, link clicks and saves will be read from the Meta Graph API Insights endpoints for posts that were actually published to Facebook and Instagram. Simulated posts have no real metrics, so nothing is shown rather than made-up numbers.</p>
      </Panel>
    </div>
  );
}
