"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { nanoid } from "nanoid";
import {
  AlignCenterHorizontal, AlignCenterVertical, AlignEndHorizontal, AlignEndVertical, AlignStartHorizontal, AlignStartVertical,
  ArrowDown, ArrowUp, ChevronLeft, Copy, Download, Eye, EyeOff, ImageIcon, Loader2, Lock, Redo2, Save, Square, Trash2, Type, Undo2, Unlock,
} from "lucide-react";
import { Button, Chip, cn, Input, Label, Select, Tag, Textarea } from "@/components/ui";
import { api } from "@/components/app/client-api";
import { useMeasurer } from "@/components/app/measurer";
import { renderSvg } from "@/lib/design/render-svg";
import type { DesignDoc, FontFamily, FormatKey, ImageLayer, Layer, ShapeLayer, Slide, TextLayer } from "@/lib/types";

type Docs = Partial<Record<FormatKey, DesignDoc>>[];
const FORMAT_LABEL: Record<FormatKey, string> = { ig_portrait: "4:5 feed", ig_square: "1:1", ig_story: "9:16 Story", fb_landscape: "1.91:1 Facebook" };
const FONTS: FontFamily[] = ["Plus Jakarta Sans", "Instrument Serif", "Inter"];
const WEIGHTS: Record<FontFamily, number[]> = { "Plus Jakarta Sans": [400, 600, 800], "Instrument Serif": [400], Inter: [400, 500, 600] };

interface Props {
  postId: string;
  title: string;
  versionNumber: number;
  status: string;
  slides: Slide[];
  formats: FormatKey[];
  initialFormat: FormatKey;
  initialSlide: number;
  images: { id: string; label: string }[];
  palette: string[];
  handle: string;
  caption: string;
}

type Drag = { mode: "move" | "resize"; id: string; startX: number; startY: number; orig: Layer; corner?: "se" | "sw" | "ne" | "nw" };

