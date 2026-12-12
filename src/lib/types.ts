/**
 * Domain model for the HealthCare Direct content engine.
 *
 * Records are stored as JSON documents (see src/lib/db). Every record has an
 * `id`, `createdAt` and `updatedAt`. Fields that came from the website or from
 * AI suggestions carry provenance so a human can verify them before use.
 */

export type ISODate = string;

export interface BaseRecord {
  id: string;
  createdAt: ISODate;
  updatedAt: ISODate;
}

// ---------------------------------------------------------------- brands

export type BrandKey = "parent" | "healthcare" | "handcare";

export interface BrandIdentity extends BaseRecord {
  key: BrandKey;
  name: string;
  /** Short descriptor shown in the UI. */
  descriptor: string;
  colors: {
    primary: string;
    secondary: string;
    accent: string;
    ink: string;
    paper: string;
  };
  /** Status of the colour values: assumed values must be confirmed by a person. */
  colorsVerified: boolean;
  typography: { display: FontFamily; body: FontFamily };
  logoAssetId?: string | null;
  /** Wordmark used when no logo file has been uploaded. */
  wordmark: string;
  toneOfVoice: string[];
  restrictions: string[];
  approvedCtas: string[];
  guidelinesNotes: string;
}

export type FontFamily = "Plus Jakarta Sans" | "Instrument Serif" | "Inter";

export interface CompanyProfile extends BaseRecord {
  legalName: string;
  established: number;
  location: string;
  website: string;
  email: string;
  phone: string;
  about: string;
  targetIndustries: string[];
  sourceUrls: string[];
}

// ---------------------------------------------------------------- products

export type ProductStatus = "needs_review" | "confirmed" | "archived";
export type ProvenanceSource = "website" | "manual" | "document" | "ai_suggestion" | "demo_seed";

export interface FieldFlag {
  field: string;
  level: "missing" | "inconsistent" | "outdated" | "unverified";
  message: string;
}

export interface Product extends BaseRecord {
  name: string;
  sku: string | null;
  brand: BrandKey;
  category: string;
  description: string | null;
  imageAssetIds: string[];
  packagingAssetIds: string[];
  /** Asset used by default in compositions. */
  primaryImageAssetId: string | null;
  specifications: { label: string; value: string }[];
  features: string[];
  /** Only these may appear as claims in generated marketing. */
  approvedSellingPoints: string[];
  applications: string[];
  targetIndustries: string[];
  /** Only list certifications a person has verified against documents. */
  certifications: { name: string; verified: boolean; evidence?: string }[];
  price: { amount: number; currency: string; unit: string } | null;
  availability: "in_stock" | "limited" | "out_of_stock" | "unknown";
  documentAssetIds: string[];
  productUrl: string | null;
  sourceUrls: string[];
  source: ProvenanceSource;
  status: ProductStatus;
  flags: FieldFlag[];
  confirmedBy?: string | null;
  confirmedAt?: ISODate | null;
  tags: string[];
  /** Stable id from the source (e.g. website audit id) used to match on refresh. */
  externalId?: string | null;
}

// ---------------------------------------------------------------- assets

export type AssetKind =
  | "product_photo"
  | "packaging_photo"
  | "cutout"
  | "logo"
  | "reference_design"
  | "previous_post"
  | "document"
  | "generated_background"
  | "render"
  | "upload"
  | "template";

export interface Asset extends BaseRecord {
  kind: AssetKind;
  fileKey: string;
  mimeType: string;
  width: number | null;
  height: number | null;
  bytes: number;
  originalName: string;
  productId?: string | null;
  brand?: BrandKey | null;
  /** For cutouts: the original photo this was derived from. */
  derivedFromAssetId?: string | null;
  tags: string[];
  suggestedTags: string[];
  isPlaceholder: boolean;
  notes?: string;
}

// ---------------------------------------------------------------- design documents

export type FormatKey = "ig_portrait" | "ig_square" | "ig_story" | "fb_landscape";

export interface FormatPreset {
  key: FormatKey;
  label: string;
  platform: "instagram" | "facebook";
  width: number;
  height: number;
}

export type CreativeStyle =
  | "minimal_premium"
  | "clinical"
  | "industrial"
  | "editorial"
  | "educational"
  | "lifestyle"
  | "promotional"
  | "comparison";

