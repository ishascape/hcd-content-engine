import type {
  AgentRun,
  Asset,
  AuditEvent,
  BaseRecord,
  BrandIdentity,
  Campaign,
  CompanyProfile,
  Conversation,
  CreativePreference,
  FeedbackEvent,
  ImportRun,
  Job,
  Post,
  PostVersion,
  Product,
} from "../types";

/** Collection name → record type. Each maps to one table in Supabase. */
export interface Collections {
  brands: BrandIdentity;
  company: CompanyProfile;
  products: Product;
  assets: Asset;
  posts: Post;
  post_versions: PostVersion;
  campaigns: Campaign;
  conversations: Conversation;
  agent_runs: AgentRun;
  jobs: Job;
  audit_events: AuditEvent;
  feedback_events: FeedbackEvent;
  import_runs: ImportRun;
  creative_preferences: CreativePreference;
}

export type CollectionName = keyof Collections;
export const COLLECTIONS: CollectionName[] = [
  "brands",
  "company",
  "products",
  "assets",
  "posts",
  "post_versions",
  "campaigns",
  "conversations",
  "agent_runs",
  "jobs",
  "audit_events",
  "feedback_events",
  "import_runs",
  "creative_preferences",
];

export type Where<T> = Partial<Record<keyof T & string, string | number | boolean | null>>;

export type NewRecord<T extends BaseRecord> = Omit<T, "id" | "createdAt" | "updatedAt"> & { id?: string };

/**
 * Storage-agnostic repository. Implemented by a local JSON file store (demo
 * mode) and by Supabase Postgres (production).
 */
export interface Store {
  readonly kind: "local" | "supabase";
  list<C extends CollectionName>(
    collection: C,
    opts?: { where?: Where<Collections[C]>; orderBy?: keyof Collections[C] & string; desc?: boolean; limit?: number },
  ): Promise<Collections[C][]>;
  get<C extends CollectionName>(collection: C, id: string): Promise<Collections[C] | null>;
  insert<C extends CollectionName>(collection: C, record: NewRecord<Collections[C]>): Promise<Collections[C]>;
  update<C extends CollectionName>(
    collection: C,
    id: string,
    patch: Partial<Collections[C]>,
  ): Promise<Collections[C]>;
  remove<C extends CollectionName>(collection: C, id: string): Promise<void>;
}
