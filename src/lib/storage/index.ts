import "server-only";
import { promises as fs } from "node:fs";
import path from "node:path";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { config, isSupabaseConfigured } from "../config";

export interface FileStorage {
  readonly kind: "local" | "supabase";
  put(key: string, data: Buffer, mimeType: string): Promise<void>;
  get(key: string): Promise<Buffer>;
  remove(key: string): Promise<void>;
}

/** Files are always served through /api/files so access can be checked server-side. */
export function fileUrl(key: string) {
  return `/api/files/${key.split("/").map(encodeURIComponent).join("/")}`;
}

function safeKey(key: string) {
  const normalised = path.posix.normalize(key).replace(/^\/+/, "");
  if (normalised.startsWith("..") || normalised.includes("\0")) throw new Error("Invalid file key");
  return normalised;
}

export class LocalFileStorage implements FileStorage {
  readonly kind = "local" as const;
  constructor(private root: string) {}
  private resolve(key: string) {
    return path.join(this.root, safeKey(key));
  }
  async put(key: string, data: Buffer) {
    const p = this.resolve(key);
    await fs.mkdir(path.dirname(p), { recursive: true });
    await fs.writeFile(p, data);
  }
  async get(key: string) {
    return fs.readFile(this.resolve(key));
  }
  async remove(key: string) {
    await fs.rm(this.resolve(key), { force: true });
  }
}

export class SupabaseFileStorage implements FileStorage {
  readonly kind = "supabase" as const;
  private client: SupabaseClient;
  constructor(url: string, key: string, private bucket: string) {
    this.client = createClient(url, key, { auth: { persistSession: false } });
  }
  async put(key: string, data: Buffer, mimeType: string) {
    const { error } = await this.client.storage.from(this.bucket).upload(safeKey(key), data, { contentType: mimeType, upsert: true });
    if (error) throw new Error(`Storage upload failed: ${error.message}`);
  }
  async get(key: string) {
    const { data, error } = await this.client.storage.from(this.bucket).download(safeKey(key));
    if (error || !data) throw new Error(`Storage download failed: ${error?.message}`);
    return Buffer.from(await data.arrayBuffer());
  }
  async remove(key: string) {
    await this.client.storage.from(this.bucket).remove([safeKey(key)]);
  }
}

let storage: FileStorage | null = null;
export function getFileStorage(): FileStorage {
  if (storage) return storage;
  storage = isSupabaseConfigured()
    ? new SupabaseFileStorage(config.supabase.url!, config.supabase.serviceRoleKey!, config.supabase.bucket)
    : new LocalFileStorage(path.resolve(config.dataDir, "files"));
  return storage;
}

export function setFileStorageForTests(s: FileStorage) {
  storage = s;
}
