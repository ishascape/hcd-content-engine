"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Sparkles } from "lucide-react";
import { Button, Chip, Label, Panel, Select, Textarea } from "@/components/ui";
import { api } from "@/components/app/client-api";
import { ProductPicker, type PickerProduct } from "./product-picker";

const FORMAT_OPTS = [
  { key: "ig_portrait", label: "4:5 feed" },
  { key: "ig_square", label: "1:1 square" },
  { key: "ig_story", label: "9:16 Story" },
  { key: "fb_landscape", label: "1.91:1 link" },
] as const;

export function NewBrief({ products: initial, audiences, styles, campaignId }: { products: PickerProduct[]; audiences: string[]; styles: { key: string; label: string }[]; campaignId?: string }) {
  const router = useRouter();
  const [products, setProducts] = useState(initial);
  const [productIds, setProductIds] = useState<string[]>([]);
  const [audience, setAudience] = useState("");
  const [platforms, setPlatforms] = useState<string[]>(["instagram", "facebook"]);
  const [formats, setFormats] = useState<string[]>(FORMAT_OPTS.map((f) => f.key));
  const [style, setStyle] = useState("auto");
  const [text, setText] = useState("");
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const toggle = (list: string[], set: (v: string[]) => void, v: string) => set(list.includes(v) ? list.filter((x) => x !== v) : [...list, v]);

  async function submit() {
    setBusy(true);
    setErr(null);
    try {
      const conv = await api<{ id: string }>("/api/conversations", { body: { productIds, audience: audience || null, platforms, formats, style, campaignId } });
      await api(`/api/conversations/${conv.id}/messages`, { body: { text, productIds, audience: audience || null, platforms, formats, style, mode: "generate" } });
      router.push(`/studio/${conv.id}`);
    } catch (e) {
      setErr((e as Error).message);
      setBusy(false);
    }
  }

  return (
    <Panel className="grid grid-cols-[1fr_380px] gap-8 p-6">
      <div>
        <Label>Products</Label>
        <ProductPicker products={products} value={productIds} onChange={setProductIds} onImage={(id, thumb) => setProducts((ps) => ps.map((p) => (p.id === id ? { ...p, thumb, placeholder: false } : p)))} />
      </div>
      <div className="flex flex-col gap-4">
        <div>
          <Label>Brief</Label>
          <Textarea rows={5} value={text} onChange={(e) => setText(e.target.value)} placeholder="Create five professional Instagram and Facebook posts promoting these gloves to hospitals and food processing companies in Kenya." />
        </div>
        <div>
          <Label>Audience (optional, otherwise read from the brief)</Label>
          <Select value={audience} onChange={(e) => setAudience(e.target.value)}>
            <option value="">From the brief</option>
            {audiences.map((a) => <option key={a}>{a}</option>)}
          </Select>
        </div>
        <div>
          <Label>Platforms</Label>
          <div className="flex gap-2">
            {["instagram", "facebook"].map((p) => <Chip key={p} active={platforms.includes(p)} onClick={() => toggle(platforms, setPlatforms, p)}>{p === "instagram" ? "Instagram" : "Facebook"}</Chip>)}
          </div>
        </div>
        <div>
          <Label>Formats</Label>
          <div className="flex flex-wrap gap-2">
            {FORMAT_OPTS.map((f) => <Chip key={f.key} active={formats.includes(f.key)} onClick={() => toggle(formats, setFormats, f.key)}>{f.label}</Chip>)}
          </div>
        </div>
        <div>
          <Label>Visual style</Label>
          <Select value={style} onChange={(e) => setStyle(e.target.value)}>
            <option value="auto">Let the creative director choose</option>
            {styles.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
          </Select>
        </div>
        {err && <p className="text-[13px] text-st-failed">{err}</p>}
        <Button variant="primary" size="lg" disabled={busy || !text.trim() || productIds.length === 0 || formats.length === 0} onClick={submit}>
          {busy ? <Loader2 className="animate-spin" /> : <Sparkles />} Generate
        </Button>
        {productIds.length === 0 && <p className="text-[12px] text-ink-3">Choose at least one confirmed product.</p>}
      </div>
    </Panel>
  );
}
