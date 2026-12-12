import "server-only";
import * as cheerio from "cheerio";
import type { Store } from "../db/store";
import type { Product } from "../types";
import { audit } from "../workflow/audit";
import { mapCatalogueProduct, type CatalogueFile, type CatalogueProduct } from "./catalogue";
import { createProductWithPlaceholder, loadCatalogue } from "./seed";
import type { NewProductInput } from "./types";

export const CATEGORY_PAGES = [
  "https://healthcaredirect.co/handcare-disposable-gloves/",
  "https://healthcaredirect.co/handcare-industrial-workman-gloves/",
  "https://healthcaredirect.co/healthcare-first-aid-kits/",
  "https://healthcaredirect.co/medical-disposables/",
  "https://healthcaredirect.co/healthcare-safety-gear/",
];

/**
 * Heuristic parser for the WordPress category pages: each product is a
 * heading followed by a bullet list. Output always needs human review.
 */
export function parseCategoryPage(html: string, url: string): CatalogueProduct[] {
  const $ = cheerio.load(html);
  const out: CatalogueProduct[] = [];
  const brand = /handcare/i.test(url) ? "HandCare" : "HealthCare";
  const category = $("h1").first().text().trim() || url.split("/").filter(Boolean).pop()!.replace(/-/g, " ");
  $("h2, h3, h4").each((_, el) => {
    const name = $(el).text().replace(/\s+/g, " ").trim();
    if (!name || name.length > 80 || /contact|about|menu|follow|newsletter/i.test(name)) return;
    const list = $(el).nextAll("ul").first();
    const features = list.find("li").map((__, li) => $(li).text().replace(/\s+/g, " ").trim()).get().filter(Boolean);
    const img = $(el).prevAll("img").first().attr("src") ?? $(el).parent().find("img").first().attr("src");
    if (features.length === 0 && !img) return;
    out.push({
      id: `web-${name.toLowerCase().replace(/[^a-z0-9]+/g, "-")}`,
      name,
      sku: null,
      brand,
      category,
      description: null,
      features: features.slice(0, 8),
      specifications: {},
      applications: [],
      target_industries: [],
      certifications_claimed: features.filter((f) => /iso|en ?\d|astm|ce\b|cgsb|certif/i.test(f)),
      certifications_verified: [],
      price_kes: null,
      availability: null,
      images: img ? [{ url: new URL(img, url).toString(), role: "product_photo", match: "nearest" }] : [],
      product_url: url,
      source: { url },
      status: "needs_review",
      flags: [{ kind: "unverified", field: "*", note: "Parsed automatically from the live website. Check every field." }],
    });
  });
  return out;
}

async function fetchPage(url: string) {
  const ctrl = new AbortController();
  const t = setTimeout(() => ctrl.abort(), 15000);
  try {
    const res = await fetch(url, { signal: ctrl.signal, headers: { "User-Agent": "HCD-Content-Engine/1.0 (catalogue import)" } });
    if (!res.ok) throw new Error(`${res.status} ${res.statusText}`);
    return await res.text();
  } finally {
    clearTimeout(t);
  }
}

function sameProduct(a: { name: string; externalId?: string | null }, b: NewProductInput) {
  if (a.externalId && b.externalId && a.externalId === b.externalId) return true;
  const n = (s: string) => s.toLowerCase().replace(/[^a-z0-9]/g, "");
  return n(a.name) === n(b.name);
}

/**
 * Upserts products. Unconfirmed records are updated in place. Confirmed
 * records are never overwritten: differences are added as flags so a person
 * can decide.
 */
export async function upsertProducts(store: Store, inputs: NewProductInput[], log: string[]) {
  const existing = await store.list("products");
  const brands = await store.list("brands");
  let created = 0;
  let updated = 0;
  for (const input of inputs) {
    const match = existing.find((p) => sameProduct(p, input));
    if (!match) {
      await createProductWithPlaceholder(store, input, brands.find((b) => b.key === input.brand));
      created++;
      log.push(`+ ${input.name}`);
      continue;
    }
    if (match.status === "confirmed") {
      const diffs: string[] = [];
      if (JSON.stringify(match.features) !== JSON.stringify(input.features) && input.features.length) diffs.push("features");
      if (JSON.stringify(match.specifications) !== JSON.stringify(input.specifications) && input.specifications.length) diffs.push("specifications");
      if (diffs.length) {
        await store.update("products", match.id, {
          flags: [...match.flags.filter((f) => f.level !== "outdated"), { field: diffs.join(","), level: "outdated", message: `Website now differs in ${diffs.join(" and ")}. Review before the next campaign.` }],
        });
        log.push(`! ${match.name}: website differs (${diffs.join(", ")}), confirmed record kept`);
      }
      continue;
    }
    const patch: Partial<Product> = { ...input, flags: [...input.flags, ...match.flags.filter((f) => f.field === "images" && !input.flags.some((g) => g.field === "images"))] };
    delete (patch as Record<string, unknown>).externalId;
    await store.update("products", match.id, { ...patch, externalId: input.externalId ?? match.externalId ?? null });
    updated++;
    log.push(`~ ${input.name}`);
  }
  return { created, updated };
}

export async function runWebsiteImport(store: Store, actor: string) {
  const log: string[] = [];
  const run = await store.insert("import_runs", { sourceUrl: "https://healthcaredirect.co/", status: "running", pagesFetched: 0, productsFound: 0, productsCreated: 0, productsUpdated: 0, log });
  let found: CatalogueProduct[] = [];
  let pages = 0;
  for (const url of CATEGORY_PAGES) {
    try {
      const html = await fetchPage(url);
      pages++;
      const items = parseCategoryPage(html, url);
      log.push(`Fetched ${url}: ${items.length} products`);
      found = found.concat(items);
    } catch (e) {
      const cause = (e as Error & { cause?: { code?: string } }).cause?.code ?? (e as Error).message;
      log.push(`Could not fetch ${url}: ${cause}`);
    }
  }
  let source: CatalogueFile | null = null;
  if (found.length === 0) {
    log.push("The live site could not be read, so the archived catalogue (seed/hcd-catalogue.json) was re-applied instead.");
    source = await loadCatalogue();
    found = source.products;
  }
  const inputs = found.map(mapCatalogueProduct);
  const { created, updated } = await upsertProducts(store, inputs, log);
  const finished = await store.update("import_runs", run.id, {
    status: pages > 0 ? "succeeded" : "partial",
    pagesFetched: pages,
    productsFound: found.length,
    productsCreated: created,
    productsUpdated: updated,
    log,
  });
  await audit(store, actor, "import.website", "import_run", run.id, { pages, found: found.length, created, updated });
  return finished;
}
