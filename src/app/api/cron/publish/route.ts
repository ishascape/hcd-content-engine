import { handle, json } from "@/lib/api";
import { requireUser } from "@/lib/auth";
import { config } from "@/lib/config";
import { db } from "@/lib/db";
import { publishDue } from "@/lib/publishing";

/**
 * Publishes approved posts whose scheduled time has passed. Call every few
 * minutes from Vercel Cron or Supabase pg_cron with
 * `Authorization: Bearer $CRON_SECRET`.
 */
export async function GET(req: Request) {
  return handle(async () => {
    const auth = req.headers.get("authorization");
    if (!config.cronSecret || auth !== `Bearer ${config.cronSecret}`) return json({ error: "Unauthorised" }, 401);
    const store = await db();
    return json(await publishDue(store));
  });
}

/** Manual trigger from the calendar ("Publish due posts now"). Admins only. */
export async function POST() {
  return handle(async () => {
    await requireUser("content.publish");
    const store = await db();
    return json(await publishDue(store));
  });
}
