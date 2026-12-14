import "server-only";
import { createHmac } from "node:crypto";
import { config } from "../config";
import type { Store } from "../db/store";
import { trackAgent } from "../jobs";
import type { Platform, Post, PostVersion, PublishResult } from "../types";
import { audit } from "../workflow/audit";
import { versionHash } from "../workflow/lifecycle";

export interface PublishRequest {
  platform: Platform;
  caption: string;
  /** Publicly reachable image URLs, one per slide (carousel if more than one). */
  imageUrls: string[];
  idempotencyKey: string;
}

export interface Publisher {
  readonly name: string;
  readonly simulated: boolean;
  publish(req: PublishRequest): Promise<{ externalId: string; url: string }>;
}

/** Default: records what would have been posted. Never calls Meta. */
export class SimulatedPublisher implements Publisher {
  readonly name = "simulated";
  readonly simulated = true;
  async publish(req: PublishRequest) {
    const id = `sim_${req.platform}_${createHmac("sha256", "sim").update(req.idempotencyKey).digest("hex").slice(0, 12)}`;
    return { externalId: id, url: `${config.appUrl}/simulated-posts/${id}` };
  }
}

/**
 * Meta Graph API publisher (Facebook Page photos and Instagram content
 * publishing). See docs/meta-integration.md. Only used when
 * META_LIVE_PUBLISHING=true and credentials are present.
 */
export class MetaPublisher implements Publisher {
  readonly name = "meta-graph";
  readonly simulated = false;
  private base: string;
  constructor(private token: string, private pageId: string | undefined, private igUserId: string | undefined, version: string) {
    this.base = `https://graph.facebook.com/${version}`;
  }

  private async call(path: string, params: Record<string, string>) {
    const res = await fetch(`${this.base}/${path}`, {
      method: "POST",
      headers: { "Content-Type": "application/x-www-form-urlencoded" },
      body: new URLSearchParams({ ...params, access_token: this.token }),
    });
    const json = (await res.json()) as { id?: string; post_id?: string; error?: { message: string; code: number } };
    if (!res.ok || json.error) throw new Error(`Meta API ${path}: ${json.error?.message ?? res.status}`);
    return json;
  }

  async publish(req: PublishRequest) {
    if (req.platform === "facebook") {
      if (!this.pageId) throw new Error("META_PAGE_ID is not set");
      if (req.imageUrls.length === 1) {
        const r = await this.call(`${this.pageId}/photos`, { url: req.imageUrls[0], caption: req.caption, published: "true" });
        const id = r.post_id ?? r.id!;
        return { externalId: id, url: `https://www.facebook.com/${id}` };
      }
      const media = [];
      for (const url of req.imageUrls) media.push((await this.call(`${this.pageId}/photos`, { url, published: "false" })).id!);
      const params: Record<string, string> = { message: req.caption };
      media.forEach((m, i) => (params[`attached_media[${i}]`] = JSON.stringify({ media_fbid: m })));
      const r = await this.call(`${this.pageId}/feed`, params);
      return { externalId: r.id!, url: `https://www.facebook.com/${r.id}` };
    }
    if (!this.igUserId) throw new Error("META_IG_USER_ID is not set");
    let creationId: string;
    if (req.imageUrls.length === 1) {
      creationId = (await this.call(`${this.igUserId}/media`, { image_url: req.imageUrls[0], caption: req.caption })).id!;
    } else {
      const children = [];
      for (const url of req.imageUrls.slice(0, 10)) children.push((await this.call(`${this.igUserId}/media`, { image_url: url, is_carousel_item: "true" })).id!);
      creationId = (await this.call(`${this.igUserId}/media`, { media_type: "CAROUSEL", children: children.join(","), caption: req.caption })).id!;
    }
    const r = await this.call(`${this.igUserId}/media_publish`, { creation_id: creationId });
    return { externalId: r.id!, url: `https://www.instagram.com/` };
  }
}

