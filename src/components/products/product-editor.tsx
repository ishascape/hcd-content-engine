"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { AlertTriangle, Check, ChevronLeft, ImagePlus, Loader2, ShieldCheck } from "lucide-react";
import { Button, cn, Input, Label, Panel, Select, Tag, Textarea } from "@/components/ui";
import { api } from "@/components/app/client-api";
import type { Product } from "@/lib/types";

interface Img { id: string; kind: string; placeholder: boolean; name: string; derived: boolean }
const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export function ProductEditor({ product, images, canConfirm }: { product: Product; images: Img[]; canConfirm: boolean }) {
  const router = useRouter();
  const [f, setF] = useState({
    name: product.name, sku: product.sku ?? "", brand: product.brand, category: product.category, description: product.description ?? "",
    features: product.features.join("\n"), applications: product.applications.join("\n"), targetIndustries: product.targetIndustries.join("\n"),
    specifications: product.specifications.map((s) => `${s.label}: ${s.value}`).join("\n"), certifications: product.certifications.map((c) => c.name).join("\n"),
    price: product.price ? String(product.price.amount) : "", priceUnit: product.price?.unit ?? "box", availability: product.availability, productUrl: product.productUrl ?? "", tags: product.tags.join(", "),
  });
  const [points, setPoints] = useState<string[]>(product.approvedSellingPoints.length ? product.approvedSellingPoints : []);
  const [extra, setExtra] = useState("");
  const [certs, setCerts] = useState<Record<string, string>>(Object.fromEntries(product.certifications.filter((c) => c.verified).map((c) => [c.name, c.evidence ?? ""])));
  const [busy, setBusy] = useState<string | null>(null);
  const [msg, setMsg] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const kindRef = useRef<"product_photo" | "packaging_photo">("product_photo");
  const set = (k: keyof typeof f) => (e: React.ChangeEvent<HTMLInputElement | HTMLTextAreaElement | HTMLSelectElement>) => setF({ ...f, [k]: e.target.value });

  async function run(kind: string, fn: () => Promise<string>) {
    setBusy(kind); setMsg(null);
    try { setMsg(await fn()); router.refresh(); } catch (e) { setMsg((e as Error).message); } finally { setBusy(null); }
  }
  const save = () => run("save", async () => {
    await api(`/api/products/${product.id}`, { method: "PATCH", body: {
      name: f.name, sku: f.sku || null, brand: f.brand, category: f.category, description: f.description || null, features: lines(f.features), applications: lines(f.applications), targetIndustries: lines(f.targetIndustries),
      specifications: lines(f.specifications).map((l) => { const i = l.indexOf(":"); return i > 0 ? { label: l.slice(0, i).trim(), value: l.slice(i + 1).trim() } : { label: "Note", value: l }; }),
      certifications: lines(f.certifications).map((name) => ({ name, verified: false })), price: f.price ? { amount: Number(f.price), currency: "KES", unit: f.priceUnit } : null,
      availability: f.availability, productUrl: f.productUrl || null, tags: f.tags.split(",").map((t) => t.trim()).filter(Boolean),
    } });
    return product.status === "confirmed" ? "Saved. Because facts changed, the product needs confirming again before it is used in new content." : "Saved.";
  });
  const confirm = () => run("confirm", async () => {
    const all = [...points, ...lines(extra)];
    await api(`/api/products/${product.id}/confirm`, { body: { approvedSellingPoints: all, verifiedCertifications: Object.entries(certs).map(([name, evidence]) => ({ name, evidence })) } });
    setExtra("");
    return "Confirmed. The product can now be used in the studio, with only the selling points you approved.";
  });
  const upload = (file: File) => run("img", async () => {
    const form = new FormData(); form.set("file", file); form.set("kind", kindRef.current);
    const r = await api<{ note?: string }>(`/api/products/${product.id}/images`, { form });
    return `Photo added. ${r.note ?? ""}`;
  });
  const setPrimary = (id: string) => run("primary", async () => { await api(`/api/products/${product.id}`, { method: "PATCH", body: { primaryImageAssetId: id } }); return "Primary image updated."; });
  const archive = () => run("archive", async () => { await api(`/api/products/${product.id}`, { method: "PATCH", body: { archive: true } }); return "Archived."; });

  const candidates = [...new Set([...product.features, ...product.approvedSellingPoints])];
  return (
    <div className="mx-auto max-w-[1200px] px-10 py-8">
      <Link href="/products" className="mb-4 inline-flex items-center gap-1 text-[13px] text-ink-2 hover:text-ink"><ChevronLeft className="size-4" /> Product Library</Link>
      <div className="mb-6 flex items-start justify-between gap-6">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">{product.name}</h1>
          <div className="mt-2 flex flex-wrap items-center gap-2 text-[13px] text-ink-2">
            <Tag tone={product.status === "confirmed" ? "ok" : product.status === "needs_review" ? "warn" : "neutral"}>{product.status === "needs_review" ? "Needs review" : product.status === "confirmed" ? "Confirmed" : "Archived"}</Tag>
            {product.confirmedBy && <span>Confirmed by {product.confirmedBy}</span>}
            <span>Source: {product.source.replace("_", " ")}</span>
            {product.sourceUrls.slice(0, 2).map((u) => <a key={u} href={u} target="_blank" rel="noreferrer" className="max-w-[300px] truncate text-accent">{u.replace(/^https?:\/\//, "")}</a>)}
          </div>
        </div>
        <div className="flex gap-2"><Button size="sm" variant="danger" disabled={!!busy || product.status === "archived"} onClick={archive}>Archive</Button><Button size="sm" variant="primary" disabled={!!busy} onClick={save}>{busy === "save" && <Loader2 className="animate-spin" />} Save details</Button></div>
      </div>
      {msg && <p className="mb-4 rounded-[10px] bg-subtle p-3 text-[13px] text-ink-2">{msg}</p>}
      {product.flags.length > 0 && (
        <Panel className="mb-6 border-[#F3D9A4] bg-[#FFF8EB] p-4">
          <p className="mb-2 flex items-center gap-2 text-[13px] font-medium"><AlertTriangle className="size-4 text-st-ready" /> Check before confirming</p>
          <ul className="space-y-1 text-[13px] text-ink-2">{product.flags.map((fl, i) => <li key={i}><Tag tone="warn">{fl.level}</Tag> <b className="font-medium">{fl.field}</b>: {fl.message}</li>)}</ul>
        </Panel>
      )}
      <div className="grid grid-cols-[1fr_380px] gap-6">
        <div className="space-y-6">
          <Panel className="p-5">
            <p className="mb-3 text-[14px] font-medium">Photos</p>
            <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const x = e.target.files?.[0]; if (x) upload(x); e.target.value = ""; }} />
            <div className="grid grid-cols-4 gap-3">
              {images.map((im) => (
                <div key={im.id} className={cn("overflow-hidden rounded-[10px] border border-line", product.primaryImageAssetId === im.id && "ring-2 ring-accent")}>
                  <div className="checker aspect-square"><img src={`/api/assets/${im.id}`} alt="" className="size-full object-contain p-2" /></div>
                  <div className="flex items-center justify-between gap-1 border-t border-line p-1.5 text-[11px]">
                    <span className="truncate text-ink-2">{im.placeholder ? "Placeholder" : im.kind === "cutout" ? "Cut-out" : im.kind === "packaging_photo" ? "Packaging" : "Photo"}</span>
                    {product.primaryImageAssetId === im.id ? <Check className="size-3.5 text-accent" /> : !im.placeholder && <button onClick={() => setPrimary(im.id)} className="text-accent">Use</button>}
                  </div>
                </div>
              ))}
              <button onClick={() => { kindRef.current = "product_photo"; fileRef.current?.click(); }} className="grid aspect-square place-items-center rounded-[10px] border border-dashed border-line text-[12px] text-ink-2 hover:bg-subtle">
                {busy === "img" ? <Loader2 className="size-5 animate-spin" /> : <span className="text-center"><ImagePlus className="mx-auto mb-1 size-5" />Product photo</span>}
              </button>
              <button onClick={() => { kindRef.current = "packaging_photo"; fileRef.current?.click(); }} className="grid aspect-square place-items-center rounded-[10px] border border-dashed border-line text-[12px] text-ink-2 hover:bg-subtle"><span className="text-center"><ImagePlus className="mx-auto mb-1 size-5" />Packaging photo</span></button>
            </div>
            <p className="mt-3 text-[12px] text-ink-3">Photos are never redrawn by AI. A cut-out is made only when the background is plain; otherwise the original photo is placed as it is.</p>
          </Panel>
          <Panel className="grid grid-cols-2 gap-4 p-5">
            <div className="col-span-2"><Label>Name</Label><Input value={f.name} onChange={set("name")} /></div>
            <div><Label>SKU</Label><Input value={f.sku} onChange={set("sku")} placeholder="Not on the website" /></div>
            <div><Label>Brand</Label><Select value={f.brand} onChange={set("brand")}><option value="handcare">HandCare</option><option value="healthcare">HealthCare</option><option value="parent">HealthCare Direct</option></Select></div>
            <div><Label>Category</Label><Input value={f.category} onChange={set("category")} /></div>
            <div><Label>Availability</Label><Select value={f.availability} onChange={set("availability")}><option value="unknown">Unknown (not mentioned in content)</option><option value="in_stock">In stock</option><option value="limited">Limited</option><option value="out_of_stock">Out of stock</option></Select></div>
            <div><Label>Price (KES, optional)</Label><Input type="number" value={f.price} onChange={set("price")} placeholder="Not published" /></div>
            <div><Label>Per</Label><Input value={f.priceUnit} onChange={set("priceUnit")} /></div>
            <div className="col-span-2"><Label>Description</Label><Textarea rows={3} value={f.description} onChange={set("description")} /></div>
            <div><Label>Features (one per line)</Label><Textarea rows={6} value={f.features} onChange={set("features")} /></div>
            <div><Label>Specifications (Label: value)</Label><Textarea rows={6} value={f.specifications} onChange={set("specifications")} /></div>
            <div><Label>Applications</Label><Textarea rows={4} value={f.applications} onChange={set("applications")} /></div>
            <div><Label>Target industries</Label><Textarea rows={4} value={f.targetIndustries} onChange={set("targetIndustries")} /></div>
            <div><Label>Certifications claimed</Label><Textarea rows={3} value={f.certifications} onChange={set("certifications")} /></div>
            <div><Label>Product page URL</Label><Input value={f.productUrl} onChange={set("productUrl")} /><Label className="mt-3">Tags</Label><Input value={f.tags} onChange={set("tags")} /></div>
          </Panel>
        </div>
        <div>
          <Panel className="sticky top-6 space-y-4 p-5">
            <p className="flex items-center gap-2 text-[14px] font-medium"><ShieldCheck className="size-4 text-accent" /> Confirm for marketing</p>
            <p className="text-[12px] text-ink-2">Choose what the AI may say about this product. Anything not ticked here cannot appear as a claim in generated posts.</p>
            <div className="space-y-1.5">
              {candidates.length === 0 && <p className="text-[12px] text-ink-3">No features recorded. Add them on the left or below.</p>}
              {candidates.map((c) => (
                <label key={c} className="flex items-start gap-2 text-[13px]"><input type="checkbox" className="mt-0.5" checked={points.includes(c)} onChange={() => setPoints((p) => (p.includes(c) ? p.filter((x) => x !== c) : [...p, c]))} /> {c}</label>
              ))}
            </div>
            <div><Label>Other approved selling points (one per line)</Label><Textarea rows={3} value={extra} onChange={(e) => setExtra(e.target.value)} placeholder="Only facts you can stand behind" /></div>
            {product.certifications.length > 0 && (
              <div className="space-y-2">
                <Label>Certifications: verified against documents?</Label>
                {product.certifications.map((c) => (
                  <div key={c.name} className="space-y-1">
                    <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={c.name in certs} onChange={() => setCerts((x) => { const n = { ...x }; if (c.name in n) delete n[c.name]; else n[c.name] = c.evidence ?? ""; return n; })} /> {c.name} {c.verified && <Tag tone="ok">verified</Tag>}</label>
                    {c.name in certs && <Input value={certs[c.name]} onChange={(e) => setCerts({ ...certs, [c.name]: e.target.value })} placeholder="Evidence, e.g. certificate number or document" className="h-8 text-[12px]" />}
                  </div>
                ))}
                <p className="text-[11px] text-ink-3">A certification is only used in content once ticked here with evidence.</p>
              </div>
            )}
            {canConfirm ? (
              <Button variant="primary" className="w-full" disabled={!!busy || points.length + lines(extra).length === 0} onClick={confirm}>{busy === "confirm" && <Loader2 className="animate-spin" />} {product.status === "confirmed" ? "Update confirmation" : "Confirm product"}</Button>
            ) : <p className="text-[12px] text-ink-3">A reviewer or admin confirms products.</p>}
          </Panel>
        </div>
      </div>
    </div>
  );
}
