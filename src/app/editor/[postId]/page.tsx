import { notFound } from "next/navigation";
import { Editor } from "@/components/editor/editor";
import { db } from "@/lib/db";
import type { FormatKey } from "@/lib/types";

export default async function EditorPage({ params, searchParams }: { params: Promise<{ postId: string }>; searchParams: Promise<{ format?: string; slide?: string }> }) {
  const { postId } = await params;
  const sp = await searchParams;
  const store = await db();
  const post = await store.get("posts", postId);
  if (!post?.currentVersionId) notFound();
  const version = (await store.get("post_versions", post.currentVersionId))!;
  const products = (await Promise.all(post.productIds.map((id) => store.get("products", id)))).filter((p) => p !== null);
  const assets = await store.list("assets");
  const images = products.flatMap((p) =>
    assets.filter((a) => a.productId === p.id && (a.kind === "cutout" || a.kind === "product_photo" || a.kind === "packaging_photo")).map((a) => ({ id: a.id, label: `${p.name} · ${a.kind === "cutout" ? "cut-out" : a.kind === "packaging_photo" ? "packaging" : "photo"}${a.isPlaceholder ? " (placeholder)" : ""}` })),
  );
  const brandKey = version.slides[0]?.designs[post.formats[0]]?.brand ?? "parent";
  const brand = (await store.list("brands")).find((b) => b.key === brandKey);
  const palette = brand ? [brand.colors.primary, brand.colors.secondary, brand.colors.accent, brand.colors.ink, brand.colors.paper, "#FFFFFF"] : ["#0E1A1F", "#FFFFFF"];
  const format = (post.formats.includes(sp.format as FormatKey) ? sp.format : post.formats[0]) as FormatKey;
  return (
    <Editor
      postId={post.id}
      title={post.title}
      versionNumber={version.number}
      status={post.status}
      slides={version.slides}
      formats={post.formats}
      initialFormat={format}
      initialSlide={Number(sp.slide ?? 0) || 0}
      images={images}
      palette={palette}
      handle={brand?.name ?? "HealthCare Direct"}
      caption={version.captions.instagram}
    />
  );
}
