import { contrastRatio } from "../design/color";
import type { TextMeasurer } from "../design/fonts";
import { FORMATS } from "../design/presets";
import { fitText } from "../design/text";
import type { Asset, DesignDoc, Layer, QAIssue, QAReport, ShapeLayer, TextLayer } from "../types";
import { bulletSupported, checkClaims, type TextUnit } from "./claims";
import type { ProductFacts } from "./facts";

export interface QAInput {
  designs: DesignDoc[];
  headline: string;
  captions: { instagram: string; facebook: string };
  hashtags: string[];
  altText: string;
  bullets: string[];
  facts: ProductFacts[];
  assets: Map<string, Asset>;
  sensitive: boolean;
  medical: boolean;
}

const IG_CAPTION_MAX = 2200;
const IG_HASHTAG_MAX = 30;

/** Colour under the centre of a layer: topmost solid shape covering it, else the background. */
function colourBehind(doc: DesignDoc, layer: Layer): string | null {
  const cx = layer.x + layer.width / 2;
  const cy = layer.y + layer.height / 2;
  const idx = doc.layers.indexOf(layer);
  for (let i = idx - 1; i >= 0; i--) {
    const l = doc.layers[i];
    if (l.hidden) continue;
    if (l.type === "image" && l.role === "background") return null; // photo background: cannot judge
    if (l.type !== "shape" || !l.fill) continue;
    const s = l as ShapeLayer;
    if (s.shape === "line" || s.shape === "path") continue;
    if (cx < s.x || cx > s.x + s.width || cy < s.y || cy > s.y + s.height) continue;
    if ((s.opacity ?? 1) < 0.5) continue;
    if (s.fill?.type === "solid" && s.fill.color) return s.fill.color;
    const stop = s.fill?.stops?.[Math.floor((s.fill.stops?.length ?? 1) / 2)];
    if (stop && (stop.opacity ?? 1) >= 0.5) return stop.color;
  }
  return null;
}

export function designIssues(doc: DesignDoc, m: TextMeasurer, assets: Map<string, Asset>): QAIssue[] {
  const issues: QAIssue[] = [];
  const preset = FORMATS[doc.format];
  if (doc.width !== preset.width || doc.height !== preset.height) {
    issues.push({ severity: "blocker", code: "format.size", message: `Canvas is ${doc.width}×${doc.height}, expected ${preset.width}×${preset.height}.`, format: doc.format });
  }
  const scale = Math.min(doc.width, doc.height) / 1080;
  let hasProduct = false;
  for (const l of doc.layers) {
    if (l.hidden) continue;
    const out = l.x < -1 || l.y < -1 || l.x + l.width > doc.width + 1 || l.y + l.height > doc.height + 1;
    if (out && l.role !== "background" && l.role !== "decor") {
      issues.push({ severity: "warning", code: "layout.bounds", message: `“${l.name}” extends beyond the canvas.`, layerId: l.id, format: doc.format });
    }
    if (l.type === "image" && l.role === "product") {
      hasProduct = true;
      const a = assets.get(l.assetId);
      if (!a) issues.push({ severity: "blocker", code: "image.missing", message: "Product image file is missing.", layerId: l.id, format: doc.format });
      else {
        if (a.isPlaceholder) issues.push({ severity: "warning", code: "image.placeholder", message: "Uses a placeholder packshot. Replace it with real product photography before publishing.", layerId: l.id, format: doc.format });
        const shown = Math.max(l.width, l.height);
        const source = Math.max(a.width ?? 0, a.height ?? 0);
        if (source && source < shown * 0.75) issues.push({ severity: "warning", code: "image.resolution", message: `Product photo is ${a.width}×${a.height}px but shown at about ${Math.round(l.width)}×${Math.round(l.height)}px. It may look soft.`, layerId: l.id, format: doc.format });
      }
    }
    if (l.type === "shape" && l.role === "product") {
      issues.push({ severity: "blocker", code: "image.none", message: "No product photo in this design.", layerId: l.id, format: doc.format });
    }
    if (l.type === "text") {
      const t = l as TextLayer;
      if (!t.text.trim()) continue;
      const fit = fitText(m, t);
      if (fit.overflow) issues.push({ severity: "blocker", code: "text.clipping", message: `“${t.name}” does not fit its box and would be clipped.`, layerId: t.id, format: doc.format });
      if (fit.fontSize < 20 * scale && t.role !== "contact") issues.push({ severity: "warning", code: "text.small", message: `“${t.name}” is ${Math.round(fit.fontSize)}px, which is hard to read on a phone.`, layerId: t.id, format: doc.format });
      const bg = t.background?.color ?? colourBehind(doc, t);
      if (bg) {
        const ratio = contrastRatio(t.color, bg);
        const large = fit.fontSize >= 40 * scale;
        if (ratio < (large ? 3 : 4.5)) issues.push({ severity: "warning", code: "text.contrast", message: `“${t.name}” has low contrast (${ratio.toFixed(1)}:1).`, layerId: t.id, format: doc.format });
      }
    }
  }
  if (!hasProduct && doc.layout !== "edu_card") issues.push({ severity: "warning", code: "image.none", message: "Design has no product photo.", format: doc.format });
  const words = doc.layers.filter((l): l is TextLayer => l.type === "text" && !l.hidden && l.role !== "contact" && l.role !== "logo").reduce((n, l) => n + l.text.split(/\s+/).length, 0);
  if (words > 45) issues.push({ severity: "info", code: "text.density", message: `About ${words} words on the graphic. Consider reducing text.`, format: doc.format });
  return issues;
}

