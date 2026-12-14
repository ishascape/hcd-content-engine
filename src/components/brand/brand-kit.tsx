"use client";

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { Loader2, Trash2, Upload } from "lucide-react";
import { Button, Input, Label, Panel, Tag, Textarea } from "@/components/ui";
import { api } from "@/components/app/client-api";
import type { BrandIdentity, CompanyProfile, CreativePreference } from "@/lib/types";

const lines = (s: string) => s.split("\n").map((x) => x.trim()).filter(Boolean);

export function BrandKit({ company, brands, references, preferences, learned, canEdit }: { company: CompanyProfile; brands: BrandIdentity[]; references: { id: string; name: string; isImage: boolean }[]; preferences: CreativePreference[]; learned: string; canEdit: boolean }) {
  const router = useRouter();
  const [c, setC] = useState({ legalName: company.legalName, website: company.website, email: company.email, phone: company.phone, location: company.location, about: company.about });
  const [msg, setMsg] = useState<string | null>(null);
  const [note, setNote] = useState("");
  const refInput = useRef<HTMLInputElement>(null);
  async function run(fn: () => Promise<string>) { setMsg(null); try { setMsg(await fn()); router.refresh(); } catch (e) { setMsg((e as Error).message); } }

  return (
    <div className="mx-auto max-w-[1200px] px-10 py-8">
      <div className="mb-6"><h1 className="text-[24px] font-semibold tracking-tight">Brand Kit</h1><p className="mt-1 text-[13px] text-ink-2">Every generated design and caption follows these settings.</p></div>
      {msg && <p className="mb-4 rounded-[10px] bg-subtle p-3 text-[13px] text-ink-2">{msg}</p>}
      <Panel className="mb-6 p-5">
        <div className="mb-4 flex items-center justify-between"><p className="text-[15px] font-medium">Company</p>{canEdit && <Button size="sm" variant="primary" onClick={() => run(async () => { await api("/api/company", { method: "PATCH", body: c }); return "Company details saved."; })}>Save</Button>}</div>
        <div className="grid grid-cols-3 gap-4">
          <div><Label>Legal name</Label><Input value={c.legalName} onChange={(e) => setC({ ...c, legalName: e.target.value })} /></div>
          <div><Label>Website</Label><Input value={c.website} onChange={(e) => setC({ ...c, website: e.target.value })} /></div>
          <div><Label>Location</Label><Input value={c.location} onChange={(e) => setC({ ...c, location: e.target.value })} /></div>
          <div><Label>Sales email (shown on graphics)</Label><Input value={c.email} onChange={(e) => setC({ ...c, email: e.target.value })} /></div>
          <div><Label>Phone (shown on graphics)</Label><Input value={c.phone} onChange={(e) => setC({ ...c, phone: e.target.value })} /></div>
          <div><Label>Established</Label><Input value={company.established} disabled /></div>
          <div className="col-span-3"><Label>About</Label><Textarea rows={2} value={c.about} onChange={(e) => setC({ ...c, about: e.target.value })} /></div>
        </div>
      </Panel>
      <div className="space-y-6">{brands.map((b) => <BrandCard key={b.id + b.updatedAt} brand={b} canEdit={canEdit} run={run} />)}</div>
      <div className="mt-6 grid grid-cols-2 gap-6">
        <Panel className="p-5">
          <div className="mb-3 flex items-center justify-between"><p className="text-[15px] font-medium">Reference designs and guidelines</p>
            {canEdit && <Button size="sm" onClick={() => refInput.current?.click()}><Upload /> Upload</Button>}</div>
          <input ref={refInput} type="file" accept="image/png,image/jpeg,image/webp,application/pdf" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) run(async () => { const form = new FormData(); form.set("file", f); form.set("kind", f.type === "application/pdf" ? "document" : "reference_design"); await api("/api/brand/assets", { form }); return "Uploaded."; }); e.target.value = ""; }} />
          {references.length === 0 ? <p className="text-[13px] text-ink-2">Upload previous posts, brochures or guideline PDFs so the team has them in one place.</p> : (
            <div className="grid grid-cols-4 gap-2">{references.map((r) => r.isImage ? <img key={r.id} src={`/api/assets/${r.id}`} alt={r.name} className="aspect-square rounded-md border border-line object-cover" /> : <a key={r.id} href={`/api/assets/${r.id}?download=${encodeURIComponent(r.name)}`} className="grid aspect-square place-items-center rounded-md border border-line p-2 text-center text-[11px] text-ink-2">{r.name}</a>)}</div>
          )}
          <p className="mt-3 text-[11px] text-ink-3">Phase 1 stores these for reference. Using them to steer generation is on the roadmap.</p>
        </Panel>
        <Panel className="p-5">
          <p className="mb-1 text-[15px] font-medium">Creative memory</p>
          <p className="mb-2 text-[12px] text-ink-2">Approvals and rejections teach the creative director which styles and layouts to favour. Notes you add here are given to the strategist with every brief when Claude is connected.</p>
          <p className="mb-3 text-[13px]"><span className="text-ink-3">Learned so far:</span> {learned}</p>
          <ul className="mb-3 space-y-1.5">
            {preferences.length === 0 && <li className="text-[13px] text-ink-3">No notes yet.</li>}
            {preferences.map((p) => (
              <li key={p.id} className="flex items-center justify-between gap-2 text-[13px]">
                <span><Tag>{p.kind}</Tag> {p.value} <span className="mono text-ink-3">{p.source === "manual" ? "note" : `weight ${p.weight.toFixed(1)}`}</span></span>
                {canEdit && p.source === "manual" && <button onClick={() => run(async () => { await api(`/api/brand/preferences?id=${p.id}`, { method: "DELETE" }); return "Removed."; })} className="text-ink-3 hover:text-st-failed"><Trash2 className="size-3.5" /></button>}
              </li>
            ))}
          </ul>
          {canEdit && <div className="flex gap-2"><Input value={note} onChange={(e) => setNote(e.target.value)} placeholder="e.g. Prefer white backgrounds for medical products" /><Button size="sm" disabled={!note.trim()} onClick={() => run(async () => { await api("/api/brand/preferences", { body: { value: note } }); setNote(""); return "Note added."; })}>Add</Button></div>}
        </Panel>
      </div>
    </div>
  );
}

