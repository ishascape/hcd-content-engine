import type { LLMProvider, LLMUsage } from "../ai/llm";
import { STYLE_LAYOUTS } from "../design/presets";
import type { CreativeStyle, LayoutKey } from "../types";
import { brandRules, type AgentContext } from "./context";
import type { PlannedPost } from "./copywriter";
import { DirectionSchema, type Direction } from "./schemas";

function baseStyleFor(audience: string): CreativeStyle[] {
  const a = audience.toLowerCase();
  if (a.includes("hospital") || a.includes("clinic") || a.includes("dental")) return ["clinical", "minimal_premium", "editorial"];
  if (a.includes("food")) return ["clinical", "minimal_premium", "lifestyle"];
  if (a.includes("manufactur") || a.includes("construct")) return ["industrial", "editorial", "promotional"];
  if (a.includes("flower") || a.includes("horticult")) return ["lifestyle", "editorial", "minimal_premium"];
  if (a.includes("retail") || a.includes("wholesal")) return ["promotional", "minimal_premium", "clinical"];
  if (a.includes("consumer")) return ["lifestyle", "minimal_premium"];
  return ["minimal_premium", "clinical", "editorial"];
}

const ANGLE_STYLE: Record<string, CreativeStyle | null> = {
  education: "educational",
  comparison: "comparison",
  bulk: "promotional",
  supplier: "editorial",
  features: null,
  spotlight: null,
  industry: null,
};

const ANGLE_LAYOUT: Record<string, LayoutKey | null> = {
  education: "edu_card",
  comparison: "comparison",
  features: "feature_list",
  bulk: "promo_band",
  supplier: "editorial_frame",
};

function backgroundPrompt(style: CreativeStyle, audience: string) {
  const a = audience.toLowerCase();
  const scene = a.includes("hospital") || a.includes("clinic")
    ? "softly blurred modern hospital corridor in Nairobi, daylight"
    : a.includes("food")
      ? "clean stainless-steel food processing line, softly out of focus"
      : a.includes("flower") || a.includes("horticult")
        ? "Kenyan rose greenhouse with soft morning light, shallow depth of field"
        : a.includes("construct")
          ? "construction site at golden hour, heavily blurred"
          : a.includes("manufactur")
            ? "modern factory floor, shallow depth of field, cool light"
            : "minimal studio backdrop with soft shadows";
  const mood: Record<CreativeStyle, string> = {
    minimal_premium: "muted warm neutral tones, premium studio lighting",
    clinical: "bright whites and pale blues, clinical and calm",
    industrial: "dark charcoal with amber highlights, high contrast",
    editorial: "magazine-style, soft natural light",
    educational: "light, airy, uncluttered",
    lifestyle: "warm, natural, human-centred atmosphere",
    promotional: "bold saturated navy tones",
    comparison: "neutral, even lighting",
  };
  return `${scene}, ${mood[style]}`;
}

/** Deterministic creative director: rotates styles and layouts for variety. */
export function demoDirection(post: PlannedPost, index: number, preferredStyle: CreativeStyle | "auto", preferences: { style?: CreativeStyle; layout?: LayoutKey }): Direction {
  const angleStyle = ANGLE_STYLE[post.angle] ?? null;
  const options = baseStyleFor(post.audience);
  let style: CreativeStyle = preferredStyle !== "auto" ? preferredStyle : angleStyle ?? options[index % options.length];
  if (preferredStyle === "auto" && preferences.style && !angleStyle && index % 3 === 0) style = preferences.style;
  const layouts = STYLE_LAYOUTS[style];
  let layout: LayoutKey = ANGLE_LAYOUT[post.angle] ?? layouts[index % layouts.length];
  if (post.contentType === "carousel") layout = "edu_card";
  if (post.productIds.length < 2 && layout === "comparison") layout = "feature_list";
  if (style === "educational" && layout !== "edu_card" && post.contentType !== "carousel") layout = "feature_list";
  return {
    style,
    layout,
    backgroundPrompt: backgroundPrompt(style, post.audience),
    useGeneratedBackground: style === "lifestyle",
    productScale: 1,
    rationale: `${style.replace(/_/g, " ")} styling suits ${post.audience.toLowerCase()}; ${layout.replace(/_/g, " ")} layout fits the "${post.angle}" angle and differs from neighbouring posts.`,
  };
}

export async function runCreativeDirector(
  ctx: AgentContext,
  post: PlannedPost,
  index: number,
  preferredStyle: CreativeStyle | "auto",
  preferences: { style?: CreativeStyle; layout?: LayoutKey },
  llm: LLMProvider | null,
): Promise<{ direction: Direction; usage: LLMUsage | null }> {
  if (!llm) return { direction: demoDirection(post, index, preferredStyle, preferences), usage: null };
  const system = `You are the Creative Director for HealthCare Direct. Choose a visual style and layout for each post so that a campaign looks varied but consistently branded, like work from a professional agency.
Styles: minimal_premium, clinical, industrial, editorial, educational, lifestyle, promotional, comparison.
Layouts: hero_split, centered_stage, editorial_frame, feature_list, promo_band, comparison (needs two products), edu_card (carousels), cta_end.
Generated backgrounds are only for atmosphere: the product is always composited from its real photo, so the background prompt must never describe products, packaging, text or logos.
${brandRules(ctx)}`;
  const prompt = `Post ${index + 1}:
${JSON.stringify(post, null, 2)}
User's style preference: ${preferredStyle}
Learned preferences: ${JSON.stringify(preferences)}`;
  const { data, usage } = await llm.generate({ agent: "creative_director", system, prompt, schema: DirectionSchema, maxTokens: 4000 });
  if (post.contentType === "carousel") data.layout = "edu_card";
  if (post.productIds.length < 2 && data.layout === "comparison") data.layout = "feature_list";
  if (preferredStyle !== "auto") data.style = preferredStyle;
  return { direction: data, usage };
}
