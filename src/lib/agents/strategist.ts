import type { LLMProvider, LLMUsage } from "../ai/llm";
import type { ContentType } from "../types";
import { brandRules, detectAudiences, SAFETY_RULES, type AgentContext } from "./context";
import { PlanSchema, type Plan } from "./schemas";

export interface StrategistInput {
  brief: string;
  audience: string | null;
  requestedCount?: number | null;
}

const NUMBER_WORDS: Record<string, number> = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, seven: 7, eight: 8, nine: 9, ten: 10, eleven: 11, twelve: 12, fifteen: 15, twenty: 20 };

export function detectCount(brief: string): number {
  const b = brief.toLowerCase();
  if (/\bmonth/.test(b)) return 12;
  if (/\btwo[- ]weeks?\b|\b2[- ]weeks?\b|fortnight/.test(b)) return 6;
  if (/\bweek/.test(b) && !/\bweeks\b/.test(b)) return 3;
  const m = b.match(/\b(\d{1,2})\s+([\w-]+\s+){0,5}(posts?|graphics?|ads?|adverts?|designs?|pieces|variations)\b/);
  if (m) return Math.min(30, Number(m[1]));
  const w = b.match(/\b(one|two|three|four|five|six|seven|eight|nine|ten|eleven|twelve|fifteen|twenty)\s+([\w-]+\s+){0,5}(posts?|graphics?|ads?|adverts?|designs?|pieces)\b/);
  if (w) return NUMBER_WORDS[w[1]];
  if (/\ba post\b|\bone post\b|\ban ad\b|\ba graphic\b/.test(b)) return 1;
  return 3;
}

interface AngleDef {
  key: string;
  label: string;
  contentType: ContentType;
  slides: number;
  needsTwo?: boolean;
  concept: (product: string, audience: string) => string;
}

export const ANGLES: AngleDef[] = [
  { key: "spotlight", label: "Product spotlight", contentType: "single_image", slides: 1, concept: (p, a) => `A clean hero shot of ${p} that introduces the product to ${a.toLowerCase()}.` },
  { key: "features", label: "Know the product", contentType: "feature_highlight", slides: 1, concept: (p) => `Practical facts about ${p}, taken from the product record, laid out for quick scanning.` },
  { key: "industry", label: "Made for your workplace", contentType: "industry_campaign", slides: 1, concept: (p, a) => `Shows how ${p} fits the daily work of ${a.toLowerCase()}.` },
  { key: "supplier", label: "Reliable local supplier", contentType: "company_news", slides: 1, concept: () => `Positions HealthCare Direct as a Nairobi-based importer and distributor serving East Africa since 1996.` },
  { key: "bulk", label: "Buying in volume", contentType: "promotion", slides: 1, concept: (p) => `Invites procurement teams to request a volume quote for ${p}, without quoting prices.` },
  { key: "education", label: "How to choose", contentType: "carousel", slides: 4, concept: (p) => `A short carousel that helps buyers choose the right product, ending with ${p}.` },
  { key: "comparison", label: "Side by side", contentType: "comparison", slides: 1, needsTwo: true, concept: () => `Compares two products from the range so buyers can pick the right one.` },
];

function wantsCarousel(brief: string) {
  return /carousel|educational|explain|guide|how to|slides/i.test(brief);
}
function wantsComparison(brief: string) {
  return /compar|versus|\bvs\b|difference/i.test(brief);
}

