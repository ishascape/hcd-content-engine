import { readFile } from "node:fs/promises";
import path from "node:path";
import { saveAsset } from "../assets";
import { LocalBackgroundRemoval } from "../ai/background";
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
  const photos = await loadSeedPhotos();
  let withPhotos = 0;
  for (const input of inputs) {
    const product = await createProductWithPlaceholder(store, input, brands.find((b) => b.key === input.brand));
    const mine = photos.filter((ph) => ph.catalogue_id === input.externalId);
    if (mine.length && (await attachSeedPhotos(store, product, mine))) withPhotos++;
  }
  await store.insert("import_runs", {
    sourceUrl: "seed/hcd-catalogue.json",
    status: "succeeded",
    pagesFetched: 0,
    productsFound: inputs.length,
    productsCreated: inputs.length,
    productsUpdated: 0,
    log: [catalogue.method, `Real product photos supplied by HealthCare Direct attached to ${withPhotos} products (unreviewed).`, ...(catalogue.site_flags ?? []).map((f) => `[${f.kind}] ${f.area}: ${f.note}`)],
  });
  await store.insert("audit_events", { actor: "system", action: "seed.created", entity: "system", entityId: "seed", details: { products: inputs.length } });
}

export interface SeedPhoto {
  file: string;
  catalogue_id: string;
  product: string;
  shot_type: string;
  variant: string | null;
  notes: string | null;
  /** False for photos showing expiry dates, lot panels or another maker's logo. */
  use_in_ads: boolean;
}

export async function loadSeedPhotos(): Promise<SeedPhoto[]> {
  try {
    const raw = await readFile(path.join(process.cwd(), "seed", "product-photos", "index.json"), "utf8");
    return (JSON.parse(raw) as { photos: SeedPhoto[] }).photos;
  } catch {
    return [];
  }
}

const SHOT_RANK: Record<string, number> = { "studio cut-out": 0, "packaging front": 1, "on-model": 2 };

/**
 * Attaches HCD's own photos to a seeded product in place of the placeholder.
 * The product stays in review: a person still checks that each photo shows
 * this exact item. Photos marked not for ads are stored but never chosen as
 * the image used in designs.
 */
export async function attachSeedPhotos(store: Store, product: Product, photos: SeedPhoto[]): Promise<boolean> {
  const usable = photos.filter((p) => p.use_in_ads).sort((a, b) => (SHOT_RANK[a.shot_type] ?? 9) - (SHOT_RANK[b.shot_type] ?? 9));
  const dir = path.join(process.cwd(), "seed", "product-photos");
  const imageIds: string[] = [];
  const packagingIds: string[] = [];
  let primary: string | null = null;
  for (const ph of photos) {
    const data = await readFile(path.join(dir, ph.file));
    const kind = ph.shot_type.startsWith("packaging") ? "packaging_photo" : "product_photo";
    const note = [`Supplied by HealthCare Direct (${ph.shot_type}${ph.variant ? `, ${ph.variant}` : ""}). Not yet reviewed.`, ph.notes, ph.use_in_ads ? null : "Not used in designs."].filter(Boolean).join(" ");
    const asset = await saveAsset(store, data, { kind, mimeType: "image/jpeg", originalName: ph.file, productId: product.id, brand: product.brand, tags: [ph.shot_type], notes: note });
    (kind === "packaging_photo" ? packagingIds : imageIds).push(asset.id);
    if (ph === usable[0]) {
      const cut = await new LocalBackgroundRemoval().removeBackground(data);
      const cutout = cut.outcome === "removed"
        ? await saveAsset(store, cut.data, { kind: "cutout", mimeType: "image/png", originalName: ph.file.replace(/\.\w+$/, "-cutout.png"), productId: product.id, brand: product.brand, derivedFromAssetId: asset.id, notes: cut.note })
        : null;
      if (cutout) imageIds.push(cutout.id);
      primary = cutout?.id ?? asset.id;
    }
  }
  if (!primary) {
    const keep = product.primaryImageAssetId ? [product.primaryImageAssetId] : [];
    await store.update("products", product.id, { imageAssetIds: [...keep, ...imageIds], packagingAssetIds: packagingIds });
    return false;
  }
  const placeholder = product.primaryImageAssetId;
  await store.update("products", product.id, {
    imageAssetIds: imageIds,
    packagingAssetIds: packagingIds,
    primaryImageAssetId: primary,
    flags: [
      ...product.flags.filter((f) => f.field !== "images"),
      { field: "images", level: "unverified", message: "Real photos supplied by HealthCare Direct. Check they show this exact product before confirming." },
      ...photos.filter((p) => p.notes).map((p) => ({ field: "images", level: "inconsistent" as const, message: `${p.product}: ${p.notes}` })),
    ],
  });
  if (placeholder) await store.remove("assets", placeholder);
  return true;
}
