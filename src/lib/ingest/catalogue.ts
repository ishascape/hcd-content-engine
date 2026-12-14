import type { BrandKey, FieldFlag, NewProductInput } from "./types";

/**
 * Shape of seed/hcd-catalogue.json: HealthCare Direct's 2026 catalogue with
 * item codes and pack sizes from the October 2026 price list. Prices are kept
 * out of this file and out of the content engine entirely. The website parser
 * emits the same shape.
 */
export interface CatalogueProduct {
  id: string;
  name: string;
  brand: string;
  category: string;
  skus: string[];
  catalogue_page?: number | null;
  description?: string | null;
  features?: string[];
  specifications: Record<string, unknown>;
  sizes?: string[];
  colours?: string[];
  packing?: Record<string, string>;
  applications: string[];
  target_industries?: string[];
  certifications_claimed: ({ claim: string; where?: string } | string)[];
  certifications_verified: string[];
  country_of_origin?: string | null;
  images: { path?: string; url?: string; role: string }[];
  website_url?: string | null;
  in_catalogue?: boolean;
  status: string;
  flags: { kind: string; field: string; note: string }[];
  sources?: { kind: string; title?: string; version?: string }[];
}

export interface CatalogueFile {
  generated: string;
  method?: string;
  note?: string;
  products: CatalogueProduct[];
  flags?: { kind: string; area: string; note: string }[];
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

const claimText = (c: { claim: string; where?: string } | string) => (typeof c === "string" ? c : c.claim);

export function mapCatalogueProduct(p: CatalogueProduct): NewProductInput {
  const specs = Object.entries(p.specifications ?? {}).map(([k, v]) => ({ label: humanise(k), value: specValue(v) }));
  if (p.sizes?.length) specs.push({ label: "Sizes", value: p.sizes.join(", ") });
  if (p.colours?.length) specs.push({ label: "Colours", value: p.colours.join(", ") });
  for (const [k, v] of Object.entries(p.packing ?? {})) specs.push({ label: `Packing (${k.replace(/_/g, " ")})`, value: v });
  if (p.country_of_origin) specs.push({ label: "Country of origin", value: p.country_of_origin });

  const fromCatalogue = p.in_catalogue !== false && Boolean(p.sources?.length);
  const claims = p.certifications_claimed.map(claimText);
  const flags: FieldFlag[] = (p.flags ?? []).map((f) => ({ field: f.field, level: LEVEL[f.kind] ?? "unverified", message: f.note }));
  if (!p.skus.length) flags.push({ field: "sku", level: "missing", message: "No item code in the catalogue or price list." });
  if (claims.length && !p.certifications_verified.length)
    flags.push({ field: "certifications", level: "unverified", message: `${fromCatalogue ? "Packaging or catalogue shows" : "Website claims"} ${claims.join(", ")}. Not usable in marketing until checked against the certificate.` });
  const industries = p.target_industries?.length ? p.target_industries : suggestIndustries([...p.applications, p.category, p.name]);
  if (!p.target_industries?.length && industries.length)
    flags.push({ field: "targetIndustries", level: "unverified", message: "Target industries suggested from the listed applications. Confirm or edit." });
  const source = p.sources?.find((s) => s.kind === "catalogue");

  return {
    name: p.name,
    sku: p.skus.length ? p.skus.join(" / ") : null,
    brand: brandKeyFrom(p.brand),
    category: p.category.split(">").pop()!.trim(),
    description: p.description ?? null,
    specifications: specs,
    features: p.features ?? [],
    approvedSellingPoints: [],
    applications: p.applications,
    targetIndustries: industries,
    certifications: [
      ...p.certifications_verified.map((c) => ({ name: c, verified: true })),
      ...p.certifications_claimed
        .filter((c) => !p.certifications_verified.includes(claimText(c)))
        .map((c) => ({ name: claimText(c), verified: false, evidence: typeof c === "string" ? "Claimed, certificate not attached" : `Shown on ${c.where ?? "packaging"}; certificate not attached` })),
    ],
    // Prices are internal: never imported into the content engine.
    price: null,
    availability: "unknown",
    productUrl: p.website_url ?? null,
    sourceUrls: [source ? `${source.title}${source.version ? ` (${source.version})` : ""}${p.catalogue_page ? `, p.${p.catalogue_page}` : ""}` : null, p.website_url, ...p.images.map((i) => i.url)].filter(Boolean) as string[],
    source: fromCatalogue ? "document" : "website",
    flags,
    externalId: p.id,
    tags: [p.category.split(">").pop()!.trim().toLowerCase(), ...(p.sizes ?? []).map((s) => `size ${s}`)],
  };
}