export function Editor(p: Props) {
  const measurer = useMeasurer();
  const [docs, setDocs] = useState<Docs>(() => p.slides.map((s) => structuredClone(s.designs)));
  const [past, setPast] = useState<Docs[]>([]);
  const [future, setFuture] = useState<Docs[]>([]);
  const [format, setFormat] = useState<FormatKey>(p.initialFormat);
  const [slide, setSlide] = useState(Math.min(p.initialSlide, p.slides.length - 1));
  const [selected, setSelected] = useState<string | null>(null);
  const [preview, setPreview] = useState<"edit" | "instagram" | "facebook" | "story">("edit");
  const [saving, setSaving] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const [templates, setTemplates] = useState<{ id: string; name: string; doc: DesignDoc }[]>([]);
  const drag = useRef<Drag | null>(null);
  const stageRef = useRef<HTMLDivElement>(null);
  const [box, setBox] = useState({ w: 800, h: 700 });
  const fileRef = useRef<HTMLInputElement>(null);

  const doc = docs[slide]?.[format] as DesignDoc | undefined;
  const layer = doc?.layers.find((l) => l.id === selected) ?? null;
  const dirty = past.length > 0;

  useEffect(() => {
    const el = stageRef.current;
    if (!el) return;
    const ro = new ResizeObserver(([e]) => setBox({ w: e.contentRect.width, h: e.contentRect.height }));
    ro.observe(el);
    return () => ro.disconnect();
  }, []);
  useEffect(() => { api<typeof templates>(`/api/templates?format=${format}`).then(setTemplates).catch(() => setTemplates([])); }, [format]);

  const scale = doc ? Math.min((box.w - 48) / doc.width, (box.h - 48) / doc.height) : 1;
  const svg = useMemo(() => (doc && measurer ? renderSvg(doc, { measurer, resolveImage: (id) => `/api/assets/${id}`, interactive: true }) : ""), [doc, measurer]);

  /** Applies a change to the current document and records it for undo. */
  const commit = useCallback((fn: (d: DesignDoc) => void, record = true) => {
    setDocs((cur) => {
      const next = structuredClone(cur);
      const d = next[slide][format];
      if (!d) return cur;
      fn(d);
      if (record) { setPast((h) => [...h.slice(-80), cur]); setFuture([]); }
      return next;
    });
  }, [slide, format]);
  const patchLayer = (id: string, patch: Partial<Layer>, record = true) => commit((d) => { const i = d.layers.findIndex((l) => l.id === id); if (i >= 0) d.layers[i] = { ...d.layers[i], ...patch } as Layer; }, record);
  const undo = useCallback(() => setPast((h) => { if (!h.length) return h; setDocs((cur) => { setFuture((f) => [cur, ...f]); return h[h.length - 1]; }); return h.slice(0, -1); }), []);
  const redo = useCallback(() => setFuture((f) => { if (!f.length) return f; setDocs((cur) => { setPast((h) => [...h, cur]); return f[0]; }); return f.slice(1); }), []);

  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const typing = (e.target as HTMLElement).closest("input,textarea,select");
      if ((e.metaKey || e.ctrlKey) && e.key.toLowerCase() === "z") { e.preventDefault(); if (e.shiftKey) redo(); else undo(); return; }
      if (typing || !layer) return;
      const step = e.shiftKey ? 10 : 1;
      const mv: Record<string, [number, number]> = { ArrowLeft: [-step, 0], ArrowRight: [step, 0], ArrowUp: [0, -step], ArrowDown: [0, step] };
      if (mv[e.key] && !layer.locked) { e.preventDefault(); patchLayer(layer.id, { x: layer.x + mv[e.key][0], y: layer.y + mv[e.key][1] }); }
      if ((e.key === "Delete" || e.key === "Backspace") && layer.role !== "product") { commit((d) => { d.layers = d.layers.filter((l) => l.id !== layer.id); }); setSelected(null); }
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  });

  function onPointerDown(e: React.PointerEvent) {
    if (!doc) return;
    const target = (e.target as Element).closest("[data-layer-id]");
    const id = target?.getAttribute("data-layer-id") ?? null;
    setSelected(id);
    const l = doc.layers.find((x) => x.id === id);
    if (!l || l.locked) return;
    drag.current = { mode: "move", id: l.id, startX: e.clientX, startY: e.clientY, orig: structuredClone(l) };
    setPast((h) => [...h.slice(-80), docs]); setFuture([]);
    (e.currentTarget as HTMLElement).setPointerCapture(e.pointerId);
  }
  function onHandleDown(e: React.PointerEvent, corner: Drag["corner"]) {
    e.stopPropagation();
    if (!layer || layer.locked) return;
    drag.current = { mode: "resize", id: layer.id, startX: e.clientX, startY: e.clientY, orig: structuredClone(layer), corner };
    setPast((h) => [...h.slice(-80), docs]); setFuture([]);
    stageRef.current?.setPointerCapture(e.pointerId);
  }
  function onPointerMove(e: React.PointerEvent) {
    const d = drag.current;
    if (!d || !doc) return;
    const dx = (e.clientX - d.startX) / scale;
    const dy = (e.clientY - d.startY) / scale;
    const o = d.orig;
    if (d.mode === "move") { patchLayer(d.id, { x: Math.round(o.x + dx), y: Math.round(o.y + dy) }, false); return; }
    let { x, y, width, height } = o;
    if (d.corner?.includes("e")) width = Math.max(20, o.width + dx);
    if (d.corner?.includes("w")) { width = Math.max(20, o.width - dx); x = o.x + o.width - width; }
    if (d.corner?.includes("s")) height = Math.max(20, o.height + dy);
    if (d.corner?.includes("n")) { height = Math.max(20, o.height - dy); y = o.y + o.height - height; }
    if (o.type === "image") {
      // Product photos keep their proportions: the box scales uniformly.
      const k = Math.max(width / o.width, height / o.height);
      width = o.width * k; height = o.height * k;
      if (d.corner?.includes("w")) x = o.x + o.width - width;
      if (d.corner?.includes("n")) y = o.y + o.height - height;
    }
    patchLayer(d.id, { x: Math.round(x), y: Math.round(y), width: Math.round(width), height: Math.round(height) }, false);
  }
  function onPointerUp() { drag.current = null; }

  function align(where: "left" | "hcenter" | "right" | "top" | "vcenter" | "bottom") {
    if (!layer || !doc) return;
    const pos = { left: { x: 0 }, hcenter: { x: (doc.width - layer.width) / 2 }, right: { x: doc.width - layer.width }, top: { y: 0 }, vcenter: { y: (doc.height - layer.height) / 2 }, bottom: { y: doc.height - layer.height } }[where];
    const m = Math.round(doc.width * 0.06);
    const pad = where === "left" ? { x: m } : where === "right" ? { x: doc.width - layer.width - m } : where === "top" ? { y: m } : where === "bottom" ? { y: doc.height - layer.height - m } : pos;
    patchLayer(layer.id, Object.fromEntries(Object.entries(pad).map(([k, v]) => [k, Math.round(v as number)])));
  }
  function reorder(dir: 1 | -1) {
    if (!layer) return;
    commit((d) => { const i = d.layers.findIndex((l) => l.id === layer.id); const j = i + dir; if (j < 0 || j >= d.layers.length) return; [d.layers[i], d.layers[j]] = [d.layers[j], d.layers[i]]; });
  }
  function addText() {
    if (!doc) return;
    const id = nanoid(8);
    commit((d) => d.layers.push({ id, type: "text", name: "Text", role: "body", x: Math.round(d.width * 0.1), y: Math.round(d.height * 0.45), width: Math.round(d.width * 0.8), height: 120, text: "New text", fontFamily: "Plus Jakarta Sans", fontWeight: 600, fontSize: 48, lineHeight: 1.2, color: d.palette.ink, align: "left" } as TextLayer));
    setSelected(id);
  }
  function addShape() {
    if (!doc) return;
    const id = nanoid(8);
    commit((d) => d.layers.splice(1, 0, { id, type: "shape", name: "Shape", role: "decor", shape: "rect", x: Math.round(d.width * 0.1), y: Math.round(d.height * 0.1), width: Math.round(d.width * 0.3), height: Math.round(d.width * 0.3), radius: 24, fill: { type: "solid", color: d.palette.secondary } } as ShapeLayer));
    setSelected(id);
  }
  async function uploadImage(file: File) {
    const form = new FormData();
    form.set("file", file);
    try {
      const a = await api<{ id: string }>("/api/uploads", { form });
      if (layer?.type === "image") patchLayer(layer.id, { assetId: a.id } as Partial<ImageLayer>);
      else {
        const id = nanoid(8);
        commit((d) => d.layers.push({ id, type: "image", name: "Image", role: "decor", x: Math.round(d.width * 0.25), y: Math.round(d.height * 0.25), width: Math.round(d.width * 0.5), height: Math.round(d.width * 0.5), assetId: a.id, fit: "contain", preserveAspect: true } as ImageLayer));
        setSelected(id);
      }
    } catch (e) { setMsg((e as Error).message); }
  }
  function applyTemplate(t: DesignDoc) {
    // Keeps this post's product photo and words; takes positions, colours and type from the template.
    commit((d) => {
      const byRole = new Map(d.layers.map((l) => [l.role ?? l.id, l]));
      d.layers = t.layers.map((tl) => {
        const own = tl.role ? byRole.get(tl.role) : undefined;
        if (own?.type === "image" && tl.type === "image") return { ...tl, id: nanoid(8), assetId: own.assetId };
        if (own?.type === "text" && tl.type === "text" && tl.role !== "contact" && tl.role !== "logo") return { ...tl, id: nanoid(8), text: own.text };
        return { ...tl, id: nanoid(8) };
      });
      d.layout = t.layout; d.style = t.style;
    });
  }
  async function saveTemplate() {
    if (!doc) return;
    await api("/api/templates", { body: { name: `${p.title} (${FORMAT_LABEL[format]})`, doc } });
    setMsg("Saved as a template.");
    api<typeof templates>(`/api/templates?format=${format}`).then(setTemplates);
  }
  async function exportFile(type: "png" | "jpeg") {
    if (!doc) return;
    const res = await fetch("/api/render", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ doc, type, name: `${p.title}-${format}` }) });
    if (!res.ok) { setMsg("Export failed."); return; }
    const url = URL.createObjectURL(await res.blob());
    const a = document.createElement("a");
    a.href = url; a.download = `${p.title.toLowerCase().replace(/[^a-z0-9]+/g, "-")}-${format}.${type === "jpeg" ? "jpg" : "png"}`; a.click();
    URL.revokeObjectURL(url);
  }
  async function save() {
    setSaving(true); setMsg(null);
    try {
      await api(`/api/posts/${p.postId}/design`, { method: "PUT", body: { slides: docs.map((d) => ({ designs: d })), summary: "Edited in the visual editor" } });
      setPast([]); setFuture([]);
      setMsg("Saved as a new version. It is back in the approval queue for review.");
    } catch (e) { setMsg((e as Error).message); } finally { setSaving(false); }
  }

  const bg = doc?.layers.find((l) => l.role === "background" && l.type === "shape") as ShapeLayer | undefined;

  return (
    <div className="grid h-screen grid-cols-[240px_minmax(0,1fr)_300px] overflow-hidden">
      {/* layers */}
      <aside className="flex min-h-0 flex-col border-r border-line bg-surface">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-3">
          <Link href={`/approvals?post=${p.postId}`} className="text-ink-3 hover:text-ink"><ChevronLeft className="size-4" /></Link>
          <div className="min-w-0"><p className="truncate text-[13px] font-medium">{p.title}</p><p className="mono text-ink-3">editing v{p.versionNumber}</p></div>
        </header>
        <div className="flex gap-1 border-b border-line p-2">
          <Button size="sm" variant="ghost" onClick={addText} title="Add text"><Type /></Button>
          <Button size="sm" variant="ghost" onClick={addShape} title="Add shape"><Square /></Button>
          <Button size="sm" variant="ghost" onClick={() => fileRef.current?.click()} title={layer?.type === "image" ? "Replace image" : "Add image"}><ImageIcon /></Button>
          <input ref={fileRef} type="file" accept="image/png,image/jpeg,image/webp" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) uploadImage(f); e.target.value = ""; }} />
        </div>
        <p className="px-3 pt-3 pb-1 text-[11px] font-medium tracking-wide text-ink-3 uppercase">Layers</p>
        <ul className="min-h-0 flex-1 overflow-y-auto px-2 pb-3">
          {[...(doc?.layers ?? [])].reverse().map((l) => (
            <li key={l.id} className={cn("group flex h-8 items-center gap-2 rounded-md px-2 text-[13px]", selected === l.id ? "bg-accent-subtle text-ink" : "text-ink-2 hover:bg-subtle")}>
              <button className="min-w-0 flex-1 truncate text-left" onClick={() => setSelected(l.id)}>{l.type === "text" ? (l as TextLayer).text.slice(0, 28) : l.name}</button>
              <button className="opacity-0 group-hover:opacity-100" onClick={() => patchLayer(l.id, { hidden: !l.hidden })}>{l.hidden ? <EyeOff className="size-3.5" /> : <Eye className="size-3.5" />}</button>
              <button className="opacity-0 group-hover:opacity-100" onClick={() => patchLayer(l.id, { locked: !l.locked })}>{l.locked ? <Lock className="size-3.5" /> : <Unlock className="size-3.5" />}</button>
            </li>
          ))}
        </ul>
        {templates.length > 0 && (
          <div className="border-t border-line p-3">
            <Label>Apply a saved template</Label>
            <Select defaultValue="" onChange={(e) => { const t = templates.find((x) => x.id === e.target.value); if (t) applyTemplate(t.doc); e.target.value = ""; }}>
              <option value="">Choose…</option>
              {templates.map((t) => <option key={t.id} value={t.id}>{t.name}</option>)}
            </Select>
          </div>
        )}
      </aside>

      {/* stage */}
      <section className="flex min-h-0 flex-col bg-canvas">
        <header className="flex h-14 shrink-0 items-center justify-between gap-3 border-b border-line px-4">
          <div className="flex items-center gap-1">
            <Button size="icon" variant="ghost" disabled={!past.length} onClick={undo} title="Undo (Ctrl+Z)"><Undo2 /></Button>
            <Button size="icon" variant="ghost" disabled={!future.length} onClick={redo} title="Redo (Ctrl+Shift+Z)"><Redo2 /></Button>
            <span className="mx-2 h-5 w-px bg-line" />
            <div className="flex gap-1 rounded-[10px] bg-subtle p-1">
              {p.formats.map((f) => <button key={f} onClick={() => { setFormat(f); setSelected(null); }} className={cn("h-7 rounded-[8px] px-2.5 text-[12px] text-ink-2", format === f && "bg-surface text-ink shadow-sm")}>{FORMAT_LABEL[f]}</button>)}
            </div>
            {p.slides.length > 1 && (
              <Select value={slide} onChange={(e) => { setSlide(Number(e.target.value)); setSelected(null); }} className="ml-2 h-8 w-28">
                {p.slides.map((_, i) => <option key={i} value={i}>Slide {i + 1}</option>)}
              </Select>
            )}
          </div>
          <div className="flex items-center gap-1">
            {(["edit", "instagram", "facebook", "story"] as const).map((m) => <Chip key={m} active={preview === m} onClick={() => setPreview(m)}>{m === "edit" ? "Edit" : m === "instagram" ? "IG feed" : m === "facebook" ? "FB feed" : "Story"}</Chip>)}
          </div>
          <div className="flex items-center gap-2">
            <Button size="sm" onClick={saveTemplate}>Save template</Button>
            <Button size="sm" onClick={() => exportFile("jpeg")}>JPEG</Button>
            <Button size="sm" onClick={() => exportFile("png")}><Download /> PNG</Button>
            <Button size="sm" variant="primary" disabled={!dirty || saving} onClick={save}>{saving ? <Loader2 className="animate-spin" /> : <Save />} Save version</Button>
          </div>
        </header>
        {msg && <p className="border-b border-line bg-surface px-4 py-2 text-[13px] text-ink-2">{msg}</p>}
        <div ref={stageRef} className="relative min-h-0 flex-1 touch-none select-none" onPointerMove={onPointerMove} onPointerUp={onPointerUp}>
          {!measurer || !doc ? (
            <div className="grid h-full place-items-center text-ink-3"><Loader2 className="size-5 animate-spin" /></div>
          ) : preview === "edit" ? (
            <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 shadow-[0_12px_40px_rgba(14,26,31,0.14)]" style={{ width: doc.width * scale, height: doc.height * scale }}>
              <div className="size-full [&>svg]:size-full" onPointerDown={onPointerDown} dangerouslySetInnerHTML={{ __html: svg }} />
              {layer && !layer.hidden && (
                <div className="pointer-events-none absolute border-2 border-[#2563eb]" style={{ left: layer.x * scale, top: layer.y * scale, width: layer.width * scale, height: layer.height * scale }}>
                  {!layer.locked && (["nw", "ne", "sw", "se"] as const).map((c) => (
                    <span key={c} onPointerDown={(e) => onHandleDown(e, c)} className="pointer-events-auto absolute size-3 rounded-sm border-2 border-[#2563eb] bg-white" style={{ [c.includes("n") ? "top" : "bottom"]: -7, [c.includes("w") ? "left" : "right"]: -7, cursor: c === "nw" || c === "se" ? "nwse-resize" : "nesw-resize" }} />
                  ))}
                </div>
              )}
            </div>
          ) : (
            <PlatformPreview mode={preview} svg={svg} doc={doc} handle={p.handle} caption={p.caption} box={box} />
          )}
        </div>
      </section>

      {/* inspector */}
      <aside className="min-h-0 overflow-y-auto border-l border-line bg-surface p-4">
        {!layer ? (
          <div className="space-y-4">
            <p className="text-[13px] text-ink-2">Select a layer on the canvas or in the list. Drag to move, use the corner handles to resize, arrow keys to nudge.</p>
            {bg && bg.fill?.type === "solid" && (
              <div><Label>Background colour</Label><ColorRow value={bg.fill.color ?? "#ffffff"} palette={p.palette} onChange={(c) => patchLayer(bg.id, { fill: { type: "solid", color: c } } as Partial<ShapeLayer>)} /></div>
            )}
            {bg && bg.fill?.type !== "solid" && (
              <Button size="sm" onClick={() => patchLayer(bg.id, { fill: { type: "solid", color: doc!.palette.paper } } as Partial<ShapeLayer>)}>Use a plain background</Button>
            )}
            <p className="text-[12px] text-ink-3">Saving creates a new version. If the post was approved or scheduled, approval is withdrawn until someone approves the new version.</p>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="flex items-center justify-between"><p className="text-[14px] font-medium">{layer.name}</p>{layer.role && <Tag>{layer.role}</Tag>}</div>
            <div>
              <Label>Align</Label>
              <div className="flex gap-1">
                {([["left", AlignStartVertical], ["hcenter", AlignCenterVertical], ["right", AlignEndVertical], ["top", AlignStartHorizontal], ["vcenter", AlignCenterHorizontal], ["bottom", AlignEndHorizontal]] as const).map(([k, I]) => (
                  <Button key={k} size="icon" variant="ghost" className="size-8" onClick={() => align(k)} title={k}><I /></Button>
                ))}
              </div>
            </div>
            <div className="grid grid-cols-2 gap-2">
              {(["x", "y", "width", "height"] as const).map((k) => (
                <div key={k}><Label>{k}</Label><Input type="number" value={Math.round(layer[k])} onChange={(e) => patchLayer(layer.id, { [k]: Number(e.target.value) })} disabled={layer.type === "image" && (k === "width" || k === "height")} /></div>
              ))}
            </div>
            {layer.type === "image" && <p className="text-[12px] text-ink-3">Images keep their proportions. Resize with the corner handles; the photo is never stretched or altered.</p>}
            <div><Label>Opacity</Label><input type="range" min={0} max={1} step={0.05} value={layer.opacity ?? 1} onChange={(e) => patchLayer(layer.id, { opacity: Number(e.target.value) })} className="w-full" /></div>

            {layer.type === "text" && <TextInspector layer={layer as TextLayer} palette={p.palette} onChange={(patch) => patchLayer(layer.id, patch)} />}
            {layer.type === "shape" && (layer as ShapeLayer).fill?.type === "solid" && (
              <div><Label>Fill</Label><ColorRow value={(layer as ShapeLayer).fill?.color ?? "#ffffff"} palette={p.palette} onChange={(c) => patchLayer(layer.id, { fill: { type: "solid", color: c } } as Partial<ShapeLayer>)} /></div>
            )}
            {layer.type === "image" && (
              <div className="space-y-2">
                <Label>Image</Label>
                <Select value={(layer as ImageLayer).assetId} onChange={(e) => patchLayer(layer.id, { assetId: e.target.value } as Partial<ImageLayer>)}>
                  {!p.images.some((i) => i.id === (layer as ImageLayer).assetId) && <option value={(layer as ImageLayer).assetId}>Current image</option>}
                  {p.images.map((i) => <option key={i.id} value={i.id}>{i.label}</option>)}
                </Select>
                <Button size="sm" onClick={() => fileRef.current?.click()}>Upload a replacement</Button>
              </div>
            )}
            <div className="flex flex-wrap gap-1 border-t border-line pt-4">
              <Button size="sm" variant="ghost" onClick={() => reorder(1)}><ArrowUp /> Forward</Button>
              <Button size="sm" variant="ghost" onClick={() => reorder(-1)}><ArrowDown /> Back</Button>
              <Button size="sm" variant="ghost" onClick={() => { const id = nanoid(8); commit((d) => d.layers.push({ ...structuredClone(layer), id, name: `${layer.name} copy`, x: layer.x + 20, y: layer.y + 20 })); setSelected(id); }}><Copy /> Duplicate</Button>
              {layer.role !== "product" && <Button size="sm" variant="danger" onClick={() => { commit((d) => { d.layers = d.layers.filter((l) => l.id !== layer.id); }); setSelected(null); }}><Trash2 /> Delete</Button>}
            </div>
          </div>
        )}
      </aside>
    </div>
  );
}

