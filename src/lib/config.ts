import "server-only";

/**
 * Central, server-only view of the environment. Every integration reports
 * whether it is live or running in a clearly labelled demonstration mode.
 */

function env(name: string): string | undefined {
  const v = process.env[name];
  return v && v.trim() !== "" ? v.trim() : undefined;
}

export const config = {
  appUrl: env("APP_URL") ?? "http://localhost:3000",
  dataDir: env("DATA_DIR") ?? ".data",

  supabase: {
    url: env("NEXT_PUBLIC_SUPABASE_URL"),
    anonKey: env("NEXT_PUBLIC_SUPABASE_ANON_KEY"),
    serviceRoleKey: env("SUPABASE_SERVICE_ROLE_KEY"),
    bucket: env("SUPABASE_STORAGE_BUCKET") ?? "content-engine",
  },

  anthropic: {
    apiKey: env("ANTHROPIC_API_KEY"),
    model: env("ANTHROPIC_MODEL") ?? "claude-opus-5-5",
    effort: (env("ANTHROPIC_EFFORT") ?? "medium") as "low" | "medium" | "high",
  },

  imageGen: {
    provider: (env("IMAGE_PROVIDER") ?? "procedural") as "procedural" | "openai",
    openaiKey: env("OPENAI_API_KEY"),
    openaiModel: env("OPENAI_IMAGE_MODEL") ?? "gpt-image-1",
  },

  backgroundRemoval: {
    provider: (env("BG_REMOVAL_PROVIDER") ?? "local") as "local" | "removebg",
    removeBgKey: env("REMOVE_BG_API_KEY"),
  },

  meta: {
    appId: env("META_APP_ID"),
    appSecret: env("META_APP_SECRET"),
    graphVersion: env("META_GRAPH_VERSION") ?? "v26.0",
    pageId: env("META_PAGE_ID"),
    pageAccessToken: env("META_PAGE_ACCESS_TOKEN"),
    igUserId: env("META_IG_USER_ID"),
    /** Live publishing must be switched on explicitly, even with credentials. */
    livePublishing: env("META_LIVE_PUBLISHING") === "true",
  },

  cronSecret: env("CRON_SECRET"),
  timezone: "Africa/Nairobi",
};

export type IntegrationMode = { name: string; live: boolean; label: string; detail: string };

export function integrationModes(): IntegrationMode[] {
  const s = config.supabase;
  const supabaseLive = Boolean(s.url && s.anonKey && s.serviceRoleKey);
  const llmLive = Boolean(config.anthropic.apiKey);
  const imgLive = config.imageGen.provider === "openai" && Boolean(config.imageGen.openaiKey);
  const bgLive = config.backgroundRemoval.provider === "removebg" && Boolean(config.backgroundRemoval.removeBgKey);
  const metaLive =
    config.meta.livePublishing && Boolean(config.meta.pageAccessToken && (config.meta.pageId || config.meta.igUserId));

  return [
    {
      name: "Database, auth & storage",
      live: supabaseLive,
      label: supabaseLive ? "Supabase" : "Local demo store",
      detail: supabaseLive
        ? "Records, files and sign-in are stored in Supabase."
        : `Records and files are kept on this server in ${config.dataDir}/. Single demo user, no sign-in.`,
    },
    {
      name: "Strategy & copywriting AI",
      live: llmLive,
      label: llmLive ? `Anthropic ${config.anthropic.model}` : "Demo AI (rule-based)",
      detail: llmLive
        ? "Agents call the Claude API with schema-validated structured outputs."
        : "No ANTHROPIC_API_KEY. Agents use deterministic templates built only from product library facts. This is not generative AI.",
    },
    {
      name: "Background & scene generation",
      live: imgLive,
      label: imgLive ? `OpenAI ${config.imageGen.openaiModel}` : "Procedural backgrounds",
      detail: imgLive
        ? "Backgrounds and textures are generated; products are always composited from real photos."
        : "Backgrounds are drawn programmatically (gradients, shapes, textures). No image model is called.",
    },
    {
      name: "Background removal",
      live: bgLive,
      label: bgLive ? "remove.bg" : "Local cut-out (light backgrounds)",
      detail: bgLive
        ? "Product photos are cut out with remove.bg."
        : "Product photos on white or light backgrounds are cut out on this server. Busy backgrounds are kept as-is.",
    },
    {
      name: "Instagram & Facebook publishing",
      live: metaLive,
      label: metaLive ? "Meta Graph API (live)" : "Simulated publishing",
      detail: metaLive
        ? "Approved posts are published to the connected Page and Instagram account."
        : "Nothing is posted to Meta. Publishing writes a simulated result with a fake post id.",
    },
  ];
}

export function isSupabaseConfigured() {
  const s = config.supabase;
  return Boolean(s.url && s.anonKey && s.serviceRoleKey);
}
