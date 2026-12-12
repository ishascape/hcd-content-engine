import type { BrandIdentity, CompanyProfile, CreativePreference, Platform } from "../types";
import type { ProductFacts } from "./facts";

/** Everything an agent is allowed to know, assembled by the orchestrator. */
export interface AgentContext {
  company: CompanyProfile;
  brands: BrandIdentity[];
  products: ProductFacts[];
  preferences: CreativePreference[];
  recentHeadlines: string[];
  platforms: Platform[];
}

export const AUDIENCE_KEYWORDS: [RegExp, string][] = [
  [/hospital|procurement|clinic|medical facilit|health facilit|nurs/i, "Hospital procurement managers"],
  [/dental|dentist/i, "Clinics and dental practices"],
  [/food|catering|kitchen|restaurant|hotel|process/i, "Food processing businesses"],
  [/manufactur|factor|industrial|plant|warehouse|automotive/i, "Manufacturing companies"],
  [/construct|site|contractor|engineering/i, "Construction companies"],
  [/flower|farm|horticult|floricult|agri|packhouse/i, "Flower farms and horticulture"],
  [/retail|wholesal|pharmac|shop|distributor|stockist/i, "Retailers and wholesalers"],
  [/school|office|workplace|corporate/i, "Schools and offices"],
  [/consumer|household|home|famil|individual/i, "Individual consumers"],
];

export function detectAudiences(text: string): string[] {
  const out: string[] = [];
  for (const [re, a] of AUDIENCE_KEYWORDS) if (re.test(text) && !out.includes(a)) out.push(a);
  return out;
}

export function brandFor(ctx: AgentContext, key: BrandIdentity["key"]) {
  return ctx.brands.find((b) => b.key === key) ?? ctx.brands.find((b) => b.key === "parent")!;
}

export function brandRules(ctx: AgentContext) {
  return ctx.brands
    .map(
      (b) => `## ${b.name} (${b.key})
Tone: ${b.toneOfVoice.join(" ")}
Approved calls to action: ${b.approvedCtas.join(" | ")}
Restrictions: ${b.restrictions.join(" ")}`,
    )
    .join("\n\n");
}

export const SAFETY_RULES = `Non-negotiable rules:
- Use only the product facts provided. Never invent features, specifications, certifications, standards, clinical benefits, safety ratings, test results, prices, discounts, stock levels, delivery terms or testimonials.
- Certifications may be mentioned only if listed under "certifications" (these are verified). Claimed-but-unverified certifications are not provided and must not be implied.
- No health-outcome or infection-prevention claims. No fear-based messaging. Keep continence products (adult diapers) dignified and respectful.
- No superlatives such as "best", "leading", "No. 1" or "cheapest".
- British English spelling. Write for Kenyan and East African business buyers.
- Never claim content is legally or medically compliant.`;