function TextInspector({ layer, palette, onChange }: { layer: TextLayer; palette: string[]; onChange: (p: Partial<TextLayer>) => void }) {
  return (
    <div className="space-y-3">
      <div><Label>Text</Label><Textarea rows={3} value={layer.text} onChange={(e) => onChange({ text: e.target.value })} /></div>
      <div className="grid grid-cols-2 gap-2">
        <div className="col-span-2"><Label>Font</Label><Select value={layer.fontFamily} onChange={(e) => { const f = e.target.value as FontFamily; onChange({ fontFamily: f, fontWeight: WEIGHTS[f].includes(layer.fontWeight) ? layer.fontWeight : (WEIGHTS[f][WEIGHTS[f].length - 1] as TextLayer["fontWeight"]) }); }}>{FONTS.map((f) => <option key={f}>{f}</option>)}</Select></div>
        <div><Label>Weight</Label><Select value={layer.fontWeight} onChange={(e) => onChange({ fontWeight: Number(e.target.value) as TextLayer["fontWeight"] })}>{WEIGHTS[layer.fontFamily].map((w) => <option key={w} value={w}>{w}</option>)}</Select></div>
        <div><Label>Size</Label><Input type="number" value={layer.fontSize} onChange={(e) => onChange({ fontSize: Number(e.target.value), minFontSize: Math.min(layer.minFontSize ?? 999, Number(e.target.value)) })} /></div>
        <div><Label>Line height</Label><Input type="number" step={0.05} value={layer.lineHeight} onChange={(e) => onChange({ lineHeight: Number(e.target.value) })} /></div>
        <div><Label>Align</Label><Select value={layer.align} onChange={(e) => onChange({ align: e.target.value as TextLayer["align"] })}><option value="left">Left</option><option value="center">Centre</option><option value="right">Right</option></Select></div>
      </div>
      <label className="flex items-center gap-2 text-[13px]"><input type="checkbox" checked={!!layer.uppercase} onChange={(e) => onChange({ uppercase: e.target.checked })} /> Uppercase</label>
      <div><Label>Colour</Label><ColorRow value={layer.color} palette={palette} onChange={(c) => onChange({ color: c })} /></div>
      {layer.background && <div><Label>Button colour</Label><ColorRow value={layer.background.color} palette={palette} onChange={(c) => onChange({ background: { ...layer.background!, color: c } })} /></div>}
    </div>
  );
}

