import { BrandKit } from "@/components/brand/brand-kit";
import { can, currentUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { learnedPreferences } from "@/lib/agents/pipeline";
import { LAYOUT_LABEL, STYLE_LABEL } from "@/lib/design/presets";

export default async function BrandPage() {
  const store = await db();
  const [[company], brands, assets, preferences, user] = await Promise.all([store.list("company"), store.list("brands"), store.list("assets"), store.list("creative_preferences", { orderBy: "weight", desc: true }), currentUser()]);
  const lp = await learnedPreferences(store);
  const learned = lp.style || lp.layout ? [lp.style && `${STYLE_LABEL[lp.style]} style`, lp.layout && `${LAYOUT_LABEL[lp.layout]} layout`].filter(Boolean).join(", ") : "not enough approvals yet";
  const order = ["parent", "healthcare", "handcare"];
  const references = assets.filter((a) => a.kind === "reference_design" || a.kind === "document" || a.kind === "previous_post" || (a.kind === "logo" && a.tags.includes("from catalogue"))).map((a) => ({ id: a.id, name: a.originalName, isImage: a.mimeType.startsWith("image/") }));
  return <BrandKit company={company} brands={brands.sort((a, b) => order.indexOf(a.key) - order.indexOf(b.key))} references={references} preferences={preferences} learned={learned} canEdit={!!user && can(user, "brand.edit")} />;
}
