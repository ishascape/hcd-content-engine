import Link from "next/link";
import { Panel, PageHeader, Tag, buttonVariants } from "@/components/ui";
import { db } from "@/lib/db";
import { formatEAT } from "@/lib/workflow/schedule";

export default async function Campaigns() {
  const store = await db();
  const [campaigns, posts] = await Promise.all([store.list("campaigns", { orderBy: "createdAt", desc: true }), store.list("posts")]);
  return (
    <div className="mx-auto max-w-[1200px] px-10 py-8">
      <PageHeader title="Campaigns" subtitle="Multi-post briefs are grouped into campaigns automatically." actions={<Link href="/studio" className={buttonVariants({ variant: "primary" })}>New campaign brief</Link>} />
      {campaigns.length === 0 ? <Panel className="p-8 text-center text-[14px] text-ink-2">No campaigns yet. Ask the studio for several posts, for example “Create five posts promoting nitrile gloves to hospitals”.</Panel> : (
        <Panel className="divide-y divide-line">
          {campaigns.map((c) => {
            const ps = posts.filter((p) => p.campaignId === c.id);
            const n = (s: string) => ps.filter((p) => p.status === s).length;
            return (
              <Link key={c.id} href={`/campaigns/${c.id}`} className="grid grid-cols-[1fr_auto] items-center gap-4 px-5 py-4 hover:bg-subtle">
                <div className="min-w-0"><p className="truncate text-[14px] font-medium">{c.name}</p><p className="truncate text-[12px] text-ink-2">{c.objective}</p></div>
                <div className="flex items-center gap-2 text-[12px]">
                  <Tag>{ps.length} posts</Tag>{n("ready_for_review") > 0 && <Tag tone="warn">{n("ready_for_review")} to review</Tag>}{n("scheduled") > 0 && <Tag tone="info">{n("scheduled")} scheduled</Tag>}
                  <span className="mono text-ink-3">{c.startDate ? formatEAT(c.startDate, { day: "numeric", month: "short" }) : ""}{c.endDate ? ` – ${formatEAT(c.endDate, { day: "numeric", month: "short" })}` : ""}</span>
                </div>
              </Link>
            );
          })}
        </Panel>
      )}
    </div>
  );
}
