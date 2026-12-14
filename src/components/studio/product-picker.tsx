"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { Check, ImagePlus, Loader2 } from "lucide-react";
import { cn, Tag } from "@/components/ui";
import { api } from "@/components/app/client-api";

export interface PickerProduct {
  id: string;
  name: string;
  brand: string;
  category: string;
  status: string;
  thumb: string | null;
  placeholder: boolean;
}

/** Product chooser. Unconfirmed products are visible but cannot be selected. */
export function ProductPicker({ products, value, onChange, onImage }: { products: PickerProduct[]; value: string[]; onChange: (ids: string[]) => void; onImage?: (id: string, thumb: string) => void }) {
  const [q, setQ] = useState("");
  const [busy, setBusy] = useState<string | null>(null);
  const [err, setErr] = useState<string | null>(null);
  const fileRef = useRef<HTMLInputElement>(null);
  const target = useRef<string | null>(null);
  const shown = products.filter((p) => !q || `${p.name} ${p.category} ${p.brand}`.toLowerCase().includes(q.toLowerCase()));
  const toggle = (id: string) => onChange(value.includes(id) ? value.filter((x) => x !== id) : [...value, id]);

  async function upload(file: File) {
    const id = target.current;
    if (!id) return;
    setBusy(id);
    setErr(null);
    try {
      const form = new FormData();
      form.set("file", file);
      form.set("kind", "product_photo");
      const r = await api<{ original: { id: string } }>(`/api/products/${id}/images`, { form });
      onImage?.(id, `/api/assets/${r.original.id}`);
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setBusy(null);
    }
  }

  return (
    <div>
      <input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search products" className="mb-3 h-9 w-full rounded-[10px] border border-line bg-surface px-3 text-[14px] outline-none focus:border-ink-3" />
      <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) upload(f); e.target.value = ""; }} />
      {err && <p className="mb-2 text-[13px] text-st-failed">{err}</p>}
      <div className="grid max-h-[340px] grid-cols-2 gap-2 overflow-y-auto pr-1">
        {shown.map((p) => {
          const ok = p.status === "confirmed";
          const on = value.includes(p.id);
          return (
            <div key={p.id} className={cn("flex items-center gap-3 rounded-[10px] border border-line bg-surface p-2", on && "border-accent ring-1 ring-accent", !ok && "opacity-60")}>
              <button type="button" disabled={!ok} onClick={() => toggle(p.id)} className="flex min-w-0 flex-1 items-center gap-3 text-left disabled:cursor-not-allowed">
                <div className="checker relative size-11 shrink-0 overflow-hidden rounded-md">
                  {p.thumb && <img src={p.thumb} alt="" className="size-full object-contain" />}
                  {on && <span className="absolute inset-0 grid place-items-center bg-accent/70"><Check className="size-4 text-white" /></span>}
                </div>
                <div className="min-w-0">
                  <p className="truncate text-[13px] font-medium">{p.name}</p>
                  <p className="truncate text-[12px] text-ink-3">{p.brand === "handcare" ? "HandCare" : p.brand === "healthcare" ? "HealthCare" : "HCD"} · {p.category}</p>
                  {!ok && <Link href={`/products/${p.id}`} className="text-[12px] text-accent">Confirm details first</Link>}
                </div>
              </button>
              {ok && (
                <button type="button" title={p.placeholder ? "Upload the real product photo" : "Replace product photo"} onClick={() => { target.current = p.id; fileRef.current?.click(); }} className="grid size-8 shrink-0 place-items-center rounded-md text-ink-3 hover:bg-subtle hover:text-ink">
                  {busy === p.id ? <Loader2 className="size-4 animate-spin" /> : <ImagePlus className="size-4" />}
                </button>
              )}
            </div>
          );
        })}
      </div>
      {value.some((id) => products.find((p) => p.id === id)?.placeholder) && (
        <p className="mt-2 text-[12px] text-ink-2"><Tag tone="warn">Placeholder image</Tag> Upload the real photo with the image button so the ad shows the actual product.</p>
      )}
    </div>
  );
}
