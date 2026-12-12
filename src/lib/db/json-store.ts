import { promises as fs } from "node:fs";
import path from "node:path";
import { nanoid } from "nanoid";
import { COLLECTIONS, type CollectionName, type Collections, type NewRecord, type Store, type Where } from "./store";

type Data = { [K in CollectionName]: Collections[K][] };

/**
 * File-backed store used in demo mode and in tests. Writes are serialised
 * through a promise chain and written atomically (temp file + rename).
 */
export class JsonStore implements Store {
  readonly kind = "local" as const;
  private file: string;
  private cache: Data | null = null;
  private chain: Promise<unknown> = Promise.resolve();

  constructor(dir: string) {
    this.file = path.join(dir, "db.json");
  }

  private empty(): Data {
    return Object.fromEntries(COLLECTIONS.map((c) => [c, []])) as unknown as Data;
  }

  private async load(): Promise<Data> {
    if (this.cache) return this.cache;
    try {
      const raw = await fs.readFile(this.file, "utf8");
      const parsed = JSON.parse(raw) as Partial<Data>;
      this.cache = { ...this.empty(), ...parsed } as Data;
    } catch (e) {
      if ((e as NodeJS.ErrnoException).code !== "ENOENT") throw e;
      this.cache = this.empty();
    }
    return this.cache;
  }

  private async persist(data: Data) {
    await fs.mkdir(path.dirname(this.file), { recursive: true });
    const tmp = `${this.file}.${process.pid}.${Date.now()}.tmp`;
    await fs.writeFile(tmp, JSON.stringify(data));
    await fs.rename(tmp, this.file);
  }

  private exclusive<T>(fn: () => Promise<T>): Promise<T> {
    const next = this.chain.then(fn, fn);
    this.chain = next.catch(() => undefined);
    return next;
  }

  async list<C extends CollectionName>(
    collection: C,
    opts: { where?: Where<Collections[C]>; orderBy?: keyof Collections[C] & string; desc?: boolean; limit?: number } = {},
  ): Promise<Collections[C][]> {
    const data = await this.load();
    let rows = [...(data[collection] as Collections[C][])];
    if (opts.where) {
      const entries = Object.entries(opts.where);
      rows = rows.filter((r) => entries.every(([k, v]) => (r as unknown as Record<string, unknown>)[k] === v));
    }
    const orderBy = opts.orderBy ?? "createdAt";
    rows.sort((a, b) => {
      const av = String((a as unknown as Record<string, unknown>)[orderBy] ?? "");
      const bv = String((b as unknown as Record<string, unknown>)[orderBy] ?? "");
      return opts.desc ? bv.localeCompare(av) : av.localeCompare(bv);
    });
    if (opts.limit) rows = rows.slice(0, opts.limit);
    return structuredClone(rows);
  }

  async get<C extends CollectionName>(collection: C, id: string): Promise<Collections[C] | null> {
    const data = await this.load();
    const row = (data[collection] as Collections[C][]).find((r) => r.id === id);
    return row ? structuredClone(row) : null;
  }

  insert<C extends CollectionName>(collection: C, record: NewRecord<Collections[C]>): Promise<Collections[C]> {
    return this.exclusive(async () => {
      const data = await this.load();
      const now = new Date().toISOString();
      const row = { ...record, id: record.id ?? nanoid(12), createdAt: now, updatedAt: now } as Collections[C];
      (data[collection] as Collections[C][]).push(row);
      await this.persist(data);
      return structuredClone(row);
    });
  }

  update<C extends CollectionName>(collection: C, id: string, patch: Partial<Collections[C]>): Promise<Collections[C]> {
    return this.exclusive(async () => {
      const data = await this.load();
      const rows = data[collection] as Collections[C][];
      const idx = rows.findIndex((r) => r.id === id);
      if (idx < 0) throw new Error(`${collection}/${id} not found`);
      const row = { ...rows[idx], ...patch, id, updatedAt: new Date().toISOString() } as Collections[C];
      rows[idx] = row;
      await this.persist(data);
      return structuredClone(row);
    });
  }

  remove<C extends CollectionName>(collection: C, id: string): Promise<void> {
    return this.exclusive(async () => {
      const data = await this.load();
      (data as Record<string, unknown[]>)[collection] = (data[collection] as Collections[C][]).filter((r) => r.id !== id);
      await this.persist(data);
    });
  }
}