function ColorRow({ value, palette, onChange }: { value: string; palette: string[]; onChange: (c: string) => void }) {
  return (
    <div className="flex flex-wrap items-center gap-1.5">
      {palette.map((c) => <button key={c} onClick={() => onChange(c)} className={cn("size-7 rounded-md border border-line", value.toLowerCase() === c.toLowerCase() && "ring-2 ring-accent ring-offset-1")} style={{ background: c }} title={c} />)}
      <input type="color" value={/^#[0-9a-f]{6}$/i.test(value) ? value : "#000000"} onChange={(e) => onChange(e.target.value)} className="size-7 cursor-pointer rounded-md border border-line" />
    </div>
  );
}

function PlatformPreview({ mode, svg, doc, handle, caption, box }: { mode: "instagram" | "facebook" | "story"; svg: string; doc: DesignDoc; handle: string; caption: string; box: { w: number; h: number } }) {
  const frameW = mode === "story" ? Math.min(360, (box.h - 60) * (9 / 16)) : 400;
  const imgH = frameW * (doc.height / doc.width);
  if (mode === "story")
    return (
      <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 overflow-hidden rounded-[28px] border-8 border-inverse bg-black" style={{ width: frameW + 16 }}>
        <div className="relative" style={{ height: frameW * (16 / 9) }}>
          <div className="absolute inset-x-0 top-1/2 -translate-y-1/2 [&>svg]:h-auto [&>svg]:w-full" style={{ height: imgH }} dangerouslySetInnerHTML={{ __html: svg }} />
          <div className="absolute inset-x-3 top-3 h-0.5 rounded bg-white/60" />
          <p className="absolute top-6 left-3 text-[12px] font-semibold text-white drop-shadow">{handle}</p>
          <div className="absolute inset-x-0 bottom-0 h-[17.7%] border-t border-dashed border-white/50 bg-black/10"><p className="mono p-2 text-[10px] text-white/80">Reply area: keep clear</p></div>
          <div className="absolute inset-x-0 top-0 h-[13%] border-b border-dashed border-white/50" />
        </div>
      </div>
    );
  return (
    <div className="absolute top-1/2 left-1/2 max-h-full -translate-x-1/2 -translate-y-1/2 overflow-y-auto rounded-[12px] border border-line bg-white shadow-sm" style={{ width: frameW }}>
      <div className="flex items-center gap-2 p-3"><span className="size-8 rounded-full bg-accent" /><div><p className="text-[13px] font-semibold">{handle}</p>{mode === "facebook" && <p className="text-[11px] text-ink-3">Sponsored · Public</p>}</div></div>
      {mode === "facebook" && <p className="line-clamp-3 px-3 pb-2 text-[13px] whitespace-pre-wrap">{caption}</p>}
      <div className="[&>svg]:h-auto [&>svg]:w-full" style={{ height: imgH }} dangerouslySetInnerHTML={{ __html: svg }} />
      {mode === "instagram" && <p className="line-clamp-3 p-3 text-[13px] whitespace-pre-wrap"><b>{handle}</b> {caption}</p>}
      {mode === "facebook" && <div className="flex justify-around border-t border-line py-2 text-[12px] text-ink-2"><span>Like</span><span>Comment</span><span>Share</span></div>}
    </div>
  );
}
