import { body, handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import type { Conversation } from "@/lib/types";

export async function GET() {
  return handle(async () => {
    await requireUser();
    return json(await (await db()).list("conversations", { orderBy: "updatedAt", desc: true }));
  });
}

export async function POST(req: Request) {
  return handle(async () => {
    await requireUser("content.generate");
    const b = await body<Partial<Conversation>>(req);
    const conv = await (await db()).insert("conversations", {
      title: b.title?.trim() || "New brief",
      productIds: b.productIds ?? [],
      audience: b.audience ?? null,
      platforms: b.platforms?.length ? b.platforms : ["instagram", "facebook"],
      formats: b.formats?.length ? b.formats : ["ig_portrait", "ig_square", "ig_story", "fb_landscape"],
      style: b.style ?? "auto",
      messages: [],
      campaignId: b.campaignId ?? null,
    });
    return json(conv, 201);
  });
}
