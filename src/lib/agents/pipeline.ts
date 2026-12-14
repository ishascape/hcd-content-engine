import "server-only";
import { nanoid } from "nanoid";
import { getImageProvider } from "../ai/image";
import { getLLM } from "../ai/llm";
import { saveAsset } from "../assets";
import type { Store } from "../db/store";
import { serverMeasurer } from "../design/fonts-server";
import { STYLE_LAYOUTS } from "../design/presets";
import { trackAgent, updateJob } from "../jobs";
import type {
  ChatMessage,
  CreativeStyle,
  DesignDoc,
  FormatKey,
  ImageLayer,
  LayoutKey,
  Platform,
  Post,
  PostCopy,
  PostVersion,
  Product,
  Slide,
  TextLayer,
} from "../types";
import { audit } from "../workflow/audit";
import { createVersion } from "../workflow/lifecycle";
import { proposeSchedule } from "../workflow/schedule";
import type { AgentContext } from "./context";
import { runCopywriter, type PlannedPost } from "./copywriter";
import { runCreativeDirector } from "./creative";
import { composeSlides, renderSlides, slideSpecs } from "./designer";
import { isUsable, productFacts } from "./facts";
import { runQA } from "./qa";
import { runReviser } from "./reviser";
import type { Copy, Direction, RevisionOp } from "./schemas";
import { runStrategist } from "./strategist";

export interface GenerateInput {
  conversationId: string | null;
  brief: string;
  productIds: string[];
  audience: string | null;
  platforms: Platform[];
  formats: FormatKey[];
  style: CreativeStyle | "auto";
  count?: number | null;
  campaignId?: string | null;
  actor: string;
}

export interface ReviseInput {
  postId: string;
  instruction: string;
  conversationId: string | null;
  actor: string;
}

const MEDICAL = /exam|surgical|gauze|bandage|mask|swab|diaper|first aid|medical/i;
const SENSITIVE = /diaper|incontinen|continence/i;

export async function buildContext(store: Store, productIds: string[], platforms: Platform[]): Promise<{ ctx: AgentContext; products: Product[]; rejected: Product[] }> {
  const [companyRows, brands, all, preferences, recentPosts] = await Promise.all([
    store.list("company"),
    store.list("brands"),
    store.list("products"),
    store.list("creative_preferences"),
    store.list("posts", { orderBy: "createdAt", desc: true, limit: 30 }),
  ]);
  const chosen = productIds.length ? all.filter((p) => productIds.includes(p.id)) : [];
  const products = chosen.filter(isUsable);
  const rejected = chosen.filter((p) => !isUsable(p));
  return {
    ctx: {
      company: companyRows[0],
      brands,
      products: products.map(productFacts),
      preferences,
      recentHeadlines: recentPosts.map((p) => p.title),
      platforms,
    },
    products,
    rejected,
  };
}

/** Learned preferences: approvals pull a style/layout up, rejections and revision requests push it down. */
export async function learnedPreferences(store: Store): Promise<{ style?: CreativeStyle; layout?: LayoutKey }> {
  const events = await store.list("feedback_events", { orderBy: "createdAt", desc: true, limit: 200 });
  const score = (key: "style" | "layout") => {
    const m = new Map<string, number>();
    for (const e of events) {
      const w = e.kind === "approved" ? 1 : e.kind === "rejected" ? -1 : e.kind === "revision_requested" ? -0.3 : 0;
      m.set(e[key], (m.get(e[key]) ?? 0) + w);
    }
    const best = [...m.entries()].sort((a, b) => b[1] - a[1])[0];
    return best && best[1] >= 2 ? best[0] : undefined;
  };
  return { style: score("style") as CreativeStyle | undefined, layout: score("layout") as LayoutKey | undefined };
}

