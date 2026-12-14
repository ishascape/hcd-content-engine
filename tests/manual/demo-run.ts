// Manual check: runs the definition-of-success brief in demo mode and writes renders to /tmp/hcd-demo-out.
import { mkdirSync, writeFileSync, rmSync } from "node:fs";
import path from "node:path";
import { setLLMForTests } from "@/lib/ai/llm";
import { runGeneration } from "@/lib/agents/pipeline";
import { JsonStore } from "@/lib/db/json-store";
import { ensureSeeded } from "@/lib/ingest/seed";
import { createJob } from "@/lib/jobs";
import { LocalFileStorage, setFileStorageForTests, getFileStorage } from "@/lib/storage";

(async () => {
  const dir = "/tmp/hcd-demo";
  rmSync(dir, { recursive: true, force: true });
  const out = "/tmp/hcd-demo-out";
  rmSync(out, { recursive: true, force: true });
  mkdirSync(out, { recursive: true });
  const store = new JsonStore(dir);
  setFileStorageForTests(new LocalFileStorage(path.join(dir, "files")));
  setLLMForTests(null);
  await ensureSeeded(store);
  const nitrile = (await store.list("products")).find((p) => p.name.startsWith("Nitrile Examination Gloves – Powder-free"))!;
  await store.update("products", nitrile.id, { status: "confirmed", approvedSellingPoints: nitrile.features });
  const job = await createJob(store, "generate_brief", {});
  await runGeneration(store, job.id, { conversationId: null, brief: process.argv[2] ?? "Create five professional Instagram and Facebook posts promoting these gloves to hospitals and food processing companies in Kenya.", productIds: [nitrile.id], audience: null, platforms: ["instagram", "facebook"], formats: ["ig_portrait", "ig_square", "ig_story", "fb_landscape"], style: "auto", actor: "t" });
  const posts = await store.list("posts");
  let i = 0;
  for (const p of posts) {
    const v = (await store.get("post_versions", p.currentVersionId!))!;
    console.log(`\n#${++i} ${p.title} | ${p.style}/${v.settings.layout} | QA ${p.qa?.score}`);
    console.log("  H:", v.copy.headline, "| S:", v.copy.subhead, "| B:", v.copy.bullets.join(" / "));
    for (const iss of p.qa!.issues) console.log("   -", iss.severity, iss.code, iss.message.slice(0, 110));
    for (const [f, id] of Object.entries(v.slides[0].renders)) {
      const a = (await store.get("assets", id!))!;
      writeFileSync(`${out}/${i}_${f}.png`, await getFileStorage().get(a.fileKey));
    }
  }
  console.log("\nIG caption #1:\n" + (await store.get("post_versions", posts[0].currentVersionId!))!.captions.instagram);
})();
