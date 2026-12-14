import { ApprovalQueue } from "@/components/approvals/queue";
import { can, currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { postsWithVersions } from "@/lib/queries";

export default async function Approvals({ searchParams }: { searchParams: Promise<{ post?: string }> }) {
  const { post } = await searchParams;
  const [items, products, user] = await Promise.all([postsWithVersions(), (await db()).list("products"), currentUser()]);
  return <ApprovalQueue items={items} productNames={Object.fromEntries(products.map((p) => [p.id, p.name]))} initialPost={post} canApprove={!!user && can(user, "content.approve")} />;
}
