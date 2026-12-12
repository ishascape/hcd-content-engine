"use client";

import { useEffect, useState } from "react";
import { allFontFiles, approximateMeasurer, measurerFromFonts, type TextMeasurer } from "@/lib/design/fonts";

let loaded: Promise<TextMeasurer> | null = null;

/** Loads the same TTF files the server uses, so editor line breaks match exports. */
export function loadMeasurer(): Promise<TextMeasurer> {
  if (!loaded)
    loaded = (async () => {
      const { parse } = await import("opentype.js");
      const fonts = new Map();
      await Promise.all(
        allFontFiles().map(async (f) => {
          const buf = await (await fetch(`/fonts/${f.file}`)).arrayBuffer();
          fonts.set(`${f.family}:${f.weight}`, parse(buf));
        }),
      );
      return measurerFromFonts(fonts);
    })();
  return loaded;
}

export function useMeasurer() {
  const [m, setM] = useState<TextMeasurer | null>(null);
  useEffect(() => {
    let live = true;
    loadMeasurer().then((x) => live && setM(x)).catch(() => live && setM(approximateMeasurer));
    return () => { live = false; };
  }, []);
  return m;
}
