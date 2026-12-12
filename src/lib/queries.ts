import "server-only";
import { db } from "./db";
import type { Post, PostVersion } from "./types";

export function assetSrc(id: string | null | undefined) {
  return id ? `/api/assets/${id}` : null;
}

export async function postsWithVersions(where?: Partial<Record<keyof Post, string>>) {
  const store = await db();
  const posts = await store.list("posts", { where, orderBy: "createdAt", desc: true });
  const versions = await Promise.all(posts.map((p) => (p.currentVersionId ? store.get("post_versions", p.currentVersionId) : null)));
  return posts.map((p, i) => ({ post: p, version: versions[i] as PostVersion | null }));
}

export function thumbFor(post: Post, version: PostVersion | null) {
  if (!version) return null;
  const f = post.formats.includes("ig_portrait") ? "ig_portrait" : post.formats[0];
  return assetSrc(version.slides[0]?.renders[f]);
}
