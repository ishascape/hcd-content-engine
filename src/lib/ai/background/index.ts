import sharp from "sharp";

export interface CutoutResult {
  data: Buffer;
  width: number;
  height: number;
  /** "removed" when a background was cut away, "kept" when the photo was left as-is. */
  outcome: "removed" | "kept" | "already_transparent";
  provider: string;
  note: string;
}

export interface BackgroundRemovalProvider {
  readonly name: string;
  readonly live: boolean;
  removeBackground(input: Buffer): Promise<CutoutResult>;
}

/**
 * Local cut-out for product shots on white or near-white backgrounds.
 *
 * Flood-fills from the image border through pixels close to the sampled
 * background colour, then feathers the edge. Pixels of the product itself are
 * never modified, only made transparent where they belong to the background,
 * so labels and packaging stay exactly as photographed. Busy or dark
 * backgrounds are detected and the photo is kept unchanged.
 */
export class LocalBackgroundRemoval implements BackgroundRemovalProvider {
  readonly name = "local";
  readonly live = true;

  async removeBackground(input: Buffer): Promise<CutoutResult> {
    const img = sharp(input).rotate();
    const { data, info } = await img.ensureAlpha().raw().toBuffer({ resolveWithObject: true });
    const { width: w, height: h } = info;
    const px = (x: number, y: number) => (y * w + x) * 4;

    // Already transparent?
    let transparentBorder = 0;
    let borderCount = 0;
    const borderSamples: [number, number, number][] = [];
    const step = Math.max(1, Math.floor(Math.min(w, h) / 200));
    for (let x = 0; x < w; x += step)
      for (const y of [0, h - 1]) {
        const i = px(x, y);
        borderCount++;
        if (data[i + 3] < 20) transparentBorder++;
        borderSamples.push([data[i], data[i + 1], data[i + 2]]);
      }
    for (let y = 0; y < h; y += step)
      for (const x of [0, w - 1]) {
        const i = px(x, y);
        borderCount++;
        if (data[i + 3] < 20) transparentBorder++;
        borderSamples.push([data[i], data[i + 1], data[i + 2]]);
      }
    if (transparentBorder / borderCount > 0.6) {
      const out = await sharp(input).rotate().trim().png().toBuffer({ resolveWithObject: true });
      return { data: out.data, width: out.info.width, height: out.info.height, outcome: "already_transparent", provider: this.name, note: "Image already has a transparent background." };
    }

    // Background colour = median of border samples.
    const med = (k: 0 | 1 | 2) => borderSamples.map((s) => s[k]).sort((a, b) => a - b)[Math.floor(borderSamples.length / 2)];
    const bg: [number, number, number] = [med(0), med(1), med(2)];
    const bgLum = 0.299 * bg[0] + 0.587 * bg[1] + 0.114 * bg[2];
    const dist = (i: number) => Math.sqrt((data[i] - bg[0]) ** 2 + (data[i + 1] - bg[1]) ** 2 + (data[i + 2] - bg[2]) ** 2);
    const uniform = borderSamples.filter(([r, g, b]) => Math.sqrt((r - bg[0]) ** 2 + (g - bg[1]) ** 2 + (b - bg[2]) ** 2) < 30).length / borderSamples.length;

    if (bgLum < 200 || uniform < 0.85) {
      const out = await sharp(input).rotate().png().toBuffer({ resolveWithObject: true });
      return {
        data: out.data,
        width: out.info.width,
        height: out.info.height,
        outcome: "kept",
        provider: this.name,
        note: "Background is not plain and light, so the photo was kept unchanged. Use a remove.bg key or upload a cut-out PNG for a cleaner result.",
      };
    }

    const tol = 26;
    const visited = new Uint8Array(w * h);
    const stack: number[] = [];
    const push = (x: number, y: number) => {
      const k = y * w + x;
      if (visited[k]) return;
      if (dist(k * 4) > tol) return;
      visited[k] = 1;
      stack.push(k);
    };
    for (let x = 0; x < w; x++) {
      push(x, 0);
      push(x, h - 1);
    }
    for (let y = 0; y < h; y++) {
      push(0, y);
      push(w - 1, y);
    }
    while (stack.length) {
      const k = stack.pop()!;
      const x = k % w;
      const y = (k - x) / w;
      if (x > 0) push(x - 1, y);
      if (x < w - 1) push(x + 1, y);
      if (y > 0) push(x, y - 1);
      if (y < h - 1) push(x, y + 1);
    }
    for (let k = 0; k < w * h; k++) {
      if (visited[k]) data[k * 4 + 3] = 0;
    }
    // Feather: soften alpha of foreground pixels touching the background, based on similarity.
    for (let y = 1; y < h - 1; y++)
      for (let x = 1; x < w - 1; x++) {
        const k = y * w + x;
        if (visited[k]) continue;
        if (visited[k - 1] || visited[k + 1] || visited[k - w] || visited[k + w]) {
          const d = dist(k * 4);
          const a = Math.max(0.35, Math.min(1, d / (tol * 3)));
          data[k * 4 + 3] = Math.round(data[k * 4 + 3] * a);
        }
      }
    const removedRatio = visited.reduce((s, v) => s + v, 0) / (w * h);
    const out = await sharp(data, { raw: { width: w, height: h, channels: 4 } }).trim().png().toBuffer({ resolveWithObject: true });
    return {
      data: out.data,
      width: out.info.width,
      height: out.info.height,
      outcome: "removed",
      provider: this.name,
      note: `Removed a plain light background (${Math.round(removedRatio * 100)}% of the frame).`,
    };
  }
}

/** remove.bg API (https://www.remove.bg/api). */
export class RemoveBgProvider implements BackgroundRemovalProvider {
  readonly name = "remove.bg";
  readonly live = true;
  constructor(private apiKey: string) {}

  async removeBackground(input: Buffer): Promise<CutoutResult> {
    const form = new FormData();
    form.append("image_file", new Blob([new Uint8Array(input)]), "upload.png");
    form.append("size", "auto");
    form.append("format", "png");
    const res = await fetch("https://api.remove.bg/v1.0/removebg", { method: "POST", headers: { "X-Api-Key": this.apiKey }, body: form });
    if (!res.ok) throw new Error(`remove.bg failed: ${res.status} ${await res.text()}`);
    const buf = Buffer.from(await res.arrayBuffer());
    const out = await sharp(buf).trim().png().toBuffer({ resolveWithObject: true });
    return { data: out.data, width: out.info.width, height: out.info.height, outcome: "removed", provider: this.name, note: "Background removed with remove.bg." };
  }
}

export function getBackgroundRemover(cfg: { provider: string; removeBgKey?: string }): BackgroundRemovalProvider {
  if (cfg.provider === "removebg" && cfg.removeBgKey) return new RemoveBgProvider(cfg.removeBgKey);
  return new LocalBackgroundRemoval();
}
