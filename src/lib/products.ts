import "server-only";
import sharp from "sharp";
import { z } from "zod";
import { getBackgroundRemover } from "./ai/background";
import { getLLM } from "./ai/llm";
import { IMAGE_TYPES, MAX_UPLOAD_BYTES, saveAsset } from "./assets";
import { config } from "./config";
import type { Store } from "./db/store";
import type { Asset, FieldFlag, Product } from "./types";
import { audit } from "./workflow/audit";

const TagSchema = z.object({ tags: z.array(z.string()).max(10), description: z.string() });

async function suggestTags(data: Buffer, mimeType: string, product: Product): Promise<string[]> {
  const base = [product.category.toLowerCase(), product.brand];
  const llm = getLLM();
  if (!llm) {
    const { dominant } = await sharp(data).stats();
    const colour = dominant.r > 200 && dominant.g > 200 && dominant.b > 200 ? "white background" : dominant.b > dominant.r + 30 ? "blue tones" : dominant.g > dominant.r + 30 ? "green tones" : "";
    return [...base, colour].filter(Boolean);
  }
  try {
    const small = await sharp(data).resize(768, 768, { fit: "inside" }).jpeg({ quality: 80 }).toBuffer();
    const { data: out } = await llm.generate({
      agent: "tagger",
      system: "You tag product photographs for a digital asset library. Describe only what is visible. Do not infer certifications or specifications.",
      prompt: `Product record name: ${product.name}. Suggest up to 8 short tags (e.g. 'packaging', 'single glove', 'box front', 'white background') and one sentence describing the image.`,
      schema: TagSchema,
      maxTokens: 1000,
      images: [{ mimeType: "image/jpeg", data: small }],
    });
    void mimeType;
    return [...base, ...out.tags];
  } catch {
    return base;
  }
}

export async function addProductImage(store: Store, product: Product, file: { data: Buffer; mimeType: string; name: string }, kind: "product_photo" | "packaging_photo", actor: string) {
  if (!IMAGE_TYPES.includes(file.mimeType)) throw new Error(`${file.name}: only PNG, JPEG or WebP images are supported.`);
  if (file.data.length > MAX_UPLOAD_BYTES) throw new Error(`${file.name}: file is larger than 20 MB.`);
  const suggested = await suggestTags(file.data, file.mimeType, product);
  const original = await saveAsset(store, file.data, { kind, mimeType: file.mimeType, originalName: file.name, productId: product.id, brand: product.brand, suggestedTags: suggested });
  const remover = getBackgroundRemover(config.backgroundRemoval);
  const cut = await remover.removeBackground(file.data);
  const cutout = await saveAsset(store, cut.data, {
    kind: "cutout",
    mimeType: "image/png",
    originalName: file.name.replace(/\.\w+$/, "") + "-cutout.png",
    productId: product.id,
    brand: product.brand,
    derivedFromAssetId: original.id,
    suggestedTags: suggested,
    notes: cut.note,
  });
  const current = product.primaryImageAssetId ? await store.get("assets", product.primaryImageAssetId) : null;
  const replacePrimary = !current || current.isPlaceholder;
  const flags = product.flags.filter((f) => !(f.field === "images" && replacePrimary));
  const patch: Partial<Product> = {
    imageAssetIds: [...product.imageAssetIds.filter((id) => id !== current?.id || !current?.isPlaceholder), cutout.id],
    ...(kind === "packaging_photo" ? { packagingAssetIds: [...product.packagingAssetIds, original.id] } : {}),
    primaryImageAssetId: replacePrimary ? cutout.id : product.primaryImageAssetId,
    flags,
  };
  const updated = await store.update("products", product.id, patch);
  await audit(store, actor, "product.image_added", "product", product.id, { assetId: original.id, cutout: cut.outcome });
  return { product: updated, original, cutout, note: cut.note };
}

/** Flags missing or questionable information on a product record. */
export function computeFlags(p: Product, assets: Map<string, Asset>): FieldFlag[] {
  const kept = p.flags.filter((f) => !["missing"].includes(f.level) || f.field === "*");
  const out: FieldFlag[] = [...kept.filter((f) => !["sku", "description", "images", "approvedSellingPoints"].includes(f.field))];
  if (!p.sku) out.push({ field: "sku", level: "missing", message: "No SKU." });
  if (!p.description) out.push({ field: "description", level: "missing", message: "No description." });
  const primary = p.primaryImageAssetId ? assets.get(p.primaryImageAssetId) : null;
  if (!primary || primary.isPlaceholder) out.push({ field: "images", level: "missing", message: "No real product photo yet." });
  if (p.approvedSellingPoints.length === 0) out.push({ field: "approvedSellingPoints", level: "missing", message: "No approved selling points. Copy will rely on features and specifications only." });
  return out;
}
