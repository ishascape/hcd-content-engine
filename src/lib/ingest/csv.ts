import { brandKeyFrom, suggestIndustries } from "./catalogue";
import type { NewProductInput } from "./types";

/** RFC 4180-ish CSV parser (quoted fields, escaped quotes, CRLF). */
export function parseCsv(text: string): string[][] {
  const rows: string[][] = [];
  let row: string[] = [];
  let field = "";
  let q = false;
  for (let i = 0; i < text.length; i++) {
    const c = text[i];
    if (q) {
      if (c === '"' && text[i + 1] === '"') {
        field += '"';
        i++;
      } else if (c === '"') q = false;
      else field += c;
    } else if (c === '"') q = true;
    else if (c === ",") {
      row.push(field);
      field = "";
    } else if (c === "\n" || c === "\r") {
      if (c === "\r" && text[i + 1] === "\n") i++;
      row.push(field);
      rows.push(row);
      row = [];
      field = "";
    } else field += c;
  }
  if (field || row.length) {
    row.push(field);
    rows.push(row);
  }
  return rows.filter((r) => r.some((x) => x.trim()));
}

export const CSV_COLUMNS = ["name", "sku", "brand", "category", "description", "features", "selling_points", "applications", "target_industries", "specifications", "price_kes", "availability", "product_url"];

const split = (s: string | undefined) => (s ?? "").split(/[;|]/).map((x) => x.trim()).filter(Boolean);

/**
 * Columns: name, sku, brand, category, description, features (; separated),
 * selling_points, applications, target_industries, specifications
 * ("Label: value; Label: value"), price_kes, availability, product_url.
 */
export function productsFromCsv(text: string): { products: NewProductInput[]; errors: string[] } {
  const rows = parseCsv(text);
  if (rows.length < 2) return { products: [], errors: ["The file has no data rows."] };
  const header = rows[0].map((h) => h.trim().toLowerCase().replace(/\s+/g, "_"));
  const idx = (k: string) => header.indexOf(k);
  if (idx("name") < 0) return { products: [], errors: ["Missing a 'name' column."] };
  const errors: string[] = [];
  const products: NewProductInput[] = [];
  rows.slice(1).forEach((r, i) => {
    const get = (k: string) => (idx(k) >= 0 ? r[idx(k)]?.trim() : undefined);
    const name = get("name");
    if (!name) {
      errors.push(`Row ${i + 2}: no name, skipped.`);
      return;
    }
    const price = get("price_kes");
    const availability = (get("availability") ?? "").toLowerCase().replace(/\s+/g, "_");
    const apps = split(get("applications"));
    const industries = split(get("target_industries"));
    products.push({
      name,
      sku: get("sku") || null,
      brand: brandKeyFrom(get("brand") ?? name),
      category: get("category") || "Uncategorised",
      description: get("description") || null,
      features: split(get("features")),
      approvedSellingPoints: [],
      applications: apps,
      targetIndustries: industries.length ? industries : suggestIndustries(apps),
      specifications: split(get("specifications")).map((s) => {
        const [label, ...v] = s.split(":");
        return { label: label.trim(), value: v.join(":").trim() };
      }),
      certifications: [],
      price: price && !Number.isNaN(Number(price.replace(/,/g, ""))) ? { amount: Number(price.replace(/,/g, "")), currency: "KES", unit: "unit" } : null,
      availability: (["in_stock", "limited", "out_of_stock"].includes(availability) ? availability : "unknown") as NewProductInput["availability"],
      productUrl: get("product_url") || null,
      sourceUrls: ["spreadsheet upload"],
      source: "document",
      flags: [
        { field: "*", level: "unverified", message: "Imported from a spreadsheet. Confirm before use." },
        ...(split(get("selling_points")).length ? [{ field: "approvedSellingPoints", level: "unverified" as const, message: `Selling points to approve: ${split(get("selling_points")).join("; ")}` }] : []),
      ],
      tags: [],
      externalId: get("sku") ? `sku-${get("sku")}` : undefined,
    });
  });
  return { products, errors };
}
