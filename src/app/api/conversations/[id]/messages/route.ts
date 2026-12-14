import { after } from "next/server";
import { nanoid } from "nanoid";
import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { createJob, rateLimit, updateJob } from "@/lib/jobs";
import { runGeneration, runRevision } from "@/lib/agents/pipeline";
import type { Conversation, CreativeStyle, FormatKey, Platform } from "@/lib/types";

interface MessageBody {
  text: string;
  postId?: string | null;
  productIds?: string[];
  audience?: string | null;
  platforms?: Platform[];
  formats?: FormatKey[];
  style?: CreativeStyle | "auto";
  attachments?: string[];
  mode?: "auto" | "generate" | "revise";
}

const REVISION_HINT = /\b(make|change|remove|reduce|replace|swap|keep|move|larger|bigger|smaller|premium|cluttered|variation|variations|less|more|instead|rather than|headline|background|target)\b/i;

export async function POST(req: Request, { params }: { params: Promise<{ id: string }> }) {
  return handle(async () => {
    const user = await requireUser("content.generate");
    if (!rateLimit(`gen:${user.id}`, 12)) return json({ error: "Too many requests. Wait a minute and try again." }, 429);
    const { id } = await params;
    const b = await body<MessageBody>(req);
    const text = (b.text ?? "").trim();
    if (!text) return json({ error: "Write a brief or a change request." }, 400);
    const store = await db();
    const conv = await store.get("conversations", id);
    if (!conv) return json({ error: "Conversation not found" }, 404);

    const patch: Partial<Conversation> = {
      productIds: b.productIds ?? conv.productIds,
      audience: b.audience === undefined ? conv.audience : b.audience,
      platforms: b.platforms?.length ? b.platforms : conv.platforms,
      formats: b.formats?.length ? b.formats : conv.formats,
      style: b.style ?? conv.style,
    };
    const isRevision = b.mode === "revise" || (b.mode !== "generate" && Boolean(b.postId) && REVISION_HINT.test(text) && !/\b(create|generate|new)\b.*\b(posts?|campaign|carousel)\b/i.test(text));
    const jobType = isRevision ? "revise_post" : "generate_brief";
    const job = await createJob(store, jobType, { text, postId: b.postId }, id);
    const messages = [...conv.messages, { id: nanoid(10), role: "user" as const, text, at: new Date().toISOString(), jobId: job.id, attachments: b.attachments, postIds: b.postId ? [b.postId] : undefined }];
    const title = conv.messages.length === 0 ? text.slice(0, 60) : conv.title;
    await store.update("conversations", id, { ...patch, messages, title });

    after(async () => {
      try {
        if (isRevision) await runRevision(store, job.id, { postId: b.postId!, instruction: text, conversationId: id, actor: user.id });
        else
          await runGeneration(store, job.id, {
            conversationId: id,
            brief: text,
            productIds: patch.productIds!,
            audience: patch.audience ?? null,
            platforms: patch.platforms!,
            formats: patch.formats!,
            style: patch.style!,
            campaignId: conv.campaignId,
            actor: user.id,
          });
      } catch (e) {
        console.error(e);
        await updateJob(store, job.id, { status: "failed", error: (e as Error).message, step: "Failed" });
        const c = await store.get("conversations", id);
        if (c) await store.update("conversations", id, { messages: [...c.messages, { id: nanoid(10), role: "assistant", text: `Something went wrong: ${(e as Error).message}`, at: new Date().toISOString(), jobId: job.id }] });
      }
    });
    return json({ jobId: job.id, type: jobType }, 202);
  });
}
