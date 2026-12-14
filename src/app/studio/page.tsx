import Link from "next/link";
import { Panel, PageHeader, SectionTitle } from "@/components/ui";
import { NewBrief } from "@/components/studio/new-brief";
import { db } from "@/lib/db";
import { AUDIENCES, STYLES } from "@/lib/design/presets";
import { pickerProducts } from "@/lib/picker";
import { formatEAT } from "@/lib/workflow/schedule";

export default async function StudioIndex({ searchParams }: { searchParams: Promise<{ campaign?: string }> }) {
  const { campaign } = await searchParams;
  const store = await db();
  const [products, assets, conversations] = await Promise.all([store.list("products"), store.list("assets"), store.list("conversations", { orderBy: "updatedAt", desc: true })]);
  return (
    <div className="mx-auto max-w-[1200px] px-10 py-8">
      <PageHeader title="Content Studio" subtitle="Choose products, write a brief, then refine the results in conversation." />
      <NewBrief products={pickerProducts(products, assets)} audiences={AUDIENCES} styles={STYLES.map((s) => ({ key: s.key, label: s.label }))} campaignId={campaign} />
      <div className="mt-10">
        <SectionTitle>Recent briefs</SectionTitle>
        {conversations.length === 0 ? (
          <p className="text-[14px] text-ink-2">No briefs yet.</p>
        ) : (
          <Panel className="divide-y divide-line">
            {conversations.map((c) => (
              <Link key={c.id} href={`/studio/${c.id}`} className="flex items-center justify-between px-5 py-3 text-[14px] hover:bg-subtle">
                <span className="truncate">{c.title}</span>
                <span className="mono shrink-0 text-ink-3">{formatEAT(c.updatedAt)}</span>
              </Link>
            ))}
          </Panel>
        )}
      </div>
    </div>
  );
}
