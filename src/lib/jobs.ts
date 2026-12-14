import type { Store } from "./db/store";
import type { AgentName, AgentRun, Job } from "./types";

export async function createJob(store: Store, type: Job["type"], input: unknown, conversationId: string | null = null) {
  return store.insert("jobs", { type, status: "queued", progress: 0, step: "Queued", input, conversationId });
}

export async function updateJob(store: Store, id: string, patch: Partial<Job>) {
  return store.update("jobs", id, patch);
}

/**
 * Records one agent step: status, structured input/output, provider and
 * cost. Every step is observable in the job timeline.
 */
export async function trackAgent<T>(
  store: Store,
  jobId: string | null,
  agent: AgentName,
  meta: { provider: string; simulated: boolean; input: unknown },
  fn: () => Promise<{ output: T; usage?: { inputTokens: number; outputTokens: number; costUsd: number } | null }>,
): Promise<T> {
  const run = await store.insert("agent_runs", {
    jobId,
    agent,
    status: "running",
    provider: meta.provider,
    simulated: meta.simulated,
    input: meta.input,
    output: null,
    startedAt: new Date().toISOString(),
    finishedAt: null,
  });
  try {
    const { output, usage } = await fn();
    await store.update("agent_runs", run.id, {
      status: "succeeded",
      output: output as AgentRun["output"],
      finishedAt: new Date().toISOString(),
      usage: usage ?? undefined,
    });
    return output;
  } catch (e) {
    await store.update("agent_runs", run.id, { status: "failed", error: (e as Error).message, finishedAt: new Date().toISOString() });
    throw e;
  }
}

/** Simple in-memory rate limiter per key (e.g. user + route). */
const buckets = new Map<string, { tokens: number; at: number }>();
export function rateLimit(key: string, perMinute: number): boolean {
  const now = Date.now();
  const b = buckets.get(key) ?? { tokens: perMinute, at: now };
  const refill = ((now - b.at) / 60_000) * perMinute;
  b.tokens = Math.min(perMinute, b.tokens + refill);
  b.at = now;
  if (b.tokens < 1) {
    buckets.set(key, b);
    return false;
  }
  b.tokens -= 1;
  buckets.set(key, b);
  return true;
}
