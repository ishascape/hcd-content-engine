import type { BrandIdentity, CompanyProfile } from "../types";

/**
 * Initial knowledge base.
 *
 * healthcaredirect.co fails TLS checks, so the live site could not be read.
 * Company facts come from the brief and from archived copies of the site
 * (seed/hcd-catalogue.json). Parent colours were measured from the archived
 * logo; sub-brand colours are derived from them. Everything is marked
 * unverified until a person confirms it in the Brand Kit and Product Library.
 */

type Seed<T> = Omit<T, "id" | "createdAt" | "updatedAt"> & { id: string };

export const SEED_COMPANY: Seed<CompanyProfile> = {
  id: "company",
  legalName: "HealthCare Direct (K) Ltd",
  established: 1996,
  location: "Nairobi, Kenya",
  website: "healthcaredirect.co",
  email: "sales@hcdke.com",
  phone: "+254 722 513 637",
  about:
    "HealthCare Direct imports and distributes medical disposables, personal protective equipment and industrial safety products across East Africa.",
  targetIndustries: [
    "Hospitals and clinics",
    "Dental practices",
    "Procurement managers",
    "Manufacturing companies",
    "Construction companies",
    "Food processing businesses",
    "Flower farms and horticultural businesses",
    "Retailers and wholesalers",
    "Schools and offices",
    "Individual consumers",
  ],
  sourceUrls: ["brief:2026-12-12", "https://healthcaredirect.co/", "https://healthcaredirect.co/about-us/"],
};

const commonRestrictions = [
  "Never state or imply certifications, standards or test results unless they are verified on the product record.",
  "No clinical claims, infection-prevention guarantees or health outcomes.",
  "No prices, discounts or availability unless they are set on the product record.",
  "No customer testimonials or endorsements unless supplied by HealthCare Direct.",
  "No fear-based messaging. Keep adult continence messaging dignified and respectful.",
];

export const SEED_BRANDS: Seed<BrandIdentity>[] = [
  {
    id: "brand_parent",
    key: "parent",
    name: "HealthCare Direct",
    descriptor: "Parent company · distributor since 1996",
    colors: { primary: "#2C2C7E", secondary: "#23BEF4", accent: "#CD2122", ink: "#15153D", paper: "#F7F7FB" },
    colorsVerified: false,
    typography: { display: "Plus Jakarta Sans", body: "Plus Jakarta Sans" },
    logoAssetId: null,
    wordmark: "HealthCare Direct",
    toneOfVoice: [
      "Confident, expert and practical: a trusted supplier, not a hype brand.",
      "British English. Clear sentences, no jargon a buyer would not use.",
      "Speak to Kenyan and East African buyers: reliable supply, responsive service, Nairobi-based team.",
    ],
    restrictions: commonRestrictions,
    approvedCtas: ["Request a quote", "Talk to our sales team", "Call +254 722 513 637", "Email sales@hcdke.com", "Visit healthcaredirect.co"],
    guidelinesNotes:
      "Navy #2C2C7E, red #CD2122 and cyan #23BEF4 were measured from the archived logo (the red may be closer to #EE1C1C). Confirm against vector logo files. Logo files: footer logo 1000×208 at healthcaredirect.co/wp-content/uploads/2019/04/f-logo.png; upload it in the Brand Kit.",
  },
  {
    id: "brand_healthcare",
    key: "healthcare",
    name: "HealthCare",
    descriptor: "Medical and clinical range",
    colors: { primary: "#0B8DC9", secondary: "#08557F", accent: "#2C2C7E", ink: "#0A2238", paper: "#F4FAFD" },
    colorsVerified: false,
    typography: { display: "Plus Jakarta Sans", body: "Plus Jakarta Sans" },
    logoAssetId: null,
    wordmark: "HealthCare",
    toneOfVoice: ["Clinical, calm and precise.", "Focus on dependable supply for hospitals, clinics and dental practices."],
    restrictions: commonRestrictions,
    approvedCtas: ["Request a quote", "Talk to our sales team", "Email sales@hcdke.com"],
    guidelinesNotes: "No separate HealthCare logo was found on the site. Provisional palette from the design system (Figma Foundations); confirm against packaging.",
  },
  {
    id: "brand_handcare",
    key: "handcare",
    name: "HandCare",
    descriptor: "Gloves for clinical, food and industrial use",
    colors: { primary: "#0E7C61", secondary: "#08523F", accent: "#F2B632", ink: "#0B2620", paper: "#F4F7F2" },
    colorsVerified: false,
    typography: { display: "Plus Jakarta Sans", body: "Plus Jakarta Sans" },
    logoAssetId: null,
    wordmark: "HandCare",
    toneOfVoice: ["Practical and direct.", "Speak to the job the glove does and the people who buy in volume."],
    restrictions: commonRestrictions,
    approvedCtas: ["Request a quote", "Order in bulk", "Talk to our sales team", "Email sales@hcdke.com"],
    guidelinesNotes: "No separate HandCare logo was found on the site. Provisional green and gold palette from the design system (Figma Foundations); confirm against HandCare box artwork.",
  },
];

/**
 * Products come from seed/hcd-catalogue.json, compiled from Internet Archive
 * snapshots of healthcaredirect.co (Mar–Aug 2026) because the live site fails
 * TLS checks. See src/lib/ingest/catalogue.ts for the mapping.
 */