function BrandCard({ brand, canEdit, run }: { brand: BrandIdentity; canEdit: boolean; run: (fn: () => Promise<string>) => void }) {
  const [colors, setColors] = useState(brand.colors);
  const [verified, setVerified] = useState(brand.colorsVerified);
  const [tone, setTone] = useState(brand.toneOfVoice.join("\n"));
  const [ctas, setCtas] = useState(brand.approvedCtas.join("\n"));
  const [rules, setRules] = useState(brand.restrictions.join("\n"));
  const [notes, setNotes] = useState(brand.guidelinesNotes ?? "");
  const [busy, setBusy] = useState(false);
  const logoRef = useRef<HTMLInputElement>(null);
  return (
    <Panel className="p-5">
      <div className="mb-4 flex items-center justify-between">
        <div className="flex items-center gap-3">
          <div className="checker grid size-12 place-items-center overflow-hidden rounded-md border border-line">{brand.logoAssetId ? <img src={`/api/assets/${brand.logoAssetId}`} alt="" className="size-full object-contain" /> : <span className="text-[10px] font-semibold" style={{ color: colors.primary }}>{brand.wordmark}</span>}</div>
          <div><p className="text-[15px] font-medium">{brand.name}</p><p className="text-[12px] text-ink-2">{brand.descriptor}</p></div>
        </div>
        {canEdit && (
          <div className="flex gap-2">
            <input ref={logoRef} type="file" accept="image/png,image/jpeg,image/webp,image/svg+xml" hidden onChange={(e) => { const f = e.target.files?.[0]; if (f) run(async () => { const form = new FormData(); form.set("file", f); await api(`/api/brands/${brand.id}/logo`, { form }); return `${brand.name} logo uploaded.`; }); e.target.value = ""; }} />
            <Button size="sm" onClick={() => logoRef.current?.click()}><Upload /> Logo</Button>
            <Button size="sm" variant="primary" disabled={busy} onClick={() => { setBusy(true); run(async () => { await api(`/api/brands/${brand.id}`, { method: "PATCH", body: { colors, colorsVerified: verified, toneOfVoice: lines(tone), approvedCtas: lines(ctas), restrictions: lines(rules), guidelinesNotes: notes } }); setBusy(false); return `${brand.name} saved.`; }); }}>{busy && <Loader2 className="animate-spin" />} Save</Button>
          </div>
        )}
      </div>
      <div className="grid grid-cols-[300px_1fr_1fr_1fr] gap-5">
        <div>
          <Label>Colours</Label>
          <div className="space-y-1.5">
            {(Object.keys(colors) as (keyof typeof colors)[]).map((k) => (
              <label key={k} className="flex items-center gap-2 text-[13px]">
                <input type="color" value={colors[k]} disabled={!canEdit} onChange={(e) => setColors({ ...colors, [k]: e.target.value.toUpperCase() })} className="size-7 rounded border border-line" />
                <span className="w-20 capitalize text-ink-2">{k}</span><span className="mono">{colors[k]}</span>
              </label>
            ))}
          </div>
          <label className="mt-3 flex items-start gap-2 text-[12px]"><input type="checkbox" className="mt-0.5" checked={verified} disabled={!canEdit} onChange={(e) => setVerified(e.target.checked)} /> Colours match the official brand guidelines</label>
          {!verified && <p className="mt-1 text-[11px] text-st-ready">Taken from the website logo and the design file. Confirm with the official guidelines.</p>}
          <p className="mt-2 text-[12px] text-ink-2">Type: {brand.typography.display} / {brand.typography.body}</p>
        </div>
        <div><Label>Tone of voice</Label><Textarea rows={7} value={tone} onChange={(e) => setTone(e.target.value)} disabled={!canEdit} className="text-[13px]" /></div>
        <div><Label>Approved calls to action</Label><Textarea rows={7} value={ctas} onChange={(e) => setCtas(e.target.value)} disabled={!canEdit} className="text-[13px]" /></div>
        <div><Label>Restrictions</Label><Textarea rows={4} value={rules} onChange={(e) => setRules(e.target.value)} disabled={!canEdit} className="text-[13px]" /><Label className="mt-2">Guideline notes</Label><Textarea rows={2} value={notes} onChange={(e) => setNotes(e.target.value)} disabled={!canEdit} className="text-[13px]" /></div>
      </div>
    </Panel>
  );
}