async function appendMessage(store: Store, conversationId: string | null, msg: Omit<ChatMessage, "id" | "at">) {
  if (!conversationId) return;
  const conv = await store.get("conversations", conversationId);
  if (!conv) return;
  await store.update("conversations", conversationId, { messages: [...conv.messages, { ...msg, id: nanoid(10), at: new Date().toISOString() }] });
}

function toPostCopy(c: Copy): PostCopy {
  return { ...c, badge: c.badge ?? null };
}

function seedFrom(s: string) {
  let h = 2166136261;
  for (let i = 0; i < s.length; i++) h = Math.imul(h ^ s.charCodeAt(i), 16777619);
  return h >>> 0;
}

async function qaFor(store: Store, ctx: AgentContext, products: Product[], slides: Slide[], copy: PostCopy) {
  const assets = new Map((await store.list("assets")).map((a) => [a.id, a]));
  const facts = products.map(productFacts);
  return runQA(
    {
      designs: slides.flatMap((s) => Object.values(s.designs) as DesignDoc[]),
      headline: copy.headline,
      captions: { instagram: copy.captionInstagram, facebook: copy.captionFacebook },
      hashtags: copy.hashtags,
      altText: copy.altText,
      bullets: [...copy.bullets, ...copy.slides.flatMap((s) => s.bullets), ...copy.columns.flatMap((c) => c.points)],
      facts,
      assets,
      sensitive: products.some((p) => SENSITIVE.test(`${p.name} ${p.category}`)),
      medical: products.some((p) => MEDICAL.test(`${p.name} ${p.category}`)),
    },
    serverMeasurer(),
  );
}

async function maybeBackground(store: Store, direction: Direction, jobId: string | null) {
  const provider = getImageProvider();
  if (!direction.useGeneratedBackground || !provider.live) return null;
  return trackAgent(store, jobId, "designer", { provider: provider.name, simulated: false, input: { prompt: direction.backgroundPrompt } }, async () => {
    const img = await provider.generateBackground({ prompt: direction.backgroundPrompt, width: 1080, height: 1350 });
    if (!img) return { output: null };
    const asset = await saveAsset(store, img.data, { kind: "generated_background", mimeType: img.mimeType, originalName: "background.png", notes: direction.backgroundPrompt });
    return { output: asset.id, usage: { inputTokens: 0, outputTokens: 0, costUsd: img.costUsd } };
  });
}

// ---------------------------------------------------------------- generation

