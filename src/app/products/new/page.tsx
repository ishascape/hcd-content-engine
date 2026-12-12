"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Button, Input, Label, Panel, PageHeader, Select, Textarea } from "@/components/ui";
import { api } from "@/components/app/client-api";

export default function NewProduct() {
  const router = useRouter();
  const [name, setName] = useState("");
  const [brand, setBrand] = useState("handcare");
  const [category, setCategory] = useState("");
  const [features, setFeatures] = useState("");
  const [err, setErr] = useState<string | null>(null);
  async function create() {
    try {
      const p = await api<{ id: string }>("/api/products", { body: { name, brand, category: category || "Uncategorised", features: features.split("\n").map((s) => s.trim()).filter(Boolean) } });
      router.push(`/products/${p.id}`);
    } catch (e) { setErr((e as Error).message); }
  }
  return (
    <div className="mx-auto max-w-[640px] px-10 py-8">
      <PageHeader title="Add product" subtitle="New products start in review. Add photos and confirm the details on the next page." />
      <Panel className="space-y-4 p-6">
        <div><Label>Name</Label><Input value={name} onChange={(e) => setName(e.target.value)} /></div>
        <div className="grid grid-cols-2 gap-4">
          <div><Label>Brand</Label><Select value={brand} onChange={(e) => setBrand(e.target.value)}><option value="handcare">HandCare</option><option value="healthcare">HealthCare</option><option value="parent">HealthCare Direct</option></Select></div>
          <div><Label>Category</Label><Input value={category} onChange={(e) => setCategory(e.target.value)} /></div>
        </div>
        <div><Label>Features (one per line)</Label><Textarea rows={5} value={features} onChange={(e) => setFeatures(e.target.value)} /></div>
        {err && <p className="text-[13px] text-st-failed">{err}</p>}
        <Button variant="primary" disabled={!name.trim()} onClick={create}>Create</Button>
      </Panel>
    </div>
  );
}
