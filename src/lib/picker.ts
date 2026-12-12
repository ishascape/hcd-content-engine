import "server-only";
import type { Asset, Product } from "./types";
import { assetSrc } from "./queries";

export function pickerProducts(products: Product[], assets: Asset[]) {
  const byId = new Map(assets.map((a) => [a.id, a]));
  return products
    .filter((p) => p.status !== "archived")
    .sort((a, b) => (a.status === b.status ? a.name.localeCompare(b.name) : a.status === "confirmed" ? -1 : 1))
    .map((p) => ({
      id: p.id, name: p.name, brand: p.brand, category: p.category, status: p.status,
      thumb: assetSrc(p.primaryImageAssetId), placeholder: p.primaryImageAssetId ? (byId.get(p.primaryImageAssetId)?.isPlaceholder ?? false) : true,
    }));
}
