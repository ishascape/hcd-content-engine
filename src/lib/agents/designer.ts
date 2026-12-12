import "server-only";
import { assetAspect, loadAssetData, saveAsset } from "../assets";
import type { Store } from "../db/store";
import { composeDesign, type ComposeCopy, type ComposeProduct } from "../design/compose";
import { renderDesignPng } from "../design/render-png";
import type { BrandIdentity, CompanyProfile, CreativeStyle, DesignDoc, FormatKey, LayoutKey, Product, Slide } from "../types";
import type { Copy } from "./schemas";

export interface SlideSpec {
  layout: LayoutKey;
  style: CreativeStyle;
  copy: ComposeCopy;
  productIds: string[];
}

export function slideSpecs(contentType: string, layout: LayoutKey, style: CreativeStyle, copy: Copy, productIds: string[]): SlideSpec[] {
  const base: ComposeCopy = {
    eyebrow: copy.eyebrow,
    headline: copy.headline,
    subhead: copy.subhead,
    bullets: copy.bullets,
    cta: copy.cta,
    badge: copy.badge ?? undefined,
    columns: copy.columns.length ? copy.columns : undefined,
  };
  if (contentType !== "carousel" || copy.slides.length === 0) return [{ layout, style, copy: base, productIds }];
  const coverLayout: LayoutKey = style === "educational" ? "hero_split" : layout === "edu_card" ? "hero_split" : layout;
  const specs: SlideSpec[] = [{ layout: coverLayout, style, copy: { ...base, bullets: [] }, productIds: [productIds[0]] }];
  copy.slides.forEach((s, i) =>
    specs.push({
      layout: "edu_card",
      style,
      copy: { headline: s.headline, subhead: s.body, bullets: s.bullets, cta: copy.cta },
      productIds: [productIds[Math.min(i, productIds.length - 1)]],
    }),
  );
  specs.push({ layout: "cta_end", style, copy: { headline: "Talk to our sales team", cta: copy.cta }, productIds: [productIds[0]] });
  return specs;
}

export async function composeProducts(store: Store, products: Product[], overrideAssetIds?: Record<string, string>): Promise<ComposeProduct[]> {
  return Promise.all(
    products.map(async (p) => {
      const assetId = overrideAssetIds?.[p.id] ?? p.primaryImageAssetId;
      const asset = assetId ? await store.get("assets", assetId) : null;
      return { id: p.id, name: p.name, assetId: asset?.id ?? null, aspect: assetAspect(asset) };
    }),
  );
}

export interface DesignInput {
  store: Store;
  brand: BrandIdentity;
  parent: BrandIdentity;
  company: CompanyProfile;
  specs: SlideSpec[];
  products: Product[];
  formats: FormatKey[];
  seed: number;
  productScale?: number;
  textDensity?: "normal" | "reduced";
  backgroundAssetId?: string | null;
}

export async function composeSlides(input: DesignInput): Promise<Slide[]> {
  const cps = await composeProducts(input.store, input.products);
  const logoAsset = input.brand.logoAssetId ? await input.store.get("assets", input.brand.logoAssetId) : null;
  return input.specs.map((spec, i) => {
    const designs: Partial<Record<FormatKey, DesignDoc>> = {};
    for (const format of input.formats) {
      designs[format] = composeDesign({
        format,
        style: spec.style,
        layout: spec.layout,
        brand: input.brand,
        parentName: input.parent.name,
        seed: input.seed + i * 17,
        products: spec.productIds.map((id) => cps.find((c) => c.id === id)!).filter(Boolean),
        copy: spec.copy,
        contact: { website: input.company.website, phone: input.company.phone, email: input.company.email },
        backgroundAssetId: spec.layout === "cta_end" ? null : input.backgroundAssetId ?? null,
        logoAssetId: logoAsset?.id ?? null,
        logoAspect: assetAspect(logoAsset),
        slideIndex: input.specs.length > 1 ? i : undefined,
        slideCount: input.specs.length > 1 ? input.specs.length : undefined,
        productScale: input.productScale,
        textDensity: input.textDensity,
      });
    }
    return { designs, renders: {} };
  });
}

/** Renders every design to PNG and stores the files alongside the editable documents. */
export async function renderSlides(store: Store, slides: Slide[], postId: string): Promise<Slide[]> {
  const loader = async (id: string) => {
    const a = await loadAssetData(store, id);
    return a ? { data: a.data, mimeType: a.mimeType } : null;
  };
  const out: Slide[] = [];
  for (const slide of slides) {
    const renders: Slide["renders"] = {};
    for (const [format, doc] of Object.entries(slide.designs) as [FormatKey, DesignDoc][]) {
      const png = await renderDesignPng(doc, loader);
      const asset = await saveAsset(store, png, { kind: "render", mimeType: "image/png", originalName: `${postId}-${format}.png`, tags: [format] });
      renders[format] = asset.id;
    }
    out.push({ designs: slide.designs, renders });
  }
  return out;
}
