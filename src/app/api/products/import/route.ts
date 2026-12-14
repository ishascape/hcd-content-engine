import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { db } from "@/lib/db";
import { runWebsiteImport } from "@/lib/ingest/website";
import { rateLimit } from "@/lib/jobs";

export async function GET() {
  return handle(async () => {
    await requireUser();
    const store = await db();
    return json(await store.list("import_runs", { orderBy: "createdAt", desc: true, limit: 20 }));
  });
}

/** Re-scans healthcaredirect.co. New and changed products land in review. */
export async function POST() {
  return handle(async () => {
    const user = await requireUser("library.edit");
    if (!rateLimit(`import:${user.id}`, 2)) return json({ error: "Please wait a minute before importing again." }, 429);
    const store = await db();
    return json(await runWebsiteImport(store, user.id));
  });
}
