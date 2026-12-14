import { createHash } from "node:crypto";
import type { Store } from "../db/store";
import type { Post, PostStatus, PostVersion } from "../types";
import { audit } from "./audit";

/**
 * Content lifecycle. Approval always points at one immutable version; any new
 * version clears it. Scheduling and publishing only ever use the approved
 * version.
 */
export const TRANSITIONS: Record<PostStatus, PostStatus[]> = {
  draft: ["generating", "ready_for_review", "archived"],
  generating: ["ready_for_review", "failed", "draft"],
  ready_for_review: ["approved", "changes_requested", "archived", "generating"],
  changes_requested: ["generating", "ready_for_review", "archived"],
  approved: ["scheduled", "ready_for_review", "published", "archived"],
  scheduled: ["approved", "published", "failed", "ready_for_review"],
  published: ["archived"],
  failed: ["scheduled", "approved", "ready_for_review", "archived"],
  archived: ["draft", "ready_for_review"],
};

export class WorkflowError extends Error {
  constructor(message: string, readonly status = 409) {
    super(message);
  }
}

export function canTransition(from: PostStatus, to: PostStatus) {
  return from === to || TRANSITIONS[from].includes(to);
}

export function versionHash(v: Pick<PostVersion, "slides" | "captions" | "hashtags" | "altText" | "headline" | "cta">) {
  const designs = v.slides.map((s) => s.designs);
  return createHash("sha256").update(JSON.stringify({ designs, captions: v.captions, hashtags: v.hashtags, alt: v.altText, headline: v.headline, cta: v.cta })).digest("hex");
}

export type VersionData = Pick<PostVersion, "slides" | "headline" | "captions" | "hashtags" | "altText" | "cta" | "copy" | "settings">;

/** Saves a new immutable version. Invalidates any existing approval. */
export async function createVersion(store: Store, post: Post, data: VersionData, actor: string, changeSummary: string): Promise<{ post: Post; version: PostVersion }> {
  const existing = await store.list("post_versions", { where: { postId: post.id } });
  const number = existing.length + 1;
  const version = await store.insert("post_versions", {
    postId: post.id,
    number,
    ...data,
    contentHash: versionHash(data),
    createdBy: actor,
    changeSummary,
  });
  const wasApproved = post.approvedVersionId !== null || post.status === "approved" || post.status === "scheduled";
  const patch: Partial<Post> = { currentVersionId: version.id };
  if (wasApproved) {
    patch.approvedVersionId = null;
    patch.approvedBy = null;
    patch.approvedAt = null;
    patch.scheduledAt = null;
    patch.status = "ready_for_review";
    await audit(store, actor, "approval.invalidated", "post", post.id, { reason: "content modified", newVersion: number });
  }
  const updated = await store.update("posts", post.id, patch);
  await audit(store, actor, "version.created", "post", post.id, { version: number, summary: changeSummary });
  return { post: updated, version };
}

export async function setStatus(store: Store, post: Post, to: PostStatus, actor: string, details?: Record<string, unknown>) {
  if (!canTransition(post.status, to)) throw new WorkflowError(`Cannot move a post from ${post.status} to ${to}.`);
  const updated = await store.update("posts", post.id, { status: to });
  await audit(store, actor, `status.${to}`, "post", post.id, { from: post.status, ...details });
  return updated;
}