export type LayoutKey =
  | "hero_split"
  | "centered_stage"
  | "editorial_frame"
  | "feature_list"
  | "promo_band"
  | "comparison"
  | "edu_card"
  | "cta_end";

export interface LayerBase {
  id: string;
  name: string;
  x: number;
  y: number;
  width: number;
  height: number;
  rotation?: number;
  opacity?: number;
  locked?: boolean;
  hidden?: boolean;
  /** Semantic role, used by revisions ("make the product larger"). */
  role?:
    | "background"
    | "decor"
    | "product"
    | "headline"
    | "subhead"
    | "body"
    | "bullet"
    | "cta"
    | "logo"
    | "contact"
    | "badge"
    | "label";
}

export interface Fill {
  type: "solid" | "linear" | "radial";
  color?: string;
  stops?: { offset: number; color: string; opacity?: number }[];
  angle?: number;
}

export interface ShapeLayer extends LayerBase {
  type: "shape";
  shape: "rect" | "ellipse" | "line" | "path";
  fill: Fill | null;
  stroke?: { color: string; width: number } | null;
  radius?: number;
  path?: string;
}

export interface ImageLayer extends LayerBase {
  type: "image";
  assetId: string;
  fit: "contain" | "cover";
  shadow?: { blur: number; dy: number; opacity: number } | null;
  /** Product images are locked to their aspect ratio: never stretched. */
  preserveAspect: true;
}

export interface TextLayer extends LayerBase {
  type: "text";
  text: string;
  fontFamily: FontFamily;
  fontWeight: 400 | 500 | 600 | 700 | 800;
  fontSize: number;
  minFontSize?: number;
  lineHeight: number;
  letterSpacing?: number;
  color: string;
  align: "left" | "center" | "right";
  verticalAlign?: "top" | "middle" | "bottom";
  uppercase?: boolean;
  maxLines?: number;
  /** Optional pill/box behind the text (used for CTAs and badges). */
  background?: { color: string; radius: number; paddingX: number; paddingY: number } | null;
}

export type Layer = ShapeLayer | ImageLayer | TextLayer;

export interface DesignDoc {
  version: 1;
  format: FormatKey;
  width: number;
  height: number;
  style: CreativeStyle;
  layout: LayoutKey;
  brand: BrandKey;
  palette: BrandIdentity["colors"];
  layers: Layer[];
  /** Generator metadata, so revisions can rebuild with the same choices. */
  meta: {
    seed: number;
    productIds: string[];
    backgroundAssetId?: string | null;
    slideIndex?: number;
    slideCount?: number;
  };
}

// ---------------------------------------------------------------- content

export type PostStatus =
  | "draft"
  | "generating"
  | "ready_for_review"
  | "changes_requested"
  | "approved"
  | "scheduled"
  | "published"
  | "failed"
  | "archived";

export type ContentType =
  | "single_image"
  | "carousel"
  | "feature_highlight"
  | "comparison"
  | "announcement"
  | "industry_campaign"
  | "promotion"
  | "seasonal"
  | "awareness"
  | "faq"
  | "company_news";

export type Platform = "instagram" | "facebook";

export interface QAIssue {
  severity: "info" | "warning" | "blocker";
  code: string;
  message: string;
  layerId?: string;
  format?: FormatKey;
}

export interface QAReport {
  score: number;
  passed: boolean;
  issues: QAIssue[];
  checkedAt: ISODate;
  checker: string;
}

export interface Slide {
  /** One design per format for this slide. */
  designs: Partial<Record<FormatKey, DesignDoc>>;
  renders: Partial<Record<FormatKey, string>>; // asset ids
}

export interface PostCopy {
  eyebrow: string;
  headline: string;
  subhead: string;
  bullets: string[];
  cta: string;
  badge: string | null;
  slides: { headline: string; body: string; bullets: string[] }[];
  columns: { title: string; points: string[] }[];
  captionInstagram: string;
  captionFacebook: string;
  hashtags: string[];
  altText: string;
}

export interface DesignSettings {
  style: CreativeStyle;
  layout: LayoutKey;
  seed: number;
  productScale: number;
  textDensity: "normal" | "reduced";
  backgroundAssetId: string | null;
  rationale?: string;
}