export async function runGeneration(store: Store, jobId: string, input: GenerateInput) {
  const llm = getLLM();
  const providerName = llm?.name ?? "demo-rules";
  const simulated = !llm;
  await updateJob(store, jobId, { status: "running", step: "Reading the brief", progress: 0.05 });
  const { ctx, products, rejected } = await buildContext(store, input.productIds, input.platforms);
  if (products.length === 0) {
    const reason = rejected.length
      ? `These products still need a person to confirm their details before they can be used in marketing: ${rejected.map((p) => p.name).join(", ")}. Review them in the Product Library.`
      : "Select at least one confirmed product from the Product Library.";
    await appendMessage(store, input.conversationId, { role: "assistant", text: reason });
    await updateJob(store, jobId, { status: "failed", error: reason, step: "Needs confirmed products" });
    return;
  }
  const prefs = await learnedPreferences(store);

  const plan = await trackAgent(store, jobId, "strategist", { provider: providerName, simulated, input: { brief: input.brief, audience: input.audience, products: ctx.products.map((p) => p.id) } }, async () => {
    const r = await runStrategist(ctx, { brief: input.brief, audience: input.audience, requestedCount: input.count }, llm);
    return { output: r.plan, usage: r.usage };
  });
  await updateJob(store, jobId, { step: `Planned ${plan.posts.length} posts`, progress: 0.15 });

  let campaignId = input.campaignId ?? null;
  if (!campaignId && plan.posts.length > 1) {
    const c = await store.insert("campaigns", {
      name: plan.campaignName,
      objective: plan.objective,
      productIds: products.map((p) => p.id),
      audience: plan.audience,
      industries: plan.industries,
      startDate: null,
      endDate: null,
      platforms: input.platforms,
      creativeDirection: input.style === "auto" ? "Varied, chosen per post by the Creative Director" : input.style,
      messages: [],
      status: "in_review",
      cadence: plan.cadence,
    });
    campaignId = c.id;
  }

  const campaignSlug = (plan.campaignName || "hcd").toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/(^-|-$)/g, "").slice(0, 40);
  const taken = (await store.list("posts")).map((p) => p.scheduledAt ?? p.proposedAt).filter(Boolean) as string[];
  const perWeek = Number(plan.cadence.match(/\b(\d)\b/)?.[1] ?? 3);
  const slots = proposeSchedule(plan.posts.length, { perWeek, taken });
  const created: Post[] = [];
  const messages: string[] = [];
  const lastLayouts: LayoutKey[] = [];

  for (let i = 0; i < plan.posts.length; i++) {
    const planned = plan.posts[i];
    const progressBase = 0.15 + (0.8 * i) / plan.posts.length;
    await updateJob(store, jobId, { step: `Post ${i + 1} of ${plan.posts.length}: writing copy`, progress: progressBase });
    const copy = await trackAgent(store, jobId, "copywriter", { provider: providerName, simulated, input: planned }, async () => {
      const r = await runCopywriter(ctx, { post: planned, campaignSlug }, i, llm);
      return { output: r.copy, usage: r.usage };
    });
    const direction = await trackAgent(store, jobId, "creative_director", { provider: providerName, simulated, input: { post: planned, style: input.style, prefs } }, async () => {
      const r = await runCreativeDirector(ctx, planned, i, input.style, prefs, llm);
      return { output: r.direction, usage: r.usage };
    });
    // Never repeat the previous post's layout: campaigns should not look templated.
    const prevLayout = lastLayouts[lastLayouts.length - 1];
    if (prevLayout && direction.layout === prevLayout && planned.contentType !== "carousel") {
      const pool = [...STYLE_LAYOUTS[direction.style], "hero_split", "centered_stage", "feature_list", "editorial_frame"] as LayoutKey[];
      direction.layout = pool.find((l) => l !== prevLayout && l !== "comparison" && l !== "edu_card") ?? direction.layout;
    }
    lastLayouts.push(direction.layout);
    const postProducts = planned.productIds.map((id) => products.find((p) => p.id === id)!).filter(Boolean);
    const brand = ctx.brands.find((b) => b.key === postProducts[0].brand) ?? ctx.brands[0];
    const parent = ctx.brands.find((b) => b.key === "parent") ?? brand;

    const post = await store.insert("posts", {
      title: planned.title,
      conversationId: input.conversationId,
      campaignId,
      briefId: jobId,
      contentType: planned.contentType,
      platforms: input.platforms,
      formats: input.formats,
      productIds: planned.productIds,
      audience: planned.audience,
      industries: [planned.audience],
      concept: planned.concept,
      angle: planned.angle,
      style: direction.style,
      status: "generating",
      currentVersionId: null,
      approvedVersionId: null,
      approvedBy: null,
      approvedAt: null,
      scheduledAt: null,
      proposedAt: slots[i] ?? null,
      qa: null,
      publishResults: [],
    });

    await updateJob(store, jobId, { step: `Post ${i + 1} of ${plan.posts.length}: designing`, progress: progressBase + 0.3 / plan.posts.length });
    const bgAssetId = await maybeBackground(store, direction, jobId);
    const seed = seedFrom(post.id);
    const pc = toPostCopy(copy);
    const slides = await trackAgent(store, jobId, "designer", { provider: "composer-v1", simulated: false, input: { direction, formats: input.formats } }, async () => {
      const specs = slideSpecs(planned.contentType, direction.layout, direction.style, copy, planned.productIds);
      const composed = await composeSlides({ store, brand, parent, company: ctx.company, specs, products: postProducts, formats: input.formats, seed, productScale: direction.productScale, backgroundAssetId: bgAssetId });
      const rendered = await renderSlides(store, composed, post.id);
      return { output: rendered };
    });

    await updateJob(store, jobId, { step: `Post ${i + 1} of ${plan.posts.length}: quality checks`, progress: progressBase + 0.6 / plan.posts.length });
    const qa = await trackAgent(store, jobId, "qa", { provider: "rules-v1", simulated: false, input: { postId: post.id } }, async () => ({ output: await qaFor(store, ctx, postProducts, slides, pc) }));

    const { post: withVersion } = await createVersion(
      store,
      post,
      {
        slides,
        copy: pc,
        settings: { style: direction.style, layout: direction.layout, seed, productScale: direction.productScale, textDensity: "normal", backgroundAssetId: bgAssetId, rationale: direction.rationale },
        headline: copy.headline,
        captions: { instagram: copy.captionInstagram, facebook: copy.captionFacebook },
        hashtags: copy.hashtags,
        altText: copy.altText,
        cta: copy.cta,
      },
      "ai",
      "Generated from brief",
    );
    const final = await store.update("posts", withVersion.id, { status: "ready_for_review", qa });
    created.push(final);
    messages.push(`${i + 1}. ${planned.title} (${direction.style.replace(/_/g, " ")}, QA ${qa.score}${qa.passed ? "" : ", needs fixes"})`);
  }

  const summary = [
    simulated ? "Demo AI (rule-based templates, no LLM) produced this plan." : `Planned and written with ${providerName}.`,
    plan.summary,
    `Suggested cadence: ${plan.cadence}`,
    ...messages,
    "Proposed publishing times are shown on each post. Nothing is scheduled until you approve it.",
  ].join("\n");
  await appendMessage(store, input.conversationId, { role: "assistant", text: summary, postIds: created.map((p) => p.id), jobId });
  if (input.conversationId && campaignId) await store.update("conversations", input.conversationId, { campaignId });
  await audit(store, input.actor, "generation.completed", "job", jobId, { posts: created.length, simulated });
  await updateJob(store, jobId, { status: "succeeded", progress: 1, step: "Ready for review", result: { postIds: created.map((p) => p.id), campaignId } });
}

