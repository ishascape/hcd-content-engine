import { describe, expect, it } from "vitest";
import sharp from "sharp";
import { checkClaims } from "@/lib/agents/claims";
import type { ProductFacts } from "@/lib/agents/facts";
import { detectCount } from "@/lib/agents/strategist";
import { LocalBackgroundRemoval } from "@/lib/ai/background";
import { serverMeasurer } from "@/lib/design/fonts-server";
import { fitText } from "@/lib/design/text";
import { productsFromCsv } from "@/lib/ingest/csv";
import { proposeSchedule } from "@/lib/workflow/schedule";
import type { TextLayer } from "@/lib/types";

const gloves: ProductFacts = {
  id: "p1", name: "HandCare Nitrile Examination Gloves", shortName: "Nitrile Examination Gloves", brand: "handcare", category: "Medical disposables",
  description: null, claims: ["Latex free", "Ambidextrous"], specifications: [{ label: "Sizes", value: "S, M, L" }], applications: ["Hospitals"], industries: ["Healthcare"],
  certifications: [], availability: null, productUrl: null,
};
const codes = (text: string, sensitive = false) => checkClaims([{ where: "Caption", text }], [gloves], { sensitive }).filter((i) => i.severity === "blocker").map((i) => i.code);

describe("claim guard", () => {
  it("allows approved facts", () => {
    expect(codes("Latex free, ambidextrous nitrile gloves for Kenyan hospitals.")).toEqual([]);
  });
  it("blocks invented certifications, sterility, clinical claims, superlatives and prices", () => {
    expect(codes("ISO 13485 certified gloves").length).toBeGreaterThan(0);
    expect(codes("Sterile gloves for surgery").length).toBeGreaterThan(0);
    expect(codes("Prevents infection on every ward").length).toBeGreaterThan(0);
    expect(checkClaims([{ where: "Caption", text: "Kenya's best gloves" }], [gloves]).map((i) => i.code)).toContain("claim.superlative");
    expect(codes("Only KES 950 a box").length).toBeGreaterThan(0);
    expect(codes("In stock now, delivered tomorrow").length).toBeGreaterThan(0);
  });
});

describe("brief parsing", () => {
  it("reads the number of posts", () => {
    expect(detectCount("Create five professional Instagram and Facebook posts promoting these gloves")).toBe(5);
    expect(detectCount("Make 3 posts")).toBe(3);
  });
});

describe("text fitting", () => {
  it("shrinks long headlines to fit their box without splitting words", () => {
    const layer: TextLayer = { id: "t", name: "h", type: "text", role: "headline", x: 0, y: 0, width: 600, height: 200, text: "Nitrile examination gloves for every ward and clinic in Kenya", fontFamily: "Plus Jakarta Sans", fontWeight: 800, fontSize: 96, minFontSize: 40, lineHeight: 1.1, color: "#000", align: "left", maxLines: 3 };
    const fit = fitText(serverMeasurer(), layer);
    expect(fit.fontSize).toBeLessThan(96);
    expect(fit.lines.length).toBeLessThanOrEqual(3);
    expect(fit.blockHeight).toBeLessThanOrEqual(200);
    expect(fit.lines.join(" ").replace(/\s+/g, " ")).toBe(layer.text);
  });
});

describe("scheduling", () => {
  it("proposes future weekday slots in Nairobi time, one per day", () => {
    const start = new Date("2026-12-12T08:00:00Z"); // Saturday
    const slots = proposeSchedule(5, { start });
    expect(slots).toHaveLength(5);
    const days = new Set(slots.map((s) => s.slice(0, 10)));
    expect(days.size).toBe(5);
    for (const s of slots) {
      const d = new Date(s);
      expect(d > start).toBe(true);
      const eatHour = (d.getUTCHours() + 3) % 24;
      expect([9, 12]).toContain(eatHour);
      const wd = new Date(d.getTime() + 3 * 3600_000).getUTCDay();
      expect(wd).not.toBe(0);
      expect(wd).not.toBe(6);
    }
  });
});

describe("CSV import", () => {
  it("parses rows and reports missing names", () => {
    const csv = 'name,brand,category,features\n"Nitrile Gloves, Blue",handcare,Gloves,"Latex free;Ambidextrous"\n,healthcare,Other,\n';
    const r = productsFromCsv(csv);
    expect(r.products).toHaveLength(1);
    expect(r.products[0].name).toBe("Nitrile Gloves, Blue");
    expect(r.products[0].brand).toBe("handcare");
    expect(r.errors).toHaveLength(1);
  });
});

describe("background removal", () => {
  it("cuts out a product on a plain background without changing its size", async () => {
    const box = await sharp({ create: { width: 200, height: 300, channels: 3, background: "#2d6ec8" } }).png().toBuffer();
    const photo = await sharp({ create: { width: 600, height: 600, channels: 3, background: "#fafafa" } }).composite([{ input: box, left: 200, top: 150 }]).jpeg().toBuffer();
    const r = await new LocalBackgroundRemoval().removeBackground(photo);
    expect(r.outcome).toBe("removed");
    const meta = await sharp(r.data).metadata();
    expect(meta.hasAlpha).toBe(true);
    // Trimmed to the product, never rescaled: same 200×300 box as the original.
    expect(Math.abs(r.width - 200)).toBeLessThanOrEqual(4);
    expect(Math.abs(r.height - 300)).toBeLessThanOrEqual(4);
    const { data, info } = await sharp(r.data).ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const at = (x: number, y: number) => data.subarray((y * info.width + x) * 4, (y * info.width + x) * 4 + 4);
    const c = at(Math.round(info.width / 2), Math.round(info.height / 2));
    expect(c[3]).toBeGreaterThan(240);
    expect(Math.abs(c[2] - 0xc8)).toBeLessThan(12); // product colour unchanged
  });
  it("leaves busy backgrounds untouched", async () => {
    const noise = Buffer.alloc(300 * 300 * 3);
    for (let i = 0; i < noise.length; i++) noise[i] = Math.floor(Math.random() * 256);
    const photo = await sharp(noise, { raw: { width: 300, height: 300, channels: 3 } }).jpeg().toBuffer();
    const r = await new LocalBackgroundRemoval().removeBackground(photo);
    expect(r.outcome).toBe("kept");
  });
});

describe("claim guard: sterility wording", () => {
  it("does not treat 'non-sterile' as a sterility claim", () => {
    expect(codes("Non-sterile, AQL 1.5 examination gloves")).toEqual([]);
  });
});