export function getPublisher(): Publisher {
  const m = config.meta;
  if (m.livePublishing && m.pageAccessToken && (m.pageId || m.igUserId)) return new MetaPublisher(m.pageAccessToken, m.pageId, m.igUserId, m.graphVersion);
  return new SimulatedPublisher();
}

export function signAsset(assetId: string, expires: number) {
  const secret = config.cronSecret ?? "dev-only-secret";
  return createHmac("sha256", secret).update(`${assetId}.${expires}`).digest("hex").slice(0, 32);
}

export function publicRenderUrl(assetId: string) {
  const expires = Math.floor(Date.now() / 1000) + 3600;
  return `${config.appUrl}/api/public/renders/${assetId}?e=${expires}&s=${signAsset(assetId, expires)}`;
}

function captionFor(platform: Platform, v: PostVersion) {
  const tags = v.hashtags.map((h) => `#${h.replace(/^#/, "")}`).join(" ");
  return platform === "instagram" ? `${v.captions.instagram}\n\n${tags}` : `${v.captions.facebook}\n\n${tags}`;
}

/**
 * Publishes the exact approved version of a post. Idempotent per
 * post + version + platform: a second call never posts twice.
 */
export async function publishPost(store: Store, postId: string, actor: string, publisher: Publisher = getPublisher()): Promise<Post> {
  const post = await store.get("posts", postId);
  if (!post) throw new Error("Post not found");
  if (!post.approvedVersionId) throw new Error("Post has no approved version.");
  if (!["approved", "scheduled", "failed"].includes(post.status)) throw new Error(`Post is ${post.status}; only approved or scheduled posts can be published.`);
  const version = await store.get("post_versions", post.approvedVersionId);
  if (!version) throw new Error("Approved version missing");
  if (versionHash(version) !== version.contentHash) throw new Error("Approved version failed its integrity check.");

  const results: PublishResult[] = [...post.publishResults];
  let failed = false;
  for (const platform of post.platforms) {
    const key = `${post.id}:${version.id}:${platform}`;
    if (results.some((r) => r.idempotencyKey === key && r.status === "published")) continue;
    const format = platform === "instagram" ? (post.formats.find((f) => f.startsWith("ig_") && f !== "ig_story") ?? "ig_portrait") : post.formats.includes("fb_landscape") ? "fb_landscape" : post.formats[0];
    const assetIds = version.slides.map((s) => s.renders[format]).filter(Boolean) as string[];
    try {
      if (assetIds.length === 0) throw new Error(`No ${format} render for ${platform}.`);
      const out = await trackAgent(store, null, "publisher", { provider: publisher.name, simulated: publisher.simulated, input: { postId, versionId: version.id, platform } }, async () => ({
        output: await publisher.publish({ platform, caption: captionFor(platform, version), imageUrls: assetIds.map(publicRenderUrl), idempotencyKey: key }),
      }));
      results.push({ platform, versionId: version.id, idempotencyKey: key, status: "published", simulated: publisher.simulated, externalId: out.externalId, url: out.url, at: new Date().toISOString() });
    } catch (e) {
      failed = true;
      results.push({ platform, versionId: version.id, idempotencyKey: key, status: "failed", simulated: publisher.simulated, error: (e as Error).message, at: new Date().toISOString() });
    }
  }
  const updated = await store.update("posts", post.id, { publishResults: results, status: failed ? "failed" : "published" });
  await audit(store, actor, failed ? "post.publish_failed" : "post.published", "post", post.id, { simulated: publisher.simulated, versionId: version.id });
  return updated;
}

export async function publishDue(store: Store, now = new Date()) {
  const scheduled = await store.list("posts", { where: { status: "scheduled" } });
  const due = scheduled.filter((p) => p.scheduledAt && new Date(p.scheduledAt) <= now);
  const out = [];
  for (const p of due) out.push(await publishPost(store, p.id, "scheduler"));
  return out;
}
