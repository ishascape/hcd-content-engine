import { mkdtempSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { beforeAll, describe, expect, it } from "vitest";
import { setLLMForTests } from "@/lib/ai/llm";
import { runGeneration, runRevision } from "@/lib/agents/pipeline";
import { JsonStore } from "@/lib/db/json-store";
import { ensureSeeded } from "@/lib/ingest/seed";
import { createJob } from "@/lib/jobs";
import { publishPost, SimulatedPublisher } from "@/lib/publishing";
import { LocalFileStorage, setFileStorageForTests } from "@/lib/storage";
import { approvePost, schedulePost, WorkflowError } from "@/lib/workflow/lifecycle";

const dir = mkdtempSync(path.join(os.tmpdir(), "hcd-"));
const store = new JsonStore(dir);
setFileStorageForTests(new LocalFileStorage(path.join(dir, "files")));
setLLMForTests(null);

async function confirm(id: string) {
  const p = (await store.get("products", id))!;
  await store.update("products", id, { status: "confirmed", approvedSellingPoints: p.features, confirmedBy: "test", confirmedAt: new Date().toISOString() });
}

describe("definition-of-success workflow (demo mode)", () => {
  beforeAll(async () => {
    await ensureSeeded(store);
  });

  it("seeds the catalogue with every product needing review", async () => {
    const products = await store.list("products");
    expect(products.length).toBeGreaterThanOrEqual(26);
    expect(products.every((p) => p.status === "needs_review")).toBe(true);
    expect(products.every((p) => p.primaryImageAssetId)).toBe(true);
  });

  it("refuses to generate from unconfirmed products", async () => {
    const nitrile = (await store.list("products")).find((p) => p.name.startsWith("Nitrile Examination Gloves – Powder-free"))!;
    const job = await createJob(store, "generate_brief", {});
    await runGeneration(store, job.id, { conversationId: null, brief: "Create a post", productIds: [nitrile.id], audience: null, platforms: ["instagram"], formats: ["ig_portrait"], style: "auto", actor: "test" });
    expect((await store.get("jobs", job.id))!.status).toBe("failed");
  });

  it("generates five distinct posts, approves, revises, re-approves, schedules and publishes", async () => {
    const products = await store.list("products");
    const nitrile = products.find((p) => p.name.startsWith("Nitrile Examination Gloves – Powder-free"))!;
    await confirm(nitrile.id);
    const conv = await store.insert("conversations", { title: "Test", productIds: [nitrile.id], audience: null, platforms: ["instagram", "facebook"], formats: ["ig_portrait", "fb_landscape"], style: "auto", messages: [], campaignId: null });
    const job = await createJob(store, "generate_brief", {});
    await runGeneration(store, job.id, {
      conversationId: conv.id,
      brief: "Create five professional Instagram and Facebook posts promoting these gloves to hospitals and food processing companies in Kenya.",
      productIds: [nitrile.id],
      audience: null,
      platforms: ["instagram", "facebook"],
      formats: ["ig_portrait", "fb_landscape"],
      style: "auto",
      actor: "test",
    });
    const j = (await store.get("jobs", job.id))!;
    expect(j.error).toBeUndefined();
    expect(j.status).toBe("succeeded");
    const posts = await store.list("posts", { where: { conversationId: conv.id } });
    expect(posts).toHaveLength(5);
    expect(new Set(posts.map((p) => p.angle)).size).toBeGreaterThanOrEqual(4);
    expect(new Set(posts.map((p) => p.audience))).toEqual(new Set(["Hospital procurement managers", "Food processing businesses"]));
    expect(posts.every((p) => p.status === "ready_for_review" && p.proposedAt)).toBe(true);

    for (const p of posts) {
      const v = (await store.get("post_versions", p.currentVersionId!))!;
      expect(v.slides[0].renders.ig_portrait).toBeTruthy();
      expect(v.slides[0].renders.fb_landscape).toBeTruthy();
      expect(p.qa).toBeTruthy();
      // No invented claims: no blocker-level claim issues.
      expect(p.qa!.issues.filter((i) => i.code.startsWith("claim.") && i.severity === "blocker")).toEqual([]);
      expect(v.captions.facebook).toContain("utm_source=facebook");
    }

    const first = posts[0];
    const approved = await approvePost(store, first.id, "reviewer");
    expect(approved.approvedVersionId).toBe(first.currentVersionId);

    // Revision invalidates approval and creates a new version.
    const rj = await createJob(store, "revise_post", {});
    await runRevision(store, rj.id, { postId: first.id, instruction: "Make the product larger and reduce the amount of text", conversationId: conv.id, actor: "marketer" });
    expect((await store.get("jobs", rj.id))!.status).toBe("succeeded");
    const revised = (await store.get("posts", first.id))!;
    expect(revised.status).toBe("ready_for_review");
    expect(revised.approvedVersionId).toBeNull();
    expect(revised.currentVersionId).not.toBe(first.currentVersionId);
    await expect(schedulePost(store, first.id, new Date(Date.now() + 86400000).toISOString(), "x")).rejects.toBeInstanceOf(WorkflowError);

    await approvePost(store, first.id, "reviewer");
    const when = new Date(Date.now() + 86400000).toISOString();
    const scheduled = await schedulePost(store, first.id, when, "marketer");
    expect(scheduled.status).toBe("scheduled");

    const published = await publishPost(store, first.id, "scheduler", new SimulatedPublisher());
    expect(published.status).toBe("published");
    expect(published.publishResults.every((r) => r.simulated && r.versionId === revised.currentVersionId)).toBe(true);
    // Idempotent: running again does not add results.
    await store.update("posts", first.id, { status: "scheduled" });
    const again = await publishPost(store, first.id, "scheduler", new SimulatedPublisher());
    expect(again.publishResults).toHaveLength(published.publishResults.length);

    const audit = await store.list("audit_events", { where: { entityId: first.id } });
    expect(audit.map((a) => a.action)).toEqual(expect.arrayContaining(["post.approved", "approval.invalidated", "post.scheduled", "post.published"]));
  }, 120000);

  it("creates variations and swaps products while keeping the layout", async () => {
    const products = await store.list("products");
    const a = products.find((p) => p.name.startsWith("Latex Examination Gloves – Powder-free"))!;
    const b = products.find((p) => p.name.startsWith("Nitrile Industrial Gloves"))!;
    await confirm(a.id);
    await confirm(b.id);
    const job = await createJob(store, "generate_brief", {});
    await runGeneration(store, job.id, { conversationId: null, brief: "One post for clinics", productIds: [a.id], audience: "Clinics and dental practices", platforms: ["instagram"], formats: ["ig_square"], style: "clinical", count: 1, actor: "t" });
    const post = (await store.list("posts", { where: { briefId: job.id } }))[0];
    const before = (await store.get("post_versions", post.currentVersionId!))!;
    const rj = await createJob(store, "revise_post", {});
    await runRevision(store, rj.id, { postId: post.id, instruction: `Keep the layout but replace the product with ${b.name}. Also create two variations.`, conversationId: null, actor: "t" });
    const after = (await store.get("posts", post.id))!;
    const v = (await store.get("post_versions", after.currentVersionId!))!;
    expect(after.productIds[0]).toBe(b.id);
    expect(v.settings.layout).toBe(before.settings.layout);
    expect(((await store.get("jobs", rj.id))!.result as { variationIds: string[] }).variationIds).toHaveLength(2);
  }, 120000);
});
