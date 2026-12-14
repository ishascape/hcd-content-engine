import type { LLMProvider, LLMUsage } from "../ai/llm";
import type { BrandIdentity } from "../types";
import { brandFor, brandRules, SAFETY_RULES, type AgentContext } from "./context";
import type { ProductFacts } from "./facts";
import { CopySchema, type Copy, type Plan } from "./schemas";

export type PlannedPost = Plan["posts"][number];

export interface CopyInput {
  post: PlannedPost;
  campaignSlug: string;
  instruction?: string;
}

function audienceNoun(audience: string) {
  const a = audience.toLowerCase();
  if (a.includes("hospital") || a.includes("clinic")) return { place: "hospitals and clinics", team: "clinical teams", short: "Kenyan hospitals" };
  if (a.includes("dental")) return { place: "dental practices", team: "dental teams", short: "dental practices" };
  if (a.includes("food")) return { place: "food processing plants", team: "food handlers", short: "food processors" };
  if (a.includes("manufactur")) return { place: "factories and workshops", team: "production teams", short: "manufacturers" };
  if (a.includes("construct")) return { place: "construction sites", team: "site crews", short: "construction teams" };
  if (a.includes("flower") || a.includes("horticult")) return { place: "flower farms and packhouses", team: "farm and packhouse teams", short: "flower farms" };
  if (a.includes("retail") || a.includes("wholesal")) return { place: "shops and pharmacies", team: "stockists", short: "retailers" };
  if (a.includes("school") || a.includes("office")) return { place: "schools and offices", team: "facilities managers", short: "schools and offices" };
  if (a.includes("consumer")) return { place: "homes", team: "families", short: "households" };
  return { place: "workplaces across Kenya", team: "procurement teams", short: "Kenyan businesses" };
}

function sentence(s: string) {
  const t = s.trim();
  return t.charAt(0).toUpperCase() + t.slice(1).replace(/[.;]$/, "");
}

/** Lower-cases a leading word, leaving acronyms such as AQL or PPE alone. */
function lowerFirst(b: string) {
  return b.replace(/^([A-Z])(?=[a-z])/, (c) => c.toLowerCase());
}

/** Bullets drawn verbatim (or near-verbatim) from verified facts. */
export function factBullets(p: ProductFacts, max = 3): string[] {
  const out = p.claims.map(sentence);
  if (out.length < max) {
    for (const s of p.specifications) {
      if (out.length >= max) break;
      if (/variants|items|types/i.test(s.label)) continue;
      // "Sterile: No" reads as a claim when cut short, so negative specs are never bullets.
      if (/^(no|false|n\/a)$/i.test(s.value.trim())) continue;
      out.push(`${s.label}: ${s.value}`);
    }
  }
  return out.slice(0, max).map((b) => (b.length > 60 ? `${b.slice(0, 57).trim()}…` : b));
}

function pickCta(brand: BrandIdentity, i: number) {
  return brand.approvedCtas[i % Math.max(1, brand.approvedCtas.length)] ?? "Request a quote";
}

function hashtagsFor(p: ProductFacts, audience: string, brand: BrandIdentity): string[] {
  const tags = new Set<string>(["HealthCareDirect", "Kenya", "Nairobi"]);
  if (brand.key !== "parent") tags.add(brand.name.replace(/\s/g, ""));
  const cat = `${p.category} ${p.name}`.toLowerCase();
  if (cat.includes("glove")) tags.add("Gloves");
  if (cat.includes("nitrile")) tags.add("NitrileGloves");
  if (cat.includes("latex")) tags.add("LatexGloves");
  if (cat.includes("industrial") || cat.includes("workman") || cat.includes("leather")) tags.add("WorkSafety");
  if (cat.includes("first aid")) tags.add("FirstAid");
  if (cat.includes("mask") || cat.includes("apron") || cat.includes("glove") || cat.includes("protect")) tags.add("PPE");
  if (cat.includes("disposable")) tags.add("MedicalSupplies");
  const a = audience.toLowerCase();
  if (a.includes("hospital") || a.includes("clinic")) tags.add("HealthcareKenya");
  if (a.includes("food")) tags.add("FoodSafety");
  if (a.includes("manufactur")) tags.add("ManufacturingKenya");
  if (a.includes("construct")) tags.add("ConstructionKenya");
  if (a.includes("flower") || a.includes("horticult")) tags.add("Floriculture");
  tags.add("EastAfrica");
  return [...tags].slice(0, 12);
}

export function utmLink(website: string, source: "facebook" | "instagram", campaign: string) {
  const base = website.startsWith("http") ? website : `https://${website}`;
  const u = new URL(base);
  u.searchParams.set("utm_source", source);
  u.searchParams.set("utm_medium", "social");
  u.searchParams.set("utm_campaign", campaign);
  return u.toString();
}

