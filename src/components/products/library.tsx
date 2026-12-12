"use client";

import { useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { FileSpreadsheet, Images, Loader2, Plus, RefreshCw, Search } from "lucide-react";
import { Button, Chip, cn, Input, Panel, Tag } from "@/components/ui";
import { api } from "@/components/app/client-api";

export interface LibProduct { id: string; name: string; brand: string; category: string; status: string; thumb: string | null; placeholder: boolean; flags: number; sku: string | null }

const BRAND = { parent: "HCD", healthcare: "HealthCare", handcare: "HandCare" } as Record<string, string>;

export function Library({ products, initialStatus, lastImport }: { products: LibProduct[]; initialStatus?: string; lastImport: { at: string; status: string; summary: string } | null }) {
  const router = useRouter();
  const [q, setQ] = useState("");
  const [status, setStatus] = useState(initialStatus ?? "all");
  const [brand, setBrand] = useState("all");
  const [category, setCategory] = useState("all");
  const [busy, setBusy] = useState<string | null>(null);
  const [log, setLog] = useState<string | null>(null);
  const csvRef = useRef<HTMLInputElement>(null);
  const imgRef = useRef<HTMLInputElement>(null);
  const categories = useMemo(() => [...new Set(products.map((p) => p.category))].sort(), [products]);
  const shown = products.filter((p) => (status === "all" || p.status === status) && (brand === "all" || p.brand === brand) && (category === "all" || p.category === category) && (!q || `${p.name} ${p.sku ?? ""} ${p.category}`.toLowerCase().includes(q.toLowerCase())));
  const counts = { needs_review: products.filter((p) => p.status === "needs_review").length, confirmed: products.filter((p) => p.status === "confirmed").length };

  async function run(kind: string, fn: () => Promise<string>) {
    setBusy(kind); setLog(null);
    try { setLog(await fn()); router.refresh(); } catch (e) { setLog((e as Error).message); } finally { setBusy(null); }
  }
  const rescan = () => run("scan", async () => {
    const r = await api<{ status: string; productsCreated: number; productsUpdated: number; log: string[] }>("/api/products/import", { method: "POST" });
    return `${r.productsCreated} new, ${r.productsUpdated} updated. ${r.log.filter((l) => !/^[+~]/.test(l)).join(" ")}`;
  });
  const uploadCsv = (f: File) => run("csv", async () => {
    const form = new FormData(); form.set("csv", f);
    const r = await api<{ created: number; updated: number; errors: string[] }>("/api/products/bulk", { form });
    return `${r.created} new, ${r.updated} updated from the sheet${r.errors.length ? `. ${r.errors.length} rows skipped: ${r.errors.slice(0, 3).join("; ")}` : ""}. New rows need confirming before use.`;
  });
  const uploadImages = (files: FileList) => run("img", async () => {
    const form = new FormData(); Array.from(files).forEach((f) => form.append("images", f));
    const r = await api<{ results: { file: string; productId?: string; error?: string }[] }>("/api/products/bulk", { form });
    const ok = r.results.filter((x) => x.productId).length;
    const miss = r.results.filter((x) => x.error);
    return `${ok} images attached.${miss.length ? ` Not matched: ${miss.map((m) => m.file).join(", ")}. Name files after the product or SKU, or upload on the product page.` : ""}`;
  });

  return (
    <div className="mx-auto max-w-[1280px] px-10 py-8">
      <div className="mb-6 flex items-end justify-between">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Product Library</h1>
          <p className="mt-1 text-[13px] text-ink-2">{products.length} products · {counts.confirmed} confirmed · {counts.needs_review} need review</p>
        </div>
        <div className="flex gap-2">
          <input ref={csvRef} type="file" accept=".csv,text/csv" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadCsv(f); e.target.value = ""; }} />
          <input ref={imgRef} type="file" accept="image/png,image/jpeg,image/webp" multiple hidden onChange={(e) => { if (e.target.files?.length) uploadImages(e.target.files); e.target.value = ""; }} />
          <Button size="sm" disabled={!!busy} onClick={() => csvRef.current?.click()}>{busy === "csv" ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />} Import CSV</Button>
          <Button size="sm" disabled={!!busy} onClick={() => imgRef.current?.click()}>{busy === "img" ? <Loader2 className="animate-spin" /> : <Images />} Upload photos</Button>
          <Link href="/products/new" className="inline-flex h-8 items-center gap-2 rounded-[10px] bg-accent px-3 text-[13px] font-medium text-white"><Plus className="size-4" /> Add product</Link>
        </div>
      </div>
      <Panel className="mb-6 flex items-center justify-between gap-4 bg-inverse px-5 py-4 text-white">
        <div className="text-[13px]">
          <p className="font-medium">Imported from healthcaredirect.co</p>
          <p className="text-white/70">{lastImport ? `Last run ${lastImport.at}: ${lastImport.summary}` : "Not imported yet."} Imported details are drafts until someone confirms them.</p>
        </div>
        <Button size="sm" disabled={!!busy} onClick={rescan}>{busy === "scan" ? <Loader2 className="animate-spin" /> : <RefreshCw />} Re-scan website</Button>
      </Panel>
      {log && <p className="mb-4 rounded-[10px] bg-subtle p-3 text-[13px] text-ink-2">{log}</p>}
      <div className="mb-5 flex flex-wrap items-center gap-2">
        <div className="relative w-64"><Search className="absolute top-2.5 left-3 size-4 text-ink-3" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name, SKU, category" className="pl-9" /></div>
        {[["all", "All"], ["needs_review", "Needs review"], ["confirmed", "Confirmed"], ["archived", "Archived"]].map(([k, l]) => <Chip key={k} active={status === k} onClick={() => setStatus(k)}>{l}</Chip>)}
        <span className="mx-1 h-5 w-px bg-line" />
        {[["all", "All brands"], ["handcare", "HandCare"], ["healthcare", "HealthCare"], ["parent", "HCD"]].map(([k, l]) => <Chip key={k} active={brand === k} onClick={() => setBrand(k)}>{l}</Chip>)}
        <select value={category} onChange={(e) => setCategory(e.target.value)} className="h-8 rounded-[10px] border border-line bg-surface px-2 text-[13px]"><option value="all">All categories</option>{categories.map((c) => <option key={c}>{c}</option>)}</select>
      </div>
      <div className="grid grid-cols-[repeat(auto-fill,minmax(220px,1fr))] gap-4">
        {shown.map((p) => (
          <Link key={p.id} href={`/products/${p.id}`}>
            <Panel className={cn("h-full overflow-hidden transition hover:border-ink-3", p.status === "archived" && "opacity-60")}>
              <div className="checker relative aspect-square">
                {p.thumb && <img src={p.thumb} alt="" className="size-full object-contain p-4" />}
                {p.placeholder && <span className="absolute top-2 left-2"><Tag tone="warn">Placeholder photo</Tag></span>}
              </div>
              <div className="space-y-1.5 border-t border-line p-3">
                <p className="line-clamp-2 text-[13px] font-medium leading-snug">{p.name}</p>
                <p className="text-[12px] text-ink-3">{BRAND[p.brand]} · {p.category}</p>
                <div className="flex flex-wrap gap-1">
                  <Tag tone={p.status === "confirmed" ? "ok" : p.status === "needs_review" ? "warn" : "neutral"}>{p.status === "needs_review" ? "Needs review" : p.status === "confirmed" ? "Confirmed" : "Archived"}</Tag>
                  {p.flags > 0 && <Tag tone="neutral">{p.flags} flags</Tag>}
                </div>
              </div>
            </Panel>
          </Link>
        ))}
      </div>
      {shown.length === 0 && <p className="text-[14px] text-ink-2">No products match.</p>}
    </div>
  );
}
