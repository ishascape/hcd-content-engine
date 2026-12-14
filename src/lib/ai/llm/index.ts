import "server-only";
import Anthropic from "@anthropic-ai/sdk";
import { betaZodOutputFormat } from "@anthropic-ai/sdk/helpers/beta/zod";
import type { z } from "zod";
import { config } from "../../config";

export interface LLMUsage {
  inputTokens: number;
  outputTokens: number;
  costUsd: number;
}

export interface StructuredRequest<T extends z.ZodType> {
  agent: string;
  system: string;
  prompt: string;
  schema: T;
  maxTokens?: number;
  images?: { mimeType: "image/png" | "image/jpeg" | "image/webp"; data: Buffer }[];
}

/** Provider-neutral interface for schema-validated generation. */
export interface LLMProvider {
  readonly name: string;
  readonly live: boolean;
  generate<T extends z.ZodType>(req: StructuredRequest<T>): Promise<{ data: z.infer<T>; usage: LLMUsage }>;
}

/** USD per million tokens. Keep in step with https://www.anthropic.com/pricing. */
const PRICES: Record<string, { input: number; output: number }> = {
  "claude-opus-5-5": { input: 4, output: 20 },
  "claude-sonnet-5-5": { input: 2, output: 10 },
  "claude-haiku-5-5": { input: 0.1, output: 0.5 },
  "claude-fable-5-2": { input: 8, output: 40 },
};

export class AnthropicProvider implements LLMProvider {
  readonly live = true;
  readonly name: string;
  private client: Anthropic;

  constructor(apiKey: string, private model: string, private effort: "low" | "medium" | "high") {
    this.client = new Anthropic({ apiKey });
    this.name = `anthropic:${model}`;
  }

  async generate<T extends z.ZodType>(req: StructuredRequest<T>) {
    const content: Anthropic.Beta.BetaContentBlockParam[] = [
      ...(req.images ?? []).map(
        (img): Anthropic.Beta.BetaContentBlockParam => ({
          type: "image",
          source: { type: "base64", media_type: img.mimeType, data: img.data.toString("base64") },
        }),
      ),
      { type: "text", text: req.prompt },
    ];
    const response = await this.client.beta.messages.parse({
      model: this.model,
      max_tokens: req.maxTokens ?? 16000,
      system: req.system,
      messages: [{ role: "user", content }],
      output_config: { effort: this.effort, format: betaZodOutputFormat(req.schema) },
      // If a safety classifier declines, the API retries on a suitable fallback model.
      betas: ["server-side-fallback-2026-07-01"],
      fallbacks: "default",
    });
    if (response.stop_reason === "refusal") throw new Error(`${req.agent}: the model declined this request.`);
    if (response.stop_reason === "max_tokens") throw new Error(`${req.agent}: output was cut off (max_tokens).`);
    const parsed = response.parsed_output;
    if (parsed == null) throw new Error(`${req.agent}: response did not match the expected schema.`);
    const data = req.schema.parse(parsed) as z.infer<T>;
    const price = PRICES[this.model] ?? PRICES["claude-opus-5-5"];
    const inputTokens = response.usage.input_tokens + (response.usage.cache_read_input_tokens ?? 0) + (response.usage.cache_creation_input_tokens ?? 0);
    const outputTokens = response.usage.output_tokens;
    return {
      data,
      usage: { inputTokens, outputTokens, costUsd: (inputTokens * price.input + outputTokens * price.output) / 1_000_000 },
    };
  }
}

let provider: LLMProvider | null | undefined;

/** Returns the live provider, or null when the app is in demo AI mode. */
export function getLLM(): LLMProvider | null {
  if (provider !== undefined) return provider;
  provider = config.anthropic.apiKey ? new AnthropicProvider(config.anthropic.apiKey, config.anthropic.model, config.anthropic.effort) : null;
  return provider;
}

export function setLLMForTests(p: LLMProvider | null) {
  provider = p;
}