export interface PostVersion extends BaseRecord {
  postId: string;
  number: number;
  slides: Slide[];
  copy: PostCopy;
  settings: DesignSettings;
  headline: string;
  captions: { instagram: string; facebook: string };
  hashtags: string[];
  altText: string;
  cta: string;
  /** SHA-256 over the content, so publishing can prove it used the approved version. */
  contentHash: string;
  createdBy: string;
  changeSummary: string;
}

export interface Post extends BaseRecord {
  title: string;
  conversationId: string | null;
  campaignId: string | null;
  briefId: string | null;
  contentType: ContentType;
  platforms: Platform[];
  formats: FormatKey[];
  productIds: string[];
  audience: string;
  industries: string[];
  concept: string;
  angle: string;
  style: CreativeStyle;
  status: PostStatus;
  currentVersionId: string | null;
  approvedVersionId: string | null;
  approvedBy: string | null;
  approvedAt: ISODate | null;
  scheduledAt: ISODate | null;
  proposedAt: ISODate | null;
  qa: QAReport | null;
  publishResults: PublishResult[];
}

export interface PublishResult {
  platform: Platform;
  versionId: string;
  idempotencyKey: string;
  status: "published" | "failed";
  simulated: boolean;
  externalId?: string;
  url?: string;
  error?: string;
  at: ISODate;
}

export interface Campaign extends BaseRecord {
  name: string;
  objective: string;
  productIds: string[];
  audience: string;
  industries: string[];
  startDate: string | null;
  endDate: string | null;
  platforms: Platform[];
  creativeDirection: string;
  messages: string[];
  status: "planning" | "in_review" | "approved" | "active" | "completed" | "archived";
  /** Proposed publishing frequency from the strategist. */
  cadence?: string;
}

// ---------------------------------------------------------------- conversations & agents

export interface ChatMessage {
  id: string;
  role: "user" | "assistant" | "system";
  text: string;
  at: ISODate;
  postIds?: string[];
  jobId?: string;
  attachments?: string[];
}

export interface Conversation extends BaseRecord {
  title: string;
  productIds: string[];
  audience: string | null;
  platforms: Platform[];
  formats: FormatKey[];
  style: CreativeStyle | "auto";
  messages: ChatMessage[];
  campaignId: string | null;
}

export type AgentName =
  | "strategist"
  | "copywriter"
  | "creative_director"
  | "designer"
  | "qa"
  | "publisher"
  | "reviser";

export interface AgentRun extends BaseRecord {
  jobId: string | null;
  agent: AgentName;
  status: "queued" | "running" | "succeeded" | "failed";
  provider: string;
  simulated: boolean;
  input: unknown;
  output: unknown;
  error?: string;
  startedAt: ISODate | null;
  finishedAt: ISODate | null;
  usage?: { inputTokens: number; outputTokens: number; costUsd: number };
}

export interface Job extends BaseRecord {
  type: "generate_brief" | "revise_post" | "import_website" | "publish_due";
  status: "queued" | "running" | "succeeded" | "failed";
  progress: number;
  step: string;
  input: unknown;
  result?: unknown;
  error?: string;
  conversationId?: string | null;
}

export interface AuditEvent extends BaseRecord {
  actor: string;
  action: string;
  entity: string;
  entityId: string;
  details?: Record<string, unknown>;
}

export interface FeedbackEvent extends BaseRecord {
  postId: string;
  versionId: string;
  kind: "approved" | "rejected" | "revision_requested" | "edited";
  note?: string;
  style: CreativeStyle;
  layout: LayoutKey;
}

export interface ImportRun extends BaseRecord {
  sourceUrl: string;
  status: "running" | "succeeded" | "failed" | "partial";
  pagesFetched: number;
  productsFound: number;
  productsCreated: number;
  productsUpdated: number;
  log: string[];
  error?: string;
}

export interface CreativePreference extends BaseRecord {
  kind: "style" | "layout" | "tone" | "note";
  value: string;
  weight: number;
  source: "approval" | "rejection" | "manual";
}

export type Role = "admin" | "marketer" | "reviewer" | "viewer";

export interface AppUser {
  id: string;
  email: string;
  name: string;
  role: Role;
  demo: boolean;
}