/** Deterministic strategist used when no LLM is configured. */
export function demoPlan(ctx: AgentContext, input: StrategistInput): Plan {
  const products = ctx.products;
  const count = input.requestedCount ?? detectCount(input.brief);
  const audiences = input.audience ? [input.audience] : detectAudiences(input.brief);
  if (audiences.length === 0) audiences.push(...new Set(products.flatMap((p) => p.industries).slice(0, 2)));
  if (audiences.length === 0) audiences.push("Procurement managers in Kenya");

  let angles = ANGLES.filter((a) => !a.needsTwo || products.length >= 2);
  if (wantsCarousel(input.brief)) angles = [ANGLES.find((a) => a.key === "education")!, ...angles.filter((a) => a.key !== "education")];
  if (wantsComparison(input.brief) && products.length >= 2) angles = [ANGLES.find((a) => a.key === "comparison")!, ...angles.filter((a) => a.key !== "comparison")];
  if (!wantsCarousel(input.brief) && count <= 5) angles = angles.filter((a) => a.key !== "education").concat(angles.filter((a) => a.key === "education"));

  const posts: Plan["posts"] = [];
  for (let i = 0; i < count; i++) {
    const angle = angles[i % angles.length];
    const product = products[i % products.length];
    const audience = audiences[i % audiences.length];
    const productIds = angle.needsTwo ? [product.id, products[(i + 1) % products.length].id] : angle.key === "education" ? products.slice(0, 3).map((p) => p.id) : [product.id];
    posts.push({
      title: `${angle.label}: ${product.shortName}`,
      productIds,
      audience,
      angle: angle.key,
      concept: angle.concept(product.shortName, audience),
      contentType: angle.contentType,
      slideCount: angle.key === "education" ? Math.min(5, Math.max(3, productIds.length + 2)) : 1,
    });
  }
  const weeks = count > 6 ? 4 : count > 3 ? 2 : 1;
  const perWeek = Math.max(1, Math.ceil(count / weeks));
  return {
    summary: `${count} post${count === 1 ? "" : "s"} for ${audiences.join(" and ")}, each with a different angle (${[...new Set(posts.map((p) => ANGLES.find((a) => a.key === p.angle)?.label))].join(", ")}). Copy uses only confirmed product facts.`,
    campaignName: `${products[0]?.shortName ?? "Product"} for ${audiences[0]}`,
    objective: "Product awareness and inbound sales enquiries",
    audience: audiences.join("; "),
    industries: audiences,
    cadence: `${perWeek} post${perWeek === 1 ? "" : "s"} a week over ${weeks} week${weeks === 1 ? "" : "s"}, weekday mornings (EAT) when buyers are at their desks.`,
    posts,
  };
}

export async function runStrategist(ctx: AgentContext, input: StrategistInput, llm: LLMProvider | null): Promise<{ plan: Plan; usage: LLMUsage | null }> {
  if (!llm) return { plan: demoPlan(ctx, input), usage: null };
  const system = `You are the Content Strategist for HealthCare Direct (K) Ltd, a Nairobi importer and distributor of medical disposables, PPE and industrial safety products (est. ${ctx.company.established}).
Plan Instagram and Facebook content that builds awareness and generates qualified sales enquiries.
Each post must have a distinct marketing angle and concept. Vary content types. Only reference product ids that are provided.
Use contentType "comparison" only with two products, and "carousel" for educational multi-slide posts (slideCount 3–6).
${SAFETY_RULES}

${brandRules(ctx)}`;
  const prompt = `Brief from the marketing manager:
"""${input.brief}"""

Selected audience: ${input.audience ?? "not specified: infer from the brief"}
Requested number of posts: ${input.requestedCount ?? "infer from the brief (default 3)"}
Platforms: ${ctx.platforms.join(", ")}

Confirmed products (the only ones you may use):
${JSON.stringify(ctx.products, null, 2)}

Recent headlines to avoid repeating:
${ctx.recentHeadlines.slice(0, 20).join("\n") || "(none)"}

Learned preferences from past approvals and rejections:
${ctx.preferences.map((p) => `- ${p.kind}: ${p.value} (weight ${p.weight})`).join("\n") || "(none yet)"}`;
  const { data, usage } = await llm.generate({ agent: "strategist", system, prompt, schema: PlanSchema });
  const ids = new Set(ctx.products.map((p) => p.id));
  data.posts = data.posts
    .map((p) => ({ ...p, productIds: p.productIds.filter((id) => ids.has(id)) }))
    .filter((p) => p.productIds.length > 0);
  if (data.posts.length === 0) return { plan: demoPlan(ctx, input), usage };
  return { plan: data, usage };
}
