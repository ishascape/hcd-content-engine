"use client";

import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { ArrowUp, Check, ChevronLeft, ChevronRight, Circle, Download, Layers, Loader2, X } from "lucide-react";
import { Button, Chip, cn, Panel, StatusBadge, Tag, Textarea, buttonVariants } from "@/components/ui";
import { api } from "@/components/app/client-api";
import type { AgentName, Conversation, FormatKey, Job, Post, PostVersion, QAIssue } from "@/lib/types";

interface Item { post: Post; version: PostVersion | null }
interface Run { agent: AgentName; status: string; provider: string; simulated: boolean; error?: string }
interface State { conversation: Conversation; items: Item[]; job: Job | null; runs: Run[] }

const FORMAT_TABS: { key: FormatKey; label: string; ratio: string }[] = [
  { key: "ig_portrait", label: "4:5", ratio: "4/5" },
  { key: "ig_square", label: "1:1", ratio: "1/1" },
  { key: "ig_story", label: "9:16", ratio: "9/16" },
  { key: "fb_landscape", label: "1.91:1", ratio: "1200/630" },
];
const AGENT_LABEL: Record<AgentName, string> = { strategist: "Strategist", copywriter: "Copywriter", creative_director: "Creative director", designer: "Graphic designer", qa: "Quality check", publisher: "Publisher", reviser: "Reviser" };
const QUICK = ["Make the product larger", "Remove the blue background", "Make it look more premium", "Reduce the amount of text", "Target hospital procurement teams rather than consumers", "Create three variations"];