/** Deterministic copywriter: templates filled only with confirmed facts. */
export function demoCopy(ctx: AgentContext, input: CopyInput, index: number): Copy {
  const { post } = input;
  const products = post.productIds.map((id) => ctx.products.find((p) => p.id === id)!).filter(Boolean);
  const p = products[0];
  const brand = brandFor(ctx, p.brand);
  const aud = audienceNoun(post.audience);
  const noun = p.shortName;
  const c = ctx.company;
  const bullets = factBullets(p);
  const cta = pickCta(brand, index);
  let eyebrow = `For ${aud.short}`;
  let headline = `${noun}, supplied from Nairobi`;
  let subhead = `${brand.name} ${noun.toLowerCase()} for ${aud.place}, from HealthCare Direct.`;
  let badge: string | null = null;
  let slides: Copy["slides"] = [];
  let columns: Copy["columns"] = [];

  switch (post.angle) {
    case "spotlight":
      headline = aud.short === "Kenyan hospitals" ? `${noun} for every ward and clinic` : `${noun} for ${aud.place}`;
      subhead = bullets.length
        ? `${sentence(bullets.slice(0, 2).map(lowerFirst).join(" and "))}. Supplied from Nairobi by HealthCare Direct.`
        : subhead;
      break;
    case "features":
      eyebrow = "Know your product";
      headline = `${noun}: the facts`;
      subhead = `What ${aud.team} should know before ordering.`;
      break;
    case "industry":
      eyebrow = sentence(post.audience);
      headline = `Built into the routine of ${aud.team}`;
      subhead = `${brand.name} ${noun.toLowerCase()}, supplied to ${aud.place} by HealthCare Direct.`;
      break;
    case "supplier":
      eyebrow = `Since ${c.established}`;
      headline = `Your Nairobi supplier for ${p.category.toLowerCase()}`;
      subhead = `Direct importers and distributors of medical disposables, first aid kits, PPE and rubber bands.`;
      break;
    case "bulk":
      eyebrow = "Volume orders";
      headline = `Supplying a whole ${aud.place.split(" and ")[0].replace(/s$/, "")}?`;
      subhead = `Tell us the quantities you need and our sales team will prepare a quote for ${noun.toLowerCase()}.`;
      badge = products.length === 1 ? "Bulk orders" : null;
      break;
    case "education": {
      eyebrow = "Buyer's guide";
      headline = products.length > 1 ? `Which ${p.category.toLowerCase().replace(/s$/, "")} is right for the job?` : `Getting to know ${noun}`;
      subhead = `A quick guide for ${aud.team}. Swipe through.`;
      slides = products.slice(0, Math.max(1, post.slideCount - 2)).map((x) => ({
        headline: x.shortName,
        body: x.applications.length ? `Used for ${x.applications.slice(0, 3).join(", ").toLowerCase()}.` : `${x.category}.`,
        bullets: factBullets(x, 3),
      }));
      break;
    }
    case "comparison": {
      const b = products[1] ?? p;
      eyebrow = "Side by side";
      headline = `${noun} or ${b.shortName}?`;
      subhead = `Two options from the ${brand.name} range.`;
      columns = products.slice(0, 2).map((x) => ({ title: x.shortName, points: factBullets(x, 3) }));
      break;
    }
    default:
      break;
  }

  const factsLine = [bullets.length ? bullets.map((b) => `• ${sentence(b)}`).join("\n") : "", p.applications.length ? `Suitable for: ${p.applications.join(", ")}.` : ""].filter(Boolean).join("\n\n");
  const contact = `Call ${c.phone} or email ${c.email}.`;
  const hook = `${headline.replace(/\?$/, "?").replace(/([^.?!])$/, "$1.")}`;
  const captionInstagram = [hook, subhead, factsLine, `${cta}: ${contact}`].filter(Boolean).join("\n\n");
  const captionFacebook = [
    hook,
    `${subhead} HealthCare Direct (K) Ltd has supplied ${aud.place} from Nairobi since ${c.established}.`,
    factsLine,
    `${cta}. ${contact}\n${utmLink(c.website, "facebook", input.campaignSlug)}`,
  ]
    .filter(Boolean)
    .join("\n\n");

  return {
    eyebrow,
    headline,
    subhead,
    bullets: post.angle === "features" || post.angle === "industry" ? bullets : bullets.slice(0, 3),
    cta,
    badge,
    slides,
    columns,
    captionInstagram,
    captionFacebook,
    hashtags: hashtagsFor(p, post.audience, brand),
    altText: `${brand.name} advert for ${p.name}. The product is shown with the headline "${headline}" and HealthCare Direct contact details: ${c.website}, ${c.phone}.`,
  };
}

export async function runCopywriter(ctx: AgentContext, input: CopyInput, index: number, llm: LLMProvider | null): Promise<{ copy: Copy; usage: LLMUsage | null }> {
  if (!llm) return { copy: demoCopy(ctx, input, index), usage: null };
  const products = input.post.productIds.map((id) => ctx.products.find((p) => p.id === id)).filter(Boolean);
  const brand = brandFor(ctx, products[0]!.brand);
  const system = `You are the Copywriter for HealthCare Direct (K) Ltd. Write headlines, graphic text, captions, hashtags and alt text for Instagram and Facebook.
Headlines are short and specific (at most 9 words). Graphic text is minimal; captions carry the detail.
Every bullet must restate a fact from the product record; do not add new facts. Calls to action must come from the approved list.
Include contact details from the company profile in captions. For Facebook include this tracked link: ${utmLink(ctx.company.website, "facebook", input.campaignSlug)}
${SAFETY_RULES}

${brandRules(ctx)}`;
  const prompt = `Post plan:
${JSON.stringify(input.post, null, 2)}
${input.instruction ? `\nRevision instruction from the user: ${input.instruction}\n` : ""}
Brand for this post: ${brand.name}
Company profile: ${JSON.stringify({ name: ctx.company.legalName, established: ctx.company.established, location: ctx.company.location, website: ctx.company.website, email: ctx.company.email, phone: ctx.company.phone, about: ctx.company.about })}

Product facts (verified, the only facts you may use):
${JSON.stringify(products, null, 2)}

Other recent headlines (do not repeat): ${ctx.recentHeadlines.slice(0, 15).join(" | ") || "(none)"}`;
  const { data, usage } = await llm.generate({ agent: "copywriter", system, prompt, schema: CopySchema });
  return { copy: data, usage };
}