export function runQA(input: QAInput, m: TextMeasurer): QAReport {
  const issues: QAIssue[] = [];
  const units: TextUnit[] = [
    { where: "Headline", text: input.headline },
    { where: "Instagram caption", text: input.captions.instagram },
    { where: "Facebook caption", text: input.captions.facebook },
    { where: "Alt text", text: input.altText },
  ];
  const seenText = new Set<string>();
  for (const d of input.designs)
    for (const l of d.layers)
      if (l.type === "text" && l.role !== "contact" && !seenText.has(l.text)) {
        seenText.add(l.text);
        units.push({ where: `Graphic (${l.name})`, text: l.text });
      }
  issues.push(...checkClaims(units, input.facts, { sensitive: input.sensitive }));
  for (const b of input.bullets) {
    if (!bulletSupported(b, input.facts)) issues.push({ severity: "warning", code: "claim.unsupported", message: `Bullet “${b}” is not clearly supported by the product record.` });
  }
  for (const d of input.designs) issues.push(...designIssues(d, m, input.assets));
  if (input.captions.instagram.length > IG_CAPTION_MAX) issues.push({ severity: "blocker", code: "caption.length", message: `Instagram caption is ${input.captions.instagram.length} characters (limit ${IG_CAPTION_MAX}).` });
  if (input.hashtags.length > IG_HASHTAG_MAX) issues.push({ severity: "blocker", code: "caption.hashtags", message: `${input.hashtags.length} hashtags (Instagram allows ${IG_HASHTAG_MAX}).` });
  if (!input.altText || input.altText.length < 20) issues.push({ severity: "warning", code: "a11y.alt", message: "Alt text is missing or too short." });
  if (input.medical) {
    issues.push({ severity: "info", code: "compliance.review", message: "Medical product advertising in Kenya may need review against Pharmacy and Poisons Board guidance and Meta's advertising policies. This check does not certify compliance." });
  }
  // De-duplicate identical messages across formats.
  const unique = new Map<string, QAIssue>();
  for (const i of issues) {
    const key = `${i.code}|${i.message}`;
    if (!unique.has(key)) unique.set(key, i);
  }
  const list = [...unique.values()];
  const blockers = list.filter((i) => i.severity === "blocker").length;
  const warnings = list.filter((i) => i.severity === "warning").length;
  const infos = list.filter((i) => i.severity === "info").length;
  const score = Math.max(0, 100 - blockers * 25 - warnings * 6 - infos);
  return { score, passed: blockers === 0, issues: list, checkedAt: new Date().toISOString(), checker: "rules-v1" };
}
