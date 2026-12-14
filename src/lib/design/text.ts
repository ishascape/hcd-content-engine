import type { TextLayer } from "../types";
import type { TextMeasurer } from "./fonts";

export function displayText(layer: Pick<TextLayer, "text" | "uppercase">) {
  return layer.uppercase ? layer.text.toLocaleUpperCase("en-GB") : layer.text;
}

/** Greedy word wrap that honours explicit line breaks and splits over-long words. */
export function wrapText(
  m: TextMeasurer,
  text: string,
  layer: Pick<TextLayer, "fontFamily" | "fontWeight" | "letterSpacing">,
  size: number,
  maxWidth: number,
): string[] {
  const lines: string[] = [];
  const w = (s: string) => m.width(s, layer.fontFamily, layer.fontWeight, size, layer.letterSpacing ?? 0);
  for (const para of text.split(/\n/)) {
    const words = para.split(/\s+/).filter(Boolean);
    if (words.length === 0) {
      lines.push("");
      continue;
    }
    let line = "";
    for (const word of words) {
      const candidate = line ? `${line} ${word}` : word;
      if (w(candidate) <= maxWidth) {
        line = candidate;
        continue;
      }
      if (line) lines.push(line);
      if (w(word) <= maxWidth) {
        line = word;
        continue;
      }
      // Hard-split a single word that cannot fit.
      let chunk = "";
      for (const ch of Array.from(word)) {
        if (w(chunk + ch) > maxWidth && chunk) {
          lines.push(chunk);
          chunk = ch;
        } else chunk += ch;
      }
      line = chunk;
    }
    if (line) lines.push(line);
  }
  return lines;
}

export interface FittedText {
  lines: string[];
  fontSize: number;
  lineHeightPx: number;
  blockHeight: number;
  widest: number;
  /** True when even the minimum size could not fit the box. */
  overflow: boolean;
}

/**
 * Shrinks the font from `fontSize` towards `minFontSize` until the text fits
 * inside the layer box and within `maxLines`.
 */
export function fitText(m: TextMeasurer, layer: TextLayer): FittedText {
  const text = displayText(layer);
  const padX = layer.background ? layer.background.paddingX * 2 : 0;
  const padY = layer.background ? layer.background.paddingY * 2 : 0;
  const maxW = Math.max(10, layer.width - padX);
  const maxH = Math.max(10, layer.height - padY);
  const min = layer.minFontSize ?? Math.max(10, Math.round(layer.fontSize * 0.55));
  let size = layer.fontSize;
  for (;;) {
    const lines = wrapText(m, text, layer, size, maxW);
    const lh = size * layer.lineHeight;
    const blockHeight = lines.length > 0 ? lh * (lines.length - 1) + size : 0;
    const fitsLines = layer.maxLines ? lines.length <= layer.maxLines : true;
    // A word that has to be split across lines counts as not fitting.
    const wordsFit = text.split(/\s+/).every((wd) => !wd || m.width(wd, layer.fontFamily, layer.fontWeight, size, layer.letterSpacing ?? 0) <= maxW);
    const fits = blockHeight <= maxH && fitsLines && wordsFit;
    if (fits || size <= min) {
      const widest = Math.max(0, ...lines.map((l) => m.width(l, layer.fontFamily, layer.fontWeight, size, layer.letterSpacing ?? 0)));
      return { lines, fontSize: size, lineHeightPx: lh, blockHeight, widest, overflow: !fits };
    }
    size = Math.max(min, Math.floor(size * 0.94));
  }
}
