import { z } from "zod";

export const STYLE_ENUM = z.enum(["minimal_premium", "clinical", "industrial", "editorial", "educational", "lifestyle", "promotional", "comparison"]);
export const LAYOUT_ENUM = z.enum(["hero_split", "centered_stage", "editorial_frame", "feature_list", "promo_band", "comparison", "edu_card", "cta_end"]);
export const CONTENT_TYPE_ENUM = z.enum([
  "single_image",
  "carousel",
  "feature_highlight",
  "comparison",
  "announcement",
  "industry_campaign",
  "promotion",
  "seasonal",
  "awareness",
  "faq",
  "company_news",
]);

/** Content Strategist output. */
export const PlanSchema = z.object({
  summary: z.string().describe("Two or three sentences explaining the plan to the marketing manager."),
  campaignName: z.string(),
  objective: z.string(),
  audience: z.string(),
  industries: z.array(z.string()),
  cadence: z.string().describe("Recommended publishing frequency, e.g. 'Three posts a week, Tuesday to Thursday mornings'."),
  posts: z
    .array(
      z.object({
        title: z.string().describe("Short internal title for the post."),
        productIds: z.array(z.string()).min(1),
        audience: z.string(),
        angle: z.string().describe("Marketing angle, distinct from the other posts."),
        concept: z.string().describe("One-sentence creative concept."),
        contentType: CONTENT_TYPE_ENUM,
        slideCount: z.number().int().min(1).max(6),
      }),
    )
    .min(1)
    .max(30),
});
export type Plan = z.infer<typeof PlanSchema>;

/** Copywriter output for one post. */
export const CopySchema = z.object({
  eyebrow: z.string().describe("2–5 word kicker above the headline, e.g. the audience."),
  headline: z.string().describe("At most 9 words. No unverified claims."),
  subhead: z.string().describe("One supporting sentence, at most 22 words."),
  bullets: z.array(z.string()).max(4).describe("Each bullet must restate a verified fact."),
  cta: z.string().describe("Use one of the approved calls to action."),
  badge: z.string().nullable().describe("Optional 1–2 word badge such as 'New range'. Never a price or discount."),
  slides: z
    .array(z.object({ headline: z.string(), body: z.string(), bullets: z.array(z.string()).max(3) }))
    .describe("For carousels: one entry per slide after the cover. Empty for single images."),
  columns: z.array(z.object({ title: z.string(), points: z.array(z.string()).max(3) })).describe("For comparisons: one column per product. Empty otherwise."),
  captionInstagram: z.string().describe("Instagram caption, British English, under 1,200 characters, no hashtags inside."),
  captionFacebook: z.string().describe("Facebook caption, British English, may include the website link."),
  hashtags: z.array(z.string()).max(15),
  altText: z.string().describe("Accessible description of the graphic for screen readers."),
});
export type Copy = z.infer<typeof CopySchema>;

/** Creative Director output for one post. */
export const DirectionSchema = z.object({
  style: STYLE_ENUM,
  layout: LAYOUT_ENUM,
  backgroundPrompt: z.string().describe("Prompt for a generated background plate with no products, text or logos."),
  useGeneratedBackground: z.boolean(),
  productScale: z.number().min(0.6).max(1.4),
  rationale: z.string(),
});
export type Direction = z.infer<typeof DirectionSchema>;

/** Reviser output: structured edits applied to the existing composition. */
export const RevisionOpSchema = z.discriminatedUnion("op", [
  z.object({ op: z.literal("scale_product"), factor: z.number().min(0.5).max(1.8) }),
  z.object({ op: z.literal("set_background"), mode: z.enum(["solid", "remove_decor", "generated"]), color: z.string().nullable() }),
  z.object({ op: z.literal("set_style"), style: STYLE_ENUM }),
  z.object({ op: z.literal("set_layout"), layout: LAYOUT_ENUM }),
  z.object({ op: z.literal("reduce_text") }),
  z.object({ op: z.literal("rewrite_copy"), audience: z.string().nullable(), instruction: z.string() }),
  z.object({ op: z.literal("set_text"), role: z.enum(["headline", "subhead", "cta", "eyebrow"]), text: z.string() }),
  z.object({ op: z.literal("replace_product"), productId: z.string() }),
  z.object({ op: z.literal("variations"), count: z.number().int().min(1).max(4) }),
  z.object({ op: z.literal("premium") }),
]);
export const RevisionSchema = z.object({
  summary: z.string().describe("What will change, in one sentence for the user."),
  ops: z.array(RevisionOpSchema).min(1),
});
export type RevisionOp = z.infer<typeof RevisionOpSchema>;
export type Revision = z.infer<typeof RevisionSchema>;
