import type { BrandKey, FieldFlag, NewProductInput } from "./types";

/** Shape of seed/hcd-catalogue.json (website audit output). */
export interface CatalogueProduct {
  id: string;
  name: string;
  sku: string | null;
  brand: string;
  category: string;
  description: string | null;
  features: string[];
  specifications: Record<string, unknown>;
  sizes?: string[];
  colours?: string[];
  packing?: Record<string, string>;
  applications: string[];
  target_industries: string[];
  certifications_claimed: string[];
  certifications_verified: string[];
  price_kes: number | null;
  availability: string | null;
  images: { url: string; role: string; match?: string; archived_copy?: boolean }[];
  product_url: string | null;
  source: { url: string; archived?: string; snapshot?: string };
  status: string;
  flags: { kind: string; field: string; note: string }[];
}

export interface CatalogueFile {
  generated: string;
  method: string;
  products: CatalogueProduct[];
  site_flags?: { kind: string; area: string; note: string }[];
}

const LEVEL: Record<string, FieldFlag["level"]> = {
  unverifiable: "unverified",
  unverified: "unverified",
  inconsistent: "inconsistent",
  missing: "missing",
  outdated: "outdated",
};

function humanise(key: string) {
  const s = key.replace(/_/g, " ");
  if (s.toLowerCase() === "aql") return "AQL";
  return s.charAt(0).toUpperCase() + s.slice(1);
}

function specValue(v: unknown): string {
  if (typeof v === "boolean") return v ? "Yes" : "No";
  if (Array.isArray(v)) return v.map(specValue).join(", ");
  if (v && typeof v === "object") return Object.entries(v as Record<string, unknown>).map(([k, x]) => `${humanise(k)}: ${specValue(x)}`).join("; ");
  return String(v ?? "");
}

export function brandKeyFrom(name: string): BrandKey {
  const n = name.toLowerCase();
  if (n.includes("handcare")) return "handcare";
  if (n.includes("healthcare direct")) return "parent";
  if (n.includes("healthcare")) return "healthcare";
  return "parent";
}

/** Rough audience mapping from listed applications; stored as a suggestion until confirmed. */
const APPLICATION_INDUSTRIES: [RegExp, string][] = [
  [/clinic|medical|hospital|surgical|patient|examination/i, "Hospitals and clinics"],
  [/dental/i, "Dental practices"],
  [/food|catering|kitchen/i, "Food processing businesses"],
  [/automotive|assembly|manufactur|industrial|handling|engineering/i, "Manufacturing companies"],
  [/construct|site|build/i, "Construction companies"],
  [/farm|horticult|flower|agri/i, "Flower farms and horticultural businesses"],
  [/household|cleaning|home/i, "Individual consumers"],
  [/school|office/i, "Schools and offices"],
  [/laborator/i, "Hospitals and clinics"],
];

export function suggestIndustries(texts: string[]): string[] {
  const out = new Set<string>();
  for (const t of texts) for (const [re, ind] of APPLICATION_INDUSTRIES) if (re.test(t)) out.add(ind);
  return [...out];
}

export function mapCatalogueProduct(p: CatalogueProduct): NewProductInput {
  const specs = Object.entries(p.specifications ?? {}).map(([k, v]) => ({ label: humanise(k), value: specValue(v) }));
  if (p.sizes?.length) specs.push({ label: "Sizes", value: p.sizes.join(", ") });
  if (p.colours?.length) specs.push({ label: "Colours", value: p.colours.join(", ") });
  for (const [k, v] of Object.entries(p.packing ?? {})) specs.push({ label: `Packing (${k.replace(/_/g, " ")})`, value: v });

  const flags: FieldFlag[] = (p.flags ?? []).map((f) => ({ field: f.field, level: LEVEL[f.kind] ?? "unverified", message: f.note }));
  flags.push({ field: "images", level: "missing", message: "Product photos were not archived. A labelled placeholder is attached until HCD supplies photography." });
  if (!p.sku) flags.push({ field: "sku", level: "missing", message: "No SKU on the website." });
  if (!p.description) flags.push({ field: "description", level: "missing", message: "No product description on the website." });
  if (p.certifications_claimed.length && !p.certifications_verified.length)
    flags.push({ field: "certifications", level: "unverified", message: `Website claims ${p.certifications_claimed.join(", ")}. Not usable in marketing until verified with documents.` });
  const industries = p.target_industries.length ? p.target_industries : suggestIndustries([...p.applications, p.category, p.name]);
  if (!p.target_industries.length && industries.length)
    flags.push({ field: "targetIndustries", level: "unverified", message: "Target industries suggested from the listed applications. Confirm or edit." });

  return {
    name: p.name,
    sku: p.sku,
    brand: brandKeyFrom(p.brand),
    category: p.category.split(">").pop()!.trim(),
    description: p.description,
    specifications: specs,
    features: p.features,
    approvedSellingPoints: [],
    applications: p.applications,
    targetIndustries: industries,
    certifications: [
      ...p.certifications_verified.map((c) => ({ name: c, verified: true })),
      ...p.certifications_claimed.filter((c) => !p.certifications_verified.includes(c)).map((c) => ({ name: c, verified: false, evidence: "Claimed on website, no certificate found" })),
    ],
    price: p.price_kes != null ? { amount: p.price_kes, currency: "KES", unit: "unit" } : null,
    availability: "unknown",
    productUrl: p.product_url,
    sourceUrls: [p.source.url, p.source.archived, ...p.images.map((i) => i.url)].filter(Boolean) as string[],
    source: "website",
    flags,
    externalId: p.id,
    tags: [p.category.split(">").pop()!.trim().toLowerCase(), ...(p.sizes ?? []).map((s) => `size ${s}`)],
  };
}
