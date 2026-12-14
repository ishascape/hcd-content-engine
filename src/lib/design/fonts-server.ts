import { readFileSync } from "node:fs";
import path from "node:path";
import { parse } from "opentype.js";
import { allFontFiles, measurerFromFonts, type TextMeasurer } from "./fonts";

export const FONT_DIR = path.join(process.cwd(), "public", "fonts");

let cached: TextMeasurer | null = null;

export function serverMeasurer(): TextMeasurer {
  if (cached) return cached;
  const fonts = new Map();
  for (const f of allFontFiles()) {
    const buf = readFileSync(path.join(FONT_DIR, f.file));
    const ab = buf.buffer.slice(buf.byteOffset, buf.byteOffset + buf.byteLength);
    fonts.set(`${f.family}:${f.weight}`, parse(ab));
  }
  cached = measurerFromFonts(fonts);
  return cached;
}

export function fontFilePaths(): string[] {
  return allFontFiles().map((f) => path.join(FONT_DIR, f.file));
}
