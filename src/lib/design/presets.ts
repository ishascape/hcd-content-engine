import type { CreativeStyle, FormatKey, FormatPreset, LayoutKey } from "../types";

/**
 * Output sizes. Instagram feed images must have an aspect ratio between 4:5
 * and 1.91:1; Stories use 9:16. See docs/meta-integration.md for sources.
 */
export const FORMATS: Record<FormatKey, FormatPreset> = {
  ig_portrait: { key: "ig_portrait", label: "Instagram portrait", platform: "instagram", width: 1080, height: 1350 },
  ig_square: { key: "ig_square", label: "Instagram square", platform: "instagram", width: 1080, height: 1080 },
  ig_story: { key: "ig_story", label: "Instagram Story", platform: "instagram", width: 1080, height: 1920 },
  fb_landscape: { key: "fb_landscape", label: "Facebook landscape", platform: "facebook", width: 1200, height: 630 },
};

export const FORMAT_KEYS = Object.keys(FORMATS) as FormatKey[];

export const STYLES: { key: CreativeStyle; label: string; description: string }[] = [
  { key: "minimal_premium", label: "Minimal & premium", description: "Quiet backgrounds, generous space, one strong product moment." },
  { key: "clinical", label: "Clinical & professional", description: "Clean whites and blues for hospitals, clinics and dental practices." },
  { key: "industrial", label: "Industrial & technical", description: "Dark, high-contrast layouts for factories, construction and engineering." },
  { key: "editorial", label: "Editorial", description: "Magazine-style serif headlines and asymmetric framing." },
  { key: "educational", label: "Educational", description: "Numbered, explanatory layouts for carousels and how-to content." },
  { key: "lifestyle", label: "Lifestyle", description: "Warm, environmental scenes around the product." },
  { key: "promotional", label: "Promotional", description: "Bold colour and large type for announcements and offers." },
  { key: "comparison", label: "Product comparison", description: "Side-by-side layouts that help buyers choose." },
];

export const STYLE_LABEL = Object.fromEntries(STYLES.map((s) => [s.key, s.label])) as Record<CreativeStyle, string>;

/** Layouts that suit each style; the designer rotates through them for variety. */
export const STYLE_LAYOUTS: Record<CreativeStyle, LayoutKey[]> = {
  minimal_premium: ["centered_stage", "hero_split", "editorial_frame"],
  clinical: ["hero_split", "feature_list", "centered_stage"],
  industrial: ["promo_band", "feature_list", "hero_split"],
  editorial: ["editorial_frame", "hero_split"],
  educational: ["edu_card", "feature_list"],
  lifestyle: ["hero_split", "centered_stage"],
  promotional: ["promo_band", "centered_stage"],
  comparison: ["comparison", "feature_list"],
};

export const LAYOUT_LABEL: Record<LayoutKey, string> = {
  hero_split: "Hero split",
  centered_stage: "Centre stage",
  editorial_frame: "Editorial frame",
  feature_list: "Feature list",
  promo_band: "Promo band",
  comparison: "Comparison",
  edu_card: "Educational card",
  cta_end: "Closing call to action",
};

export const AUDIENCES = [
  "Hospital procurement managers",
  "Clinics and dental practices",
  "Food processing businesses",
  "Manufacturing companies",
  "Construction companies",
  "Flower farms and horticulture",
  "Retailers and wholesalers",
  "Schools and offices",
  "Individual consumers",
];