export function StudioClient({ initial, productNames }: { initial: State; productNames: Record<string, string> }) {
  const [state, setState] = useState<State>(initial);
  const [selected, setSelected] = useState<string | null>(initial.items[0]?.post.id ?? null);
  const [format, setFormat] = useState<FormatKey>("ig_portrait");
  const [slide, setSlide] = useState(0);
  const [text, setText] = useState("");
  const [sending, setSending] = useState(false);
  const [err, setErr] = useState<string | null>(null);
  const endRef = useRef<HTMLDivElement>(null);
  const running = state.job?.status === "running" || state.job?.status === "queued";

  const refresh = useCallback(async () => {
    const s = await api<State>(`/api/conversations/${state.conversation.id}`);
    setState(s);
    return s;
  }, [state.conversation.id]);

  useEffect(() => {
    if (!running) return;
    const t = setInterval(async () => {
      const s = await refresh().catch(() => null);
      if (s && s.job?.status !== "running" && s.job?.status !== "queued") {
        const ids = s.items.map((i) => i.post.id);
        setSelected((cur) => (cur && ids.includes(cur) ? cur : ids[0] ?? null));
      }
    }, 1500);
    return () => clearInterval(t);
  }, [running, refresh]);

  useEffect(() => endRef.current?.scrollIntoView({ block: "end" }), [state.conversation.messages.length, running]);

  const item = state.items.find((i) => i.post.id === selected) ?? state.items[0] ?? null;
  const formats = item?.post.formats ?? [];
  const fmt = formats.includes(format) ? format : formats[0];
  const slides = item?.version?.slides ?? [];
  const renderId = slides[Math.min(slide, slides.length - 1)]?.renders[fmt as FormatKey];

  async function send(message: string, mode?: "generate" | "revise") {
    if (!message.trim()) return;
    setSending(true);
    setErr(null);
    try {
      await api(`/api/conversations/${state.conversation.id}/messages`, { body: { text: message, postId: item?.post.id ?? null, mode } });
      setText("");
      await refresh();
    } catch (e) {
      setErr((e as Error).message);
    } finally {
      setSending(false);
    }
  }

  const pipeline: AgentName[] = state.job?.type === "revise_post" ? ["reviser", "designer", "qa"] : ["strategist", "copywriter", "creative_director", "designer", "qa"];
  const runFor = (a: AgentName) => [...state.runs].reverse().find((r) => r.agent === a);

  return (
    <div className="grid h-screen grid-cols-[360px_minmax(0,1fr)_340px] overflow-hidden">
      {/* conversation */}
      <section className="flex min-h-0 flex-col border-r border-line bg-surface">
        <header className="flex h-14 shrink-0 items-center gap-2 border-b border-line px-4">
          <Link href="/studio" className="text-ink-3 hover:text-ink"><ChevronLeft className="size-4" /></Link>
          <p className="truncate text-[14px] font-medium">{state.conversation.title}</p>
        </header>
        <div className="min-h-0 flex-1 space-y-3 overflow-y-auto p-4">
          {state.conversation.messages.map((m) => (
            <div key={m.id} className={cn("max-w-[92%] whitespace-pre-wrap rounded-[12px] px-3 py-2 text-[13px] leading-relaxed", m.role === "user" ? "ml-auto bg-inverse text-white" : "bg-subtle text-ink")}>
              {m.text}
            </div>
          ))}
          {state.job && (running || state.job.status === "failed") && (
            <Panel className="p-3">
              <p className="mb-2 text-[12px] font-medium text-ink-2">{state.job.step || "Working"}</p>
              <ul className="space-y-1.5">
                {pipeline.map((a) => {
                  const r = runFor(a);
                  return (
                    <li key={a} className="flex items-center gap-2 text-[13px]">
                      {r?.status === "succeeded" ? <Check className="size-3.5 text-st-approved" /> : r?.status === "running" ? <Loader2 className="size-3.5 animate-spin text-st-generating" /> : r?.status === "failed" ? <X className="size-3.5 text-st-failed" /> : <Circle className="size-3.5 text-ink-3" />}
                      <span>{AGENT_LABEL[a]}</span>
                      {r && <span className="mono ml-auto text-ink-3">{r.simulated ? "demo" : r.provider}</span>}
                    </li>
                  );
                })}
              </ul>
              {state.job.error && <p className="mt-2 text-[12px] text-st-failed">{state.job.error}</p>}
            </Panel>
          )}
          <div ref={endRef} />
        </div>
        <div className="shrink-0 border-t border-line p-3">
          {item && (
            <div className="mb-2 flex flex-wrap gap-1.5">
              {QUICK.map((q) => <button key={q} disabled={running || sending} onClick={() => send(q, "revise")} className="rounded-full border border-line px-2.5 py-1 text-[12px] text-ink-2 hover:bg-subtle disabled:opacity-50">{q}</button>)}
            </div>
          )}
          {err && <p className="mb-2 text-[12px] text-st-failed">{err}</p>}
          <div className="relative">
            <Textarea rows={3} value={text} disabled={running} onChange={(e) => setText(e.target.value)} onKeyDown={(e) => { if (e.key === "Enter" && !e.shiftKey) { e.preventDefault(); send(text); } }} placeholder={item ? `Ask for a change to "${item.post.title}", or describe new posts` : "Describe the posts you need"} className="pr-11" />
            <button disabled={running || sending || !text.trim()} onClick={() => send(text)} className="absolute right-2 bottom-2 grid size-8 place-items-center rounded-full bg-accent text-white disabled:opacity-40">
              {sending ? <Loader2 className="size-4 animate-spin" /> : <ArrowUp className="size-4" />}
            </button>
          </div>
          <p className="mt-1.5 text-[11px] text-ink-3">Changes apply to the selected post and create a new version. Approval must be given again after any change.</p>
        </div>
      </section>

      {/* canvas */}
      <section className="flex min-h-0 flex-col bg-canvas">
        <header className="flex h-14 shrink-0 items-center justify-between border-b border-line px-5">
          <div className="flex gap-1 rounded-[10px] bg-subtle p-1">
            {FORMAT_TABS.filter((f) => formats.includes(f.key)).map((f) => (
              <button key={f.key} onClick={() => setFormat(f.key)} className={cn("h-7 rounded-[8px] px-3 text-[13px] text-ink-2", fmt === f.key && "bg-surface text-ink shadow-sm")}>{f.label}</button>
            ))}
          </div>
          {item?.version && (
            <div className="flex items-center gap-2">
              <Link href={`/editor/${item.post.id}?format=${fmt}&slide=${slide}`} className={buttonVariants({ size: "sm" })}><Layers /> Edit layers</Link>
              <a href={`/api/posts/${item.post.id}/export?format=${fmt}&slide=${slide}&type=jpeg`} className={buttonVariants({ size: "sm" })}>JPEG</a>
              <a href={`/api/posts/${item.post.id}/export?format=${fmt}&slide=${slide}&type=png`} className={buttonVariants({ size: "sm", variant: "dark" })}><Download /> Export PNG</a>
            </div>
          )}
        </header>
        <div className="flex min-h-0 flex-1 items-center justify-center p-8">
          {running && !renderId ? (
            <div className="text-center text-ink-2"><Loader2 className="mx-auto mb-3 size-6 animate-spin text-st-generating" /><p className="text-[14px]">{state.job?.step}</p></div>
          ) : renderId ? (
            <div className="relative flex h-full max-h-full items-center gap-4">
              {slides.length > 1 && <Button size="icon" variant="ghost" disabled={slide === 0} onClick={() => setSlide((s) => s - 1)}><ChevronLeft /></Button>}
              <img key={renderId} src={`/api/assets/${renderId}`} alt={item?.version?.altText ?? ""} className="max-h-[calc(100vh-15rem)] max-w-full rounded-[6px] shadow-[0_12px_40px_rgba(14,26,31,0.14)]" style={{ aspectRatio: FORMAT_TABS.find((f) => f.key === fmt)?.ratio }} />
              {slides.length > 1 && <Button size="icon" variant="ghost" disabled={slide >= slides.length - 1} onClick={() => setSlide((s) => s + 1)}><ChevronRight /></Button>}
              {slides.length > 1 && <span className="mono absolute -bottom-6 left-1/2 -translate-x-1/2 text-ink-3">Slide {slide + 1} / {slides.length}</span>}
            </div>
          ) : (
            <p className="text-[14px] text-ink-2">Nothing generated yet.</p>
          )}
        </div>
        {state.items.length > 0 && (
          <div className="flex shrink-0 gap-3 overflow-x-auto border-t border-line bg-surface px-5 py-3">
            {state.items.map(({ post, version }) => {
              const thumb = version?.slides[0]?.renders[post.formats.includes("ig_square") ? "ig_square" : post.formats[0]];
              return (
                <button key={post.id} onClick={() => { setSelected(post.id); setSlide(0); }} className={cn("w-[132px] shrink-0 rounded-[10px] border border-line p-1.5 text-left", post.id === item?.post.id && "border-accent ring-1 ring-accent")}>
                  {thumb ? <img src={`/api/assets/${thumb}`} alt="" className="aspect-square w-full rounded-[6px] object-cover" /> : <div className="aspect-square rounded-[6px] bg-subtle" />}
                  <p className="mt-1 truncate text-[12px]">{post.title}</p>
                </button>
              );
            })}
          </div>
        )}
      </section>

      {/* inspector */}
      <aside className="min-h-0 overflow-y-auto border-l border-line bg-surface">
        {item?.version ? <Inspector key={item.version.id} item={item} productNames={productNames} onSaved={refresh} /> : <p className="p-5 text-[13px] text-ink-2">Select a post to see its caption and checks.</p>}
      </aside>
    </div>
  );
}

