"use client";

import { useEffect, useMemo, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { CalendarClock, Check, Download, Layers, Loader2, MessageSquare, X } from "lucide-react";
import { Button, Chip, cn, Input, Panel, StatusBadge, Tag, Textarea, buttonVariants } from "@/components/ui";
import { api } from "@/components/app/client-api";
import { eat, fromEatInput, toEatInput } from "@/lib/eat";
import type { AuditEvent, FormatKey, Post, PostStatus, PostVersion } from "@/lib/types";

interface Item { post: Post; version: PostVersion | null }
const FILTERS: { key: PostStatus | "all"; label: string }[] = [
  { key: "ready_for_review", label: "Ready for review" },
  { key: "changes_requested", label: "Changes requested" },
  { key: "approved", label: "Approved" },
  { key: "scheduled", label: "Scheduled" },
  { key: "published", label: "Published" },
  { key: "all", label: "All" },
];
const PREVIEWS: { key: FormatKey; label: string }[] = [
  { key: "ig_portrait", label: "Instagram feed" },
  { key: "ig_square", label: "Square" },
  { key: "fb_landscape", label: "Facebook" },
  { key: "ig_story", label: "Story" },
];

export function ApprovalQueue({ items, productNames, initialPost, canApprove }: { items: Item[]; productNames: Record<string, string>; initialPost?: string; canApprove: boolean }) {
  const router = useRouter();
  const initialStatus = items.find((i) => i.post.id === initialPost)?.post.status;
  const [filter, setFilter] = useState<PostStatus | "all">(initialStatus && FILTERS.some((f) => f.key === initialStatus) ? initialStatus : "ready_for_review");
  const [selected, setSelected] = useState<string | null>(initialPost ?? null);
  const [checked, setChecked] = useState<string[]>([]);
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);
  const shown = useMemo(() => items.filter((i) => filter === "all" ? i.post.status !== "archived" : i.post.status === filter), [items, filter]);
  const current = items.find((i) => i.post.id === selected) ?? shown[0] ?? null;

  async function bulk(action: "approve" | "schedule_proposed") {
    setBusy(true); setMsg(null);
    try {
      const r = await api<{ results: { ok: boolean; error?: string }[] }>("/api/posts/bulk", { body: { action, postIds: checked } });
      const failed = r.results.filter((x) => !x.ok);
      setMsg(failed.length ? `${r.results.length - failed.length} done, ${failed.length} not: ${failed[0].error}` : `${r.results.length} posts ${action === "approve" ? "approved" : "scheduled at their proposed times"}.`);
      setChecked([]);
      router.refresh();
    } catch (e) { setMsg((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="grid h-screen grid-cols-[minmax(0,1fr)_460px] overflow-hidden">
      <section className="flex min-h-0 flex-col">
        <header className="shrink-0 border-b border-line px-8 pt-7 pb-4">
          <h1 className="text-[24px] font-semibold tracking-tight">Approval Queue</h1>
          <p className="mt-1 text-[13px] text-ink-2">Nothing is published without a person approving the exact version shown here.</p>
          <div className="mt-4 flex flex-wrap items-center gap-2">
            {FILTERS.map((f) => <Chip key={f.key} active={filter === f.key} onClick={() => { setFilter(f.key); setChecked([]); }}>{f.label} <span className="mono ml-1 text-ink-3">{f.key === "all" ? items.filter((i) => i.post.status !== "archived").length : items.filter((i) => i.post.status === f.key).length}</span></Chip>)}
          </div>
          {checked.length > 0 && (
            <div className="mt-3 flex items-center gap-2 text-[13px]">
              <span>{checked.length} selected</span>
              {canApprove && filter === "ready_for_review" && <Button size="sm" variant="primary" disabled={busy} onClick={() => bulk("approve")}><Check /> Approve selected</Button>}
              {filter === "approved" && <Button size="sm" variant="primary" disabled={busy} onClick={() => bulk("schedule_proposed")}><CalendarClock /> Schedule at proposed times</Button>}
              <Button size="sm" variant="ghost" onClick={() => setChecked([])}>Clear</Button>
            </div>
          )}
          {msg && <p className="mt-2 text-[13px] text-ink-2">{msg}</p>}
        </header>
        <div className="min-h-0 flex-1 overflow-y-auto p-8">
          {shown.length === 0 ? <p className="text-[14px] text-ink-2">Nothing here.</p> : (
            <div className="grid grid-cols-[repeat(auto-fill,minmax(190px,1fr))] gap-4">
              {shown.map(({ post, version }) => {
                const f = post.formats.includes("ig_portrait") ? "ig_portrait" : post.formats[0];
                const r = version?.slides[0]?.renders[f];
                return (
                  <Panel key={post.id} className={cn("relative cursor-pointer overflow-hidden transition hover:border-ink-3", current?.post.id === post.id && "border-accent ring-1 ring-accent")} onClick={() => setSelected(post.id)}>
                    <input type="checkbox" className="absolute top-2 left-2 size-4" checked={checked.includes(post.id)} onClick={(e) => e.stopPropagation()} onChange={() => setChecked((c) => (c.includes(post.id) ? c.filter((x) => x !== post.id) : [...c, post.id]))} />
                    {r ? <img src={`/api/assets/${r}`} alt="" className="aspect-[4/5] w-full object-cover" /> : <div className="aspect-[4/5] bg-subtle" />}
                    <div className="space-y-1.5 p-3">
                      <p className="truncate text-[13px] font-medium">{post.title}</p>
                      <div className="flex items-center justify-between"><StatusBadge status={post.status} /><span className="mono text-ink-3">v{version?.number}</span></div>
                      <p className="mono text-ink-3">{post.scheduledAt ? `Scheduled ${eat(post.scheduledAt)}` : post.proposedAt ? `Proposed ${eat(post.proposedAt)}` : ""}</p>
                    </div>
                  </Panel>
                );
              })}
            </div>
          )}
        </div>
      </section>
      <aside className="min-h-0 overflow-y-auto border-l border-line bg-surface">
        {current ? <Detail key={current.post.id + current.post.updatedAt} item={current} productNames={productNames} canApprove={canApprove} onChange={() => router.refresh()} /> : <p className="p-6 text-[13px] text-ink-2">Select a post.</p>}
      </aside>
    </div>
  );
}

function Detail({ item, productNames, canApprove, onChange }: { item: Item; productNames: Record<string, string>; canApprove: boolean; onChange: () => void }) {
  const { post } = item;
  const [versions, setVersions] = useState<PostVersion[]>(item.version ? [item.version] : []);
  const [audit, setAudit] = useState<AuditEvent[]>([]);
  const [viewId, setViewId] = useState(item.version?.id ?? "");
  const [preview, setPreview] = useState<FormatKey>(post.formats.includes("ig_portrait") ? "ig_portrait" : post.formats[0]);
  const [slide, setSlide] = useState(0);
  const [note, setNote] = useState("");
  const [mode, setMode] = useState<"none" | "changes" | "schedule">("none");
  const [when, setWhen] = useState(toEatInput(post.scheduledAt ?? post.proposedAt));
  const [busy, setBusy] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  useEffect(() => { api<{ versions: PostVersion[]; audit: AuditEvent[] }>(`/api/posts/${post.id}`).then((r) => { setVersions(r.versions); setAudit(r.audit); }).catch(() => {}); }, [post.id]);
  const v = versions.find((x) => x.id === viewId) ?? item.version;
  if (!v) return null;
  const isCurrent = v.id === post.currentVersionId;
  const blockers = (post.qa?.issues ?? []).filter((i) => i.severity === "blocker");
  const render = v.slides[Math.min(slide, v.slides.length - 1)]?.renders[preview];

  async function act(body: Record<string, unknown>) {
    setBusy(true); setErr(null);
    try { await api(`/api/posts/${post.id}/actions`, { body }); setMode("none"); setNote(""); onChange(); } catch (e) { setErr((e as Error).message); } finally { setBusy(false); }
  }

  return (
    <div className="space-y-5 p-6">
      <div>
        <div className="flex items-center justify-between"><StatusBadge status={post.status} /><span className="mono text-ink-3">QA {post.qa?.score ?? "–"}</span></div>
        <h2 className="mt-2 text-[17px] font-semibold">{post.title}</h2>
        <p className="mt-1 text-[13px] text-ink-2">{post.concept}</p>
      </div>
      <div className="flex flex-wrap gap-1">{PREVIEWS.filter((p) => post.formats.includes(p.key)).map((p) => <Chip key={p.key} active={preview === p.key} onClick={() => setPreview(p.key)}>{p.label}</Chip>)}</div>
      <div className="rounded-[12px] bg-canvas p-4">
        {render ? <img src={`/api/assets/${render}`} alt={v.altText} className={cn("mx-auto rounded-[4px] shadow-sm", preview === "ig_story" ? "max-h-[520px]" : "w-full")} /> : <p className="text-[13px] text-ink-3">No render for this format.</p>}
        {v.slides.length > 1 && <div className="mt-3 flex justify-center gap-1">{v.slides.map((_, i) => <button key={i} onClick={() => setSlide(i)} className={cn("size-2 rounded-full", i === slide ? "bg-ink" : "bg-ink-3/40")} />)}</div>}
      </div>
      <div className="flex flex-wrap gap-2">
        <a className={buttonVariants({ size: "sm" })} href={`/api/posts/${post.id}/export?format=${preview}&slide=${slide}&version=${v.id}&type=png`}><Download /> PNG</a>
        <a className={buttonVariants({ size: "sm" })} href={`/api/posts/${post.id}/export?format=${preview}&slide=${slide}&version=${v.id}&type=jpeg`}>JPEG</a>
        <Link className={buttonVariants({ size: "sm" })} href={`/editor/${post.id}?format=${preview}&slide=${slide}`}><Layers /> Edit layers</Link>
        {post.conversationId && <Link className={buttonVariants({ size: "sm" })} href={`/studio/${post.conversationId}`}><MessageSquare /> Revise in studio</Link>}
      </div>

      <div className="grid grid-cols-2 gap-x-4 gap-y-2 text-[13px]">
        <Meta k="Version">
          <select value={viewId} onChange={(e) => setViewId(e.target.value)} className="bg-transparent">
            {versions.map((x) => <option key={x.id} value={x.id}>v{x.number}{x.id === post.currentVersionId ? " (current)" : ""}{x.id === post.approvedVersionId ? " · approved" : ""}</option>)}
          </select>
        </Meta>
        <Meta k="Audience">{post.audience}</Meta>
        <Meta k="Platforms">{post.platforms.map((p) => (p === "instagram" ? "Instagram" : "Facebook")).join(", ")}</Meta>
        <Meta k="Proposed (EAT)">{eat(post.proposedAt) || "–"}</Meta>
        <Meta k="Approved">{post.approvedAt ? `${eat(post.approvedAt)}` : "–"}</Meta>
        <Meta k="Scheduled (EAT)">{eat(post.scheduledAt) || "–"}</Meta>
        <div className="col-span-2"><p className="text-ink-3">Products</p><div className="mt-1 flex flex-wrap gap-1">{post.productIds.map((id) => <Tag key={id}>{productNames[id] ?? id}</Tag>)}</div></div>
      </div>
      {!isCurrent && <p className="rounded-md bg-subtle p-2 text-[12px] text-ink-2">You are viewing an older version. Actions apply to the current version.</p>}
      <p className="text-[12px] text-ink-3">Change: {v.changeSummary} · hash <span className="mono">{v.contentHash.slice(0, 10)}</span></p>

      <div className="space-y-3">
        {post.platforms.map((p) => (
          <div key={p}><p className="mb-1 text-[12px] font-medium text-ink-2">{p === "instagram" ? "Instagram caption" : "Facebook caption"}</p><p className="rounded-[10px] bg-subtle p-3 text-[13px] whitespace-pre-wrap">{v.captions[p]}</p></div>
        ))}
        <div><p className="mb-1 text-[12px] font-medium text-ink-2">Alt text</p><p className="text-[13px] text-ink-2">{v.altText}</p></div>
      </div>

      <div>
        <p className="mb-1 text-[12px] font-medium text-ink-2">Quality checks</p>
        <ul className="space-y-1.5">
          {(post.qa?.issues ?? []).length === 0 && <li className="text-[12px] text-st-approved">No issues found.</li>}
          {(post.qa?.issues ?? []).map((i, n) => <li key={n} className="flex gap-2 text-[12px]"><Tag tone={i.severity === "blocker" ? "bad" : i.severity === "warning" ? "warn" : "info"}>{i.severity}</Tag><span className="text-ink-2">{i.message}</span></li>)}
        </ul>
        <p className="mt-2 text-[11px] text-ink-3">These checks do not confirm legal or medical compliance.</p>
      </div>

      {err && <p className="text-[13px] text-st-failed">{err}</p>}
      <div className="sticky bottom-0 -mx-6 space-y-2 border-t border-line bg-surface px-6 py-4">
        {mode === "changes" && (
          <div className="space-y-2"><Textarea rows={3} value={note} onChange={(e) => setNote(e.target.value)} placeholder="What should change?" /><div className="flex gap-2"><Button size="sm" variant="primary" disabled={busy || !note.trim()} onClick={() => act({ action: "request_changes", note })}>Send request</Button><Button size="sm" variant="ghost" onClick={() => setMode("none")}>Cancel</Button></div></div>
        )}
        {mode === "schedule" && (
          <div className="space-y-2">
            <p className="text-[12px] text-ink-2">Publish time, East Africa Time. It will publish exactly v{versions.find((x) => x.id === post.approvedVersionId)?.number ?? "?"} as approved.</p>
            <Input type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
            <div className="flex gap-2"><Button size="sm" variant="primary" disabled={busy || !when} onClick={() => act({ action: "schedule", at: fromEatInput(when) })}>Schedule</Button><Button size="sm" variant="ghost" onClick={() => setMode("none")}>Cancel</Button></div>
          </div>
        )}
        {mode === "none" && (
          <div className="flex flex-wrap gap-2">
            {canApprove && (post.status === "ready_for_review" || post.status === "changes_requested") && (
              <Button variant="primary" disabled={busy} onClick={() => act({ action: "approve", acknowledgeIssues: blockers.length > 0 })} title={blockers.length ? "Approving acknowledges the blocking issues listed" : undefined}>
                {busy ? <Loader2 className="animate-spin" /> : <Check />} {blockers.length ? "Approve anyway" : "Approve"}
              </Button>
            )}
            {canApprove && (post.status === "ready_for_review" || post.status === "approved") && <Button disabled={busy} onClick={() => setMode("changes")}>Request changes</Button>}
            {post.status === "approved" && <Button variant="primary" disabled={busy} onClick={() => setMode("schedule")}><CalendarClock /> Schedule</Button>}
            {post.status === "scheduled" && <><Button disabled={busy} onClick={() => setMode("schedule")}>Reschedule</Button><Button disabled={busy} onClick={() => act({ action: "unschedule" })}>Unschedule</Button><Button variant="dark" disabled={busy} onClick={() => act({ action: "publish_now" })}>Publish now</Button></>}
            {canApprove && !["published", "archived"].includes(post.status) && <Button variant="danger" disabled={busy} onClick={() => act({ action: "reject", note: "Rejected in review" })}><X /> Reject</Button>}
          </div>
        )}
      </div>

      {audit.length > 0 && (
        <div>
          <p className="mb-1 text-[12px] font-medium text-ink-2">History</p>
          <ul className="space-y-1">{audit.slice(0, 12).map((a) => <li key={a.id} className="mono text-ink-3">{eat(a.createdAt, { day: "numeric", month: "short", hour: "2-digit", minute: "2-digit" })} · {a.action.replace(/[._]/g, " ")}</li>)}</ul>
        </div>
      )}
    </div>
  );
}

function Meta({ k, children }: { k: string; children: React.ReactNode }) {
  return <div><p className="text-ink-3">{k}</p><div className="truncate">{children}</div></div>;
}