// ---------------------------------------------------------------- revisions

function mapDesigns(slides: Slide[], fn: (d: DesignDoc) => DesignDoc): Slide[] {
  return slides.map((s) => ({ designs: Object.fromEntries(Object.entries(s.designs).map(([k, d]) => [k, fn(structuredClone(d as DesignDoc))])) as Slide["designs"], renders: {} }));
}

function scaleProduct(d: DesignDoc, factor: number): DesignDoc {
  for (const l of d.layers) {
    if (l.role !== "product") continue;
    const cx = l.x + l.width / 2;
    const bottom = l.y + l.height;
    let w = l.width * factor;
    let h = l.height * factor;
    const maxW = d.width * 0.95;
    const maxH = d.height * 0.8;
    const k = Math.min(1, maxW / w, maxH / h);
    w *= k;
    h *= k;
    l.width = w;
    l.height = h;
    l.x = Math.max(0, Math.min(d.width - w, cx - w / 2));
    l.y = Math.max(0, Math.min(d.height - h, bottom - h));
  }
  return d;
}

function applyText(d: DesignDoc, copy: PostCopy): DesignDoc {
  let bullet = 0;
  for (const l of d.layers) {
    if (l.type !== "text") continue;
    const t = l as TextLayer;
    if (t.role === "headline" && d.layout !== "cta_end") t.text = copy.headline;
    else if (t.role === "subhead" && t.name === "Supporting text") t.text = copy.subhead;
    else if (t.name === "Eyebrow") t.text = copy.eyebrow;
    else if (t.role === "cta") t.text = t.text.endsWith("→") ? `${copy.cta}  →` : copy.cta;
    else if (t.role === "bullet") {
      if (copy.bullets[bullet]) t.text = copy.bullets[bullet];
      bullet++;
    }
  }
  return d;
}

