import "server-only";
import { createHash } from "node:crypto";
import { nanoid } from "nanoid";
import sharp from "sharp";
import type { Store } from "./db/store";
import { getFileStorage } from "./storage";
import type { Asset, AssetKind, BrandKey } from "./types";

const EXT: Record<string, string> = {
  "image/png": "png",
  "image/jpeg": "jpg",
  "image/webp": "webp",
  "image/svg+xml": "svg",
  "application/pdf": "pdf",
  "text/csv": "csv",
  "application/json": "json",
  "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet": "xlsx",
};

export const IMAGE_TYPES = ["image/png", "image/jpeg", "image/webp"];
export const MAX_UPLOAD_BYTES = 20 * 1024 * 1024;

export async function saveAsset(
  store: Store,
  data: Buffer,
  meta: {
    kind: AssetKind;
    mimeType: string;
    originalName: string;
    productId?: string | null;
    brand?: BrandKey | null;
    derivedFromAssetId?: string | null;
    tags?: string[];
    suggestedTags?: string[];
    isPlaceholder?: boolean;
    notes?: string;
  },
): Promise<Asset> {
  let width: number | null = null;
  let height: number | null = null;
  if (meta.mimeType.startsWith("image/") && meta.mimeType !== "image/svg+xml") {
    const m = await sharp(data).metadata();
    width = m.width ?? null;
    height = m.height ?? null;
  }
  const id = nanoid(12);
  const hash = createHash("sha256").update(data).digest("hex").slice(0, 10);
  const fileKey = `${meta.kind}/${id}-${hash}.${EXT[meta.mimeType] ?? "bin"}`;
  await getFileStorage().put(fileKey, data, meta.mimeType);
  return store.insert("assets", {
    id,
    kind: meta.kind,
    fileKey,
    mimeType: meta.mimeType,
    width,
    height,
    bytes: data.length,
    originalName: meta.originalName,
    productId: meta.productId ?? null,
    brand: meta.brand ?? null,
    derivedFromAssetId: meta.derivedFromAssetId ?? null,
    tags: meta.tags ?? [],
    suggestedTags: meta.suggestedTags ?? [],
    isPlaceholder: meta.isPlaceholder ?? false,
    notes: meta.notes,
  });
}

export async function loadAssetData(store: Store, assetId: string): Promise<{ data: Buffer; mimeType: string; asset: Asset } | null> {
  const asset = await store.get("assets", assetId);
  if (!asset) return null;
  const data = await getFileStorage().get(asset.fileKey);
  return { data, mimeType: asset.mimeType, asset };
}

export function assetAspect(a: Pick<Asset, "width" | "height"> | null | undefined) {
  if (!a?.width || !a?.height) return 1;
  return a.width / a.height;
}
