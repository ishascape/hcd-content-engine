import Link from "next/link";
import { notFound } from "next/navigation";
import { ChevronLeft } from "lucide-react";
import { Panel, PageHeader, SectionTitle, StatusBadge, Tag, buttonVariants } from "@/components/ui";
import { db } from "@/lib/db";
import { postsWithVersions, thumbFor } from "@/lib/queries";
import { formatEAT } from "@/lib/workflow/schedule";

export default async function CampaignPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  const store = await db();
  const c = await store.get("campaigns", id);
  if (!c) notFound();
  const [items, products] = await Promise.all([postsWithVersions({ campaignId: id }), store.list("products")]);
  const names = new Map(products.map((p) => [p.id, p.name]));
  const sorted = items.filter((i) => i.post.status !== "archived").sort((a, b) => (a.post.scheduledAt ?? a.post.proposedAt ?? "").localeCompare(b.post.scheduledAt ?? b.post.proposedAt ?? ""));
  const conv = items.find((i) => i.post.conversationId)?.post.conversationId;
  return (
    <div className="mx-auto max-w-[1200px] px-10 py-8">
      <Link href="/campaigns" className="mb-4 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink"><ChevronLeft className="size-4" /> Campaigns</Link>
      <PageHeader title={c.name} subtitle={c.objective} actions={<>{conv && <Link href={`/studio/${conv}`} className={buttonVariants()}>Open in studio</Link>}<Link href="/approvals" className={buttonVariants({ variant: "primary" })}>Review posts</Link></>} />
      <div className="mb-8 grid grid-cols-4 gap-4 text-[13px]">
        <Panel className="p-4"><p className="text-ink-3">Audience</p><p className="mt-1">{c.audience}</p></Panel>
        <Panel className="p-4"><p className="text-ink-3">Products</p><p className="mt-1">{c.productIds.map((p) => names.get(p) ?? p).join(", ")}</p></Panel>
        <Panel className="p-4"><p className="text-ink-3">Cadence</p><p className="mt-1">{c.cadence ?? "–"}</p></Panel>
        <Panel className="p-4"><p className="text-ink-3">Platforms</p><p className="mt-1">{c.platforms.map((p) => (p === "instagram" ? "Instagram" : "Facebook")).join(", ")}</p></Panel>
      </div>
      {c.messages.length > 0 && <div className="mb-8"><SectionTitle>Key messages</SectionTitle><div className="flex flex-wrap gap-2">{c.messages.map((m) => <Tag key={m}>{m}</Tag>)}</div></div>}
      <SectionTitle>Posts and proposed schedule (EAT)</SectionTitle>
      <Panel className="divide-y divide-line">
        {sorted.map(({ post, version }) => (
          <Link key={post.id} href={`/approvals?post=${post.id}`} className="grid grid-cols-[64px_1fr_auto] items-center gap-4 px-4 py-3 hover:bg-subtle">
            {thumbFor(post, version) ? <img src={thumbFor(post, version)!} alt="" className="size-16 rounded-md object-cover" /> : <div className="size-16 rounded-md bg-subtle" />}
            <div className="min-w-0"><p className="truncate text-[14px] font-medium">{post.title}</p><p className="truncate text-[12px] text-ink-2">{post.angle} · {post.audience}</p></div>
            <div className="flex items-center gap-3"><span className="mono text-ink-2">{formatEAT(post.scheduledAt ?? post.proposedAt)}</span><StatusBadge status={post.status} /></div>
          </Link>
        ))}
      </Panel>
    </div>
  );
}
