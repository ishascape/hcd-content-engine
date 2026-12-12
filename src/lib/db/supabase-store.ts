import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { nanoid } from "nanoid";
import type { CollectionName, Collections, NewRecord, Store, Where } from "./store";

/**
 * Supabase implementation. Each collection is a table with `id`, `doc jsonb`,
 * `created_at`, `updated_at` (see supabase/migrations). Filters run against
 * `doc->>field`; frequently filtered fields have expression indexes.
 *
 * Uses the service-role key, so it must only ever run on the server.
 */
export class SupabaseStore implements Store {
  readonly kind = "supabase" as const;
  private client: SupabaseClient;

  constructor(url: string, serviceRoleKey: string) {
    this.client = createClient(url, serviceRoleKey, { auth: { persistSession: false } });
  }

  async list<C extends CollectionName>(
    collection: C,
    opts: { where?: Where<Collections[C]>; orderBy?: keyof Collections[C] & string; desc?: boolean; limit?: number } = {},
  ): Promise<Collections[C][]> {
    let q = this.client.from(collection).select("doc");
    for (const [k, v] of Object.entries(opts.where ?? {})) {
      q = v === null ? q.is(`doc->>${k}`, null) : q.eq(`doc->>${k}`, String(v));
    }
    const orderBy = opts.orderBy ?? "createdAt";
    q = orderBy === "createdAt" ? q.order("created_at", { ascending: !opts.desc }) : q.order(`doc->>${orderBy}`, { ascending: !opts.desc });
    if (opts.limit) q = q.limit(opts.limit);
    const { data, error } = await q;
    if (error) throw new Error(`Supabase list ${collection}: ${error.message}`);
    return (data ?? []).map((r) => r.doc as Collections[C]);
  }

  async get<C extends CollectionName>(collection: C, id: string): Promise<Collections[C] | null> {
    const { data, error } = await this.client.from(collection).select("doc").eq("id", id).maybeSingle();
    if (error) throw new Error(`Supabase get ${collection}: ${error.message}`);
    return (data?.doc as Collections[C]) ?? null;
  }

  async insert<C extends CollectionName>(collection: C, record: NewRecord<Collections[C]>): Promise<Collections[C]> {
    const now = new Date().toISOString();
    const doc = { ...record, id: record.id ?? nanoid(12), createdAt: now, updatedAt: now } as Collections[C];
    const { error } = await this.client
      .from(collection)
      .insert({ id: doc.id, doc, created_at: now, updated_at: now });
    if (error) throw new Error(`Supabase insert ${collection}: ${error.message}`);
    return doc;
  }

  async update<C extends CollectionName>(collection: C, id: string, patch: Partial<Collections[C]>): Promise<Collections[C]> {
    const current = await this.get(collection, id);
    if (!current) throw new Error(`${collection}/${id} not found`);
    const now = new Date().toISOString();
    const doc = { ...current, ...patch, id, updatedAt: now } as Collections[C];
    const { error } = await this.client.from(collection).update({ doc, updated_at: now }).eq("id", id);
    if (error) throw new Error(`Supabase update ${collection}: ${error.message}`);
    return doc;
  }

  async remove<C extends CollectionName>(collection: C, id: string): Promise<void> {
    const { error } = await this.client.from(collection).delete().eq("id", id);
    if (error) throw new Error(`Supabase delete ${collection}: ${error.message}`);
  }
}
