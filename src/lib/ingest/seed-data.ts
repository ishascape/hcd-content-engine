import type { BrandIdentity, CompanyProfile } from "../types";

/**
 * Initial knowledge base, from HealthCare Direct's own 2026 product catalogue
 * (v1.1) and the October 2026 price list (item codes and pack sizes only:
 * prices are never imported). Colours were measured from the catalogue PDF and
 * stay unverified until a person confirms them against vector brand files.
 */

type Seed<T> = Omit<T, "id" | "createdAt" | "updatedAt"> & { id: string };

export const SEED_COMPANY: Seed<CompanyProfile> = {
  id: "company",
  legalName: "HealthCare Direct (K) Ltd",
  established: 1996,
  location: "Unit 23/24, Alpha Centre, Mombasa Road, P.O. Box 46414-GPO 00100, Nairobi, Kenya",
  website: "healthcaredirect.co",
  email: "sales@hcdke.com",
  phone: "+254 722 513 637",
  about:
    "Direct importers and distributors of medical disposables, first aid kits, personal protective equipment and rubber bands. Brands: HealthCare and HandCare. Enquiries: enquiries@hcdke.com, +254 20 3566670 / 3512808 / 3595747, mobile 0722 513637 / 0733 570419. Vision: to be the regional leaders of provision of personal protective equipment and medical disposables.",
  targetIndustries: [
    "Hospitals and clinics",
    "Laboratories",
    "Doctors and dentists",
    "Food processing businesses",
    "Manufacturing and general industry",
    "Construction companies",
    "Warehousing, transport and refuse collection",
    "Flower farms, pack houses and horticulture",
    "Schools and offices",
    "Public service vehicles (PSV) and fleets",
    "Retailers and wholesalers",
    "Banks",
    "Households",
  ],
  sourceUrls: ["catalogue-2026", "price-list-2026-10"],
};

const commonRestrictions = [
  "Never state or imply certifications, standards or test results unless they are verified on the product record.",
  "No clinical claims, infection-prevention guarantees or health outcomes.",
  "Never publish prices, discounts, minimum order quantities or stock availability. The price list is internal only.",
  "No customer testimonials or endorsements unless supplied by HealthCare Direct.",
  "No fear-based messaging. Keep adult continence messaging dignified and respectful.",
];

export const SEED_BRANDS: Seed<BrandIdentity>[] = [
  {
    id: "brand_parent",
    key: "parent",
    name: "HealthCare Direct",
    descriptor: "Parent company · direct importer and distributor since 1996",
    colors: { primary: "#2E3192", secondary: "#00ADEF", accent: "#ED1C24", ink: "#2D307E", paper: "#E6F7FD" },
    colorsVerified: false,
    typography: { display: "Plus Jakarta Sans", body: "Plus Jakarta Sans" },
    logoAssetId: null,
    wordmark: "HealthCare Direct",
    toneOfVoice: [
      "Confident, expert and practical: a trusted supplier, not a hype brand.",
      "British English. Clear sentences, no jargon a buyer would not use.",
      "Speak to Kenyan buyers: direct importer, reliable supply, Nairobi-based team on Mombasa Road.",
    ],
    restrictions: commonRestrictions,
    approvedCtas: ["Request a quote", "Talk to our sales team", "Call 0722 513 637", "Email sales@hcdke.com", "Visit healthcaredirect.co"],
    guidelinesNotes:
      "From the 2026 catalogue: navy #2E3192 (primary), red #ED1C24 (accent), cyan #00ADEF, deep navy #2D307E for dark backgrounds, aqua #54C7DF, sky tints #CCEFFC / #E6F7FD, heading blue #2A3E92. Values read from the catalogue vectors. Logo: butterfly mark with 'HealthCare Direct (K) Limited' in a serif, 'Direct' in script. Ask HCD for vector logo files; crops from the catalogue are in the Brand Kit references.",
  },
  {
    id: "brand_healthcare",
    key: "healthcare",
    name: "HealthCare",
    descriptor: "Bandages, masks, safety gear, adult diapers, first aid kits, thermometers, rubber bands",
    colors: { primary: "#2A3E92", secondary: "#2D307E", accent: "#00ADEF", ink: "#2D307E", paper: "#E6F7FD" },
    colorsVerified: false,
    typography: { display: "Plus Jakarta Sans", body: "Plus Jakarta Sans" },
    logoAssetId: null,
    wordmark: "HealthCare",
    toneOfVoice: ["Clinical, calm and precise.", "Dependable supply for hospitals, clinics, laboratories, industry, farms and households."],
    restrictions: commonRestrictions,
    approvedCtas: ["Request a quote", "Talk to our sales team", "Email sales@hcdke.com"],
    guidelinesNotes: "HealthCare products carry the butterfly mark (red outline, cyan wings, navy H). Trademarked in classes 5, 9, 10, 17 and 25. Palette follows the catalogue: navy with butterfly cyan and red.",
  },
  {
    id: "brand_handcare",
    key: "handcare",
    name: "HandCare",
    descriptor: "Medical disposable gloves, industrial and workman gloves",
    colors: { primary: "#2E3192", secondary: "#2D307E", accent: "#ED1C24", ink: "#2D307E", paper: "#F4F6FB" },
    colorsVerified: false,
    typography: { display: "Plus Jakarta Sans", body: "Plus Jakarta Sans" },
    logoAssetId: null,
    wordmark: "HandCare",
    toneOfVoice: ["Practical and direct.", "Speak to the job the glove does and the people who buy in volume."],
    restrictions: commonRestrictions,
    approvedCtas: ["Request a quote", "Order in bulk", "Talk to our sales team", "Email sales@hcdke.com"],
    guidelinesNotes: "HandCare uses the line-drawn hand mark (red with a navy shadow line); glove boxes use the butterfly with 'Handcare' in a serif. Trademarked in classes 9 and 10. Palette follows the catalogue: navy with red.",
  },
];

/**
 * Products come from seed/hcd-catalogue.json, transcribed from HCD's 2026
 * catalogue with item codes and pack sizes from the October 2026 price list.
 * See src/lib/ingest/catalogue.ts for the mapping.
 */
