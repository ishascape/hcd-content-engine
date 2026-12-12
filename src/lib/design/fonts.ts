import type { FontFamily } from "../types";

/**
 * Font registry shared by the server renderer and the browser editor. The
 * same TTF files are used for measuring, SVG preview (via @font-face) and PNG
 * export (via resvg), so line breaks match everywhere.
 */
export const FONT_FILES: Record<FontFamily, Record<number, string>> = {
  "Plus Jakarta Sans": { 400: "PlusJakartaSans-Regular.ttf", 600: "PlusJakartaSans-SemiBold.ttf", 800: "PlusJakartaSans-ExtraBold.ttf" },
  "Instrument Serif": { 400: "InstrumentSerif-Regular.ttf" },
  Inter: { 400: "Inter-Regular.ttf", 500: "Inter-Medium.ttf", 600: "Inter-SemiBold.ttf" },
};

export function snapWeight(family: FontFamily, weight: number): number {
  const available = Object.keys(FONT_FILES[family]).map(Number);
  return available.reduce((best, w) => (Math.abs(w - weight) < Math.abs(best - weight) ? w : best), available[0]);
}

export function allFontFiles(): { family: FontFamily; weight: number; file: string }[] {
  return (Object.keys(FONT_FILES) as FontFamily[]).flatMap((family) =>
    Object.entries(FONT_FILES[family]).map(([w, file]) => ({ family, weight: Number(w), file })),
  );
}

/** Minimal interface over opentype.js so layout code stays environment-neutral. */
export interface TextMeasurer {
  width(text: string, family: FontFamily, weight: number, size: number, letterSpacing?: number): number;
  /** Ascender height as a fraction of font size. */
  ascent(family: FontFamily, weight: number): number;
}

interface OTFont {
  getAdvanceWidth(text: string, fontSize?: number, options?: { kerning?: boolean; features?: Record<string, boolean> }): number;
  ascender: number;
  unitsPerEm: number;
}

export function measurerFromFonts(fonts: Map<string, OTFont>): TextMeasurer {
  const key = (family: FontFamily, weight: number) => `${family}:${snapWeight(family, weight)}`;
  return {
    width(text, family, weight, size, letterSpacing = 0) {
      const font = fonts.get(key(family, weight));
      if (!font) return text.length * size * 0.55;
      const chars = Array.from(text).length;
      return font.getAdvanceWidth(text, size, { kerning: true, features: { liga: false, rlig: false } }) + letterSpacing * Math.max(0, chars - 1);
    },
    ascent(family, weight) {
      const font = fonts.get(key(family, weight));
      return font ? font.ascender / font.unitsPerEm : 0.8;
    },
  };
}

/** Rough measurer for places where fonts are not loaded yet. */
export const approximateMeasurer: TextMeasurer = {
  width: (text, _f, weight, size, ls = 0) => text.length * size * (weight >= 700 ? 0.6 : 0.54) + ls * text.length,
  ascent: () => 0.85,
};
