import "server-only";
import { config } from "../../config";

export interface BackgroundRequest {
  prompt: string;
  width: number;
  height: number;
}

/**
 * Generates supporting imagery only (backgrounds, scenes, textures).
 * Products are never generated: compositions always use real photography.
 */
export interface ImageGenProvider {
  readonly name: string;
  readonly live: boolean;
  generateBackground(req: BackgroundRequest): Promise<{ data: Buffer; mimeType: string; costUsd: number } | null>;
}

/** Demo mode: returns null so the composer draws a procedural background. */
export class ProceduralImageProvider implements ImageGenProvider {
  readonly name = "procedural";
  readonly live = false;
  async generateBackground() {
    return null;
  }
}

/**
 * OpenAI Images API (gpt-image-1). Untested against the live API in this
 * build; see docs/integrations.md before enabling.
 */
export class OpenAIImageProvider implements ImageGenProvider {
  readonly name: string;
  readonly live = true;
  constructor(private apiKey: string, private model: string) {
    this.name = `openai:${model}`;
  }

  async generateBackground(req: BackgroundRequest) {
    const size = req.width > req.height * 1.2 ? "1536x1024" : req.height > req.width * 1.2 ? "1024x1536" : "1024x1024";
    const res = await fetch("https://api.openai.com/v1/images/generations", {
      method: "POST",
      headers: { Authorization: `Bearer ${this.apiKey}`, "Content-Type": "application/json" },
      body: JSON.stringify({
        model: this.model,
        size,
        n: 1,
        prompt: `${req.prompt}. Background plate only: no products, no packaging, no people's faces, no text, no logos, no watermarks. Leave clear negative space for typography.`,
      }),
    });
    if (!res.ok) throw new Error(`Image generation failed: ${res.status} ${await res.text()}`);
    const json = (await res.json()) as { data?: { b64_json?: string }[] };
    const b64 = json.data?.[0]?.b64_json;
    if (!b64) throw new Error("Image generation returned no image");
    return { data: Buffer.from(b64, "base64"), mimeType: "image/png", costUsd: 0.04 };
  }
}

export function getImageProvider(): ImageGenProvider {
  if (config.imageGen.provider === "openai" && config.imageGen.openaiKey) {
    return new OpenAIImageProvider(config.imageGen.openaiKey, config.imageGen.openaiModel);
  }
  return new ProceduralImageProvider();
}
