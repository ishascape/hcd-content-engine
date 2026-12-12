import { readFile } from "node:fs/promises";
import path from "node:path";
import { saveAsset } from "../assets";
import type { Store } from "../db/store";
import type { BrandIdentity, Product } from "../types";
import { mapCatalogueProduct, type CatalogueFile } from "./catalogue";
import { placeholderPackshot } from "./placeholder";
import { SEED_BRANDS, SEED_COMPANY } from "./seed-data";
import type { NewProductInput } from "./types";

export async function loadCatalogue(): Promise<CatalogueFile> {
  const raw = await readFile(path.join(process.cwd(), "seed", "hcd-catalogue.json"), "utf8");
  return JSON.parse(raw) as CatalogueFile;
}

/** The brief lists rubber bands, but the website page is missing everywhere. */
const RUBBER_BANDS: NewProductInput = {
  name: "Horticultural Rubber Bands",
  sku: null,
  brand: "healthcare",
  category: "Rubber bands for horticulture",
  description: null,
  specifications: [],
  features: [],
  approvedSellingPoints: [],
  applications: ["Bunching cut flowers"],
  targetIndustries: ["Flower farms and horticultural businesses"],
  certifications: [],
  price: null,
  availability: "unknown",
  productUrl: null,
  sourceUrls: ["brief:2026-12-12"],
  source: "manual",
  flags: [
    { field: "*", level: "missing", message: "Listed in the brief, but the rubber bands page is missing from the live site and the archive. Add specifications and photos manually." },
    { field: "images", level: "missing", message: "No photos. A labelled placeholder is attached." },
  ],
  tags: ["rubber bands", "horticulture"],
  externalId: "manual-rubber-bands",
};

export async function createProductWithPlaceholder(store: Store, input: NewProductInput, brand: BrandIdentity | undefined): Promise<Product> {
  const product = await store.insert("products", {
    ...input,
    imageAssetIds: [],
    packagingAssetIds: [],
    primaryImageAssetId: null,
    documentAssetIds: [],
    status: "needs_review",
    confirmedBy: null,
    confirmedAt: null,
    externalId: input.externalId ?? null,
  });
  const png = placeholderPackshot({
    title: input.name,
    brandWordmark: brand?.wordmark ?? "HealthCare Direct",
    category: input.category,
    primary: brand?.colors.primary ?? "#2C2C7E",
    accent: brand?.colors.accent ?? "#CD2122",
  });
  const asset = await saveAsset(store, png, {
    kind: "cutout",
    mimeType: "image/png",
    originalName: `placeholder-${product.id}.png`,
    productId: product.id,
    brand: input.brand,
    isPlaceholder: true,
    tags: ["placeholder"],
    notes: "Generated placeholder. Replace with real product photography.",
  });
  return store.update("products", product.id, { imageAssetIds: [asset.id], primaryImageAssetId: asset.id });
}

export async function ensureSeeded(store: Store) {
  const existing = await store.list("brands", { limit: 1 });
  if (existing.length > 0) return;
  await store.insert("company", SEED_COMPANY);
  for (const b of SEED_BRANDS) await store.insert("brands", b);
  const brands = await store.list("brands");
  const catalogue = await loadCatalogue();
  const inputs = [...catalogue.products.map(mapCatalogueProduct), RUBBER_BANDS];
  for (const input of inputs) {
    await createProductWithPlaceholder(store, input, brands.find((b) => b.key === input.brand));
  }
  await store.insert("import_runs", {
    sourceUrl: "seed/hcd-catalogue.json",
    status: "succeeded",
    pagesFetched: 0,
    productsFound: inputs.length,
    productsCreated: inputs.length,
    productsUpdated: 0,
    log: [catalogue.method, ...(catalogue.site_flags ?? []).map((f) => `[${f.kind}] ${f.area}: ${f.note}`)],
  });
  await store.insert("audit_events", { actor: "system", action: "seed.created", entity: "system", entityId: "seed", details: { products: inputs.length } });
}