function Inspector({ item, productNames, onSaved }: { item: Item; productNames: Record<string, string>; onSaved: () => Promise<unknown> }) {
  const { post, version } = item as { post: Post; version: PostVersion };
  const [tab, setTab] = useState<"instagram" | "facebook">(post.platforms.includes("instagram") ? "instagram" : "facebook");
  const [captions, setCaptions] = useState(version.captions);
  const [alt, setAlt] = useState(version.altText);
  const [saving, setSaving] = useState(false);
  const dirty = captions.instagram !== version.captions.instagram || captions.facebook !== version.captions.facebook || alt !== version.altText;
  const issues = useMemo(() => [...(post.qa?.issues ?? [])].sort((a, b) => sev(b) - sev(a)), [post.qa]);
  async function save() {
    setSaving(true);
    try { await api(`/api/posts/${post.id}/actions`, { body: { action: "update_copy", captions, altText: alt } }); await onSaved(); } finally { setSaving(false); }
  }
  return (
    <div className="space-y-5 p-5">
      <div>
        <div className="mb-1 flex items-center justify-between"><StatusBadge status={post.status} /><span className="mono text-ink-3">v{version.number}</span></div>
        <p className="mt-2 text-[15px] font-medium">{post.title}</p>
        <p className="mt-1 text-[12px] text-ink-2">{post.concept}</p>
        {version.settings.rationale && <p className="mt-2 text-[12px] text-ink-3">Design: {version.settings.rationale}</p>}
      </div>
      <div>
        <div className="mb-2 flex gap-1">
          {post.platforms.map((p) => <Chip key={p} active={tab === p} onClick={() => setTab(p)}>{p === "instagram" ? "Instagram" : "Facebook"}</Chip>)}
        </div>
        <Textarea rows={9} value={captions[tab]} onChange={(e) => setCaptions({ ...captions, [tab]: e.target.value })} className="text-[13px]" />
        <p className="mono mt-1 text-right text-ink-3">{captions[tab].length} chars</p>
      </div>
      <div>
        <p className="mb-1 text-[12px] font-medium text-ink-2">Alt text</p>
        <Textarea rows={3} value={alt} onChange={(e) => setAlt(e.target.value)} className="text-[13px]" />
      </div>
      {dirty && <Button variant="primary" className="w-full" disabled={saving} onClick={save}>{saving && <Loader2 className="animate-spin" />} Save as new version</Button>}
      <div>
        <p className="mb-1 text-[12px] font-medium text-ink-2">Products used</p>
        <div className="flex flex-wrap gap-1.5">{post.productIds.map((id) => <Tag key={id}>{productNames[id] ?? id}</Tag>)}</div>
      </div>
      <div>
        <p className="mb-1 flex items-center justify-between text-[12px] font-medium text-ink-2">Quality checks <span className="mono text-ink-3">score {post.qa?.score ?? "–"}</span></p>
        <ul className="space-y-1.5">
          {issues.length === 0 && <li className="text-[12px] text-st-approved">No issues found.</li>}
          {issues.map((i, n) => (
            <li key={n} className="flex gap-2 text-[12px] leading-snug"><Tag tone={i.severity === "blocker" ? "bad" : i.severity === "warning" ? "warn" : "info"}>{i.severity}</Tag><span className="text-ink-2">{i.message}</span></li>
          ))}
        </ul>
        <p className="mt-2 text-[11px] text-ink-3">Automated checks do not confirm legal or medical compliance. A person must review every post.</p>
      </div>
      <Link href={`/approvals?post=${post.id}`} className={buttonVariants({ variant: "dark", className: "w-full" })}>Send to Approval Queue</Link>
    </div>
  );
}

function sev(i: QAIssue) { return i.severity === "blocker" ? 2 : i.severity === "warning" ? 1 : 0; }