export async function approvePost(store: Store, postId: string, actor: string, opts: { acknowledgeIssues?: boolean } = {}) {
  const post = await store.get("posts", postId);
  if (!post) throw new WorkflowError("Post not found", 404);
  if (!post.currentVersionId) throw new WorkflowError("Post has no content to approve.");
  if (!["ready_for_review", "changes_requested", "failed"].includes(post.status) && post.status !== "approved") {
    throw new WorkflowError(`A post that is ${post.status.replace(/_/g, " ")} cannot be approved.`);
  }
  const blockers = post.qa?.issues.filter((i) => i.severity === "blocker") ?? [];
  if (blockers.length && !opts.acknowledgeIssues) {
    throw new WorkflowError(`Quality checks found ${blockers.length} blocking issue${blockers.length === 1 ? "" : "s"}. Fix them, or approve with the issues acknowledged.`, 422);
  }
  const version = await store.get("post_versions", post.currentVersionId);
  if (!version) throw new WorkflowError("Current version missing", 500);
  const updated = await store.update("posts", post.id, {
    status: "approved",
    approvedVersionId: version.id,
    approvedBy: actor,
    approvedAt: new Date().toISOString(),
  });
  await audit(store, actor, "post.approved", "post", post.id, { version: version.number, contentHash: version.contentHash, acknowledgedBlockers: blockers.length });
  await store.insert("feedback_events", { postId: post.id, versionId: version.id, kind: "approved", style: post.style, layout: version.slides[0]?.designs[post.formats[0]]?.layout ?? "hero_split" });
  return updated;
}

export async function requestChanges(store: Store, postId: string, actor: string, note: string) {
  const post = await store.get("posts", postId);
  if (!post) throw new WorkflowError("Post not found", 404);
  const updated = await setStatus(store, post, "changes_requested", actor, { note });
  if (post.currentVersionId) {
    const v = await store.get("post_versions", post.currentVersionId);
    await store.insert("feedback_events", { postId, versionId: post.currentVersionId, kind: "revision_requested", note, style: post.style, layout: v?.slides[0]?.designs[post.formats[0]]?.layout ?? "hero_split" });
  }
  return store.update("posts", updated.id, { approvedVersionId: null, approvedBy: null, approvedAt: null, scheduledAt: null });
}

export async function rejectPost(store: Store, postId: string, actor: string, note: string) {
  const post = await store.get("posts", postId);
  if (!post) throw new WorkflowError("Post not found", 404);
  const updated = await setStatus(store, post, "archived", actor, { note, rejected: true });
  if (post.currentVersionId) {
    const v = await store.get("post_versions", post.currentVersionId);
    await store.insert("feedback_events", { postId, versionId: post.currentVersionId, kind: "rejected", note, style: post.style, layout: v?.slides[0]?.designs[post.formats[0]]?.layout ?? "hero_split" });
  }
  return store.update("posts", updated.id, { approvedVersionId: null, scheduledAt: null });
}

export async function schedulePost(store: Store, postId: string, at: string, actor: string) {
  const post = await store.get("posts", postId);
  if (!post) throw new WorkflowError("Post not found", 404);
  if (!post.approvedVersionId || (post.status !== "approved" && post.status !== "scheduled" && post.status !== "failed")) {
    throw new WorkflowError("Only approved posts can be scheduled.");
  }
  if (post.approvedVersionId !== post.currentVersionId) throw new WorkflowError("The approved version is no longer current. Approve the latest version first.");
  const when = new Date(at);
  if (Number.isNaN(when.getTime())) throw new WorkflowError("Invalid date", 400);
  if (when.getTime() < Date.now() - 60_000) throw new WorkflowError("Choose a time in the future.", 400);
  const updated = await store.update("posts", post.id, { status: "scheduled", scheduledAt: when.toISOString() });
  await audit(store, actor, post.status === "scheduled" ? "post.rescheduled" : "post.scheduled", "post", post.id, { at: when.toISOString(), versionId: post.approvedVersionId });
  return updated;
}

export async function unschedulePost(store: Store, postId: string, actor: string) {
  const post = await store.get("posts", postId);
  if (!post) throw new WorkflowError("Post not found", 404);
  if (post.status !== "scheduled") throw new WorkflowError("Post is not scheduled.");
  const updated = await store.update("posts", post.id, { status: "approved", scheduledAt: null });
  await audit(store, actor, "post.unscheduled", "post", post.id);
  return updated;
}
