import Link from "next/link";
import { ArrowRight, CalendarDays, CheckSquare, Package, Sparkles } from "lucide-react";
import { Panel, PageHeader, SectionTitle, StatusBadge, Tag, buttonVariants, cn } from "@/components/ui";
import { db } from "@/lib/db";
import { integrationModes } from "@/lib/config";
import { postsWithVersions, thumbFor } from "@/lib/queries";
import { formatEAT } from "@/lib/workflow/schedule";

export default async function Overview() {
  const store = await db();
  const [products, items, runs, audit] = await Promise.all([
    store.list("products"),
    postsWithVersions(),
    store.list("agent_runs"),
    store.list("audit_events", { orderBy: "createdAt", desc: true, limit: 8 }),
  ]);
  const posts = items.map((i) => i.post);
  const count = (s: string) => posts.filter((p) => p.status === s).length;
  const toConfirm = products.filter((p) => p.status === "needs_review").length;
  const upcoming = items.filter((i) => i.post.status === "scheduled" && i.post.scheduledAt).sort((a, b) => a.post.scheduledAt!.localeCompare(b.post.scheduledAt!)).slice(0, 5);
  const review = items.filter((i) => i.post.status === "ready_for_review").slice(0, 6);
  const cost = runs.reduce((s, r) => s + (r.usage?.costUsd ?? 0), 0);
  const modes = integrationModes();
  const stats = [
    { label: "Awaiting review", value: count("ready_for_review"), href: "/approvals", icon: CheckSquare },
    { label: "Scheduled", value: count("scheduled"), href: "/calendar", icon: CalendarDays },
    { label: "Products to confirm", value: toConfirm, href: "/products?status=needs_review", icon: Package },
    { label: "Posts created", value: posts.length, href: "/studio", icon: Sparkles },
  ];
  return (
    <div className="mx-auto max-w-[1200px] px-10 py-8">
      <PageHeader
        title="Overview"
        subtitle="HealthCare Direct (K) Ltd · HealthCare and HandCare"
        actions={<Link href="/studio" className={buttonVariants({ variant: "primary" })}><Sparkles className="size-4" /> New brief</Link>}
      />
      {toConfirm > 0 && (
        <Panel className="mb-6 flex items-center justify-between gap-4 border-[#F3D9A4] bg-[#FFF8EB] px-5 py-4">
          <div>
            <p className="font-medium">{toConfirm} imported products need a person to confirm them</p>
            <p className="text-[13px] text-ink-2">Only confirmed products, and only the selling points you approve, are used in marketing.</p>
          </div>
          <Link href="/products?status=needs_review" className={buttonVariants({ variant: "secondary" })}>Review products</Link>
        </Panel>
      )}
      <div className="grid grid-cols-4 gap-4">
        {stats.map((s) => (
          <Link key={s.label} href={s.href}>
            <Panel className="p-5 transition hover:border-ink-3">
              <s.icon className="mb-6 size-4 text-ink-3" />
              <p className="text-[32px] font-semibold leading-none tracking-tight">{s.value}</p>
              <p className="mt-2 text-[13px] text-ink-2">{s.label}</p>
            </Panel>
          </Link>
        ))}
      </div>
      <div className="mt-8 grid grid-cols-[1fr_360px] gap-6">
        <div>
          <SectionTitle action={<Link href="/approvals" className="text-[13px] text-accent">Open queue <ArrowRight className="inline size-3" /></Link>}>Ready for review</SectionTitle>
          {review.length === 0 ? (
            <Panel className="p-8 text-center text-[14px] text-ink-2">Nothing waiting. Start a brief in the Content Studio.</Panel>
          ) : (
            <div className="grid grid-cols-3 gap-4">
              {review.map(({ post, version }) => (
                <Link key={post.id} href={`/approvals?post=${post.id}`}>
                  <Panel className="overflow-hidden transition hover:border-ink-3">
                    {thumbFor(post, version) && <img src={thumbFor(post, version)!} alt={version?.altText ?? ""} className="aspect-[4/5] w-full object-cover" />}
                    <div className="p-3">
                      <p className="truncate text-[13px] font-medium">{post.title}</p>
                      <div className="mt-2 flex items-center justify-between"><StatusBadge status={post.status} /><span className="mono text-ink-3">QA {post.qa?.score ?? "–"}</span></div>
                    </div>
                  </Panel>
                </Link>
              ))}
            </div>
          )}
        </div>
        <div className="space-y-6">
          <div>
            <SectionTitle>Next scheduled (EAT)</SectionTitle>
            <Panel className="divide-y divide-line">
              {upcoming.length === 0 && <p className="p-4 text-[13px] text-ink-2">No posts scheduled yet.</p>}
              {upcoming.map(({ post }) => (
                <div key={post.id} className="flex items-center justify-between gap-3 px-4 py-3 text-[13px]">
                  <span className="truncate">{post.title}</span>
                  <span className="mono shrink-0 text-ink-2">{formatEAT(post.scheduledAt)}</span>
                </div>
              ))}
            </Panel>
          </div>
          <div>
            <SectionTitle>Integrations</SectionTitle>
            <Panel className="divide-y divide-line">
              {modes.map((m) => (
                <div key={m.name} className="flex items-center justify-between px-4 py-2.5 text-[13px]">
                  <span>{m.name}</span>
                  <Tag tone={m.live ? "ok" : "warn"}>{m.label}</Tag>
                </div>
              ))}
            </Panel>
            <p className="mono mt-2 text-ink-3">AI spend so far: ${cost.toFixed(2)}</p>
          </div>
          <div>
            <SectionTitle>Recent activity</SectionTitle>
            <Panel className="divide-y divide-line">
              {audit.map((a) => (
                <div key={a.id} className={cn("px-4 py-2.5 text-[12px]")}>
                  <span className="mono text-ink-3">{formatEAT(a.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })}</span>{" "}
                  <span className="text-ink-2">{a.action.replace(/[._]/g, " ")}</span>
                </div>
              ))}
            </Panel>
          </div>
        </div>
      </div>
    </div>
  );
}