function replaceProductImage(d: DesignDoc, fromId: string, toAssetId: string, aspect: number, name: string): DesignDoc {
  d.meta.productIds = d.meta.productIds.map((id) => (id === fromId ? "__new" : id));
  for (const l of d.layers) {
    if (l.type !== "image" || l.role !== "product") continue;
    const img = l as ImageLayer;
    // Keep the same footprint, refit to the new photo's proportions (bottom-centre anchored).
    const cx = img.x + img.width / 2;
    const bottom = img.y + img.height;
    const area = Math.max(img.width, img.height);
    let w = aspect >= 1 ? area : area * aspect;
    let h = aspect >= 1 ? area / aspect : area;
    const k = Math.min(1, (d.width * 0.95) / w, (d.height * 0.8) / h);
    w *= k;
    h *= k;
    Object.assign(img, { assetId: toAssetId, name, width: w, height: h, x: Math.max(0, cx - w / 2), y: Math.max(0, bottom - h) });
  }
  return d;
}

export async function runRevision(store: Store, jobId: string, input: ReviseInput) {
  const llm = getLLM();
  const providerName = llm?.name ?? "demo-rules";
  const simulated = !llm;
  await updateJob(store, jobId, { status: "running", step: "Understanding the request", progress: 0.1 });
  const post = await store.get("posts", input.postId);
  if (!post?.currentVersionId) throw new Error("Post not found");
  const version = (await store.get("post_versions", post.currentVersionId)) as PostVersion;
  const { ctx: fullCtx } = await buildContext(store, (await store.list("products")).map((p) => p.id), post.platforms);
  const revision = await trackAgent(store, jobId, "reviser", { provider: providerName, simulated, input: { instruction: input.instruction } }, async () => {
    const r = await runReviser(fullCtx, input.instruction, { title: post.title, audience: post.audience, style: post.style, layout: version.settings.layout, copy: { headline: version.copy.headline, subhead: version.copy.subhead, bullets: version.copy.bullets, cta: version.copy.cta }, productIds: post.productIds }, llm);
    return { output: r.revision, usage: r.usage };
  });

  let productIds = [...post.productIds];
  const settings = { ...version.settings };
  let copy = structuredClone(version.copy);
  let slides = structuredClone(version.slides);
  let recompose = false;
  let audience = post.audience;
  const notes: string[] = [];
  const variations: RevisionOp[] = [];

  for (const op of revision.ops) {
    switch (op.op) {
      case "scale_product":
        settings.productScale = Math.max(0.5, Math.min(1.6, settings.productScale * op.factor));
        slides = mapDesigns(slides, (d) => scaleProduct(d, op.factor));
        break;
      case "set_background":
        if (op.mode === "generated") {
          const provider = getImageProvider();
          if (!provider.live) {
            notes.push("Generated backgrounds need an image provider (IMAGE_PROVIDER=openai). In demo mode the background stays procedural.");
            break;
          }
          const id = await maybeBackground(store, { style: settings.style, layout: settings.layout, backgroundPrompt: `${post.audience} setting`, useGeneratedBackground: true, productScale: 1, rationale: "" }, jobId);
          settings.backgroundAssetId = id;
          recompose = true;
          break;
        }
        slides = mapDesigns(slides, (d) => {
          for (const l of d.layers) {
            if (l.role === "decor" && !l.name.startsWith("Bullet") && !l.name.startsWith("Progress") && !l.name.includes("panel") && !l.name.includes("block")) l.hidden = true;
            if (l.role === "background" && l.type === "image") l.hidden = true;
            if (l.role === "background" && l.name === "Legibility scrim") l.hidden = true;
            if (l.role === "background" && l.type === "shape" && l.name === "Background") {
              const color = op.color ?? (op.mode === "solid" ? "#FFFFFF" : d.palette.paper);
              l.fill = { type: "solid", color: op.mode === "solid" ? color : (l.fill?.type === "solid" ? l.fill.color : d.palette.paper) ?? color };
            }
            if (op.mode === "solid" && (l.name.includes("panel") || l.name.includes("circle") || l.name === "Arch")) l.hidden = true;
          }
          return d;
        });
        if (op.mode !== "solid") settings.backgroundAssetId = null;
        break;
      case "set_style":
        settings.style = op.style;
        if (!STYLE_LAYOUTS[op.style].includes(settings.layout) && settings.layout !== "edu_card") settings.layout = STYLE_LAYOUTS[op.style][0];
        recompose = true;
        break;
      case "set_layout":
        settings.layout = op.layout;
        recompose = true;
        break;
      case "premium":
        settings.style = "minimal_premium";
        if (!["centered_stage", "editorial_frame", "hero_split"].includes(settings.layout)) settings.layout = "centered_stage";
        settings.textDensity = "reduced";
        copy.bullets = copy.bullets.slice(0, 2);
        recompose = true;
        break;
      case "reduce_text":
        settings.textDensity = "reduced";
        copy.bullets = copy.bullets.slice(0, 2);
        if (copy.subhead.split(" ").length > 12) copy.subhead = copy.subhead.split(/[.;]/)[0];
        recompose = true;
        break;
      case "set_text":
        if (op.role === "headline") copy.headline = op.text;
        if (op.role === "subhead") copy.subhead = op.text;
        if (op.role === "cta") copy.cta = op.text;
        if (op.role === "eyebrow") copy.eyebrow = op.text;
        slides = mapDesigns(slides, (d) => applyText(d, copy));
        break;
      case "rewrite_copy":
      case "replace_product": {
        if (op.op === "replace_product") {
          const target = await store.get("products", op.productId);
          if (!target || !isUsable(target)) {
            notes.push(`${target?.name ?? "That product"} needs to be confirmed in the Product Library first.`);
            break;
          }
          const from = productIds[0];
          productIds = [target.id, ...productIds.slice(1)];
          const asset = target.primaryImageAssetId ? await store.get("assets", target.primaryImageAssetId) : null;
          if (asset) slides = mapDesigns(slides, (d) => replaceProductImage(d, from, asset.id, (asset.width ?? 1) / (asset.height ?? 1), target.name));
          for (const s of slides) for (const d of Object.values(s.designs) as DesignDoc[]) d.meta.productIds = d.meta.productIds.map((id) => (id === "__new" ? target.id : id));
        }
        if (op.op === "rewrite_copy" && op.audience) audience = op.audience;
        const { ctx } = await buildContext(store, productIds, post.platforms);
        const planned: PlannedPost = { title: post.title, productIds, audience, angle: post.angle, concept: post.concept, contentType: post.contentType as PlannedPost["contentType"], slideCount: slides.length };
        const fresh = await trackAgent(store, jobId, "copywriter", { provider: providerName, simulated, input: { planned, instruction: input.instruction } }, async () => {
          const r = await runCopywriter(ctx, { post: planned, campaignSlug: post.campaignId ?? "hcd", instruction: op.op === "rewrite_copy" ? op.instruction : undefined }, 0, llm);
          return { output: r.copy, usage: r.usage };
        });
        const bulletCountChanged = fresh.bullets.length !== copy.bullets.length;
        copy = toPostCopy(fresh);
        if (bulletCountChanged || slides.length > 1) recompose = true;
        else slides = mapDesigns(slides, (d) => applyText(d, copy));
        break;
      }
      case "variations":
        variations.push(op);
        break;
    }
  }

  const { ctx } = await buildContext(store, productIds, post.platforms);
  const products = (await Promise.all(productIds.map((id) => store.get("products", id)))).filter(Boolean) as Product[];
  const brand = ctx.brands.find((b) => b.key === products[0]?.brand) ?? ctx.brands[0];
  const parent = ctx.brands.find((b) => b.key === "parent") ?? brand;

  const nonVariationOps = revision.ops.filter((o) => o.op !== "variations");
  if (nonVariationOps.length > 0) {
    await updateJob(store, jobId, { step: recompose ? "Recomposing the design" : "Editing the existing design", progress: 0.5 });
    if (recompose) {
      const specs = slideSpecs(post.contentType, settings.layout, settings.style, { ...copy, badge: copy.badge }, productIds);
      slides = await composeSlides({ store, brand, parent, company: ctx.company, specs, products, formats: post.formats, seed: settings.seed, productScale: settings.productScale, textDensity: settings.textDensity, backgroundAssetId: settings.backgroundAssetId });
    }
    slides = await trackAgent(store, jobId, "designer", { provider: "composer-v1", simulated: false, input: { recompose, ops: nonVariationOps } }, async () => ({ output: await renderSlides(store, slides, post.id) }));
    const qa = await trackAgent(store, jobId, "qa", { provider: "rules-v1", simulated: false, input: { postId: post.id } }, async () => ({ output: await qaFor(store, ctx, products, slides, copy) }));
    const { post: updated } = await createVersion(
      store,
      post,
      { slides, copy, settings, headline: copy.headline, captions: { instagram: copy.captionInstagram, facebook: copy.captionFacebook }, hashtags: copy.hashtags, altText: copy.altText, cta: copy.cta },
      input.actor,
      `Revision: ${input.instruction}`,
    );
    await store.update("posts", updated.id, { status: "ready_for_review", qa, style: settings.style, productIds, audience });
  }

  const variationIds: string[] = [];
  for (const v of variations) {
    if (v.op !== "variations") continue;
    const layouts = STYLE_LAYOUTS[settings.style].filter((l) => l !== settings.layout);
    for (let k = 0; k < v.count; k++) {
      const layout = layouts[k % Math.max(1, layouts.length)] ?? settings.layout;
      const vSeed = settings.seed + 101 * (k + 1);
      const clone = await store.insert("posts", { ...post, id: undefined, title: `${post.title} (variation ${k + 1})`, status: "generating", currentVersionId: null, approvedVersionId: null, approvedBy: null, approvedAt: null, scheduledAt: null, qa: null, publishResults: [] } as Omit<Post, "id" | "createdAt" | "updatedAt">);
      const specs = slideSpecs(post.contentType, layout, settings.style, { ...copy, badge: copy.badge }, productIds);
      let vSlides = await composeSlides({ store, brand, parent, company: ctx.company, specs, products, formats: post.formats, seed: vSeed, productScale: settings.productScale, textDensity: settings.textDensity, backgroundAssetId: settings.backgroundAssetId });
      vSlides = await renderSlides(store, vSlides, clone.id);
      const qa = await qaFor(store, ctx, products, vSlides, copy);
      const { post: withV } = await createVersion(store, clone, { slides: vSlides, copy, settings: { ...settings, layout, seed: vSeed }, headline: copy.headline, captions: { instagram: copy.captionInstagram, facebook: copy.captionFacebook }, hashtags: copy.hashtags, altText: copy.altText, cta: copy.cta }, input.actor, `Variation of “${post.title}”`);
      await store.update("posts", withV.id, { status: "ready_for_review", qa });
      variationIds.push(clone.id);
    }
  }

  const text = [simulated ? `${revision.summary} (demo reviser: keyword rules)` : revision.summary, ...notes, variationIds.length ? `Created ${variationIds.length} variation${variationIds.length === 1 ? "" : "s"}.` : "", post.status === "approved" || post.status === "scheduled" ? "This post was approved, so the change cleared its approval. It needs approving again." : ""]
    .filter(Boolean)
    .join("\n");
  await appendMessage(store, input.conversationId, { role: "assistant", text, postIds: [post.id, ...variationIds], jobId });
  await updateJob(store, jobId, { status: "succeeded", progress: 1, step: "Done", result: { postId: post.id, variationIds } });
}
