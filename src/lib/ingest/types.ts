import type { BrandKey, FieldFlag, Product } from "../types";

export type { BrandKey, FieldFlag };

/** Fields an importer may supply. Images and review status are handled by the caller. */
export type NewProductInput = Pick<
  Product,
  | "name"
  | "sku"
  | "brand"
  | "category"
  | "description"
  | "specifications"
  | "features"
  | "approvedSellingPoints"
  | "applications"
  | "targetIndustries"
  | "certifications"
  | "price"
  | "availability"
  | "productUrl"
  | "sourceUrls"
  | "source"
  | "flags"
  | "tags"
> & { externalId?: string };
