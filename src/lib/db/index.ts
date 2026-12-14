import "server-only";
import path from "node:path";
import { config, isSupabaseConfigured } from "../config";
import { JsonStore } from "./json-store";
import type { Store } from "./store";
import { SupabaseStore } from "./supabase-store";

export type { Store } from "./store";

const g = globalThis as unknown as { __hcdStore?: Store; __hcdSeeding?: Promise<void> };

export function rawStore(): Store {
  if (!g.__hcdStore) {
    g.__hcdStore = isSupabaseConfigured()
      ? new SupabaseStore(config.supabase.url!, config.supabase.serviceRoleKey!)
      : new JsonStore(path.resolve(config.dataDir));
  }
  return g.__hcdStore;
}

/** Returns the store, seeding the initial knowledge base on first use. */
export async function db(): Promise<Store> {
  const store = rawStore();
  if (!g.__hcdSeeding) {
    g.__hcdSeeding = (async () => {
      const { ensureSeeded } = await import("../ingest/seed");
      await ensureSeeded(store);
    })().catch((e) => {
      g.__hcdSeeding = undefined;
      throw e;
    });
  }
  await g.__hcdSeeding;
  return store;
}

export function setStoreForTests(store: Store) {
  g.__hcdStore = store;
  g.__hcdSeeding = undefined;
}
