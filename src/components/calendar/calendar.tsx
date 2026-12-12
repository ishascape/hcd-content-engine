"use client";

import { useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { ChevronLeft, ChevronRight, Send } from "lucide-react";
import { Button, Chip, cn, Select, StatusBadge } from "@/components/ui";
import { api } from "@/components/app/client-api";
import { eat } from "@/lib/eat";
import type { Post, PostStatus } from "@/lib/types";

export interface CalItem { id: string; title: string; status: PostStatus; at: string; kind: "scheduled" | "proposed" | "published"; platforms: string[]; campaignId: string | null; thumb: string | null }

const DAY = 86400_000;
/** Y-M-D of an instant in Nairobi. */
const ymd = (d: Date | string) => new Date(new Date(d).getTime() + 3 * 3600_000).toISOString().slice(0, 10);
const timeOf = (iso: string) => new Date(new Date(iso).getTime() + 3 * 3600_000).toISOString().slice(11, 16);
const atEat = (day: string, time: string) => new Date(`${day}T${time}:00+03:00`).toISOString();
const COLORS: Record<string, string> = { scheduled: "#2563EB", proposed: "#C98A0B", published: "#0E1A1F" };

export function Calendar({ items, campaigns, canPublish }: { items: CalItem[]; campaigns: { id: string; name: string }[]; canPublish: boolean }) {
  const router = useRouter();
  const [view, setView] = useState<"month" | "week">("month");
  const [anchor, setAnchor] = useState(() => ymd(new Date()));
  const [platform, setPlatform] = useState("all");
  const [campaign, setCampaign] = useState("all");
  const [showProposed, setShowProposed] = useState(true);
  const [msg, setMsg] = useState<string | null>(null);
  const [over, setOver] = useState<string | null>(null);
  const today = ymd(new Date());

  const days = useMemo(() => {
    const a = new Date(`${anchor}T12:00:00Z`);
    if (view === "week") {
      const start = new Date(a.getTime() - ((a.getUTCDay() + 6) % 7) * DAY);
      return Array.from({ length: 7 }, (_, i) => new Date(start.getTime() + i * DAY).toISOString().slice(0, 10));
    }
    const first = new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth(), 1, 12));
    const start = new Date(first.getTime() - ((first.getUTCDay() + 6) % 7) * DAY);
    return Array.from({ length: 42 }, (_, i) => new Date(start.getTime() + i * DAY).toISOString().slice(0, 10));
  }, [anchor, view]);
  const month = anchor.slice(0, 7);

  const filtered = items.filter((i) => (platform === "all" || i.platforms.includes(platform)) && (campaign === "all" || i.campaignId === campaign) && (showProposed || i.kind !== "proposed"));
  const byDay = new Map<string, CalItem[]>();
  for (const i of filtered) { const k = ymd(i.at); byDay.set(k, [...(byDay.get(k) ?? []), i].sort((a, b) => a.at.localeCompare(b.at))); }

  // Weekday gaps in the next 14 days with nothing scheduled or proposed.
  const gaps = new Set(Array.from({ length: 14 }, (_, i) => ymd(new Date(Date.now() + (i + 1) * DAY))).filter((d) => { const wd = new Date(`${d}T12:00:00Z`).getUTCDay(); return wd !== 0 && wd !== 6 && !byDay.get(d)?.length; }));

  function shift(n: number) {
    const a = new Date(`${anchor}T12:00:00Z`);
    if (view === "week") setAnchor(new Date(a.getTime() + n * 7 * DAY).toISOString().slice(0, 10));
    else setAnchor(new Date(Date.UTC(a.getUTCFullYear(), a.getUTCMonth() + n, 1, 12)).toISOString().slice(0, 10));
  }

  async function drop(day: string, id: string) {
    setOver(null);
    const it = items.find((x) => x.id === id);
    if (!it || it.kind === "published" || ymd(it.at) === day) return;
    const at = atEat(day, timeOf(it.at));
    if (new Date(at) < new Date()) { setMsg("Choose a future date."); return; }
    try {
      if (it.kind === "scheduled" || it.status === "approved") await api(`/api/posts/${id}/actions`, { body: { action: "schedule", at } });
      else await api(`/api/posts/${id}/actions`, { body: { action: "propose", at } });
      setMsg(it.kind === "scheduled" || it.status === "approved" ? `Scheduled for ${eat(at)} EAT.` : `Proposed slot moved to ${eat(at)}. It still needs approval before it can be scheduled.`);
      router.refresh();
    } catch (e) { setMsg((e as Error).message); }
  }

  async function publishDue() {
    try {
      const r = await api<Post[]>("/api/cron/publish", { method: "POST" });
      setMsg(r.length ? `${r.length} due posts sent to the publisher.` : "No posts are due yet.");
      router.refresh();
    } catch (e) { setMsg((e as Error).message); }
  }

  const label = view === "month" ? new Intl.DateTimeFormat("en-GB", { month: "long", year: "numeric", timeZone: "UTC" }).format(new Date(`${anchor}T12:00:00Z`)) : `${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", timeZone: "UTC" }).format(new Date(`${days[0]}T12:00:00Z`))} – ${new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "UTC" }).format(new Date(`${days[6]}T12:00:00Z`))}`;

  return (
    <div className="px-8 py-7">
      <div className="mb-5 flex flex-wrap items-end justify-between gap-4">
        <div>
          <h1 className="text-[24px] font-semibold tracking-tight">Content Calendar</h1>
          <p className="mt-1 text-[13px] text-ink-2">All times are East Africa Time (Nairobi). Drag a post to another day to move it.</p>
        </div>
        <div className="flex items-center gap-2">
          {canPublish && <Button size="sm" onClick={publishDue}><Send /> Publish due posts now</Button>}
        </div>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-2">
        <Button size="icon" variant="ghost" onClick={() => shift(-1)}><ChevronLeft /></Button>
        <p className="w-52 text-center text-[15px] font-medium">{label}</p>
        <Button size="icon" variant="ghost" onClick={() => shift(1)}><ChevronRight /></Button>
        <Button size="sm" variant="ghost" onClick={() => setAnchor(today)}>Today</Button>
        <span className="mx-2 h-5 w-px bg-line" />
        <Chip active={view === "month"} onClick={() => setView("month")}>Month</Chip>
        <Chip active={view === "week"} onClick={() => setView("week")}>Week</Chip>
        <span className="mx-2 h-5 w-px bg-line" />
        <Select value={platform} onChange={(e) => setPlatform(e.target.value)} className="h-8 w-36"><option value="all">All platforms</option><option value="instagram">Instagram</option><option value="facebook">Facebook</option></Select>
        <Select value={campaign} onChange={(e) => setCampaign(e.target.value)} className="h-8 w-48"><option value="all">All campaigns</option>{campaigns.map((c) => <option key={c.id} value={c.id}>{c.name}</option>)}</Select>
        <label className="flex items-center gap-1.5 text-[13px] text-ink-2"><input type="checkbox" checked={showProposed} onChange={(e) => setShowProposed(e.target.checked)} /> Show proposed slots</label>
      </div>
      {msg && <p className="mb-3 text-[13px] text-ink-2">{msg}</p>}
      <div className="grid grid-cols-7 overflow-hidden rounded-[14px] border border-line bg-line gap-px">
        {["Mon", "Tue", "Wed", "Thu", "Fri", "Sat", "Sun"].map((d) => <div key={d} className="bg-subtle px-3 py-2 text-[12px] font-medium text-ink-2">{d}</div>)}
        {days.map((d) => {
          const list = byDay.get(d) ?? [];
          return (
            <div key={d} onDragOver={(e) => { e.preventDefault(); setOver(d); }} onDragLeave={() => setOver((o) => (o === d ? null : o))} onDrop={(e) => drop(d, e.dataTransfer.getData("text/plain"))}
              className={cn("bg-surface p-2", view === "week" ? "min-h-[420px]" : "min-h-[124px]", view === "month" && d.slice(0, 7) !== month && "bg-canvas text-ink-3", over === d && "bg-accent-subtle", gaps.has(d) && "bg-[repeating-linear-gradient(135deg,transparent,transparent_6px,#F5F6F3_6px,#F5F6F3_12px)]")}>
              <div className="mb-1 flex items-center justify-between">
                <span className={cn("grid size-6 place-items-center rounded-full text-[12px]", d === today && "bg-inverse text-white")}>{Number(d.slice(8))}</span>
                {gaps.has(d) && <span className="text-[10px] text-ink-3">gap</span>}
              </div>
              <div className="space-y-1">
                {list.map((i) => (
                  <Link key={i.id} href={`/approvals?post=${i.id}`} draggable={i.kind !== "published"} onDragStart={(e) => e.dataTransfer.setData("text/plain", i.id)}
                    className={cn("flex items-center gap-1.5 rounded-md border px-1.5 py-1 text-[11px] leading-tight hover:shadow-sm", i.kind === "proposed" ? "border-dashed" : "border-transparent")}
                    style={{ background: `color-mix(in srgb, ${COLORS[i.kind]} 9%, white)`, borderColor: i.kind === "proposed" ? COLORS.proposed : undefined }}>
                    {view === "week" && i.thumb && <img src={i.thumb} alt="" className="size-8 shrink-0 rounded object-cover" />}
                    <span className="mono shrink-0" style={{ color: COLORS[i.kind] }}>{timeOf(i.at)}</span>
                    <span className="truncate">{i.title}</span>
                  </Link>
                ))}
              </div>
              {view === "week" && list.length > 0 && <div className="mt-2 space-y-1">{list.map((i) => <StatusBadge key={i.id} status={i.status} className="h-5 text-[10px]" />)}</div>}
            </div>
          );
        })}
      </div>
      <div className="mt-3 flex gap-4 text-[12px] text-ink-2">
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: COLORS.scheduled }} /> Scheduled (approved version locked)</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm border border-dashed" style={{ borderColor: COLORS.proposed }} /> Proposed, needs approval</span>
        <span className="flex items-center gap-1.5"><span className="size-2.5 rounded-sm" style={{ background: COLORS.published }} /> Published</span>
        <span>Striped days: weekday gaps in the next two weeks</span>
      </div>
    </div>
  );
}
