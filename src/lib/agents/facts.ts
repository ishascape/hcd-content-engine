import type { Product } from "../types";

/**
 * The only product information agents may use. A product's facts are
 * available to marketing only after a person has confirmed the record.
 */
export interface ProductFacts {
  id: string;
  name: string;
  shortName: string;
  brand: Product["brand"];
  category: string;
  description: string | null;
  claims: string[];
  specifications: { label: string; value: string }[];
  applications: string[];
  industries: string[];
  certifications: string[];
  price: string | null;
  availability: string | null;
  productUrl: string | null;
}

/** "HandCare Nitrile Examination Gloves – Powder-free (Yellow)" → "Nitrile Examination Gloves". */
export function shortName(name: string) {
  return name
    .replace(/^(HandCare|HealthCare)\s+/i, "")
    .split(/\s+[–—-]\s+/)[0]
    .replace(/\s*\([^)]*\)/g, "")
    .trim();
}

export function productFacts(p: Product): ProductFacts {
  return {
    id: p.id,
    name: p.name,
    shortName: shortName(p.name),
    brand: p.brand,
    category: p.category,
    description: p.description,
    claims: dedupe([...p.approvedSellingPoints, ...p.features]),
    specifications: p.specifications,
    applications: p.applications,
    industries: p.targetIndustries,
    certifications: p.certifications.filter((c) => c.verified).map((c) => c.name),
    price: p.price ? `${p.price.currency} ${p.price.amount.toLocaleString("en-GB")} per ${p.price.unit}` : null,
    availability: p.availability === "unknown" ? null : p.availability.replace(/_/g, " "),
    productUrl: p.productUrl,
  };
}

function dedupe(xs: string[]) {
  const seen = new Set<string>();
  return xs.filter((x) => {
    const k = x.trim().toLowerCase();
    if (!k || seen.has(k)) return false;
    seen.add(k);
    return true;
  });
}

/** Lower-cased corpus of everything a claim may legitimately be grounded in. */
export function factCorpus(facts: ProductFacts[]): string {
  return facts
    .flatMap((f) => [
      f.name,
      f.category,
      f.description ?? "",
      ...f.claims,
      ...f.specifications.map((s) => `${s.label} ${s.value}`),
      ...f.applications,
      ...f.industries,
      ...f.certifications,
      f.price ?? "",
      f.availability ?? "",
    ])
    .join(" \n ")
    .toLowerCase();
}

export function isUsable(p: Product) {
  return p.status === "confirmed";
}
