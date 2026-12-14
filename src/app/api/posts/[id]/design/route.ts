import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { renderSlides } from "@/lib/agents/designer";
import { runQA } from "@/lib/agents/qa";
import { productFacts } from "@/lib/agents/facts";
import { serverMeasurer } from "@/lib/design/fonts-server";
import { createVersion, WorkflowError } from "@/lib/workflow/lifecycle";
import type { DesignDoc, FormatKey, Product, Slide } from "@/lib/types";

/** Saves designs edited in the visual editor as a new version (re-rendered and re-checked). */
export async function PUT(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser("content.edit");
    const { id } = await params;
    const b = await body<{ slides: { designs: Partial<Record<FormatKey, DesignDoc>> }[]; summary?: string }>(req);
    const store = await db();
    const post = await store.get("posts", id);
    if (!post?.currentVersionId) throw new WorkflowError("Post not found", 404);
    const v = (await store.get("post_versions", post.currentVersionId))!;
    if (!Array.isArray(b.slides) || b.slides.length !== v.slides.length) throw new WorkflowError("Slide count does not match the post.", 400);
    const slides: Slide[] = b.slides.map((s) => ({ designs: s.designs, renders: {} }));
    const rendered = await renderSlides(store, slides, id);
    const products = (await Promise.all(post.productIds.map((p) => store.get("products", p)))).filter(Boolean) as Product[];
    const assets = new Map((await store.list("assets")).map((a) => [a.id, a]));
    const headline = (rendered[0].designs[post.formats[0]]?.layers.find((l) => l.role === "headline") as { text?: string } | undefined)?.text ?? v.headline;
    const qa = runQA(
      { designs: rendered.flatMap((s) => Object.values(s.designs) as DesignDoc[]), headline, captions: v.captions, hashtags: v.hashtags, altText: v.altText, bullets: [], facts: products.map(productFacts), assets, sensitive: false, medical: false },
      serverMeasurer(),
    );
    const { post: updated } = await createVersion(store, post, { slides: rendered, copy: { ...v.copy, headline }, settings: v.settings, headline, captions: v.captions, hashtags: v.hashtags, altText: v.altText, cta: v.cta }, user.id, b.summary ?? "Edited in the visual editor");
    await store.insert("feedback_events", { postId: id, versionId: updated.currentVersionId!, kind: "edited", style: post.style, layout: v.settings.layout });
    return json(await store.update("posts", id, { qa, status: "ready_for_review" }));
  });
}
